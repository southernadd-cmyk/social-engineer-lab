import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroqClient } from '../worker/src/groq-client.js';

const env = { GROQ_API_KEY: 'fake-primary', GROQ_KEY_TWO: 'fake-backup' };
const messages = [{ role: 'system', content: 'Student is Red Team; reply only as the employee.' }, { role: 'user', content: 'Fictional classroom response.' }];
const format = { type: 'json_object' };
const response = (status = 200, headers = {}) => new Response(JSON.stringify({ ok: status === 200 }), { status, headers });

test('quota and authentication failures retry the exact conversation with the backup key', async () => {
  for (const status of [401, 402, 403, 429]) {
    const calls = [];
    const client = createGroqClient({ fetcher: async (_url, options) => {
      calls.push(options);
      return response(calls.length === 1 ? status : 200);
    } });
    const r = await client(messages, env, format);
    assert.equal(r.response.status, 200);
    assert.equal(r.keyRole, 'backup');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].headers.Authorization, 'Bearer fake-primary');
    assert.equal(calls[1].headers.Authorization, 'Bearer fake-backup');
    assert.equal(calls[0].body, calls[1].body);
    assert.deepEqual(JSON.parse(calls[1].body).messages, messages);
    assert.equal(JSON.parse(calls[1].body).model, 'openai/gpt-oss-120b');
    assert.equal(calls[0].signal, calls[1].signal);
  }
});

test('a throttled primary stays on cooldown and is retried after Retry-After', async () => {
  let time = 0;
  const calls = [];
  const client = createGroqClient({ now: () => time, fetcher: async (_url, options) => {
    calls.push(options.headers.Authorization);
    return response(calls.length === 1 ? 429 : 200, { 'Retry-After': '2' });
  } });
  await client(messages, env, format);
  time = 1000;
  await client(messages, env, format);
  time = 2001;
  const r = await client(messages, env, format);
  assert.deepEqual(calls, ['Bearer fake-primary', 'Bearer fake-backup', 'Bearer fake-backup', 'Bearer fake-primary']);
  assert.equal(r.keyRole, 'primary');
});

test('invalid requests and provider outages do not waste a second key attempt', async () => {
  for (const status of [400, 413, 422, 500, 503]) {
    let count = 0;
    const client = createGroqClient({ fetcher: async () => { count++; return response(status); } });
    const r = await client(messages, env, format);
    assert.equal(r.response.status, status);
    assert.equal(count, 1);
  }
});

test('both exhausted keys return the provider error without an unbounded retry loop', async () => {
  const calls = [];
  const client = createGroqClient({ fetcher: async (_url, options) => { calls.push(options.headers.Authorization); return response(429); } });
  assert.equal((await client(messages, env, format)).response.status, 429);
  assert.deepEqual(calls, ['Bearer fake-primary', 'Bearer fake-backup']);
  assert.equal((await client(messages, env, format)).response.status, 429);
  assert.deepEqual(calls, ['Bearer fake-primary', 'Bearer fake-backup', 'Bearer fake-backup']);
});

test('backup-only, primary-only and duplicate-key configurations make one request', async () => {
  for (const config of [{ GROQ_KEY_TWO: 'fake-backup' }, { GROQ_API_KEY: 'fake-primary' }, { GROQ_API_KEY: 'fake-same', GROQ_KEY_TWO: 'fake-same' }]) {
    let count = 0;
    const client = createGroqClient({ fetcher: async () => { count++; return response(); } });
    assert.equal((await client(messages, config, format)).response.status, 200);
    assert.equal(count, 1);
  }
  const noKeys = createGroqClient({ fetcher: async () => { throw new Error('must not call the provider'); } });
  await assert.rejects(noKeys(messages, {}, format), /must be configured/);
});
