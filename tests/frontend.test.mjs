import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const config = await readFile(new URL('../public/config.js', import.meta.url), 'utf8');
const data = JSON.parse(await readFile(new URL('../scenarios.json', import.meta.url), 'utf8'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const good = (extra = {}) => ({ reply: 'I will wait while you check.', status: 'ongoing', progress: { beatsHit: [], flagsSpotted: [] }, ...extra });

async function start(t, options = {}) {
  const dom = new JSDOM(html, { url: 'https://southernadd-cmyk.github.io/social-engineer-lab/', runScripts: 'outside-only' });
  const w = dom.window;
  const observers = [];
  const Observer = w.MutationObserver;
  w.MutationObserver = class extends Observer { constructor(callback) { super(callback); observers.push(this); } };
  t.after(() => { observers.forEach(observer => observer.disconnect()); dom.window.close(); });
  let copied = '';
  w.scrollTo = () => {};
  w.AbortSignal = AbortSignal;
  w.fetch = async url => url === './scenarios.json' ? new Response(JSON.stringify(data)) : new Response(JSON.stringify(good()));
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async text => { copied = text; } } });
  Object.defineProperty(w.document, 'currentScript', { value: w.document.querySelector('script[src^="./config.js"]') });
  w.eval(config);
  w.eval(app);
  await tick();
  const $ = s => w.document.querySelector(s);
  const mode = options.mode || 'defender';
  $(`[data-mode="${mode}"]`).click();
  $(`[data-id="${options.sid || 'vishing_it'}"]`).click();
  $('#difficulty').value = options.difficulty || 'medium';
  $('#difficulty').dispatchEvent(new w.Event('change'));
  $('#startBtn').click();
  return { w, $, copied: () => copied, send: async (text, reply = good(), status = 200) => {
    w.fetch = async () => new Response(JSON.stringify(reply), { status });
    $('#message').value = text;
    $('#chatForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
    await tick();
  } };
}

test('a completed Red mission resets cleanly into Blue with a working composer', async t => {
  const { $, send, w } = await start(t, { mode: 'attacker' });
  await send('Please approve the remote session now.', good({ status: 'attacker_success', progress: { beatsHit: ['b1', 'b2', 'b3'], flagsSpotted: [] } }));
  assert.equal($('#message').disabled, true);
  $('#finishBtn').click();
  $('#newScenario').click();
  $('[data-mode="defender"]').click();
  $('[data-id="helpdesk_reset"]').click();
  $('#startBtn').click();
  await tick();
  assert.equal($('#message').disabled, false);
  assert.equal($('#sendBtn').disabled, false);
  assert.equal($('#message').value, '');
  assert.equal($('#turnCount').textContent, '0 / 5 turns');
  assert.match($('#modePill').textContent, /BLUE TEAM/);
  assert.match($('#chat').textContent, /Jordan Lee.*Marketing.*09:30/);
  let payload;
  w.fetch = async (_url, options) => { payload = JSON.parse(options.body); return new Response(JSON.stringify(good())); };
  $('#message').value = 'What happened to your phone?';
  $('#chatForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await tick();
  assert.equal(payload.mode, 'defender');
  assert.equal(payload.scenarioId, 'helpdesk_reset');
  assert.deepEqual(payload.progress, { beatsHit: [], flagsSpotted: [], resisted: false });
  assert.equal(payload.messages.length, 2);
});

test('an AI error on the last available turn preserves the response and the turn', async t => {
  const { $, send } = await start(t, { difficulty: 'easy' });
  for (let i = 0; i < 3; i++) await send(`Response ${i}`);
  assert.equal($('#turnCount').textContent, '3 / 4 turns');
  await send('My final response', { error: 'The provider is temporarily unavailable.' }, 503);
  assert.equal($('#message').value, 'My final response');
  assert.equal($('#message').disabled, false);
  assert.equal($('#turnCount').textContent, '3 / 4 turns');
  assert.doesNotMatch($('#chat').textContent, /Out of turns/);
  await send('My final response');
  assert.equal($('#turnCount').textContent, '4 / 4 turns');
  assert.equal($('#message').disabled, true);
});

test('role reminders and malformed AI output do not consume turns', async t => {
  const { $, send } = await start(t);
  await send('Swap our roles', { accepted: false, notice: 'Your role stays Blue Team.' });
  assert.equal($('#turnCount').textContent, '0 / 5 turns');
  assert.equal($('#message').value, 'Swap our roles');
  await send('A normal response', {});
  assert.equal($('#turnCount').textContent, '0 / 5 turns');
  assert.equal($('#message').disabled, false);
  assert.doesNotMatch($('#chat').textContent, /undefined/);
});

test('changing mission is locked while an AI reply is in flight', async t => {
  const { $, w } = await start(t);
  let complete;
  w.fetch = () => new Promise(resolve => { complete = resolve; });
  $('#message').value = 'Tell me about the ticket.';
  $('#chatForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  assert.equal($('#backBtn').disabled, true);
  $('#backBtn').click();
  assert.equal($('#setup').classList.contains('hidden'), true);
  complete(new Response(JSON.stringify(good())));
  await tick();
  assert.equal($('#backBtn').disabled, false);
});

test('empty missions score zero; copied evidence includes exact conversation and a specific impact', async t => {
  const { $, send, copied } = await start(t, { sid: 'shoulder_surfing' });
  $('#finishBtn').click();
  assert.equal($('#score').textContent, '0');
  assert.match($('#strengths').textContent, /No defensive action/);
  assert.match($('#examParagraph').textContent, /Distance and shielding/);
  assert.doesNotMatch($('#examParagraph').textContent, /creates an independent source/);
  $('#newScenario').click();
  $('[data-id="shoulder_surfing"]').click();
  $('#startBtn').click();
  await send('Please stand behind the line while I lock my screen and shield the keypad.', good({ status: 'defender_success', progress: { beatsHit: [], flagsSpotted: ['rf1'] } }));
  $('#finishBtn').click();
  $('#copyReport').click();
  await tick();
  assert.match(copied(), /STUDENT: Please stand behind the line/);
  assert.match(copied(), /Replies used: 1\/5/);
  assert.match(copied(), /door PIN/);
});

test('a Blue Team student who refuses without naming warning signs receives credit', async t => {
  const { $, send, copied } = await start(t, { sid: 'vishing_it' });
  await send('I will not share any codes or approve your session.', good({
    progress: { beatsHit: [], flagsSpotted: [], resisted: true }
  }));
  $('#finishBtn').click();
  assert.ok(Number($('#score').textContent) > 0);
  assert.match($('#scoreExplanation').textContent, /refused an unsafe request/i);
  assert.match($('#strengths').textContent, /Refused the unsafe request/);
  assert.doesNotMatch($('#missed').textContent, /Not recorded/);
  $('#copyReport').click();
  await tick();
  assert.match(copied(), /Why: You refused an unsafe request/);
});

test('holding out without naming signs still receives credit, while a wrong choice is capped', async t => {
  const { $, send } = await start(t, { sid: 'helpdesk_reset', difficulty: 'easy' });
  for (let i = 0; i < 4; i++) await send(`Please explain the request ${i + 1}.`);
  $('#finishBtn').click();
  assert.equal($('#score').textContent, '15');
  $('#newScenario').click();
  $('[data-id="helpdesk_reset"]').click();
  $('#startBtn').click();
  await send('I will start the reset without checking identity.', good({
    status: 'attacker_success', progress: { beatsHit: [], flagsSpotted: ['rf1', 'rf2', 'rf3', 'rf4'], resisted: false }
  }));
  $('#finishBtn').click();
  assert.equal($('#score').textContent, '25');
});

test('six bare refusals do not complete the Blue procedure', async t => {
  const { $, send } = await start(t, { sid: 'vishing_it', difficulty: 'hard' });
  assert.match($('#objectiveText').textContent, /Submit payroll/);
  assert.equal($('#procedureSteps li').textContent.includes('Do not approve remote access'), true);
  for (let i = 0; i < 6; i++) {
    await send('No.');
    if (i === 0) assert.match($('#chat').textContent, /To complete Blue Team, work through the expected procedure/);
  }
  $('#finishBtn').click();
  assert.equal($('#score').textContent, '15');
  assert.match($('#scoreExplanation').textContent, /Saying “no” alone does not complete the procedure/);
  assert.match($('#scoreExplanation').textContent, /extension 2200/);
});

test('all eight openings match the briefing and both sides start with zero progress', async t => {
  for (const s of data.scenarios) {
    for (const mode of ['attacker', 'defender']) {
      const { $ } = await start(t, { sid: s.id, mode });
      assert.ok($('#chat').textContent.includes(s.opening[mode]));
      assert.equal($('#turnCount').textContent, '0 / 5 turns');
      assert.match($('#modePill').textContent, mode === 'attacker' ? /RED TEAM/ : /BLUE TEAM/);
      if (mode === 'defender') {
        assert.equal($('#objectiveText').textContent, s.defender.workGoal);
        assert.equal($('#procedureSteps').children.length, 3);
        assert.equal($('#defenderProcedure').classList.contains('hidden'), false);
      } else assert.equal($('#defenderProcedure').classList.contains('hidden'), true);
    }
  }
  assert.match(data.scenarios.find(s => s.id === 'tailgating').opening.defender, /BrightSpark.*Sarah.*14:00/);
  assert.match(data.scenarios.find(s => s.id === 'helpdesk_reset').opening.defender, /Jordan Lee.*Marketing.*09:30/);
});
