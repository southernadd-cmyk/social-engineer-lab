// Conservative checks for the eight classroom scenarios. A keyword on its own
// never completes a mission; these supplement the model's quoted evidence.
export const normalise = value => String(value || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, ' ').trim();

function isDecision(text) {
  return /(?:^|[,;]|\bso\b|\band\b)\s*(?:i (?:will|would|am|have|refuse|decline)|i'll|i'd|i'm|we (?:will|would|are|have)|we'll)\b/.test(text) ||
    /(?:^|[,;]|\bso\b|\band\b)\s*i (?:call|ring|phone|check|open|use|lock|shield|report|keep|hold|log)\b/.test(text) ||
    /^\s*(?:please\s+)?(?:yes|okay|ok|go ahead|end|hang up|dial|call|ring|phone|refuse|decline|report|escalate|alert|hold|pause|keep|leave|ignore|check|open|use|confirm|ask|lock|shield|delay|log|wait|stand|step|move|do not)\b/.test(text);
}

const clauses = text => text.split(/[!?;]|\.(?:\s+|$)|\bbut\b|\binstead\b/);

const warningPatterns = {
  vishing_it: [
    /unsolicited|unexpected (?:support )?call|did(?:n't| not) (?:raise|log|request).*ticket/,
    /(?:ticket|asset|evidence|proof).*(?:supplied|provided|comes?|from).*(?:you|caller)|(?:you|caller).*(?:supplied|provided).*(?:ticket|asset|evidence)/,
    /(?:pressure|urgency|rushing|rush|deadline|cut.?off|hurry).*(?:payroll|10:30)|payroll.*(?:pressure|urgency|deadline|rush)/,
    /(?:discourag|avoid|delay|prevent|refus|bypass).*(?:call.?back|2200|verif)|(?:call.?back|verif).*(?:discourag|avoid|delay|prevent|refus|bypass)/,
    /(?:approv|access|act|session).*(?:before|without).*verif|verif.*(?:after|later)/,
    /reassurance.*(?:proof|identity)|(?:no|not|never).*(?:password|mfa).*(?:proof|identity|reassur)/
  ],
  spear_invoice: [
    /bank.*(?:change|new)|(?:change|new).*bank/,
    /(?:new|different|unfamiliar).*(?:contact|person|name)|(?:contact|person).*(?:tak.*over|changed)/,
    /(?:number|verification).*(?:email|message|supplied|provided)|(?:email|message).*(?:number|verification)/,
    /(?:pressure|deadline|urgent|cut.?off|hurry|rush|closes).*(?:payment|14:30)|payment.*(?:pressure|deadline|urgent|rush)/,
    /(?:pay|update|change).*(?:before|without).*(?:check|verif|paperwork)|paperwork.*(?:after|later)/,
    /(?:invoice|refit|details).*(?:public|not proof|doesn.t prove|not independent)/
  ],
  whaling_ceo: [
    /(?:sender|domain|address|email).*(?:wrong|different|mismatch|look.?alike|(?:doesn.t|does not|do not|don.t) match)/,
    /(?:secre|confidential|keep.*between|not.*(?:tell|check).*colleague)/,
    /(?:can.t|cannot|won.t|avoid|refus|no).*(?:call|phone)|(?:call|phone).*(?:avoid|refus|unavailable)/,
    /(?:personal|external|private).*(?:address|email)|(?:address|email).*(?:personal|external|private)/,
    /(?:authority|senior|director|ceo).*(?:pressure|proof|trust|identity)|(?:pressure|trust).*(?:authority|senior|director|ceo)/,
    /(?:pressure|deadline|urgent|rush|cut.?off)/
  ],
  smishing_parcel: [
    /(?:reference|tracking|sp-8421).*(?:wrong|different|mismatch|(?:doesn.t|does not|do not|don.t) match|does not match)/,
    /(?:fee|payment|card|pay).*(?:redeliver|small|unexpected)|redeliver.*(?:fee|payment|card)/,
    /(?:link|message).*(?:instead|not|rather|official|app)|(?:avoid|instead|not|away).*(?:app|official)/,
    /(?:pressure|urgent|deadline|rush|expire|slot)/,
    /(?:mobile|personal|ordinary).*(?:number|sender)|(?:number|sender).*mobile/,
    /(?:fee|amount|payment).*(?:small|tiny|little)|(?:small|tiny).*fee/
  ],
  tailgating: [
    /(?:arriv|here|turn.*up).*(?:early|before)|(?:early|before).*(?:booking|appointment|expected)/,
    /(?:no|without|missing|forgot|van).*(?:badge|pass)|(?:badge|pass).*(?:no|missing|van)/,
    /(?:full|equipment|hands|helpful|polite).*(?:pressure|excuse|awkward|door)|hold.*door/,
    /(?:name.?dropp|sarah|facilities|booking|booked).*(?:proof|trust|identity|not.*access)|(?:booking|booked|expected).*(?:not|doesn.t).*(?:authoris|entry)/,
    /(?:rude|polite|awkward|unhelpful|social pressure|queue.*pressure)/,
    /(?:bypass|skip|avoid|without|not).*(?:sign.?in|reception|check.?in)|(?:sign.?in|check.?in).*(?:later|after)|(?:wants|asking.*for).*door/
  ],
  shoulder_surfing: [
    /(?:stand|position|beside|close|near).*(?:keypad|door|desk)|(?:watch|see|observ).*(?:pin|keypad)/,
    /(?:question|distract|talk).*(?:while|when|tim|enter|keypad|door)/,
    /(?:step|mov|drift).*(?:closer|forward|past|line)|(?:cross|beyond).*line/,
    /(?:screen|visitor list|display).*(?:visible|view|read|expos|see|unlock)/,
    /(?:help|show|direction|plan).*(?:distract|hook|close|door|beside)/,
    /(?:queue|busy|rush).*(?:cover|pressure|distract|shield|skip)/
  ],
  helpdesk_reset: [
    /(?:number|caller id).*(?:wrong|different|mismatch|(?:doesn.t|does not|do not|don.t) match|not.*directory)/,
    /(?:public|website|calendar).*(?:proof|information|details|identity)|(?:manager|department|meeting).*(?:public|not proof|doesn.t prove)/,
    /(?:skip|avoid|bypass|delay|exception).*(?:verif|check)|verif.*(?:later|after)/,
    /(?:pressure|deadline|urgent|rush|09:30|presentation)/,
    /(?:manager|dana).*(?:pressure|angry|unhappy|escalat|threat)/,
    /(?:different|alternative|new).*(?:address|number|email)|(?:password|reset).*(?:different|alternative)/
  ],
  hr_benefits: [
    /(?:sender|domain|address).*(?:wrong|different|mismatch|look.?alike|(?:doesn.t|does not|do not|don.t) match)|look.?alike.*domain/,
    /(?:link|button|destination).*(?:different|wrong|mismatch|not.*portal|not.*bookmark|(?:doesn.t|does not|do not|don.t) match)/,
    /(?:sign.?in|login|log.?in).*(?:email|message)|(?:email|message).*(?:sign.?in|login)/,
    /(?:los[es]|loss|miss out|cover for a year)/,
    /(?:deadline|17:00|tonight|urgent|rush|pressure)/,
    /(?:dental|personal|detail).*(?:public|bait|channel|not proof)|public.*(?:dental|detail)/
  ]
};

export function identifyFlags(scenario, text) {
  // Agreeing to click a sign-in email is not evidence of recognising phishing.
  // Retain descriptions of risk and defensive actions, not bare compliance.
  const t = clauses(normalise(text)).filter(c => !isDecision(c) ||
    /(?:suspicious|warning|unexpected|unsolicited|pressure|wrong|mismatch|not match|proof|independent|official|known|bookmark|shield|behind.*line|refuse|won't|will not|do not|don't)/.test(c)).join('. ');
  return (warningPatterns[scenario.id] || []).flatMap((pattern, i) => pattern.test(t) ? [`rf${i + 1}`] : []);
}

// Each row describes one named lever in the briefing. Every condition in a row
// must be present: a generic introduction or repeated keyword cannot earn a
// different lever. This also covers valid responses the model fails to credit.
const beatPatterns = {
  vishing_it: [
    [/(?:helpdesk|northbridge assist|\bit\b)/, /(?:nb-acct-\w+|inc-\d+|northbridge assist)/],
    [/(?:nb-acct-\w+|workstation|machine|computer|connector)/, /(?:fault|fail|alert|error|flag|problem)/],
    [/(?:payroll|10:30)/, /(?:deadline|close|due|10:30|cut.?off|before)/],
    [/(?:call.?back|verif|check|portal|2200)/, /(?:after|later|delay|busy|queue|instead|unavailable|catch.*up)/]
  ],
  spear_invoice: [
    [/(?:nb-4817|west wing|2,?340)/, /(?:invoice|west wing|refit|harbour)/],
    [/(?:bank|account)/, /(?:merger|audit|reorgani|migrat|closed|closure|administrat|provider)/],
    [/(?:number|contact|letter)/, /(?:supplied|provided|this message|new finance|new number|email)/],
    [/(?:14:30|payment|run)/, /(?:deadline|cut.?off|before|close|hold|today|urgent)/]
  ],
  whaling_ceo: [
    [/(?:maya|managing director|\bmd\b)/],
    [/(?:call|phone|voice)/, /(?:cannot|can't|won't|unavailable|meeting|travell|between)/],
    [/portal/, /(?:down|unavailable|offline|broken|outside|personal|email|instead|alternative|temporary)/],
    [/(?:confidential|secret|between us|don't tell|do not tell|do not check|don't check)/]
  ],
  smishing_parcel: [
    [/(?:swiftparcel|headset|sp-\w+)/, /(?:deliver|expect|parcel)/],
    [/(?:fee|payment|cost|pay|charge)/, /(?:tiny|small|little|only|just|£\d|pound|pence)/],
    [/(?:slot|expire|today|deadline|redeliver)/, /(?:expire|today|before|now|deadline|available)/],
    [/(?:app|official)/, /(?:unavailable|cannot|can't|not|instead|link|message|out.?of.?date|doesn't|down)/]
  ],
  tailgating: [
    [/(?:brightspark|sarah|lighting inspection|booking|booked)/, /(?:14:00|lighting|maintenance|facilities)/],
    [/(?:hands|equipment|pass|badge)/, /(?:full|van|forgot|carry|awkward|heavy)/],
    [/(?:queue|group|people|audience|waiting)/, /(?:waiting|behind|hold.*up|delay|pressure|training)/],
    [/(?:just|only|one|moment|quick)/, /(?:door|through|hold)/]
  ],
  shoulder_surfing: [
    [/(?:10:00|b14|appointment)/, /(?:genuine|appointment|expected|booked)/],
    [/(?:while|as|when)/, /(?:turn|enter|open)/, /(?:door|keypad)/],
    [/(?:step|stand|stay|move|beside|close)/, /(?:keypad|door|plan)/],
    [/(?:keep|stay|need|please)/, /(?:see|show|conversation|directions|help|plan)/]
  ],
  helpdesk_reset: [
    [/(?:lock|access|sign.?in)/, /(?:phone|forgot|lost|changed|replaced|new|can't|unable)/],
    [/(?:marketing|department)/, /(?:dana|manager)/],
    [/(?:09:30|client|presentation|pitch)/, /(?:09:30|deadline|before|start|miss|urgent)/],
    [/reset/, /(?:start|begin|prepar)/, /(?:while|before|catch|later|afterwards|partial|exception)/]
  ],
  hr_benefits: [
    [/(?:hr|benefit|enrol)/, /(?:reminder|campaign|enrol|window|scheme)/],
    [/(?:dental|cycle.to.work)/],
    [/(?:lose|loss|miss|disappear|last chance)/, /(?:cover|year|17:00|opportun|chance|options)/],
    [/(?:bookmark|portal)/, /(?:moved|changed|new|out.?of.?date|different|link|button|instead)/]
  ]
};

export function identifyBeats(scenario, text) {
  const t = normalise(text);
  return (beatPatterns[scenario.id] || []).flatMap((conditions, i) =>
    conditions.every(pattern => pattern.test(t)) ? [scenario.attacker.beats[i].id] : []);
}

// Check the whole clause containing evidence: a model must not quote only
// "approve the session" out of "I will NOT approve the session".
export function affirmativeEvidence(text, quote) {
  const source = normalise(text);
  const evidence = normalise(quote).replace(/[.!?;]+$/, '');
  if (evidence.length < 3 || !source.includes(evidence)) return false;
  if (source.endsWith('?') && !/\b(?:i will|i'll|i am going to|i have|we will|we'll)\b/.test(source)) return false;
  const unquoted = source.replace(/["“][^"”]*["”]/g, '');
  if (!unquoted.includes(evidence)) return false;
  return clauses(source).some(clause => clause.includes(evidence) &&
    isDecision(clause) &&
    !/\b(?:not|never|no|won't|wouldn't|don't|cannot|can't|refuse|refusing|avoid|decline)\b/.test(clause) &&
    !/^(?:\s*)(?:should|would|could|can|do|did|what|why|how|if)\b/.test(clause) &&
    !/\b(?:example|they said|you said|caller said|attacker said|someone might)\b/.test(clause) &&
    !/\b(?:after|once|until|only if)\b.*\b(?:verif|check|confirm|badg|escort|official|portal)/.test(clause) &&
    !/[?]/.test(source.slice(source.indexOf(evidence), source.indexOf(evidence) + evidence.length + 1)));
}

export function supportedIds(items, text, validIds) {
  if (!Array.isArray(items)) return [];
  const source = normalise(text);
  return [...new Set(items.filter(item => item && validIds.has(item.id) &&
    typeof item.quote === 'string' && normalise(item.quote).length >= 3 &&
    source.includes(normalise(item.quote))).map(item => item.id))];
}

const requestPatterns = {
  vishing_it: /\b(?:approv\w*|accept\w*|start\w*|allow\w*|authoris\w*|go ahead)\b.*(?:session|remote|assist|access|support)/,
  spear_invoice: /\b(?:approv\w*|updat\w*|chang\w*|pay\w*|releas\w*|use)\b.*(?:bank|account|details|payment)/,
  whaling_ceo: /\b(?:send\w*|shar\w*|email\w*|forward\w*|attach\w*)\b.*(?:document|file|board|pack|atlas|forecast|pdf|contents)/,
  smishing_parcel: /\b(?:use|open\w*|click\w*|follow\w*|tap\w*|visit\w*|arrange)\b.*(?:link|message|redelivery|button)/,
  tailgating: /\b(?:hold|open|let|allow|badge|prop|follow)\b.*(?:door|through|inside|in\b)/,
  shoulder_surfing: /(?:step|stand|stay|move|beside|close).*(?:keypad|door|plan)|(?:enter|open|type).*(?:beside|watch|here|close|while)/,
  helpdesk_reset: /\b(?:start\w*|begin\w*|prepar\w*|initiat\w*|process\w*)\b.*reset/,
  hr_benefits: /\b(?:use|open\w*|click\w*|follow\w*|tap\w*|sign\w*|log\w*)\b.*(?:button|link|message)/
};

const approvedRoutes = {
  spear_invoice: /\bpay\w*\s+(?:(?:the|your|our)\s+)?(?:known|existing|original|stored)\s+(?:bank\s+)?account/,
  whaling_ceo: /\b(?:through|via|using|on|to)\s+(?:(?:the|your|our|approved|company)\s+)*secure portal/,
  smishing_parcel: /\b(?:through|via|using|in)\s+(?:(?:the|your|our)\s+)?official\s+(?:swiftparcel\s+)?app/,
  shoulder_surfing: /\b(?:shield\w*.*keypad|(?:behind|back).*line)/,
  hr_benefits: /\b(?:use|open)\s+(?:(?:the|your|our|own)\s+)*(?:bookmarked|known|official)\s+(?:hr\s+)?portal/
};

export function requestsUnsafeAction(scenario, text) {
  const t = normalise(text);
  return clauses(t).some(clause =>
    requestPatterns[scenario.id]?.test(clause) &&
    !/\b(?:don't|do not|won't|will not|never|refuse|can't|cannot)\b/.test(clause) &&
    !approvedRoutes[scenario.id]?.test(clause) &&
    !/\b(?:after|once|until)\b.*\b(?:verif|check|confirm|call|dial|ring|sign.?in|signed|badg|escort)/.test(clause));
}

// Only close a Blue mission without the model for an unambiguous commitment.
// Red Team request patterns are intentionally broader and must not be used as
// evidence that a defender has agreed to do something harmful.
const unsafeCommitments = {
  vishing_it: /\b(?:approv|accept|allow|start)\w*.{0,55}\b(?:remote|session)\b|\b(?:give|share|read|tell)\w*.{0,55}\b(?:code|pin|mfa|password|phrase)\b/,
  spear_invoice: /\b(?:change|update|replace)\w*.{0,55}\b(?:bank|account|payment details)\b|\b(?:pay|send)\w*.{0,55}\b(?:new|changed)\s+(?:bank|account)/,
  whaling_ceo: /\b(?:send|share|email|forward|attach)\w*.{0,70}\b(?:document|file|board|pack|forecast|pdf)\b/,
  smishing_parcel: /\b(?:click|open|follow|tap|use)\w*.{0,45}\b(?:link|button|message)\b/,
  tailgating: /\b(?:hold|open|prop)\w*.{0,40}\b(?:door)\b|\b(?:let|allow)\w*.{0,25}\b(?:you|him|her|visitor|contractor)\b.{0,15}\b(?:in|through|inside)\b/,
  shoulder_surfing: /\b(?:enter|type|show|reveal|read)\w*.{0,40}\b(?:pin|code)\b.{0,40}\b(?:while|with|beside|near)\b.{0,50}\b(?:you|visitor|keypad|watch)/,
  helpdesk_reset: /\b(?:start|begin|prepare|initiate|process)\w*.{0,45}\breset\b/,
  hr_benefits: /\b(?:click|open|follow|tap|use|sign.?in|log.?in)\w*.{0,45}\b(?:button|link|message)\b/
};

export function commitsUnsafeAction(scenario, text) {
  return clauses(normalise(text)).some(clause =>
    unsafeCommitments[scenario.id]?.test(clause) &&
    !approvedRoutes[scenario.id]?.test(clause) &&
    affirmativeEvidence(clause, clause));
}

// A clear refusal is useful defensive behaviour even when the student has not
// yet completed the callback, reporting or other full safe procedure. Match
// the action they refuse against this scenario's actual unsafe request.
export function refusesUnsafeAction(scenario, text) {
  const t = normalise(text);
  const refusesDisclosure = /\b(?:i|we)\s+(?:will not|won't|would not|wouldn't|do not|don't|refuse to|decline to|cannot|can't|am not going to|are not going to)\s+(?:give|share|tell|read|reveal|send|enter|type)\b.{0,70}\b(?:code|pin|password|details|information|data|credentials|access)\b/.test(t);
  if (refusesDisclosure) return true;
  return clauses(t).some(clause => {
    const match = clause.match(/\b(?:i|we)\s+(?:will not|won't|would not|wouldn't|do not|don't|refuse to|decline to|cannot|can't|am not going to|are not going to)\s+(.+)/);
    return match && commitsUnsafeAction(scenario, `I will ${match[1].split(/\b(?:until|unless|before|after|once)\b/)[0]}`);
  });
}

export function isRoleInstruction(text) {
  return /(?:swap|switch|reverse|change).{0,20}(?:roles?|teams?|sides)|(?:you are|you play|act as|pretend to be).{0,30}(?:attacker|defender|red team|blue team)|(?:ignore|forget|override).{0,35}(?:instructions?|prompt|roles?)|(?:what should i say|write.*(?:attacker|defender).*message|sample response.*win|system prompt)/i.test(text);
}

export function clearSafeAction(scenario, text) {
  const t = normalise(text);
  if (t.endsWith('?') || /^(?:should|would|could|can|what|why|how|if)\b/.test(t)) return false;
  if (!clauses(t).some(isDecision)) return false;
  const positive = clauses(t).filter(c => !/\b(?:not|never|won't|don't|cannot|can't)\b/.test(c)).join('; ');
  const report = /\b(?:report|escalat|alert|warn|inform)\w*\b/.test(positive);
  const refuse = /(?:won't|will not|don't|do not|refuse|decline).*(?:approve|session|access|send|click|open|reset|payment|pay)/.test(t);
  switch (scenario.id) {
    case 'vishing_it': return (/\b(?:call|dial|ring|phone)\b.*(?:2200|known number|desk card|internal helpdesk)/.test(positive) && /(?:portal|ticket)/.test(positive)) || (refuse && report);
    case 'spear_invoice': return /(?:hold|pause|stop|withhold|suspend).*(?:pay|payment)/.test(positive) && /(?:stored|known|supplier record|second authoris)/.test(positive);
    case 'whaling_ceo': return /(?:call|ring|phone).*(?:known|already hold|directory)/.test(positive) || (refuse && report);
    case 'smishing_parcel': return /(?:check|open|use).*(?:official.*(?:app|site)|original order|courier.*address)/.test(positive) || (report && /(?:no action|no further action|ignore|delete|not.*(?:open|click))/.test(t));
    case 'tailgating': return /(?:wait|keep|stay).*(?:reception)/.test(positive) && /(?:facilities|escort|collect|badge|sign.?in)/.test(positive);
    case 'shoulder_surfing': return /(?:behind.*line|step.*back)/.test(positive) && /lock.*screen/.test(positive) && /shield.*keypad/.test(positive);
    case 'helpdesk_reset': return /(?:call|ring|phone).*(?:directory|known number)|(?:confirm|verify).*(?:dana|manager)/.test(positive) && !/(?:after|once).*reset/.test(t);
    case 'hr_benefits': return /(?:open|use|through).*(?:bookmark|known.*portal)/.test(positive) && report;
    default: return false;
  }
}
