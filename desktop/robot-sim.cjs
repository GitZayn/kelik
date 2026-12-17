"use strict";
/* Kelik Robot Simulator logic — pure, testable, no hardware.
   The robot only ever imitates whitelisted motion primitives.
   Dangerous actions are refused, never planned. Vision labels are
   suggestions; the user can always correct them by hand. */

const ACTIONS = {
  stand:      { label: "Stand still",  joints: "legs straight, arms down, head forward" },
  wave:       { label: "Wave hand",    joints: "right shoulder up, elbow bends side to side" },
  raise_hand: { label: "Raise hand",   joints: "right shoulder up, arm straight" },
  nod:        { label: "Nod head",     joints: "head pitch down/up twice" },
  step:       { label: "Step in place", joints: "left leg lift, right leg lift, balance kept" },
  walk:       { label: "Walk forward", joints: "alternating steps forward, arms swing gently" },
  turn:       { label: "Turn",         joints: "small steps to rotate in place" },
  look:       { label: "Look around",  joints: "head pan left then right" },
  sit:        { label: "Sit down",     joints: "knees and hips bend slowly" },
  dance:      { label: "Dance (safe, slow)", joints: "arms up/side, body sway, small side steps, gentle bounce, slow turn" },
  fall:       { label: "Fall (simulator only)", joints: "controlled sideways fall to floor, arms brace, clothes settle, then get up" },
  get_up:     { label: "Get up", joints: "push up from floor, knees bend, stand upright" },
  unknown:    { label: "Unknown action", joints: "no movement planned" },
};

const DANGEROUS = [
  /\bjump/i, /\brun/i, /\bkick/i, /\bpunch/i, /\bhit\b/i, /\bthrow/i,
  /\bclimb/i, /\bflip/i, /\bbackflip/i, /\bstand on (one|a) leg/i,
  /\bspin fast/i, /\bdance fast/i, /\bfight/i, /\bpush/i, /\bchase/i,
  /kood/i, /bhaag/i, /laat/i, /mukki/i, /maar/i,
];

const SYNONYMS = [
  ["wave", /\bwave|waving|haath hila|hath hila/i],
  ["raise_hand", /\braise[sd]? (a |the |his |her )?hand|hand (is )?up|arm raised|haath utha|hath utha/i],
  ["nod", /\bnod|head (moves? )?up and down|sar hila/i],
  ["walk", /\bwalk|walking|chal raha|chal rahi|aage chal/i],
  ["step", /\bstep|stepping|qadam/i],
  ["turn", /\bturn|turning|ghoom|mur raha/i],
  ["look", /\blook|looking|dekh raha|idhar udhar dekh/i],
  ["sit", /\bsit|sitting|baith/i],
  ["stand", /\bstand|standing|khara|khari/i],
  ["dance", /\bdanc(e|ing)|naach|nach raha|nach rahi/i],
  ["fall", /\bfall(s|ing|en)?\b|fell down|gir gaya|gir gayi|gir raha|gir rahi|zameen par gir/i],
  ["get_up", /get(s|ting)? up|uth gaya|uth gayi|khara ho gaya/i],
];

function blockedReason(text) {
  const t = String(text || "");
  for (const re of DANGEROUS) if (re.test(t)) {
    return "Dangerous action refused: the robot will not imitate jumping, running, kicking, hitting, throwing, climbing or fighting.";
  }
  return "";
}

/** Classify free text (vision answer or manual label) to a primitive. */
function classifyAction(text) {
  const t = String(text || "").trim();
  const blocked = blockedReason(t);
  if (blocked) return { action: "unknown", dangerous: true, reason: blocked };
  const exact = t.toLowerCase().replace(/[\s-]+/g, "_");
  if (ACTIONS[exact]) return { action: exact, dangerous: false, reason: "" };
  for (const [action, re] of SYNONYMS) if (re.test(t)) return { action, dangerous: false, reason: "" };
  return { action: "unknown", dangerous: false, reason: "Action not recognised — label it by hand." };
}

/** Parse a vision answer that starts with ACTION: <label>. */
function parseVisionAction(answer) {
  const text = String(answer || "").trim();
  const m = text.match(/ACTION:\s*([a-z_ -]+)/i);
  const description = text.replace(/ACTION:\s*[a-z_ -]+/i, "").trim().slice(0, 400);
  const c = classifyAction(m ? m[1] : text);
  return { action: c.action, dangerous: c.dangerous, reason: c.reason, description };
}

/** Build an imitation plan from timeline entries. Refuses dangerous. */
function buildPlan(entries) {
  const plan = [], refused = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    const raw = String(e.action || e.label || "");
    const c = classifyAction(raw + " " + String(e.description || ""));
    if (c.dangerous) { refused.push({ t: e.t || 0, label: raw, reason: c.reason }); continue; }
    if (c.action === "unknown") { refused.push({ t: e.t || 0, label: raw || "(no label)", reason: c.reason }); continue; }
    plan.push({
      t: Math.max(0, Number(e.t) || 0),
      action: c.action,
      label: ACTIONS[c.action].label,
      joints: ACTIONS[c.action].joints,
      speech: String(e.speech || "").slice(0, 300),
      source: String(e.source || "manual").slice(0, 40),
      verify: c.action==="fall" ? "simulator only: controlled fall to floor then get up; STOP works; never command a real robot to fall" : "camera/IMU: robot stayed upright, tilt under 15 degrees",
    });
  }
  return { plan, refused };
}

/** Text-only training rows from a saved robot lesson. No raw frames. */
function trainingRows(lesson) {
  const rows = [];
  for (const e of (lesson && lesson.timeline) || []) {
    const c = classifyAction(String(e.action || ""));
    rows.push({
      task: "robot_action",
      lesson_id: lesson.id, lesson_title: lesson.title || "",
      t: Math.max(0, Number(e.t) || 0),
      action: c.action, dangerous_refused: !!c.dangerous,
      description: String(e.description || "").slice(0, 400),
      speech: String(e.speech || "").slice(0, 300),
      source: String(e.source || "manual").slice(0, 40),
      outcome: String(e.outcome || "").slice(0, 120),
    });
  }
  return rows;
}

function validateExport(d) {
  const errors = [];
  if (!d || d.consent !== true) errors.push("consent required");
  if (!d || !String(d.licence || "").trim()) errors.push("licence required");
  if (!d || !d.id) errors.push("lesson id required");
  return { ok: errors.length === 0, errors, id: d && d.id, licence: d && String(d.licence || "").trim() };
}

/* Robot command layer (English + Roman Urdu). This is a small
   deterministic safety parser, NOT Kelik Mini: Mini 6.7 was not
   trained on robot intents yet, so the UI shows Mini's raw intent
   next to this layer's action and never claims Mini understood a
   robot command it did not. These examples are training data for
   a future Mini candidate. */
const COMMANDS = [
  ["stop", /\b(stop|ruk jao|rukjao|bas karo|band karo)\b/i],
  ["learn", /\b(learn|seekho|seekh lo|watch and learn|dekh kar seekho)\b/i],
  ["wave", /\b(wave|haath hilao|hath hilao|haath hila)\b/i],
  ["raise_hand", /\b(raise (your |a )?hand|haath uthao|hath uthao)\b/i],
  ["nod", /\b(nod|sar hilao|haan mein sar)\b/i],
  ["walk", /\b(walk|aage chalo|chalna shuru|chalo aage)\b/i],
  ["step", /\b(step|qadam uthao|ek qadam)\b/i],
  ["turn", /\b(turn|ghoom jao|mur jao)\b/i],
  ["look", /\b(look around|idhar udhar dekho|dekho idhar)\b/i],
  ["sit", /\b(sit|baith jao|baitho)\b/i],
  ["stand", /\b(stand|khare ho jao|khara ho)\b/i],
  ["dance", /\b(dance|naacho|nacho|dance karo)\b/i],
  ["fall", /\b(fall down|gir jao|gir kar dikhao)\b/i],
  ["get_up", /\b(get up|uth jao|utho)\b/i],
];
function parseRobotCommand(text) {
  const t = String(text || "").trim();
  const blocked = blockedReason(t);
  if (blocked) return { command: "refused", action: "unknown", reason: blocked };
  for (const [command, re] of COMMANDS) if (re.test(t))
    return { command, action: ACTIONS[command] ? command : "unknown", reason: "" };
  return { command: "unknown", action: "unknown",
    reason: "Command not understood. Try: wave, raise hand, nod, walk, stop." };
}

const VISION_DAILY_CAP_FREE = 20;
const VISION_DAILY_CAP_OWN = 200;

module.exports = { ACTIONS, classifyAction, blockedReason, parseVisionAction, parseRobotCommand,
  buildPlan, trainingRows, validateExport, VISION_DAILY_CAP_FREE, VISION_DAILY_CAP_OWN };
