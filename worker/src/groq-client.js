const KEY_FAILURES = new Set([401, 402, 403, 429]);

// Cooldown is an optimisation within a Worker instance. Eligible primary
// failures get an immediate backup attempt; no browser session contains a key.
export function createGroqClient({ fetcher = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  let primaryUnavailableUntil = 0;

  return async function requestGroq(messages, env, responseFormat, maxTokens = 1024) {
    const primary = String(env?.GROQ_API_KEY || '').trim();
    const backup = String(env?.GROQ_KEY_TWO || '').trim();
    const distinctBackup = backup && backup !== primary;
    const keys = [];
    if (primary && (!distinctBackup || now() >= primaryUnavailableUntil)) keys.push({ value: primary, role: 'primary' });
    if (distinctBackup || (!primary && backup)) keys.push({ value: backup, role: 'backup' });
    if (!keys.length) throw new Error('GROQ_API_KEY or GROQ_KEY_TWO must be configured on the Worker.');

    const signal = AbortSignal.timeout(20000);
    // Reuse the exact request body so mode, full history and grading instructions
    // survive failover without consuming a second student turn.
    const body = JSON.stringify({
      model: env.GROQ_MODEL || 'openai/gpt-oss-120b', messages,
      temperature: 0.25, max_completion_tokens: maxTokens,
      reasoning_effort: 'low', include_reasoning: false,
      response_format: responseFormat
    });

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const response = await fetcher('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', headers: { Authorization: `Bearer ${key.value}`, 'Content-Type': 'application/json' },
        signal, body
      });
      let data = null;
      try { data = JSON.parse(await response.text()); } catch {}

      if (key.role === 'primary' && response.ok) primaryUnavailableUntil = 0;
      if (KEY_FAILURES.has(response.status) && key.role === 'primary' && distinctBackup) {
        const retrySeconds = Number(response.headers.get('Retry-After'));
        const cooldown = response.status === 429
          ? (Number.isFinite(retrySeconds) && retrySeconds > 0 ? retrySeconds * 1000 : 60000)
          : 300000;
        primaryUnavailableUntil = now() + cooldown;
      }

      if (KEY_FAILURES.has(response.status) && i < keys.length - 1) continue;
      return { response, data, keyRole: key.role };
    }
  };
}
