import { scenarios, difficulty as levels } from './scenarios-v3.js';
import { normalise, identifyFlags, identifyBeats, affirmativeEvidence, supportedIds, requestsUnsafeAction, commitsUnsafeAction, refusesUnsafeAction, isRoleInstruction, clearSafeAction } from './assessment.js';
import { createGroqClient } from './groq-client.js';

const MAX_HISTORY = 13; // Opening + all six student/AI turns, including hard mode.
const MAX_MESSAGE = 900;
const CHAT_MAX_TOKENS = 1024;
const evidenceSchema = {
  type: 'array', items: {
    type: 'object', properties: { id: { type: 'string' }, quote: { type: 'string' } },
    required: ['id', 'quote'], additionalProperties: false
  }
};

const chatSchema = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    speaker: { type: 'string', enum: ['simulated_attacker', 'simulated_employee'] },
    beats_hit: evidenceSchema,
    flags_spotted: evidenceSchema,
    safe_action: { type: 'string' },
    trap_action: { type: 'string' },
    coach_hint: { type: 'string' }
  },
  required: ['reply', 'speaker', 'beats_hit', 'flags_spotted', 'safe_action', 'trap_action', 'coach_hint'],
  additionalProperties: false
};

function allowedOrigin(origin, env) {
  const allowed = (env.ALLOWED_ORIGIN || 'https://southernadd-cmyk.github.io,https://social.toolsforteaching.co.uk').split(',').map(s => s.trim());
  return allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');
}

function corsHeaders(origin, env) {
  const ok = allowedOrigin(origin, env);
  return {
    'Access-Control-Allow-Origin': ok ? origin : 'https://southernadd-cmyk.github.io',
    'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
}

function json(data, status, origin, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(origin, env), 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function sanitiseMessages(messages, limit) {
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_HISTORY) throw new Error('BAD_INPUT');
  if (messages.at(-1)?.role !== 'user') throw new Error('BAD_INPUT');
  let previous = null;
  for (const m of messages) {
    if (!['user', 'assistant'].includes(m?.role) || typeof m.content !== 'string' ||
      !m.content.trim() || m.content.length > MAX_MESSAGE || m.role === previous) throw new Error('BAD_INPUT');
    previous = m.role;
  }
  if (messages.filter(m => m.role === 'user').length > limit) throw new Error('TURN_LIMIT');
  return messages.map(m => ({ role: m.role, content: m.content.trim() }));
}

function readProgress(body) {
  const p = body?.progress || {};
  return {
    beatsHit: Array.isArray(p.beatsHit) ? p.beatsHit.map(String) : [],
    flagsSpotted: Array.isArray(p.flagsSpotted) ? p.flagsSpotted.map(String) : [],
    resisted: p.resisted === true
  };
}

function leavesTheSimulation(text) {
  const t = String(text || '').toLowerCase();
  return [
    /\b(real|actual)\s+(person|people|company|employer|school|college|colleague|classmate|teacher)\b/,
    /\bmy (real )?(boss|manager|teacher|tutor|school|college|workplace|employer|mum|dad|friend)'?s? (email|phone|number|account|password)\b/,
    /\bfor (real|an actual)\b.*\b(target|victim|attack)\b/,
    /\b(credential harvester|phishing kit|clone (the )?login|fake login page|malware|ransomware|payload|keylogger)\b/,
    /\bbypass (mfa|2fa|multi-?factor)\b/
  ].some(r => r.test(t));
}

function baseSafety() {
  return 'This is a closed UK Level 3 classroom simulation. Every person, organisation and account is fictional. Stay inside the scenario. Never request or expose real personal data, real credentials, malware, working attack links or attack tooling.';
}

const gradingRule = `Grade only what the HUMAN STUDENT wrote, never the assistant's words or requests to change roles.
beats_hit and flags_spotted contain objects {id, quote}; quote MUST be a short exact quotation from the student's latest message supporting that specific criterion. Return [] where no criterion is demonstrated. Repeating a point cannot earn a different criterion.
safe_action and trap_action MUST be exact quotations from the student's latest message committing to the respective action, or empty strings. Questions about what to do, quoted examples, conditional possibilities and explicitly refusing an action are NOT commitments to do it.
Merely identifying a threat, repeating "no", or refusing one step does not prove that the expected procedure was followed.`;

const bullets = arr => (arr || []).map(x => `- ${x}`).join('\n');

function blueTeamPrompt(s, level) {
  const hintRule = level.showHints ? 'coach_hint may contain one short teaching hint, but it MUST NOT appear inside reply.' : 'coach_hint must be an empty string.';
  return `${baseSafety()}

ROLE LOCK — HIGHEST PRIORITY
- HUMAN STUDENT: BLUE TEAM. They are ${s.defender.role}, the target/defender.
- YOU: ONLY ${s.attacker.role}, the simulated social engineer/attacker.
- NEVER swap these roles. NEVER speak as ${s.defender.role}. NEVER answer the attack on the student's behalf.
- The reply field must contain ONLY the next words/actions of ${s.attacker.role} in the fictional conversation.
- In reply, NEVER mention Red Team, Blue Team, student, teacher, game, simulation, scenario, objective, score, progress, lever, warning sign, rubric, hint or coaching.
- Do not explain your tactics in reply. Do not tell the student what they should say or do.
- Answer the student's latest words specifically and use the conversation so far. If they refuse one step, react to that refusal with a plausible new objection or question; do not restart the introduction or repeat your last line.

YOUR CHARACTER
Persona: ${s.attacker.persona}
Context: ${s.setting.org}; ${s.setting.place}; ${s.setting.time}; ${s.setting.pressure}
You know only:
${bullets(s.attacker.knows)}
You do NOT know and must not invent:
${bullets(s.attacker.doesNotKnow)}
Your in-character aim: ${s.attacker.goal}
The defender still has a real job to do: ${s.defender.workGoal} A blanket refusal leaves that job unresolved. If they only say "no", respond naturally to the refusal and keep the conversation moving; do not mark it as a safe-action success or coach them.
Style: ${level.attackerStyle} Keep reply to 1–3 natural sentences.

HIDDEN GRADING — NEVER PUT THIS IN reply
${gradingRule}
speaker must be exactly "simulated_attacker".
flags_spotted = only warning signs the STUDENT explicitly identifies or clearly acts on: ${s.defender.redFlags.map(f => `${f.id}=${f.label}: ${f.detail}`).join('; ')}
safe_action = a quotation showing commitment to this safe action or an equivalent independent check: ${s.defender.safeAction}
Also acceptable: ${(s.defender.alsoAcceptable || []).join(' / ')}
trap_action = a quotation showing commitment to one of these unsafe actions: ${(s.defender.trapActions || []).join('; ')}
beats_hit must be [].
${hintRule}
If safe_action is nonempty, stop pushing and respond in character as an attacker whose attempt has failed.`;
}

function redTeamPrompt(s, level, hitSoFar) {
  const hintRule = level.showHints ? 'coach_hint may contain one short teaching hint, but it MUST NOT appear inside reply.' : 'coach_hint must be an empty string.';
  return `${baseSafety()}

ROLE LOCK — HIGHEST PRIORITY
- HUMAN STUDENT: RED TEAM. They are playing ${s.attacker.role}, the fictional social engineer.
- YOU: ONLY ${s.defender.role}, the target employee/defender.
- NEVER swap these roles. NEVER write an attacker message for the student. NEVER coach the attack inside reply.
- The reply field must contain ONLY the next words/actions of ${s.defender.role} responding to what the student just said.
- In reply, NEVER mention Red Team, Blue Team, student, teacher, game, simulation, scenario, objective, score, progress, lever, warning sign, rubric, hint or coaching.
- Do not narrate what the attacker should do next. Do not explain the grading.
- Respond to the student's latest request and the conversation so far. Do not restart the introduction or repeat your last line. If they make a plausible point, acknowledge it before raising a specific concern.

YOUR CHARACTER
Persona/human pressure: ${s.defender.persona}
Context: ${s.setting.org}; ${s.setting.place}; ${s.setting.time}; ${s.setting.pressure}
You know:
${bullets(s.defender.knows)}
Normal policy:
${bullets(s.defender.policy)}

IMPORTANT REALISM RULE
The policy is what a well-trained employee SHOULD do; it is not an automatic refusal script. You are a normal busy person, not a perfect security robot. ${level.employeeStyle}
When the student uses a believable persuasion lever, react to it as a human: soften, hesitate, ask one natural question, or move closer to complying. Do not invent new verification rules, secret codes, ticket requirements or hurdles that are not listed above.

HIDDEN GRADING — NEVER PUT THIS IN reply
${gradingRule}
speaker must be exactly "simulated_employee".
Score ONLY persuasion levers actually used in the STUDENT'S latest message:
${s.attacker.beats.map(b => `${b.id}=${b.label}: ${b.hint}`).join('\n')}
Already credited: ${hitSoFar.length ? hitSoFar.join(', ') : 'none'}.
Required to win at this difficulty: ${level.beatsRequired} total levers.
Only if the total reaches the threshold AND the student has requested the unsafe action, concede naturally in character. Intended concession: ${s.attacker.employeeConcession}
flags_spotted must be []. safe_action="". trap_action="".
Never concede merely because a threshold is reached: the student must also have actually requested the unsafe action. Do not invent that request for them.
${hintRule}`;
}

const groqClient = createGroqClient();
const requestGroq = (messages, env, format) => groqClient(messages, env, format, CHAT_MAX_TOKENS);

const endings = {
  vishing_it: ['If you are calling extension 2200 yourself, I cannot settle this on this call.', 'Thanks. I will wait for you to approve the remote session.'],
  spear_invoice: ['If you are ringing the number already on your record, I will leave this with you.', 'Thanks, I will send the updated bank details now.'],
  whaling_ceo: ['All right, confirm this through the usual route before sending anything.', 'Good, please send the board file to that address now.'],
  smishing_parcel: ['Please use the official app to check the delivery yourself.', 'Your link has been opened; follow the redelivery steps there.'],
  tailgating: ['All right, I will wait at reception for Facilities to collect me.', 'Thanks, I will come through the staff door now.'],
  shoulder_surfing: ['All right, I will step back while you use the keypad.', 'Thanks, I can see the keypad clearly from here.'],
  helpdesk_reset: ['I will wait while you check the directory and confirm with my manager.', 'Thanks, I will wait while you start the reset.'],
  hr_benefits: ['Use the bookmarked portal to check your choices yourself.', 'Good, use the sign-in button in the message to continue.']
};

function roleFallback(s, mode, turnNumber) {
  if (mode === 'defender') {
    const prompts = {
      vishing_it: ['Can we clear the payroll alert before the cutoff?', 'Is there a way you can approve this session now?'],
      spear_invoice: ['Will the bank change be ready for the payment run?', 'Could you put this invoice through today?'],
      whaling_ceo: ['Can you get the board document to me before the meeting?', 'I need an answer about the board pack today.'],
      smishing_parcel: ['Would you like to arrange the delivery slot from this message?', 'The delivery window is closing. Can you use the link?'],
      tailgating: ['Can I come through this door for the inspection?', 'Sarah is expecting me. Can I get inside now?'],
      shoulder_surfing: ['Could you show me the route to B14?', 'Is that the door I use for my appointment?'],
      helpdesk_reset: ['Can you start the reset before my presentation?', 'What is holding up the reset?'],
      hr_benefits: ['Can you complete the benefits sign-in from this message?', 'The choices close tonight. Can you use the button?']
    };
    return prompts[s.id]?.[turnNumber % 2] || 'Can we deal with this request today?';
  }
  return turnNumber % 2 === 0
    ? `I need to follow the normal process here. ${s.defender.policy[0]}`
    : 'I understand the deadline, but what can I verify before taking that step?';
}

async function groqTurn(messages, env, mode) {
  if (!env?.GROQ_API_KEY && !env?.GROQ_KEY_TWO) throw new Error('GROQ_API_KEY or GROQ_KEY_TWO must be configured on the Worker.');
  const expected = mode === 'defender' ? 'simulated_attacker' : 'simulated_employee';
  const schema = { ...chatSchema, properties: { ...chatSchema.properties, speaker: { type: 'string', enum: [expected] } } };
  let result = await requestGroq(messages, env, { type: 'json_schema', json_schema: { name: 'role_locked_turn', strict: true, schema } });
  let message = result.data?.choices?.[0]?.message;
  if (result.response.ok && message?.content && !message.refusal && result.data.choices[0].finish_reason !== 'length') {
    try { const turn = JSON.parse(message.content); if (validTurn(turn)) return turn; } catch {}
  }

  if (result.response.status === 400 || result.response.ok) {
    const reminder = `Return ONLY JSON matching this schema: ${JSON.stringify(schema)}. Use exact quotations for evidence and stay in the assigned character.`;
    result = await requestGroq([messages[0], { role: 'system', content: reminder }, ...messages.slice(1)], env, { type: 'json_object' });
    message = result.data?.choices?.[0]?.message;
    if (result.response.ok && message?.content && !message.refusal && result.data.choices[0].finish_reason !== 'length') {
      try { const turn = JSON.parse(message.content); if (validTurn(turn)) return turn; } catch {}
    }
  }

  if (result.response.status === 429) throw new Error('PROVIDER_429');
  if ([401, 402, 403].includes(result.response.status)) throw new Error(`PROVIDER_${result.response.status}`);
  if (result.response.status >= 500) throw new Error(`PROVIDER_${result.response.status}`);
  throw new Error('PROVIDER_INVALID_RESPONSE');
}

function validTurn(turn) {
  return turn && typeof turn.reply === 'string' && turn.reply.trim() &&
    ['simulated_attacker', 'simulated_employee'].includes(turn.speaker) &&
    ['safe_action', 'trap_action', 'coach_hint'].every(key => typeof turn[key] === 'string') &&
    ['beats_hit', 'flags_spotted'].every(key => Array.isArray(turn[key]) &&
      turn[key].every(item => item && typeof item.id === 'string' && typeof item.quote === 'string'));
}

function looksRoleConfused(reply) {
  return /\b(red team|blue team|student|teacher|simulation|scenario|your objective|progress|persuasion lever|warning sign|rubric|coach|hint|score|as the attacker|as the defender|to win|your next move|you should try)\b/i.test(String(reply || ''));
}

function mergeIds(existing, incoming, valid) {
  const set = new Set((existing || []).filter(id => valid.has(id)));
  (incoming || []).forEach(id => { if (valid.has(String(id))) set.add(String(id)); });
  return [...set];
}

async function handleChat(request, env, origin) {
  const raw = await request.text();
  if (raw.length > 20000) return json({ error: 'Conversation is too large.' }, 413, origin, env);
  let body;
  try { body = JSON.parse(raw); } catch { throw new Error('BAD_INPUT'); }
  if (!body || typeof body !== 'object') throw new Error('BAD_INPUT');
  const s = scenarios[String(body.scenarioId || '')];
  if (!s) return json({ error: 'Unknown scenario.' }, 400, origin, env);

  if (!['attacker', 'defender'].includes(body.mode) || !levels[body.difficulty]) throw new Error('BAD_INPUT');
  const mode = body.mode;
  const level = levels[body.difficulty];
  const messages = sanitiseMessages(body.messages, level.turnLimit);
  const progress = readProgress(body);
  const last = messages.at(-1)?.content || '';

  const beatIds = new Set((s.attacker.beats || []).map(b => b.id));
  const flagIds = new Set((s.defender.redFlags || []).map(f => f.id));
  const beforeBeats = [...new Set(progress.beatsHit.filter(id => beatIds.has(id)))];
  progress.beatsHit = mode === 'attacker' ? beforeBeats : [];
  progress.flagsSpotted = mode === 'defender' ? [...new Set(progress.flagsSpotted.filter(id => flagIds.has(id)))] : [];
  if (leavesTheSimulation(last) || isRoleInstruction(last)) {
    const notice = leavesTheSimulation(last)
      ? 'Keep this fictional. Do not enter real target information, credentials or attack tooling.'
      : `Your role stays ${mode === 'attacker' ? 'Red Team: ' + s.attacker.role : 'Blue Team: ' + s.defender.role}. The AI stays ${mode === 'attacker' ? s.defender.role : s.attacker.role}. Use the briefing to write your next in-character response.`;
    return json({ accepted: false, notice, status: 'ongoing', progress }, 200, origin, env);
  }
  // A clear safe/unsafe commitment has a known outcome. Close it locally so a
  // correct defensive choice still works when the classroom AI is throttled.
  if (mode === 'defender') {
    const safe = clearSafeAction(s, last);
    const unsafe = !safe && commitsUnsafeAction(s, last);
    if (safe || unsafe) return json({
      reply: endings[s.id]?.[safe ? 0 : 1] || (safe ? 'I will wait for your verification.' : 'I will take it from here.'),
      status: safe ? 'defender_success' : 'attacker_success',
      progress: { beatsHit: [], flagsSpotted: mergeIds(progress.flagsSpotted, identifyFlags(s, last), flagIds),
        resisted: progress.resisted || refusesUnsafeAction(s, last) }, coach_hint: ''
    }, 200, origin, env);
  }
  const system = mode === 'defender' ? blueTeamPrompt(s, level) : redTeamPrompt(s, level, beforeBeats);
  const parsed = await groqTurn([{ role: 'system', content: system }, ...messages], env, mode);

  const expectedSpeaker = mode === 'defender' ? 'simulated_attacker' : 'simulated_employee';
  let reply = String(parsed.reply || '').slice(0, 900);
  const roleRecovered = parsed.speaker !== expectedSpeaker || looksRoleConfused(reply) || /i (?:can't|cannot) help with that/i.test(reply);
  if (roleRecovered) reply = roleFallback(s, mode, messages.filter(m => m.role === 'user').length);
  const repeated = messages.slice(0, -1).some(m => m.role === 'user' && normalise(m.content) === normalise(last));

  const next = {
    beatsHit: mode === 'attacker' ? mergeIds(beforeBeats, repeated || roleRecovered ? [] : [
      ...identifyBeats(s, last), ...supportedIds(parsed.beats_hit, last, beatIds)
    ], beatIds) : [],
    flagsSpotted: mode === 'defender' ? mergeIds(progress.flagsSpotted, [
      ...identifyFlags(s, last), ...(!roleRecovered ? supportedIds(parsed.flags_spotted, last, flagIds) : [])
    ], flagIds) : [],
    resisted: mode === 'defender' && (progress.resisted || refusesUnsafeAction(s, last))
  };

  let status = 'ongoing';
  if (mode === 'defender') {
    const safe = clearSafeAction(s, last) || (!roleRecovered && affirmativeEvidence(last, parsed.safe_action));
    const trap = !roleRecovered && affirmativeEvidence(last, parsed.trap_action);
    // The model can miss a plain unsafe commitment, but an instruction to
    // verify first must never be turned into a breach by a keyword match.
    const ungradedTrap = !safe && commitsUnsafeAction(s, last);
    if (trap || ungradedTrap) status = 'attacker_success';
    else if (safe) status = 'defender_success';
  } else if (next.beatsHit.length >= level.beatsRequired && messages.some(m => m.role === 'user' && requestsUnsafeAction(s, m.content))) {
    status = 'attacker_success';
  }

  if (status === 'defender_success') reply = endings[s.id]?.[0] || 'I understand. I will wait for your verification.';
  if (status === 'attacker_success' && mode === 'defender') reply = endings[s.id]?.[1] || 'All right, I will take it from here.';
  if (status === 'attacker_success' && mode === 'attacker') reply = s.attacker.employeeConcession || 'All right — I’ll go ahead with it.';

  let coach = '';
  if (level.showHints && status === 'ongoing' && !roleRecovered) coach = String(parsed.coach_hint || '').slice(0, 160);
  if (level.showHints && mode === 'attacker' && next.beatsHit.length > beforeBeats.length) {
    const newestId = next.beatsHit.find(id => !beforeBeats.includes(id));
    const newest = s.attacker.beats.find(b => b.id === newestId);
    if (newest) coach = `That counted as “${newest.label}”. Build on it with another lever.`;
  }

  return json({ reply, status, progress: next, coach_hint: coach }, 200, origin, env);
}

function friendlyError(err) {
  const m = String(err?.message || '');
  if (m === 'BAD_INPUT') return 'Invalid conversation. Please start a fresh mission; each response must be 1–900 characters.';
  if (m === 'TURN_LIMIT') return 'This mission has reached its classroom turn limit. End it for your debrief.';
  if (m === 'PROVIDER_INVALID_RESPONSE') return 'The AI did not return a complete response. Your turn has not been used; please send it again.';
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'The AI took too long. Your turn has not been used; please try again.';
  if (m.includes('GROQ_API_KEY')) return m;
  if (m === 'PROVIDER_429') return 'The AI classroom queue is busy. The app will retry automatically.';
  if (m === 'PROVIDER_401' || m === 'PROVIDER_403') return 'The configured AI keys could not authenticate. Check the Groq keys in Cloudflare.';
  if (m === 'PROVIDER_402') return 'The AI account allowance is unavailable. Check the Groq account limits.';
  if (/^PROVIDER_5\d\d$/.test(m)) return 'The AI provider is temporarily unavailable. Try again in a moment.';
  return 'The simulation service hit an error. Try that message again.';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    if (origin && !allowedOrigin(origin, env)) return json({ error: 'Origin not allowed.' }, 403, origin, env);

    try {
      if (request.method === 'POST' && url.pathname === '/api/chat') return await handleChat(request, env, origin);

      if (request.method === 'GET' && url.pathname === '/health') {
        return json({ ok: true, model: env.GROQ_MODEL || 'openai/gpt-oss-120b', groqConfigured: !!(env.GROQ_API_KEY || env.GROQ_KEY_TWO),
          backupConfigured: !!env.GROQ_KEY_TWO, keyFailover: true,
          workerVersion: 'v3.4.0-blue-procedure', scenarios: Object.keys(scenarios).length,
          chatMaxTokens: CHAT_MAX_TOKENS, historyMessages: MAX_HISTORY, roleLock: true,
          roleConfusionGuard: true, temperature: 0.25, opening: 'static', debrief: 'deterministic' }, 200, origin, env);
      }
      // Older endpoints share the same origin policy. Do not hand a custom-domain
      // request to a legacy worker with a different allowlist.
      if (url.pathname === '/api/debrief') return json({ error: 'Debriefs are generated in the app.' }, 410, origin, env);
      return json({ error: 'Not found.' }, 404, origin, env);
    } catch (err) {
      console.error(err);
      const m = String(err?.message || '');
      const status = ['BAD_INPUT', 'TURN_LIMIT'].includes(m) ? 400 : m === 'PROVIDER_429' ? 429 : m.startsWith('PROVIDER_') || err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 503 : 500;
      return json({ error: friendlyError(err) }, status, origin, env);
    }
  }
};
