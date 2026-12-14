/**
 * Kelik AI voice interface (3.20.28).
 *
 * A real interface, not a terminal: `kelik voice-app` opens a page
 * with one big microphone button. The browser listens in English
 * (Web Speech API, en-US), Kelik understands full spoken sentences
 * (not fixed commands), answers out loud (speech synthesis, en-US),
 * and — before it touches the PC — asks permission on screen and
 * by voice. Deny by default, exactly like the PC permission layer
 * it sits on (permissions.ts): nothing runs without a grant.
 *
 * This module is the deterministic brain: intent parsing, the
 * session state machine and the interface page itself. Speech
 * recognition/synthesis live in the page (browser APIs); executing
 * an approved PC action is the host/agent's job — the interface
 * returns an approved action plan and never fakes having run it.
 */

import {
  SCOPE_LABEL,
  SCOPE_RISK,
  activeGrants,
  consumeGrant,
  createPolicy,
  denyPermission,
  grantPermission,
  permissionPrompt,
  requestPermission,
  revokePermission,
  type GrantDuration,
  type PcScope,
  type PermissionDecision,
  type PermissionPolicy,
  type RiskLevel,
} from "./permissions.js";

export const VOICE_INTERFACE_LANG = "en-US";

export type VoiceIntentKind =
  | "greeting"
  | "help"
  | "stop"
  | "status"
  | "list-permissions"
  | "revoke-permissions"
  | "permission-answer"
  | "create-website"
  | "open-app"
  | "open-website"
  | "search-web"
  | "read-file"
  | "write-file"
  | "delete-file"
  | "run-command"
  | "install-software"
  | "publish"
  | "use-login"
  | "make-payment"
  | "play-song"
  | "network-devices"
  | "see-screen"
  | "mouse"
  | "keyboard"
  | "unknown";

export interface VoiceActionPlan {
  kind: VoiceIntentKind;
  /** What the user asked, cleaned up. */
  request: string;
  /** Plain-English summary Kelik speaks back. */
  summary: string;
  /** PC scope needed, absent for talk-only intents. */
  scope?: PcScope;
  risk?: RiskLevel;
  /** App, site, file or command the grant is limited to. */
  target?: string;
  /** Why Kelik needs the scope — shown on the permission card. */
  reason?: string;
}

export interface VoiceSession {
  policy: PermissionPolicy;
  /** Action waiting for the user's yes/no. */
  pending?: VoiceActionPlan;
  /** Approved actions, newest last. The host executes these. */
  approved: VoiceActionPlan[];
  log: { at: number; heard: string; reply: string }[];
}

export interface VoiceTurn {
  session: VoiceSession;
  /** What Kelik says out loud (and shows on screen). */
  reply: string;
  plan: VoiceActionPlan;
  decision?: PermissionDecision;
  /** True when the interface must show the permission card. */
  needsPermission: boolean;
  /** True when the action is approved and ready for the host to run. */
  readyToRun: boolean;
}

export function createVoiceSession(policy: PermissionPolicy = createPolicy()): VoiceSession {
  return { policy, approved: [], log: [] };
}

function clean(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(hey |hi |hello )?(kelik[, ]*)?/i, "")
    .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to |i would like you to |go ahead and )/i, "")
    .replace(/^please /i, "")
    .replace(/[.!?]+$/, "")
    .trim();
}

const TALK: [RegExp, VoiceIntentKind, string][] = [
  [/^(hi|hello|hey|good (morning|afternoon|evening))\b/i, "greeting", "Hello. I am Kelik. Tell me what you would like me to do."],
  [/^(stop|cancel|never mind|forget it|be quiet)\b/i, "stop", "Okay, stopped. Nothing is running."],
  [/\b(what can you do|help|how do i|what should i say)\b/i, "help", "Speak naturally. For example: open Chrome, create a website for my bakery, read the file notes.txt, or publish my website. Before I use your PC, I will always ask your permission first."],
  [/\b(what are you doing|status|are you (working|busy))\b/i, "status", "I am listening. I only use your PC after you give permission."],
  [/\b(what permissions|which permissions|show (my )?permissions|what have i allowed)\b/i, "list-permissions", ""],
  [/\b(revoke|remove|take back|cancel) (all )?(my )?permissions?\b/i, "revoke-permissions", "All permissions removed. I will ask again before using your PC."],
];

const PC_RULES: [RegExp, VoiceIntentKind, PcScope][] = [
  [/\b(play|put on|listen to)\b.*\b(song|music|youtube)\b/i, "play-song", "browser.use"],
  [/\b(devices?|who is|what is)\b.*\b(network|wifi|wi-fi|connected)\b/i, "network-devices", "network.access"],
  [/\b(delete|remove|erase|trash|wipe)\b.*\b(file|folder|document|photo|picture)\b/i, "delete-file", "files.delete"],
  [/\b(pay|payment|buy|purchase|checkout|transfer)\b/i, "make-payment", "payments.make"],
  [/\b(log ?in|sign ?in|password|my account)\b/i, "use-login", "credentials.use"],
  [/\b(install|set ?up)\b.*\b(app|software|program|tool|package)\b/i, "install-software", "install.software"],
  [/\b(run|execute)\b.*\b(command|terminal|script|powershell|cmd)\b/i, "run-command", "terminal.run"],
  [/\b(publish|deploy|go live|put .* online)\b/i, "publish", "publish.deploy"],
  [/\b(screenshot|look at (my|the) screen|see (my|the) screen|what is on (my|the) screen)\b/i, "see-screen", "pc.screen.view"],
  [/\b(click|drag|scroll|move the mouse)\b/i, "mouse", "pc.mouse"],
  [/\b(type|write .* in the|press)\b.*\b(key|keyboard|enter|tab)\b/i, "keyboard", "pc.keyboard"],
  [/\b(create|make|build|design)\b.*\b(website|web site|site|page|shop|store)\b/i, "create-website", "files.write"],
  [/\b(search|google|find online|look up)\b/i, "search-web", "browser.use"],
  [/\b(open|go to|visit|browse)\b.*\b(website|site|page|www\.|https?:|\.com|\.co\.uk|\.org|\.net)\b/i, "open-website", "browser.use"],
  [/\b(open|launch|start)\b/i, "open-app", "pc.apps.open"],
  [/\b(read|show|open|list)\b.*\b(file|folder|document|notes)\b/i, "read-file", "files.read"],
  [/\b(write|save|create|edit|change|rename|move|copy)\b.*\b(file|folder|document|note)\b/i, "write-file", "files.write"],
  [/\btype\b/i, "keyboard", "pc.keyboard"],
];

function targetOf(kind: VoiceIntentKind, text: string): string | undefined {
  const url = /\b((?:https?:\/\/)?[\w-]+\.(?:com|co\.uk|org|net|io|dev)(?:\/\S*)?)\b/i.exec(text);
  if (url && (kind === "open-website" || kind === "search-web")) return url[1];
  const file = /\b([\w][\w .-]*\.(?:txt|md|docx?|pdf|xlsx?|csv|kelik|html|css|js|json|png|jpe?g))\b/i.exec(text);
  if (file) return file[1].trim();
  const after = /\b(?:open|launch|start|install|publish|deploy|search(?: for)?|google|delete|remove|read|create|make|build)\s+(?:the\s+|a\s+|my\s+)?(.+)$/i.exec(text);
  if (after) return after[1].trim().slice(0, 80);
  return undefined;
}

/** Understand one full spoken English sentence. */
export function parseVoiceIntent(raw: string): VoiceActionPlan {
  const request = clean(raw);
  const text = request.toLowerCase();
  for (const [re, kind, reply] of TALK) {
    if (re.test(text)) return { kind, request, summary: reply };
  }
  if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|no|nope|deny|don'?t|do not|not now)\b/i.test(text)) {
    return { kind: "permission-answer", request, summary: "" };
  }
  for (const [re, kind, scope] of PC_RULES) {
    if (re.test(text)) {
      const target = targetOf(kind, request);
      return {
        kind,
        request,
        summary: `You asked me to ${request.charAt(0).toLowerCase()}${request.slice(1)}.`,
        scope,
        risk: SCOPE_RISK[scope],
        target,
        reason: `You asked by voice: "${request}". To do that I need to ${SCOPE_LABEL[scope].toLowerCase()}.`,
      };
    }
  }
  return {
    kind: "unknown",
    request,
    summary: `I heard: "${request}". I am not sure how to do that yet. Try asking me to open an app or website, create a website, work with a file, or say help.`,
  };
}

/** Read a spoken yes/no (and for how long) from an answer. */
export function parsePermissionAnswer(raw: string): { answer: "allow" | "deny"; duration: GrantDuration } | null {
  const text = clean(raw).toLowerCase();
  // Permission is once only: even "always allow" / "yes for this
  // session" grant this single action, and Kelik asks again next
  // time. No standing permission from voice.
  if (/\b(always|every time|from now on|session|this time only)\b/.test(text) && /\b(yes|allow|approve|okay|ok|sure)\b/.test(text)) {
    return { answer: "allow", duration: "once" };
  }
  if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it)\b/.test(text)) {
    return { answer: "allow", duration: "once" };
  }
  if (/^(no|nope|deny|don'?t|do not|not now|never|stop|cancel)\b/.test(text)) {
    return { answer: "deny", duration: "once" };
  }
  return null;
}

function cloneSession(session: VoiceSession): VoiceSession {
  return { policy: session.policy, pending: session.pending, approved: [...session.approved], log: [...session.log] };
}

function finish(session: VoiceSession, heard: string, reply: string, plan: VoiceActionPlan, extra: Partial<VoiceTurn> = {}): VoiceTurn {
  session.log.push({ at: Date.now(), heard, reply });
  return { session, reply, plan, needsPermission: false, readyToRun: false, ...extra };
}

/**
 * One spoken turn. PC actions never run silently: with no grant the
 * turn ends in a permission question (card on screen + spoken);
 * the user's next spoken yes/no (or a button) resolves it.
 */
export function handleVoiceUtterance(sessionIn: VoiceSession, raw: string, now: number = Date.now()): VoiceTurn {
  const session = cloneSession(sessionIn);
  const heard = raw.trim();

  if (session.pending) {
    const answer = parsePermissionAnswer(heard);
    if (answer) return answerVoicePermission(session, answer.answer, answer.duration, now, heard);
  }

  const plan = parseVoiceIntent(heard);

  if (plan.kind === "list-permissions") {
    const grants = activeGrants(session.policy, now);
    const reply = grants.length === 0
      ? "You have not allowed me to use your PC yet. I will ask before every PC action."
      : `You have allowed: ${grants.map((g) => `${SCOPE_LABEL[g.scope]} (${g.duration}${g.target ? `, only ${g.target}` : ""})`).join("; ")}. Say revoke all permissions to remove them.`;
    return finish(session, heard, reply, { ...plan, summary: reply });
  }
  if (plan.kind === "revoke-permissions") {
    for (const g of activeGrants(session.policy, now)) session.policy = revokePermission(session.policy, g.id, now);
    session.pending = undefined;
    return finish(session, heard, plan.summary, plan);
  }
  if (plan.kind === "stop") session.pending = undefined;
  if (!plan.scope) return finish(session, heard, plan.summary, plan);

  const { policy, decision } = requestPermission(
    session.policy,
    { scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" },
    now,
  );
  session.policy = policy;
  if (decision.decision === "allowed") {
    if (decision.grantId) session.policy = consumeGrant(session.policy, decision.grantId, now);
    session.approved.push(plan);
    return finish(session, heard, `Okay. ${plan.summary} You already allowed this, so I will do it now.`, plan, { decision, readyToRun: true });
  }
  if (decision.decision === "denied") {
    return finish(session, heard, `I cannot do that. ${decision.prompt}`, plan, { decision });
  }
  session.pending = plan;
  const reply = `${plan.summary} Before I use your PC, I need your permission. ${SCOPE_LABEL[plan.scope]}${plan.target ? `, only for ${plan.target}` : ""}. Say yes to allow this once only, or no. Kelik asks again next time.`;
  return finish(session, heard, reply, plan, { decision, needsPermission: true });
}

/** Resolve the pending permission question (voice or button). */
export function answerVoicePermission(
  sessionIn: VoiceSession,
  answer: "allow" | "deny",
  duration: GrantDuration = "once",
  now: number = Date.now(),
  heard = answer === "allow" ? "yes" : "no",
): VoiceTurn {
  const session = cloneSession(sessionIn);
  const plan = session.pending;
  if (!plan || !plan.scope) {
    const idle: VoiceActionPlan = { kind: "status", request: heard, summary: "There is nothing waiting for permission." };
    return finish(session, heard, idle.summary, idle);
  }
  session.pending = undefined;
  if (answer === "deny") {
    session.policy = denyPermission(session.policy, plan.scope, now);
    return finish(session, heard, `Okay, I will not do that. I have not touched your PC.`, plan);
  }
  // Once only, whatever duration was asked for.
  const granted = grantPermission(session.policy, plan.scope, { duration: "once", target: plan.target, taskId: "voice", now });
  // Spend the once grant immediately: the approved action runs
  // now, and the next action asks permission again.
  session.policy = consumeGrant(granted.policy, granted.grant.id, now);
  session.approved.push(plan);
  void duration;
  return finish(session, heard, `Thank you. Allowed this once only. ${plan.summary} I will do it now, and ask again next time.`, plan, { readyToRun: true });
}

/** The permission card text for the pending action, if any. */
export function pendingPermissionCard(session: VoiceSession): string | null {
  const plan = session.pending;
  if (!plan || !plan.scope) return null;
  return permissionPrompt({ scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" });
}

/**
 * The voice interface page: one microphone button, English speech
 * in and out, transcript, typed fallback, and a permission card
 * with Allow once / Deny only — permission is once only, Kelik asks again next time. It talks to the
 * local Kelik server (`POST /api/voice`); opened as a plain file it
 * still listens and speaks, and says plainly that PC actions need
 * the local Kelik app running.
 */
export function voiceInterfaceHtml(version = ""): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Voice${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b1220;color:#eef2f7;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:24px 16px}
  h1{font-size:28px;margin:8px 0 4px} .sub{color:#9fb0c3;margin:0 0 24px;text-align:center}
  #mic{width:150px;height:150px;border-radius:50%;border:0;background:#04aa6d;color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:16px;font-weight:600;box-shadow:0 10px 34px rgba(4,170,109,.35)}
  #mic svg{width:52px;height:52px} #mic.listening{background:#d92d20;box-shadow:0 10px 34px rgba(217,45,32,.4)}
  #status{margin:18px 0 6px;font-size:17px;min-height:24px;text-align:center}
  #heard{color:#9fb0c3;min-height:22px;text-align:center}
  #card{display:none;background:#16213a;border:1px solid #2b3d5f;border-radius:16px;padding:18px;max-width:560px;width:100%;margin:18px 0}
  #card h2{margin:0 0 8px;font-size:19px} #card p{white-space:pre-line;color:#c8d4e4;margin:0 0 14px}
  .row{display:flex;gap:10px;flex-wrap:wrap} button.act{flex:1;min-width:110px;padding:13px;border-radius:12px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:#04aa6d;color:#fff}
  button.act.alt{background:#24365a} button.act.deny{background:#5a2430}
  #log{width:100%;max-width:560px;margin-top:18px;display:flex;flex-direction:column;gap:10px}
  .turn{background:#111c31;border-radius:12px;padding:12px 14px} .turn b{color:#7ee2b8} .turn .k{color:#c8d4e4;margin-top:4px}
  form{width:100%;max-width:560px;display:flex;gap:10px;margin-top:18px}
  input{flex:1;padding:13px;border-radius:12px;border:1px solid #2b3d5f;background:#111c31;color:#eef2f7;font-size:16px}
  form button{padding:13px 20px;border-radius:12px;border:0;background:#04aa6d;color:#fff;font-weight:600;cursor:pointer}
  .hint{color:#7186a0;font-size:13px;margin-top:16px;text-align:center;max-width:560px}
  .topbar{width:100%;max-width:560px;display:flex;justify-content:flex-end}
  .topbar a{color:#7ee2b8;font-weight:600;text-decoration:none;padding:8px}
</style>
</head>
<body>
<div class="topbar"><a href="/settings">Settings</a></div>
<h1>Kelik Voice</h1>
<p class="sub">Tap the microphone and speak English. Kelik answers out loud.<br>Before Kelik uses your PC, it always asks your permission.</p>
<button id="mic" aria-label="Tap and speak">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
  <span id="micLabel">Tap and speak</span>
</button>
<div id="status">Ready.</div>
<div id="heard"></div>
<section id="card" aria-live="polite">
  <h2>Kelik needs your permission</h2>
  <p id="cardText"></p>
  <div class="row">
    <button class="act" data-answer="once">Allow once</button>
    <button class="act deny" data-answer="deny">Deny</button>
  </div>
</section>
<form id="typeForm"><input id="typeBox" placeholder="Or type here in English" autocomplete="off"><button type="submit">Send</button></form>
<div id="log"></div>
<p class="hint">Examples: "Open Chrome", "Create a website for my bakery", "Read the file notes.txt", "Publish my website", "What permissions have I allowed?"</p>
<script>
var statusEl=document.getElementById("status"),heardEl=document.getElementById("heard"),logEl=document.getElementById("log"),card=document.getElementById("card"),cardText=document.getElementById("cardText"),mic=document.getElementById("mic"),micLabel=document.getElementById("micLabel");
var voicePrefs={language:"${VOICE_INTERFACE_LANG}",rate:1,pitch:1,speakReplies:true};
fetch("/api/settings").then(function(r){return r.json()}).then(function(s){if(s&&s.voice)voicePrefs=s.voice}).catch(function(){});
function speak(text){if(voicePrefs.speakReplies===false)return;try{var u=new SpeechSynthesisUtterance(text);u.lang=voicePrefs.language||"${VOICE_INTERFACE_LANG}";u.rate=voicePrefs.rate||1;u.pitch=voicePrefs.pitch||1;var v=speechSynthesis.getVoices().filter(function(x){return x.lang&&x.lang.indexOf((voicePrefs.language||"en").slice(0,2))===0})[0];if(v)u.voice=v;speechSynthesis.cancel();speechSynthesis.speak(u)}catch(e){}}
function show(heard,reply){var d=document.createElement("div");d.className="turn";var b=document.createElement("b");b.textContent="You: "+heard;var k=document.createElement("div");k.className="k";k.textContent="Kelik: "+reply;d.appendChild(b);d.appendChild(k);logEl.prepend(d);statusEl.textContent=reply}
function send(payload,heard){
  statusEl.textContent="Thinking...";
  fetch("/api/voice",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)})
    .then(function(r){return r.json()})
    .then(function(data){
      show(heard,data.reply);speak(data.reply);
      if(data.needsPermission&&data.card){cardText.textContent=data.card;card.style.display="block"}else{card.style.display="none"}
    })
    .catch(function(){
      var msg="I heard you, but the local Kelik app is not connected, so I cannot use your PC from this page alone. Start Kelik Voice on your PC and open this page from there.";
      show(heard,msg);speak(msg);
    });
}
function ask(text){heardEl.textContent="You said: "+text;send({text:text},text)}
document.querySelectorAll("[data-answer]").forEach(function(btn){btn.addEventListener("click",function(){var a=btn.getAttribute("data-answer");card.style.display="none";send({answer:a},a==="deny"?"Deny":"Allow "+a)})});
document.getElementById("typeForm").addEventListener("submit",function(e){e.preventDefault();var box=document.getElementById("typeBox");if(box.value.trim()){ask(box.value.trim());box.value=""}});
var listening=false;
function setListening(on){listening=on;mic.classList.toggle("listening",on);micLabel.textContent=on?"Listening... tap to stop":"Tap and speak"}
var Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
var rec=null;
function browserListen(){
  if(!Recognition){statusEl.textContent="This browser cannot listen. Use the Kelik desktop app on Windows, Chrome or Edge, or type below.";return}
  if(!rec){
    rec=new Recognition();rec.lang=voicePrefs.language||"${VOICE_INTERFACE_LANG}";rec.interimResults=true;rec.continuous=false;
    rec.onresult=function(e){var text="";for(var i=0;i<e.results.length;i++)text+=e.results[i][0].transcript;heardEl.textContent="You said: "+text;if(e.results[e.results.length-1].isFinal&&text.trim())ask(text.trim())};
    rec.onend=function(){setListening(false)};
    rec.onerror=function(e){setListening(false);
      if(e.error==="not-allowed"||e.error==="service-not-allowed")statusEl.textContent="Microphone is blocked. Allow the microphone for Kelik, then tap again — or type below.";
      else if(e.error==="audio-capture")statusEl.textContent="No microphone was found. Plug one in or check Windows sound settings, then tap again.";
      else if(e.error==="no-speech")statusEl.textContent="I did not hear anything. Tap the microphone and speak close to it, in English.";
      else if(e.error==="network")statusEl.textContent="This browser has no speech service, so Kelik cannot hear here. Use the Kelik desktop app on Windows (it listens with Windows itself), or kelik voice-app in Chrome or Edge — or type below.";
      else statusEl.textContent="I could not hear that. Tap and try again, or type below."};
  }
  try{speechSynthesis.cancel();rec.lang=voicePrefs.language||"${VOICE_INTERFACE_LANG}";rec.start();setListening(true);statusEl.textContent="Listening. Speak English."}catch(e){setListening(false)}
}
mic.addEventListener("click",function(){
  if(listening){if(rec)try{rec.stop()}catch(e){} setListening(false);return}
  try{speechSynthesis.cancel()}catch(e){}
  setListening(true);statusEl.textContent="Listening. Speak English.";
  // Desktop app on Windows: listen with Windows' own recognizer
  // (Electron's browser speech has no service behind it).
  fetch("/api/listen",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})
    .then(function(r){return r.json().then(function(data){return{status:r.status,data:data}})})
    .then(function(out){
      setListening(false);
      if(out.data&&out.data.text){ask(out.data.text);return}
      if(out.status===501||(out.data&&out.data.unavailable)){browserListen();return}
      statusEl.textContent=(out.data&&out.data.error)||"I could not hear that. Tap and try again, or type below.";
    })
    .catch(function(){setListening(false);browserListen()});
});
</script>
</body>
</html>`;
}
