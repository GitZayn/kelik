/**
 * Kelik Settings page (3.20.35): the graphical Settings screen
 * inside the desktop app / voice-app — Voice, Permissions,
 * Language, Theme, Model, Shortcut, Privacy, Backup, History,
 * Account. Before this, the desktop Settings menu opened the raw
 * JSON file in whatever editor owned .json (VS Code for many
 * people). Settings now open here, inside Kelik, and save through
 * the local server. Everything stays on the user's computer; a
 * pasted model API key is saved only in the local settings
 * file, shown back only as "saved ••••last4", and never put
 * in a settings backup.
 */
export function settingsHtml(version = "") {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Settings${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b1220;color:#eef2f7;padding:24px 16px 48px}
  body.light{background:#f4f7fb;color:#12233a}
  main{max-width:680px;margin:0 auto}
  h1{font-size:28px;margin:8px 0 4px} .sub{color:#9fb0c3;margin:0 0 20px}
  body.light .sub{color:#52657c}
  section{background:#16213a;border:1px solid #2b3d5f;border-radius:16px;padding:18px;margin:0 0 16px}
  body.light section{background:#fff;border-color:#d4dee9}
  h2{margin:0 0 12px;font-size:19px}
  label{display:block;margin:12px 0 6px;font-weight:600;font-size:14px}
  .hint{color:#9fb0c3;font-size:13px;margin:6px 0 0} body.light .hint{color:#52657c}
  input,select{width:100%;padding:12px;border-radius:10px;border:1px solid #2b3d5f;background:#111c31;color:#eef2f7;font-size:15px}
  body.light input,body.light select{background:#f4f7fb;color:#12233a;border-color:#c3d0df}
  input[type=checkbox]{width:auto;margin-right:8px}
  .check{display:flex;align-items:center;gap:4px;font-weight:500}
  .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
  button{padding:12px 18px;border-radius:12px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:#04aa6d;color:#fff}
  button.alt{background:#24365a;color:#fff} body.light button.alt{background:#dbe7f3;color:#12233a}
  button.deny{background:#5a2430;color:#fff}
  a.back{color:#7ee2b8;font-weight:600;text-decoration:none}
  #saved{min-height:22px;color:#7ee2b8;font-weight:600;margin:14px 0}
  #historyList{margin:0;padding-left:18px;color:#c8d4e4} body.light #historyList{color:#33465e}
</style>
</head>
<body>
<main>
<a class="back" href="/">← Back to Kelik Voice</a>
<h1>Kelik Settings</h1>
<p class="sub">Everything here is stored only on this computer. Nothing is sent to Kelik or anyone else.</p>
<div id="saved" role="status"></div>

<section><h2>Voice</h2>
  <label for="voiceLanguage">Listening language</label>
  <select id="voiceLanguage">
    <option value="en-US">English (US)</option>
    <option value="en-GB">English (UK)</option>
    <option value="ur-PK">Urdu (Pakistan)</option>
  </select>
  <label for="voiceRate">Speaking speed</label>
  <input id="voiceRate" type="range" min="0.5" max="2" step="0.1">
  <label for="voicePitch">Voice pitch</label>
  <input id="voicePitch" type="range" min="0.5" max="2" step="0.1">
  <label for="voiceName">Kelik voice</label>
  <select id="voiceName"><option value="">Best natural voice on this PC (recommended)</option></select>
  <p class="hint">Kelik picks the most natural installed Windows voice first (Natural/neural voices before the old robotic ones). Pick one yourself if you like, then press Preview voice to hear it before saving.</p>
  <label for="voiceEngine">Voice engine</label>
  <select id="voiceEngine">
    <option value="auto">Automatic — Azure neural if keyed, else Windows voice</option>
    <option value="windows">Windows voice only (free, offline)</option>
    <option value="azure">Azure neural voice (your own Azure Speech key)</option>
  </select>
  <label for="azureRegion">Azure region (only for Azure voice)</label>
  <input id="azureRegion" placeholder="e.g. uksouth" autocomplete="off">
  <label for="azureVoice">Azure voice (blank = best for your language)</label>
  <input id="azureVoice" placeholder="e.g. en-GB-SoniaNeural or ur-PK-UzmaNeural" autocomplete="off">
  <label for="azureKey">Azure Speech key (secure entry — typed by you)</label>
  <input id="azureKey" type="password" autocomplete="off" placeholder="Type or paste your Azure Speech key here">
  <p class="hint" id="azureKeyHint">Optional. Azure neural voices sound the most human. Your key is saved only on this computer, shown back only masked (••••last4), never sent to Kelik and never in a backup. Leave blank to keep the saved key.</p>
  <label class="check"><input id="azureKeyRemove" type="checkbox"> Remove the saved Azure key</label>
  <label class="check"><input id="speakReplies" type="checkbox"> Kelik answers out loud</label>
  <div class="row"><button type="button" id="testVoiceBtn" class="alt">Preview voice</button></div>
  <p class="hint" id="voiceTestResult" role="status">Preview voice makes Kelik speak one sentence with the voice, speed and pitch chosen above. If you hear nothing, check Windows sound output and volume.</p>
  <label class="check"><input id="microphone" type="checkbox"> Microphone on</label>
  <p class="hint">Listening starts only when you tap the call button. No wake word is needed — just speak.</p>
  <p class="hint">On Windows, Kelik hears with Whisper offline on this PC (first run downloads about 69 MB once). If Kelik cannot hear you, use Test my microphone on the voice page and check Windows Settings → Privacy and security → Microphone → allow desktop apps.</p>
</section>

<section><h2>Permissions</h2>
  <label for="defaultDuration">Permission length</label>
  <select id="defaultDuration" disabled>
    <option value="once">Allow once only — Kelik asks again next time</option>
  </select>
  <label class="check"><input id="askEveryTime" type="checkbox"> Ask before every PC action (recommended)</label>
  <p class="hint">Everyday actions (play a song, open apps/websites, search, create a website) run straight away with no permission card. Kelik only asks first for risky actions: delete, run a command, install, publish, screen, mouse/keyboard, logins and payments.</p>
</section>

<section><h2>Language</h2>
  <label for="language">Kelik language</label>
  <select id="language"><option value="en">English</option><option value="ur">Urdu</option></select>
</section>

<section><h2>Theme</h2>
  <label for="theme">How Kelik looks</label>
  <select id="theme"><option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option></select>
</section>

<section><h2>Model</h2>
  <label for="modelProvider">Provider</label>
  <select id="modelProvider">
    <option value="">Kelik Mini (free, offline, built in)</option>
    <option value="openai">OpenAI</option>
    <option value="anthropic">Anthropic (Claude)</option>
    <option value="google">Google (Gemini — free API key available)</option>
    <option value="groq">Groq (free API key available)</option>
    <option value="openrouter">OpenRouter</option>
    <option value="ollama">Ollama (local model, no key)</option>
    <option value="azure">Azure</option>
    <option value="other">Other</option>
  </select>
  <label for="modelName">Model name</label>
  <input id="modelName" placeholder="Leave blank for the provider default (a vision model)">
  <label for="apiKey">Secure entry card — your API key</label>
  <input id="apiKey" type="password" autocomplete="off" placeholder="Type or paste your API key here">
  <label class="check"><input id="apiKeyShow" type="checkbox"> Show what I am typing (only while typing — a saved key is never shown back)</label>
  <p class="hint">You type the key yourself, here. It is saved only on this computer, encrypted by your operating system when available (Windows DPAPI / macOS Keychain), shown back only masked (••••last4), never sent to Kelik servers, never in a backup or log. Kelik uses it only to call the provider you chose above. Press Test API below to check it works.</p>
  <p class="hint" id="apiKeyHint">Saved only on this computer, in Kelik's local settings file. It is never sent to Kelik, never shown back, and never included in a settings backup. Leave blank to keep the saved key.</p>
  <label class="check"><input id="apiKeyRemove" type="checkbox"> Remove the saved API key</label>
  <label for="apiKeyReference">API key reference name (optional)</label>
  <input id="apiKeyReference" placeholder="e.g. OPENAI_API_KEY">
  <label for="modelBaseUrl">Base URL (only for Other / custom endpoints)</label>
  <input id="modelBaseUrl" placeholder="e.g. https://api.example.com/v1">
  <div class="row"><button type="button" id="testApiBtn">Test API</button></div>
  <p class="hint" id="apiTestResult" role="status">Test API saves these settings, then makes one tiny real call to the provider above and shows the plain result here — working, wrong key, no key, quota or network — with the time it took. Your key is only ever shown masked (last 4).</p>
  <p class="hint">This model is Kelik's real brain: it sees a screenshot of your screen, thinks, and uses the mouse and keyboard step by step until the job is done. Gemini and Groq offer free API keys. Your key and screenshots go only to the provider you choose here, never to Kelik. Kelik Mini alone is only shortcuts — it cannot do this.</p>
</section>

<section><h2>Browser</h2>
  <label for="browserChoice">Open websites, searches and songs in</label>
  <select id="browserChoice">
    <option value="kelik">Kelik Browser (inside Kelik)</option>
    <option value="chrome">Google Chrome</option>
    <option value="edge">Microsoft Edge</option>
    <option value="system">System default browser</option>
  </select>
  <p class="hint">Kelik Browser is Kelik's own browser window: address bar, back, forward, reload. One window for now — tabs are next. Kelik never stores passwords; login is always yours.</p>
</section>


<section><h2>Chrome extension</h2>
  <p class="hint">Kelik can work inside your own Chrome — where you are already logged in — with a visible green cursor you can watch and a Stop button in the extension. Local only: the extension talks only to Kelik on this computer. Kelik never types passwords or codes.</p>
  <p class="hint" id="extensionStatus" role="status">Checking extension…</p>
  <div class="row">
    <button type="button" id="extensionPairBtn">Make pairing code</button>
    <button type="button" id="extensionTestBtn">Test cursor in Chrome</button>
    <button type="button" id="extensionDisconnectBtn">Disconnect Chrome</button>
  </div>
  <p class="hint" id="extensionPairCode" role="status"></p>
  <p class="hint">First time: in Chrome open chrome://extensions, turn on Developer mode, press Load unpacked and choose the Kelik extension folder. Then press Make pairing code here and type the 6 digits into the Kelik extension popup in Chrome. The code lasts 5 minutes and works once.</p>
</section>

<section><h2>Connectors</h2>
  <p class="hint">Connect your apps so Kelik can work inside them with your permission. Kelik never sees or types your password — you approve access on the provider's own sign-in page. Tokens stay only on this computer and are never in a backup. If one-tap connect is not switched on for an app yet, Kelik says so and you can open it in Kelik Browser instead.</p>
  <div id="connectorList"><p class="hint">Loading connectors…</p></div>
  <p class="hint" id="connectorResult" role="status"></p>
</section>

<section><h2>Learning</h2>
  <label class="check"><input id="learningEnabled" type="checkbox"> Kelik learns my words on this computer</label>
  <p class="hint">When you correct Kelik ("no, I meant…"), Kelik saves that correction on this PC and uses it next time.</p>
  <label class="check"><input id="shareSignals" type="checkbox"> Share learning signals and error reports to improve Kelik for everyone (off by default)</label>
  <p class="hint">Only if you turn this on and are logged in: small correction/outcome signals (the command words and what they meant) go to the central Zee Developers Cloudflare dataset, where Kelik Mini is retrained and the better model is published online. Error reports contain only the redacted technical error (no chat, prompts or images). Private chat, conversation, replies, screen notes, passwords and personal details are never sent. Turn it off any time to stop sharing and delete your shared signals.</p>
  <ul id="learnedList"></ul>
  <p class="hint" id="learnCount"></p>
  <ul id="commandList"></ul>
</section>

<section><h2>Learn from my screen</h2>
  <label class="check"><input id="screenLearningEnabled" type="checkbox"> Learn from my screen (off by default)</label>
  <p class="hint">Only when you turn this on: Kelik notes what you say/type and takes a periodic screenshot, stored ONLY on this computer, so it can learn how you work and repeat it when you say "do what I did yesterday". A clear indicator shows while it is watching; pause or stop any time. Password, login, bank and payment pages are never noted or screenshot. Nothing is sent to Kelik servers.</p>
  <ul id="screenNotesList"></ul>
  <div class="row"><button type="button" class="deny" id="deleteScreenNotes">Delete all screen notes</button></div>
</section>

<section><h2>Long-term memory</h2>
  <label class="check"><input id="longMemoryConsent" type="checkbox"> Remember my preferences and projects on this computer (off by default)</label>
  <p class="hint">Only when you turn this on and approve each item: Kelik remembers preferences/projects on this PC only, never sent anywhere. View, edit or delete them here any time. Episodic memories (what happened) expire after the retention below; preferences, projects and facts do not expire.</p>
  <label for="longMemoryRetentionDays">Episodic memory retention (days, 0 = keep forever)</label>
  <input id="longMemoryRetentionDays" type="number" min="0" max="3650" step="1" value="90">
  <ul id="longMemoryList"></ul>
  <div class="row"><button type="button" class="deny" id="deleteLongMemory">Delete all memories</button></div>
</section>

<section><h2>Shortcut</h2>
  <label for="shortcut">Global shortcut to open Kelik</label>
  <input id="shortcut" placeholder="CmdOrCtrl+Shift+K">
</section>

<section><h2>Privacy</h2>
  <label class="check"><input id="telemetry" type="checkbox"> Send anonymous usage data (off by default)</label>
  <label class="check"><input id="screenCapture" type="checkbox"> Allow screen capture when Kelik asks</label>
  <label class="check"><input id="saveHistory" type="checkbox"> Save voice history on this computer</label>
  <p class="hint">Your keys stay on this computer. Your Kelik account login is separate from your website Studio logins.</p>
</section>

<section><h2>Backup</h2>
  <div class="row">
    <button type="button" class="alt" id="exportBtn">Download settings backup</button>
    <button type="button" class="alt" id="importBtn">Restore from backup</button>
    <input type="file" id="importFile" accept="application/json" hidden>
  </div>
</section>

<section><h2>History</h2>
  <ul id="historyList"></ul>
  <div class="row"><button type="button" class="deny" id="clearHistory">Clear history</button></div>
</section>

<section><h2>Account</h2>
  <label for="accountName">Your name</label>
  <input id="accountName" autocomplete="name">
  <label for="accountEmail">Email</label>
  <input id="accountEmail" type="email" autocomplete="email">
</section>

<button id="saveBtn" type="button">Save settings</button>
<section><h2>About</h2><p class="hint">Kelik by Zee Developers. Source-available licence: you may use Kelik to build your own projects and must keep the credit; copying, redistributing or cloning Kelik as your own product is not allowed. Websites you create with Kelik are yours.</p></section>
</main>
<script>
var S=null;
function el(id){return document.getElementById(id)}
function applyTheme(){document.body.classList.toggle("light",el("theme").value==="light")}
function fill(s){S=s;
  el("voiceLanguage").value=s.voice.language;el("voiceRate").value=s.voice.rate;el("voicePitch").value=s.voice.pitch;
  el("voiceEngine").value=s.voice.engine||"auto";el("azureRegion").value=s.voice.azureRegion||"";el("azureVoice").value=s.voice.azureVoice||"";
  el("azureKey").value="";el("azureKeyRemove").checked=false;
  el("azureKeyHint").textContent=s.voice.azureKeySaved?("Azure key saved on this computer ("+(s.voice.azureKeyHint||"••••")+"). Paste a new key to replace it, or tick remove. It is never sent to Kelik and never in a backup."):"Optional. Azure neural voices sound the most human. Your key is saved only on this computer, shown back only masked (••••last4), never sent to Kelik and never in a backup.";
  loadVoices(s.voice.voiceName||"");
  el("speakReplies").checked=s.voice.speakReplies;el("microphone").checked=s.voice.microphone;
  el("defaultDuration").value=s.permissions.defaultDuration;el("askEveryTime").checked=s.permissions.askEveryTime;
  el("language").value=s.language;el("theme").value=s.theme;
  el("modelProvider").value=s.model.provider||"";el("modelName").value=s.model.name||"";el("modelBaseUrl").value=s.model.baseUrl||"";
  el("apiKeyReference").value=s.model.apiKeyReference||"";el("apiKey").value="";el("apiKeyRemove").checked=false;el("apiKeyHint").textContent=s.model.apiKeySaved?("API key saved on this computer ("+(s.model.apiKeyHint||"••••")+"). Paste a new key to replace it, or tick remove. It is never sent to Kelik and never in a backup."):"No API key saved yet. It will be saved only on this computer, never sent to Kelik, and never included in a settings backup.";
  el("shortcut").value=s.shortcut;el("browserChoice").value=s.browser||"kelik";
  el("screenLearningEnabled").checked=!!(s.screenLearning&&s.screenLearning.enabled);
  var sl=el("screenNotesList");sl.innerHTML="";
  var notes=(s.screenLearning&&s.screenLearning.notes)||[];
  if(!notes.length){var li2=document.createElement("li");li2.textContent="No screen notes. Turn it on above only if you want Kelik to learn from your screen.";sl.appendChild(li2)}
  notes.slice(0,20).forEach(function(n){var li=document.createElement("li");li.textContent=new Date(n.at).toLocaleString()+" — "+n.text+(n.windowTitle?" ("+n.windowTitle+")":"");sl.appendChild(li)});
  el("longMemoryConsent").checked=!!(s.longMemory&&s.longMemory.consent);
  el("longMemoryRetentionDays").value=(s.longMemory&&typeof s.longMemory.retentionDays==="number")?s.longMemory.retentionDays:90;
  var lm=el("longMemoryList");lm.innerHTML="";
  var mems=(s.longMemory&&s.longMemory.items)||[];
  if(!mems.length){var li3=document.createElement("li");li3.textContent="Nothing remembered yet.";lm.appendChild(li3)}
  mems.forEach(function(m){var li=document.createElement("li");li.textContent="("+m.kind+") "+m.text+" ";
    var eb=document.createElement("button");eb.type="button";eb.textContent="Edit";
    eb.addEventListener("click",function(){
      li.innerHTML="";
      var input=document.createElement("input");input.type="text";input.value=m.text;input.maxLength=500;input.setAttribute("aria-label","Edit memory");
      var sb=document.createElement("button");sb.type="button";sb.textContent="Save memory";
      sb.addEventListener("click",function(){var text=input.value.trim();if(!text){el("saved").textContent="A memory cannot be empty — delete it instead.";return}
        if(S&&S.longMemory)S.longMemory.items=S.longMemory.items.map(function(x){return x.id===m.id?{id:x.id,kind:x.kind,text:text,at:Date.now()}:x});
        save("Memory updated.")});
      var cb=document.createElement("button");cb.type="button";cb.textContent="Cancel";
      cb.addEventListener("click",function(){fill(S)});
      li.appendChild(input);li.appendChild(sb);li.appendChild(cb);input.focus()});
    li.appendChild(eb);
    var b=document.createElement("button");b.type="button";b.textContent="Delete";b.addEventListener("click",function(){if(S&&S.longMemory)S.longMemory.items=S.longMemory.items.filter(function(x){return x.id!==m.id});save("Memory deleted.")});li.appendChild(b);lm.appendChild(li)});
  el("learningEnabled").checked=!s.learning||s.learning.enabled!==false;el("shareSignals").checked=!!(s.learning&&s.learning.shareSignals);
  var hist=(s.learning&&s.learning.history)||[];
  el("learnCount").textContent="Learning: "+(!s.learning||s.learning.enabled!==false?"on":"off")+" · "+(((s.learning&&s.learning.corrections)||[]).length+hist.length)+" things learned on this PC.";
  var cl=el("commandList");cl.innerHTML="";
  hist.slice(0,20).forEach(function(h){var li=document.createElement("li");li.textContent=h.heard+" → "+h.understood+" → "+(h.ok?"done":"not done");cl.appendChild(li)});
  var ll=el("learnedList");ll.innerHTML="";
  var corrections=(s.learning&&s.learning.corrections)||[];
  if(!corrections.length){var li=document.createElement("li");li.textContent="Nothing learned yet. Correct Kelik once and it will remember here.";ll.appendChild(li)}
  corrections.forEach(function(c){var li=document.createElement("li");
    li.textContent='Heard "'+c.heard+'" → you meant "'+c.meant+'" ';
    var b=document.createElement("button");b.type="button";b.className="deny";b.textContent="Delete";
    b.addEventListener("click",function(){if(S&&S.learning)S.learning.corrections=S.learning.corrections.filter(function(x){return x.heard!==c.heard});save("Learned correction deleted.")});
    li.appendChild(b);ll.appendChild(li)});
  el("telemetry").checked=s.privacy.telemetry;el("screenCapture").checked=s.privacy.screenCapture;el("saveHistory").checked=s.privacy.saveHistory;
  el("accountName").value=s.account.name||"";el("accountEmail").value=s.account.email||"";
  var list=el("historyList");list.innerHTML="";
  if(!s.history||!s.history.length){var li=document.createElement("li");li.textContent="No history yet.";list.appendChild(li)}
  (s.history||[]).slice(-20).reverse().forEach(function(h){var li=document.createElement("li");li.textContent=h.request;list.appendChild(li)});
  applyTheme();
}
function collect(){return{version:1,
  voice:{language:el("voiceLanguage").value,rate:Number(el("voiceRate").value),pitch:Number(el("voicePitch").value),speakReplies:el("speakReplies").checked,microphone:el("microphone").checked,continuous:false,voiceName:el("voiceName").value,engine:el("voiceEngine").value,azureRegion:el("azureRegion").value.trim(),azureVoice:el("azureVoice").value.trim(),azureKey:el("azureKeyRemove").checked?"__REMOVE__":(el("azureKey").value.trim()||undefined)},
  permissions:{defaultDuration:el("defaultDuration").value,askEveryTime:el("askEveryTime").checked,deniedScopes:(S&&S.permissions.deniedScopes)||[]},
  language:el("language").value,theme:el("theme").value,
  model:{provider:el("modelProvider").value,name:el("modelName").value,baseUrl:el("modelBaseUrl").value.trim()||undefined,apiKeyReference:el("apiKeyReference").value||undefined,apiKey:el("apiKeyRemove").checked?"__REMOVE__":(el("apiKey").value.trim()||undefined)},
  shortcut:el("shortcut").value,browser:el("browserChoice").value,
  learning:{enabled:el("learningEnabled").checked,shareSignals:el("shareSignals").checked,corrections:(S&&S.learning&&S.learning.corrections)||[],history:(S&&S.learning&&S.learning.history)||[]},
  screenLearning:{enabled:el("screenLearningEnabled").checked,notes:(S&&S.screenLearning&&S.screenLearning.notes)||[]},
  privacy:{telemetry:el("telemetry").checked,screenCapture:el("screenCapture").checked,saveHistory:el("saveHistory").checked,localOnly:true},
  account:{name:el("accountName").value,email:el("accountEmail").value},
  connectors:(S&&S.connectors)||{},
  longMemory:{consent:el("longMemoryConsent").checked,retentionDays:el("longMemoryRetentionDays").value===""?90:Math.max(0,Math.min(3650,Math.floor(Number(el("longMemoryRetentionDays").value)||0))),items:(S&&S.longMemory&&S.longMemory.items)||[]},
  history:(S&&S.history)||[]};}
function save(msg){fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(collect())})
  .then(function(r){return r.json()}).then(function(s){fill(s);el("saved").textContent=msg||"Settings saved on this computer."})
  .catch(function(){el("saved").textContent="Could not save. Is Kelik running on this computer?"})}
el("saveBtn").addEventListener("click",function(){save()});
el("testApiBtn").addEventListener("click",function(){
  var out=el("apiTestResult");out.textContent="Testing API… saving settings, then one tiny call to the provider.";
  fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(collect())})
  .then(function(r){return r.json()}).then(function(s){fill(s);return fetch("/api/settings/test-api",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})})
  .then(function(r){return r.json()}).then(function(t){
    var head=(t.ok?"✓ ":"✗ ")+t.message;
    var meta="Provider: "+t.provider+" · Model: "+(t.model||"(default)")+" · Key: "+(t.keySaved?("saved "+(t.keyHint||"••••")):"not saved")+" · Time: "+(t.ms/1000).toFixed(1)+"s";
    out.textContent=head+"  ["+meta+"]"+(t.reply?"  Model replied: "+t.reply:"");
  }).catch(function(){out.textContent="✗ Could not run the API test. Is Kelik running on this computer?"});});
el("theme").addEventListener("change",applyTheme);
el("apiKeyShow").addEventListener("change",function(){el("apiKey").type=el("apiKeyShow").checked?"text":"password"});
el("deleteLongMemory").addEventListener("click",function(){if(S&&S.longMemory)S.longMemory.items=[];save("All memories deleted from this computer.")});
el("deleteScreenNotes").addEventListener("click",function(){if(S&&S.screenLearning)S.screenLearning.notes=[];save("All screen notes deleted from this computer.")});
el("clearHistory").addEventListener("click",function(){if(S)S.history=[];save("History cleared.")});
el("exportBtn").addEventListener("click",function(){
  var backup=collect();delete backup.model.apiKey;Object.values(backup.connectors||{}).forEach(function(c){delete c.accessToken;delete c.refreshToken});var blob=new Blob([JSON.stringify({kelikSettingsBackup:1,settings:backup},null,2)],{type:"application/json"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="kelik-settings-backup.json";a.click();});
el("importBtn").addEventListener("click",function(){el("importFile").click()});
el("importFile").addEventListener("change",function(){
  var f=el("importFile").files[0];if(!f)return;
  f.text().then(function(t){var parsed=JSON.parse(t);fill(parsed.settings||parsed);save("Settings restored from backup.")})
  .catch(function(){el("saved").textContent="That backup file could not be read."});});

function loadConnectors(){
  fetch("/api/connectors").then(function(r){return r.json()}).then(function(d){
    var list=el("connectorList");list.innerHTML="";
    ((d&&d.connectors)||[]).forEach(function(c){
      var card=document.createElement("div");card.style.cssText="border:1px solid #2b3d5f;border-radius:12px;padding:14px;margin:10px 0";
      var title=document.createElement("strong");title.textContent=c.name;card.appendChild(title);
      var status=document.createElement("span");status.style.cssText="float:right;font-size:13px;color:"+((c.connected||c.browserConnected)?"#7ee2b8":"#9fb0c3");
      status.textContent=c.statusLabel||(c.connected?"Connected":"Not connected");
      card.appendChild(status);
      var can=document.createElement("p");can.className="hint";can.textContent=c.canDo;card.appendChild(can);
      var row=document.createElement("div");row.className="row";
      if(c.connected||c.browserConnected){
        var dis=document.createElement("button");dis.type="button";dis.className="deny";dis.textContent="Disconnect "+c.name;
        dis.addEventListener("click",function(){fetch("/api/connectors/"+c.id+"/disconnect",{method:"POST"}).then(function(){el("connectorResult").textContent=c.name+" disconnected from Kelik on this PC.";loadConnectors()})});
        row.appendChild(dis);
      }else{
        var con=document.createElement("button");con.type="button";con.textContent=c.connectLabel||("Connect "+c.name);
        con.addEventListener("click",function(){
          fetch("/api/connectors/"+c.id+"/connect",{method:"POST"}).then(function(r){return r.json()}).then(function(t){
            if(t.ok&&t.authUrl){el("connectorResult").textContent="I opened the "+c.name+" sign-in for you — approve access there, then come back here.";if(!t.opened)window.open(t.authUrl,"_blank")}
            else if(t.ok&&t.openUrl){el("connectorResult").textContent=t.reason||("Opening "+c.name+" in the browser — log in there yourself, then ask Kelik to help there.");if(!t.opened)window.open(t.openUrl,"_blank");loadConnectors()}
            else{el("connectorResult").textContent=t.reason||"Connect is not available yet."}
          }).catch(function(){el("connectorResult").textContent="Could not start connect. Is Kelik running on this computer?"});
        });
        row.appendChild(con);
      }
      var open=document.createElement("button");open.type="button";open.className="alt";open.textContent="Open in browser";
      open.addEventListener("click",function(){window.open(c.fallbackUrl,"_blank")});
      row.appendChild(open);
      card.appendChild(row);list.appendChild(card);
    });
    if(!((d&&d.connectors)||[]).length)list.innerHTML='<p class="hint">Connectors are not available in this Kelik build.</p>';
  }).catch(function(){el("connectorList").innerHTML='<p class="hint">Could not load connectors. Is Kelik running on this computer?</p>'});
}
loadConnectors();
function loadExtension(){
  fetch("/api/extension/status").then(function(r){return r.json()}).then(function(d){
    el("extensionStatus").textContent=!d||d.available===false?"Chrome extension bridge is not available in this Kelik build."
      :d.connected?(d.paused?"Chrome extension connected, but paused — press Resume in the extension popup in Chrome.":"Chrome extension connected. Browser commands will run in your Chrome with a visible cursor.")
      :d.paired?"Chrome extension paired, but Chrome is not connected right now. Open Chrome, then ask Kelik again — until then Kelik Browser is used."
      :"Chrome extension not paired yet. Make a pairing code below.";
  }).catch(function(){el("extensionStatus").textContent="Could not check the Chrome extension. Is Kelik running on this computer?"});
}
el("extensionPairBtn").addEventListener("click",function(){
  fetch("/api/extension/pair-code",{method:"POST"}).then(function(r){return r.json()}).then(function(d){
    el("extensionPairCode").textContent=d&&d.code?("Pairing code: "+d.code+" — type it into the Kelik extension popup in Chrome within 5 minutes. It works once."):"Could not make a pairing code.";
    loadExtension();
  }).catch(function(){el("extensionPairCode").textContent="Could not make a pairing code. Is Kelik running?"});
});
el("extensionTestBtn").addEventListener("click",function(){
  el("extensionPairCode").textContent="Moving the cursor in your Chrome…";
  fetch("/api/extension/test",{method:"POST"}).then(function(r){return r.json()}).then(function(d){
    el("extensionPairCode").textContent=(d&&d.message)||"Chrome extension did not answer.";
    loadExtension();
  }).catch(function(){el("extensionPairCode").textContent="Chrome extension did not answer. Is Chrome open and paired?"});
});
el("extensionDisconnectBtn").addEventListener("click",function(){
  fetch("/api/extension/disconnect",{method:"POST"}).then(function(){el("extensionPairCode").textContent="Chrome disconnected. Pair again any time with a new code.";loadExtension()})
    .catch(function(){el("extensionPairCode").textContent="Could not disconnect."});
});
loadExtension();
fetch("/api/settings").then(function(r){return r.json()}).then(fill)
  .catch(function(){el("saved").textContent="Could not load settings. Is Kelik running on this computer?"});
function loadVoices(selected){
  fetch("/api/voices").then(function(r){return r.json()}).then(function(d){
    var sel=el("voiceName");var keep=sel.value;
    sel.innerHTML='<option value="">Best natural voice on this PC (recommended)</option>';
    ((d&&d.voices)||[]).forEach(function(v){var o=document.createElement("option");o.value=v.name;o.textContent=v.name+(v.culture?" ("+v.culture+")":"");sel.appendChild(o)});
    sel.value=selected||keep||"";
    if(!((d&&d.voices)||[]).length)el("voiceTestResult").textContent="No Windows voices listed here yet — Kelik will use the best voice it finds when it speaks.";
  }).catch(function(){});
}
el("testVoiceBtn").addEventListener("click",function(){
  el("voiceTestResult").textContent="Previewing voice…";
  var v=collect().voice;
  fetch("/api/speak",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:"Hello, I am Kelik. This is how I will sound when I talk with you.",preview:v})})
    .then(function(r){return r.json()}).then(function(d){
      el("voiceTestResult").textContent=d&&d.ok?("That was "+(d.voice||"the chosen voice")+". Happy with it? Press Save settings below."):"Voice preview failed: "+((d&&d.error)||"Windows voice could not speak.");
    }).catch(function(){el("voiceTestResult").textContent="Voice preview failed: Kelik local app is not connected."});
});
</script>
</body>
</html>`;
}
//# sourceMappingURL=settings-page.js.map