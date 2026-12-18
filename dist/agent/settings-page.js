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
import { kelikMascotSvg } from "./mascot.js";
export function settingsHtml(version = "") {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Settings${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#d8b98f #fff6ea} body{margin:0;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",sans-serif;background:#fff6ea;color:#17352b;padding:24px 16px 48px;color-scheme:light}
  ::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track{background:#fff6ea}::-webkit-scrollbar-thumb{background:#d8b98f;border-radius:999px;border:2px solid #fff6ea}::-webkit-scrollbar-thumb:hover{background:#c9a876}
  .versionBar{color:#8a7a63;font-size:12.5px;font-weight:700;letter-spacing:.04em;margin:2px 0 0}
  body.light{background:#f4f7fb;color:#12233a}
  main{max-width:680px;margin:0 auto}
  h1{font-size:28px;margin:8px 0 4px}
  .settings-head{display:flex;gap:18px;align-items:center;margin:6px 0 4px}
  .settings-mascot{width:168px;height:168px;flex:0 0 auto;display:block}
  .settings-mascot .rings,.settings-mascot .think-dots,.settings-mascot .mouth-bars{opacity:0}
  @media(max-width:480px){.settings-mascot{width:128px;height:128px}.settings-head{gap:12px}} .sub{color:#6f7d72;margin:0 0 20px}
  body.light .sub{color:#52657c}
  section{background:#fffdf8;border:1px solid #f0ddc2;border-radius:16px;padding:18px;margin:0 0 16px}
  body.light section{background:#fff;border-color:#d4dee9}
  h2{margin:0 0 12px;font-size:19px}
  label{display:block;margin:12px 0 6px;font-weight:600;font-size:14px}
  .hint{color:#6f7d72;font-size:13px;margin:6px 0 0} body.light .hint{color:#52657c}
  input,select{width:100%;padding:12px;border-radius:10px;border:1px solid #f0ddc2;background:#fff6ea;color:#17352b;font-size:15px}
  body.light input,body.light select{background:#f4f7fb;color:#12233a;border-color:#c3d0df}
  input[type=checkbox]{width:auto;margin-right:8px}
  .check{display:flex;align-items:center;gap:4px;font-weight:500}
  .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
  button{padding:12px 18px;border-radius:12px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:#ff7a59;color:#fff}
  button.alt{background:#ffedd6;color:#17352b} body.light button.alt{background:#dbe7f3;color:#12233a}
  button.deny{background:#c2410c;color:#fff} button:disabled{opacity:.65;cursor:default}
  a.back{color:#e85d3d;font-weight:600;text-decoration:none}
  #saved{min-height:22px;color:#e85d3d;font-weight:600;margin:14px 0}
  #historyList{margin:0;padding-left:18px;color:#52665a} body.light #historyList{color:#33465e}
</style>
</head>
<body>
<main>
<a class="back" href="/">← Back to Kelik Voice</a>
<div class="settings-head">${kelikMascotSvg('class="settings-mascot"')}<div><h1>Kelik Settings</h1><p class="versionBar" id="versionBar">${version ? `Kelik version ${version}` : ""}</p>
<p class="sub">Settings are stored on this computer. Nothing is sent unless you turn on a sharing option below — each one is off by default and explains exactly what is sent.</p></div></div>
<div id="saved" role="status"></div>

<section><h2>Voice</h2>
  <label for="voiceLanguage">Listening language</label>
  <select id="voiceLanguage">
    <option value="en-US">English (US)</option>
    <option value="en-GB">English (UK)</option>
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
  <input id="azureVoice" placeholder="e.g. en-GB-SoniaNeural" autocomplete="off">
  <label for="azureKey">Azure Speech key (secure entry — typed by you)</label>
  <input id="azureKey" type="password" autocomplete="off" placeholder="Type or paste your Azure Speech key here">
  <p class="hint" id="azureKeyHint">Optional. Azure neural voices sound the most human. Your key is saved only on this computer, shown back only masked (••••last4), never sent to Kelik and never in a backup. Leave blank to keep the saved key.</p>
  <label class="check"><input id="azureKeyRemove" type="checkbox"> Remove the saved Azure key</label>
  <label class="check"><input id="speakReplies" type="checkbox"> Kelik answers out loud</label>
  <div class="row"><button type="button" id="testVoiceBtn" class="alt">Preview voice</button></div>
  <p class="hint" id="voiceTestResult" role="status">Preview voice makes Kelik speak one sentence with the voice, speed and pitch chosen above. If you hear nothing, check Windows sound output and volume.</p>
  <label for="hearingSpeed">Hearing speed</label>
  <select id="hearingSpeed">
    <option value="fast">Fast — quickest replies, rougher words (about 41 MB download)</option>
    <option value="balanced">Balanced — recommended (about 69 MB download)</option>
    <option value="accurate">Accurate — best words, slowest (about 199 MB download)</option>
  </select>
  <p class="hint">Hearing runs offline on this PC. Fast suits slower computers; Accurate hears best. Changing this downloads that model once.</p>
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
  <p class="hint">Everyday actions (play a song, open Chrome/websites, search, fill a form, create a website) run straight away with no permission card. Kelik routes work itself: chat, Kelik Browser, your Chrome, or your PC through a visible terminal panel. Kelik only asks first for risky actions: publish, screen, logins and payments.</p>
</section>

<section><h2>Secret words</h2>
  <p class="hint" id="secretWordsStatus" role="status">Secret words are not set.</p>
  <p class="hint">Your own secret yes-word and no-word for guarded actions (delete, payment, install, publish, logins and other risky actions Kelik asks about first). When secret words are set, a normal spoken or typed "yes" is not enough to approve a guarded action — Kelik repeats the exact action and waits for your secret yes-word. A wrong word, silence, or an unclear answer counts as no, and after 3 wrong tries Kelik stops and does nothing. For delete or payment you must also repeat the file name or the amount. The Allow once / Deny buttons on screen still work as before.</p>
  <label for="secretYesWord">Secret yes-word (only you know it)</label>
  <input id="secretYesWord" type="password" autocomplete="new-password" placeholder="Type your secret yes-word">
  <label for="secretNoWord">Secret no-word (only you know it)</label>
  <input id="secretNoWord" type="password" autocomplete="new-password" placeholder="Type your secret no-word">
  <label for="secretCurrentWord">Current secret word (only needed to change words already set)</label>
  <input id="secretCurrentWord" type="password" autocomplete="off" placeholder="Type one current secret word to change them">
  <p class="hint">Choose words that are not normal yes/no words, at least 3 characters each, and different from each other. They are saved only on this computer as a one-way hash — the words themselves are never saved, shown back, logged, put in chat history, or included in a settings backup. This page only ever shows "set" or "not set". Leave the boxes blank to keep the words already set. Secret words can only be set or changed here in Settings, never by chat or voice.</p>
</section>

<section><h2>Updates</h2>
  <p class="hint" id="updateStatus" role="status">Checking for updates…</p>
  <p class="hint">Kelik checks for a new version by itself and downloads it in the background. Updates are required: you get a notice and 24 hours, then Kelik installs it by itself — or tap Update now to do it sooner. No browser, no manual download. Your settings, login and learning stay exactly as they are.</p>
  <div class="row"><button type="button" id="updateCheckBtn" class="alt">Check for updates</button><button type="button" id="updateInstallBtn" style="display:none">Update now</button></div>
</section>

<section><h2>Kelik API keys</h2>
  <p class="hint">Create a key to use Kelik from your own app or script on this computer. The key is shown once — copy it then. Only a one-way hash is saved on this computer. Guarded actions still need your approval in Kelik; an API key can never approve them.</p>
  <label for="kelikKeyName">Key name</label>
  <input id="kelikKeyName" placeholder="My app">
  <label class="check"><input id="kelikKeyChat" type="checkbox" checked> Chat access</label>
  <label class="check"><input id="kelikKeyTasks" type="checkbox"> Task access (Kelik does work)</label>
  <div class="row"><button type="button" id="kelikKeyCreate">Generate API key</button></div>
  <p class="hint" id="kelikKeyOnce" role="status"></p>
  <ul id="kelikKeyList"></ul>
</section>

<section><h2>Language</h2>
  <label for="language">Kelik language</label>
  <select id="language"><option value="en">English</option></select>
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
    <option value="loyal">Loyal 6GB (local on this PC, free, no key — 6.16 GB download)</option>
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
  <p class="hint"><strong>Loyal 6GB (optional, free, runs on your own PC):</strong> a 27B model in one 6.16 GB file, by LoyalAI, built on Qwen3.8-27B by the Qwen team — both Apache License 2.0. It is not inside Kelik and not on any Kelik server: you download it once on your PC, run it there, and Kelik connects to it on this computer only. No API key, no per-message cost, your chats stay on your PC. Honest limits: it is a first checkpoint still being trained, it is text-only (it cannot see your screen or images, so screen-clicking work is weaker than a vision model), and it needs about 8 GB of free RAM or GPU memory plus room for its context — a 16 GB PC is recommended. A normal llama.cpp will not load it; it needs Loyal's patched llama.cpp.</p>
  <p class="hint">Connect it in 4 steps: <strong>1.</strong> Download the model and its runtime files from <a href="https://huggingface.co/LoyalAI/loyal-6gb" target="_blank" rel="noreferrer">huggingface.co/LoyalAI/loyal-6gb</a> (file loyal-6gb.gguf, 6.16 GB) — full build and start commands are in the Kelik guide docs/LOYAL-6GB.md and on that page. <strong>2.</strong> Build the patched llama.cpp from that download and start llama-server with the model, alias loyal, on 127.0.0.1 port 8080. Keep that window open while you use Kelik. <strong>3.</strong> Here in Settings choose Provider: Loyal 6GB, leave Model name and Base URL blank (defaults: loyal, http://127.0.0.1:8080/v1), no API key, then Save settings. <strong>4.</strong> Press Test API above — it must say the local model is working before you rely on it. If the test cannot reach it, the llama-server window is not running yet; Kelik will say so plainly and will not pretend the model answered.</p>
</section>

<section><h2>Browser</h2>
  <label for="browserChoice">Open connector sign-in pages in</label>
  <select id="browserChoice">
    <option value="kelik">Kelik Browser (inside Kelik)</option>
    <option value="chrome">Google Chrome</option>
    <option value="edge">Microsoft Edge</option>
    <option value="system">System default browser</option>
  </select>
  <p class="hint">Websites, searches, songs and forms from your commands open in Kelik Browser, or in your Chrome when the Kelik Chrome extension below is paired and connected. If the extension is off, other sites use Kelik Browser and Kelik says so — it never launches external Chrome by itself. Google sign-in (Gmail, Drive, Calendar) always goes to your Chrome via the extension, because Google blocks it in embedded browsers; if Chrome is not paired, Kelik shows a pairing card instead of trying. Passwords only come from the secure card and are never stored.</p>
</section>


<section><h2>Chrome extension</h2>
  <p class="hint">Kelik works inside your own Chrome — where you are already logged in — with a visible cursor and a Stop button in the extension. Pairing is saved and reconnects by itself after Chrome/app restart or update; no new code unless you disconnect. Google sign-in happens here in your Chrome. Local only.</p>
  <p class="hint" id="extensionStatus" role="status">Checking extension…</p>
  <div class="row">
    <button type="button" id="extensionPairBtn">Make pairing code</button>
    <button type="button" id="extensionRepairBtn">Repair connection</button>
    <button type="button" id="extensionTestBtn">Test cursor in Chrome</button>
    <button type="button" id="extensionDisconnectBtn">Disconnect Chrome</button>
  </div>
  <p class="hint" id="extensionPairCode" role="status"></p>
  <p class="hint">First time: in Chrome open chrome://extensions, turn on Developer mode, press Load unpacked and choose the kelik-extension folder shown in the status line above — the folder that contains manifest.json, not its parent resources folder (choosing resources gives "Manifest file is missing"). Then press Make pairing code here and type the 6 digits into the Kelik extension popup in Chrome. The code lasts 5 minutes and works once.</p>
</section>

<section><h2>MCP Servers</h2>
  <p class="hint">Connect Kelik to other agents' MCP servers (remote URL or local command). Tools are discovered first; Kelik can only call tools you approve here, per server and per tool. Servers that need sign-in (like Canva) open their own sign-in page in your browser when you press Discover tools — Kelik never sees your password. Secrets and sign-in tokens stay in a local file on this computer — never in chat or logs. Example: add Exa (https://mcp.exa.ai/mcp), Discover tools, approve web_search_exa — then web searches answer through Exa in chat instead of opening Google.</p>
  <div id="mcpList"><p class="hint">Loading MCP servers…</p></div>
  <div class="row"><input id="mcpName" placeholder="Name" style="flex:1">
  <input id="mcpUrl" placeholder="Remote URL (https://…/mcp)" style="flex:2">
  <input id="mcpCommand" placeholder="or local command" style="flex:2">
  <button type="button" id="mcpAddBtn">Add server</button></div>
  <p class="hint" id="mcpMsg" role="status"></p>
</section>

<section><h2>Connectors</h2>
  <p class="hint">Connect your apps so Kelik can work inside them with your permission. Kelik never sees or types your password — you approve access on the provider's own sign-in page. Tokens stay only on this computer and are never in a backup. If one-tap connect is not switched on for an app yet, Kelik says so honestly and opens Google apps in your Chrome via the extension instead — never a fake connection.</p>
  <div id="connectorList"><p class="hint">Loading connectors…</p></div>
  <p class="hint" id="connectorResult" role="status"></p>
</section>

<section><h2>Learning</h2>
  <label class="check"><input id="learningEnabled" type="checkbox"> Kelik learns my words on this computer</label>
  <p class="hint">When you correct Kelik ("no, I meant…"), Kelik saves that correction on this PC and uses it next time you say the same words. If a command fails, Kelik automatically tries another way once, and remembers the way that worked for next time.</p>
  <label class="check"><input id="shareSignals" type="checkbox"> Share learning signals, error reports and task results (which step worked or failed, never your passwords or private text) to improve Kelik for everyone (off by default)</label>
  <p class="hint">Only if you turn this on and are logged in: small correction/outcome signals (the command words and what they meant) go to the central Zee Developers Cloudflare dataset, where Kelik Mini is retrained and the better model is published online. Error reports contain only the redacted technical error (no chat, prompts or images). Private chat, conversation, replies, screen notes, passwords and personal details are never sent by this option. Turn it off any time to stop sharing and delete your shared signals.</p>
  <label class="check"><input id="shareChats" type="checkbox"> Share my chats to help train Kelik (off by default)</label>
  <p class="hint">Only if you turn this on and are logged in: the text of your chats with Kelik is sent to Zee Developers' Cloudflare storage so Kelik Mini can be trained from it every Thursday. Before anything is sent, passwords, one-time codes, card numbers, email addresses and phone numbers are masked on this device. Images and camera pictures are never sent. Your shared chats are deleted after the Thursday training run, and never kept longer than 14 days. You can turn this off at any time to stop sharing, and press "Delete my pending chats" at any time to delete chats that have not been trained on yet. If this is off, your chats stay on this device and nothing is sent.</p>
  <label class="check"><input id="robotSync" type="checkbox"> Robot Simulator: share robot lesson labels to help train Kelik (off by default)</label>
  <p class="hint">Only if you turn this on and are logged in: robot lesson text only (action names, spoken lines you typed, corrections) uploads automatically to the Kelik learning dataset. Raw video, frames, audio and passwords are never sent. Off = nothing goes online; use the manual export in the Robot Simulator instead. <a href="/robot">Open Robot Simulator</a></p>
  <p class="hint" id="shareChatsStatus" role="status"></p>
  <div class="row"><button type="button" class="deny" id="deletePendingChats">Delete my pending chats</button></div>
  <p class="hint" id="learnCount"></p>
  <div id="learnedSummary"><p class="hint">What Kelik actually learned will show here in plain words.</p></div>
  <ul id="learnedList"></ul>
  <ul id="commandList"></ul>
</section>

<section><h2>Learn from my screen</h2>
  <label class="check"><input id="screenLearningEnabled" type="checkbox"> Learn from my screen (off by default)</label>
  <p class="hint" id="screenLearningStatus" role="status">Learn from my screen is OFF.</p>
  <p class="hint">Only when you turn this on: Kelik notes what you say/type and takes a periodic screenshot, stored ONLY on this computer, so it can learn how you work and repeat it when you say "do what I did yesterday". The tray icon and a notification show while it is watching; stop any time here, from the tray, or with Ctrl+Shift+L. Password, login, bank and payment pages are never noted or screenshot. Nothing is sent to Kelik servers.</p>
  <ul id="screenNotesList"></ul>
  <div class="row"><button type="button" class="deny" id="deleteScreenNotes">Delete all screen notes</button></div>
</section>

<section><h2>Long-term memory</h2>
  <label class="check"><input id="longMemoryConsent" type="checkbox"> Remember my name, preferences and projects on this computer</label>
  <p class="hint">Your name, business, preferences and decisions you tell Kelik are kept on this PC only, never sent anywhere, so a new chat still knows you. Passwords and codes are never saved. View, edit or delete everything here any time; turning this off stops Kelik using memories. Episodic memories (what happened) expire after the retention below; preferences, projects and facts do not expire.</p>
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
  <label class="check"><input id="telemetry" type="checkbox" disabled> Send anonymous usage data (Kelik sends none — update/model version checks only)</label>
  <label class="check"><input id="screenCapture" type="checkbox" disabled> Screen capture: Kelik asks each time, or uses the screenshot only for the task/model you chose</label>
  <label class="check"><input id="saveHistory" type="checkbox"> Save chat history on this computer (off = new chats are not written to disk)</label>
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
function ensureOption(id,value){if(!value)return;var sel=el(id);for(var i=0;i<sel.options.length;i++)if(sel.options[i].value===value)return;var o=document.createElement("option");o.value=value;o.textContent=value;sel.appendChild(o)}
function fill(s){S=s;ensureOption("voiceLanguage",s.voice.language);ensureOption("voiceName",s.voice.voiceName);ensureOption("language",s.language);ensureOption("modelProvider",s.model.provider);
  el("voiceLanguage").value=s.voice.language;el("voiceRate").value=s.voice.rate;el("voicePitch").value=s.voice.pitch;
  el("voiceEngine").value=s.voice.engine||"auto";el("hearingSpeed").value=s.voice.hearing||"balanced";el("azureRegion").value=s.voice.azureRegion||"";el("azureVoice").value=s.voice.azureVoice||"";
  el("azureKey").value="";el("azureKeyRemove").checked=false;
  el("azureKeyHint").textContent=s.voice.azureKeySaved?("Azure key saved on this computer ("+(s.voice.azureKeyHint||"••••")+"). Paste a new key to replace it, or tick remove. It is never sent to Kelik and never in a backup."):"Optional. Azure neural voices sound the most human. Your key is saved only on this computer, shown back only masked (••••last4), never sent to Kelik and never in a backup.";
  loadVoices(s.voice.voiceName||"");
  el("speakReplies").checked=s.voice.speakReplies;el("microphone").checked=s.voice.microphone;
  el("defaultDuration").value=s.permissions.defaultDuration;el("askEveryTime").checked=s.permissions.askEveryTime;
  el("secretYesWord").value="";el("secretNoWord").value="";el("secretCurrentWord").value="";
  el("secretWordsStatus").textContent=(s.voiceApproval&&s.voiceApproval.wordsSet)
    ? "Secret words are set. Guarded voice/chat approvals need your secret yes-word. To change them, type both new words plus one current secret word, then Save settings."
    : "Secret words are not set. Guarded actions can still be approved with a normal yes. Type a secret yes-word and no-word below, then Save settings, to require them.";
  el("language").value=s.language;el("theme").value=s.theme;
  el("modelProvider").value=s.model.provider||"";el("modelName").value=s.model.name||"";el("modelBaseUrl").value=s.model.baseUrl||"";
  el("apiKeyReference").value=s.model.apiKeyReference||"";el("apiKey").value="";el("apiKeyRemove").checked=false;el("apiKeyHint").textContent=s.model.apiKeySaved?("API key saved on this computer ("+(s.model.apiKeyHint||"••••")+"). Paste a new key to replace it, or tick remove. It is never sent to Kelik and never in a backup."):"No API key saved yet. It will be saved only on this computer, never sent to Kelik, and never included in a settings backup.";
  el("shortcut").value=s.shortcut;el("browserChoice").value=s.browser||"kelik";
  el("screenLearningEnabled").checked=!!(s.screenLearning&&s.screenLearning.enabled);
  var sl=el("screenNotesList");sl.innerHTML="";
  var notes=(s.screenLearning&&s.screenLearning.notes)||[];
  if(!notes.length){var li2=document.createElement("li");li2.textContent="No screen notes. Turn it on above only if you want Kelik to learn from your screen.";sl.appendChild(li2)}
  var slOn=!!(s.screenLearning&&s.screenLearning.enabled);
  el("screenLearningStatus").textContent=slOn
    ? ("Learn from my screen is ON — noting on this PC only."+(notes.length?(" Last noted: "+new Date(notes[0].at).toLocaleString()+" · "+notes.length+" note(s)."):" No notes yet — use your PC for a minute, then reopen Settings."))
    : "Learn from my screen is OFF. Tick the box above and it saves straight away — no Save button needed.";
  notes.slice(0,20).forEach(function(n){var li=document.createElement("li");
    var where=n.app?(n.app+(n.windowTitle?": "+n.windowTitle:"")):(n.windowTitle||"");
    li.textContent=new Date(n.at).toLocaleString()+" — "+n.text
      +(where&&n.text.indexOf(where)===-1?" · in "+where:"")
      +(n.action?" · Kelik: "+n.action+" — "+(n.ok?"done":"not done"):"")
      +(n.screenshot?" · screenshot saved on this PC":"");
    sl.appendChild(li)});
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
  el("learningEnabled").checked=!s.learning||s.learning.enabled!==false;el("shareSignals").checked=!!(s.learning&&s.learning.shareSignals);el("shareChats").checked=!!(s.learning&&s.learning.shareChats);el("robotSync").checked=!!(s.learning&&s.learning.robotSync);loadShareChatsStatus();
  var hist=(s.learning&&s.learning.history)||[];
  var corrList=(s.learning&&s.learning.corrections)||[];
  var slNotes=(s.screenLearning&&s.screenLearning.notes)||[];
  var junkH=function(t){t=String(t||"").toLowerCase();return /^(next|shift|hack|break)\b/.test(t)||(/\bmouse\b/.test(t)&&!/\b(click|scroll|drag|move|test|show)\b/.test(t))};
  var daySteps={};slNotes.forEach(function(n){if(n.action&&n.ok&&!junkH(n.text)){var d=new Date(n.at).toDateString();(daySteps[d]=daySteps[d]||[]).push(n.text)}});
  var routineDays=Object.keys(daySteps).filter(function(d){return daySteps[d].length>=2});
  var learnedN=corrList.length+routineDays.length;
  el("learnCount").textContent="Learning: "+(!s.learning||s.learning.enabled!==false?"on":"off")
    +" · "+(hist.length+slNotes.length)+" notes on this PC · "+learnedN+" learned (corrections + routines). Notes alone are not learning — only corrections, routines and routes that worked change what Kelik does.";
  var ls=el("learnedSummary");ls.innerHTML="";
  var lines=[];
  corrList.slice(0,5).forEach(function(c){lines.push('Correction: when you say "'+c.heard+'", you mean "'+c.meant+'" — used next time.')});
  routineDays.slice(-3).forEach(function(d){lines.push("Routine ("+d+"): "+daySteps[d].join(" → ")+'. Say "do what I did yesterday" to replay it.')});
  var appC={};slNotes.forEach(function(n){if(n.app)appC[n.app]=(appC[n.app]||0)+1});
  Object.keys(appC).filter(function(a){return appC[a]>=2}).slice(0,3).forEach(function(a){lines.push("You often work in "+a+".")});
  var phC={};hist.forEach(function(h){if(h.ok&&!junkH(h.heard))phC[h.heard.toLowerCase()]=(phC[h.heard.toLowerCase()]||0)+1});
  Object.keys(phC).filter(function(k){return phC[k]>=2}).slice(0,3).forEach(function(k){lines.push('You often say "'+k+'" — say it and Kelik does it straight away.')});
  if(!lines.length)lines.push("Nothing useful learned yet. Correct Kelik once (\\"no, I meant…\\") or let it watch a routine, and it will show here in plain words.");
  lines.forEach(function(t){var pp=document.createElement("p");pp.className="hint";pp.textContent=t;ls.appendChild(pp)});
  var cl=el("commandList");cl.innerHTML="";
  hist.slice(0,20).forEach(function(h){var li=document.createElement("li");li.textContent=h.heard+" → "+h.understood+" → "+(h.ok?"done":"not done")+(h.alternate?(h.ok?" (first way failed; Kelik learned to use "+h.alternate+" next time)":" (also tried "+h.alternate+")"):"");cl.appendChild(li)});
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
  voice:{language:el("voiceLanguage").value,rate:Number(el("voiceRate").value),pitch:Number(el("voicePitch").value),speakReplies:el("speakReplies").checked,microphone:el("microphone").checked,continuous:false,voiceName:el("voiceName").value||(el("voiceName").dataset.loaded?"":((S&&S.voice&&S.voice.voiceName)||"")),engine:el("voiceEngine").value,hearing:el("hearingSpeed").value,azureRegion:el("azureRegion").value.trim(),azureVoice:el("azureVoice").value.trim(),azureKey:el("azureKeyRemove").checked?"__REMOVE__":(el("azureKey").value.trim()||undefined)},
  permissions:{defaultDuration:el("defaultDuration").value,askEveryTime:el("askEveryTime").checked,deniedScopes:(S&&S.permissions.deniedScopes)||[]},
  secretWords:{yesWord:el("secretYesWord").value.trim()||undefined,noWord:el("secretNoWord").value.trim()||undefined,currentWord:el("secretCurrentWord").value.trim()||undefined},
  language:el("language").value,theme:el("theme").value,
  model:{provider:el("modelProvider").value,name:el("modelName").value,baseUrl:el("modelBaseUrl").value.trim()||undefined,apiKeyReference:el("apiKeyReference").value||undefined,apiKey:el("apiKeyRemove").checked?"__REMOVE__":(el("apiKey").value.trim()||undefined)},
  shortcut:el("shortcut").value,browser:el("browserChoice").value,
  learning:{enabled:el("learningEnabled").checked,shareSignals:el("shareSignals").checked,shareChats:el("shareChats").checked,robotSync:el("robotSync").checked,corrections:(S&&S.learning&&S.learning.corrections)||[],history:(S&&S.learning&&S.learning.history)||[]},
  screenLearning:{enabled:el("screenLearningEnabled").checked,notes:(S&&S.screenLearning&&S.screenLearning.notes)||[]},
  privacy:{telemetry:el("telemetry").checked,screenCapture:el("screenCapture").checked,saveHistory:el("saveHistory").checked,localOnly:true},
  account:{name:el("accountName").value,email:el("accountEmail").value,accountsUrl:(S&&S.account&&S.account.accountsUrl)||undefined},
  connectors:(S&&S.connectors)||{},
  longMemory:{consent:el("longMemoryConsent").checked,retentionDays:el("longMemoryRetentionDays").value===""?90:Math.max(0,Math.min(3650,Math.floor(Number(el("longMemoryRetentionDays").value)||0))),items:(S&&S.longMemory&&S.longMemory.items)||[]},
  history:(S&&S.history)||[]};}
function save(msg){if(!S){el("saved").textContent="Settings are still loading — wait a second, then save again. Nothing was changed.";return}fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(collect())})
  .then(function(r){return r.json()}).then(function(s){
    // A refused save (e.g. secret words need a current word)
    // comes back as {error}: show it, keep the loaded
    // settings, and clear the secret boxes so the typed
    // words do not sit on screen.
    if(s&&s.error){el("secretYesWord").value="";el("secretNoWord").value="";el("secretCurrentWord").value="";el("saved").textContent=s.error;return}
    fill(s);el("saved").textContent=msg||"Settings saved on this computer."})
  .catch(function(){el("saved").textContent="Could not save. Is Kelik running on this computer?"})}
function loadKelikKeys(){fetch("/api/keys").then(function(r){return r.json()}).then(function(d){
  var ul=el("kelikKeyList");ul.innerHTML="";
  (d.keys||[]).forEach(function(k){var li=document.createElement("li");
    li.textContent=k.name+" ("+k.hint+") · "+k.scopes.join(", ")+(k.revokedAt?" · revoked":"")+" ";
    if(!k.revokedAt){var b=document.createElement("button");b.type="button";b.className="deny";b.textContent="Revoke";
      b.addEventListener("click",function(){fetch("/api/keys/revoke",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:k.id})}).then(loadKelikKeys)});
      li.appendChild(b)}
    ul.appendChild(li)});
  if(!(d.keys||[]).length){var li=document.createElement("li");li.textContent="No API keys yet.";ul.appendChild(li)}
}).catch(function(){})}
el("kelikKeyCreate").addEventListener("click",function(){
  var scopes=[];if(el("kelikKeyChat").checked)scopes.push("chat");if(el("kelikKeyTasks").checked)scopes.push("tasks");
  fetch("/api/keys",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:el("kelikKeyName").value.trim()||"My key",scopes:scopes})})
  .then(function(r){return r.json()}).then(function(d){
    el("kelikKeyOnce").textContent=d.key?("Copy your key now, it will not be shown again: "+d.key):(d.error||"Could not create key.");
    loadKelikKeys();
  });
});
loadKelikKeys();
function showUpdate(u){
  var out=el("updateStatus"),btn=el("updateInstallBtn");if(!u){out.textContent="Could not check for updates just now.";return}
  btn.style.display="none";
  if(u.status==="ready"){out.textContent=(u.notice||("Kelik "+u.latestVersion+" is downloaded and ready."));btn.textContent="Update now to "+u.latestVersion;btn.style.display=""}
  else if(u.status==="downloading"){out.textContent="Downloading Kelik "+u.latestVersion+" in the background… "+(u.progress||0)+"%"}
  else if(u.status==="available"||u.status==="no-installer"){out.textContent=u.notice||("Kelik "+u.latestVersion+" is available — downloading it in the background for you.")}
  else if(u.status==="up-to-date"){out.textContent="Kelik is up to date (version "+u.currentVersion+")."}
  else if(u.status==="installing"){out.textContent="Updating now — Kelik will open again by itself."}
  else{out.textContent=u.error||"Checking for updates…"}
}
function pollUpdate(){fetch("/api/update/status").then(function(r){return r.json()}).then(function(d){showUpdate(d.update);
  if(d.update&&(d.update.status==="downloading"||d.update.status==="available"||d.update.status==="checking"))setTimeout(pollUpdate,2000)}).catch(function(){})}
el("updateCheckBtn").addEventListener("click",function(){el("updateStatus").textContent="Checking for updates…";
  fetch("/api/update/check",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})
  .then(function(r){return r.json()}).then(function(d){showUpdate(d.update);pollUpdate()}).catch(function(){el("updateStatus").textContent="Could not check for updates just now."})});
el("updateInstallBtn").addEventListener("click",function(){el("updateInstallBtn").disabled=true;el("updateStatus").textContent="Updating now — Kelik will close and open again by itself.";
  fetch("/api/update/install",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({approved:true})})
  .then(function(r){return r.json()}).then(function(d){el("updateStatus").textContent=d.message||d.error||"Updating…";if(!d.ok)el("updateInstallBtn").disabled=false})
  .catch(function(){el("updateInstallBtn").disabled=false})});
pollUpdate();
el("saveBtn").addEventListener("click",function(){save()});
el("testApiBtn").addEventListener("click",function(){
  if(!S){el("saved").textContent="Settings are still loading — wait a second, then test again. Nothing was changed.";return}
  var out=el("apiTestResult");out.textContent="Testing API… saving settings, then one tiny call to the provider.";
  fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(collect())})
  .then(function(r){return r.json()}).then(function(s){if(s&&s.error){out.textContent="✗ "+s.error;return null}fill(s);return fetch("/api/settings/test-api",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})})
  .then(function(r){return r?r.json():null}).then(function(t){if(!t)return;
    var head=(t.ok?"✓ ":"✗ ")+t.message;
    var meta="Provider: "+t.provider+" · Model: "+(t.model||"(default)")+" · Key: "+(t.keySaved?("saved "+(t.keyHint||"••••")):"not saved")+" · Time: "+(t.ms/1000).toFixed(1)+"s";
    out.textContent=head+"  ["+meta+"]"+(t.reply?"  Model replied: "+t.reply:"");
  }).catch(function(){out.textContent="✗ Could not run the API test. Is Kelik running on this computer?"});});
el("theme").addEventListener("change",applyTheme);
el("apiKeyShow").addEventListener("change",function(){el("apiKey").type=el("apiKeyShow").checked?"text":"password"});
el("deleteLongMemory").addEventListener("click",function(){if(S&&S.longMemory)S.longMemory.items=[];save("All memories deleted from this computer.")});
el("screenLearningEnabled").addEventListener("change",function(){save(el("screenLearningEnabled").checked?"Learn from my screen is ON — noting on this PC only.":"Learn from my screen is OFF.")});
el("deleteScreenNotes").addEventListener("click",function(){if(S&&S.screenLearning)S.screenLearning.notes=[];save("All screen notes deleted from this computer.")});
el("clearHistory").addEventListener("click",function(){if(S)S.history=[];save("History cleared.")});
el("exportBtn").addEventListener("click",function(){
  var backup=collect();delete backup.model.apiKey;delete backup.secretWords;if(backup.voice)delete backup.voice.azureKey;if(backup.learning){backup.learning.shareChats=false;backup.learning.shareSignals=false;backup.learning.robotSync=false}Object.values(backup.connectors||{}).forEach(function(c){delete c.accessToken;delete c.refreshToken});var blob=new Blob([JSON.stringify({kelikSettingsBackup:1,settings:backup},null,2)],{type:"application/json"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="kelik-settings-backup.json";a.click();});
el("importBtn").addEventListener("click",function(){el("importFile").click()});
el("importFile").addEventListener("change",function(){
  var f=el("importFile").files[0];if(!f)return;
  f.text().then(function(t){var parsed=JSON.parse(t);var restored=parsed.settings||parsed;delete restored.secretWords;if(restored.learning){restored.learning.shareChats=false;restored.learning.shareSignals=false;restored.learning.robotSync=false}fill(restored);save("Settings restored from backup. Chat sharing stays off until you turn it on yourself.")})
  .catch(function(){el("saved").textContent="That backup file could not be read."});});

function loadShareChatsStatus(){
  fetch("/api/learning-chats/status").then(function(r){return r.json()}).then(function(d){
    if(!d||d.available===false){el("shareChatsStatus").textContent="";return}
    var pending=typeof d.pending==="number"?d.pending:(typeof d.queued==="number"?d.queued:null);
    el("shareChatsStatus").textContent=!el("shareChats").checked
      ? "Chat sharing is OFF — your chats stay on this device."
      : (d.loggedIn===false
        ? "Chat sharing is ON, but you are not logged in, so nothing is sent. Log in to your Kelik account to share."
        : "Chat sharing is ON."+(pending!==null?(" "+pending+" chat turn(s) waiting for Thursday training."):"")+(d.nextDeleteAfter?(" Shared chats are deleted by "+new Date(d.nextDeleteAfter).toLocaleDateString()+"."):""));
  }).catch(function(){el("shareChatsStatus").textContent=""});
}
el("shareChats").addEventListener("change",function(){
  save(el("shareChats").checked
    ? "Chat sharing is ON. Masked chat text will be sent for Thursday training and deleted after the run (never kept longer than 14 days)."
    : "Chat sharing is OFF. Nothing more will be sent, and chats waiting on this device have been deleted.");
});
el("deletePendingChats").addEventListener("click",function(){
  el("shareChatsStatus").textContent="Deleting your pending chats…";
  fetch("/api/learning-chats/delete",{method:"POST"}).then(function(r){return r.json()}).then(function(d){
    el("shareChatsStatus").textContent=d&&d.ok
      ? "Your pending chats have been deleted."
      : ((d&&d.message)||"Pending chats on this device were deleted, but the server copy could not be reached. Try again when you are online and logged in.");
  }).catch(function(){el("shareChatsStatus").textContent="Could not delete pending chats. Is Kelik running on this computer?"});
});
function loadConnectors(){
  fetch("/api/connectors").then(function(r){return r.json()}).then(function(d){
    var list=el("connectorList");list.innerHTML="";
    ((d&&d.connectors)||[]).forEach(function(c){
      var card=document.createElement("div");card.style.cssText="border:1px solid #f0ddc2;border-radius:12px;padding:14px;margin:10px 0";
      var title=document.createElement("strong");title.textContent=c.name;card.appendChild(title);
      var status=document.createElement("span");status.style.cssText="float:right;font-size:13px;color:"+((c.connected||c.browserConnected)?"#e85d3d":"#6f7d72");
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
            else{el("connectorResult").textContent=t.reason||"Connect is not available yet.";loadExtension()}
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
function escHtml(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
var mcpServers=[];var mcpDiscovered={};
function mcpServerById(id){for(var i=0;i<mcpServers.length;i++)if(String(mcpServers[i].id)===String(id))return mcpServers[i];return null}
function mcpApprovedList(id){var s=mcpServerById(id);if(s&&s.approvedTools)return s.approvedTools.slice();
  var c=mcpDiscovered[id];return c&&c.approvedTools?c.approvedTools.slice():[]}
function renderMcpTools(id){
  var box=el("mcpTools-"+id);if(!box)return;
  var c=mcpDiscovered[id];if(!c){box.innerHTML="";return}
  if(c.loading){box.innerHTML='<p class="hint">Looking for tools… if this server needs sign-in, its sign-in page opens in your browser — finish there and the tools appear here.</p>';return}
  if(c.error){box.innerHTML='<p class="hint">'+escHtml(c.error)+'</p>';return}
  var approved=mcpApprovedList(id);
  box.innerHTML=(c.tools||[]).map(function(t){
    var isApproved=approved.indexOf(t.name)!==-1;
    return '<div class="row"><span>'+escHtml(t.name)+'</span><span class="hint">'+escHtml(t.description||"")+'</span>'
    +(isApproved
      ? '<button type="button" class="alt" disabled data-mcp-approved="'+escHtml(t.name)+'">Approved ✓</button>'
      : '<button type="button" data-mcp-approve-server="'+escHtml(id)+'" data-mcp-approve-tool="'+escHtml(t.name)+'">Approve tool</button>')
    +'</div>';}).join("")||'<p class="hint">No tools found on this server.</p>';
  box.querySelectorAll("[data-mcp-approve-tool]").forEach(function(ab){
    ab.addEventListener("click",function(){
      var serverId=ab.getAttribute("data-mcp-approve-server");
      var tool=ab.getAttribute("data-mcp-approve-tool");
      ab.disabled=true;ab.textContent="Approving…";
      fetch("/api/mcp/approve",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({id:serverId,tool:tool})})
      .then(function(r){return r.json()})
      .then(function(d){
        if(!d||!d.ok)throw new Error((d&&d.error)||"Approve failed.");
        // Refresh approved state from the server, then update
        // only this server's list in place — the discovered
        // tools stay open so the next tool can be approved
        // straight away, no Discover tools press needed.
        return fetch("/api/mcp/servers").then(function(r){return r.json()}).then(function(fresh){
          if(fresh&&fresh.servers)mcpServers=fresh.servers;
          else if(d.server){var cur=mcpServerById(serverId);if(cur)cur.approvedTools=d.server.approvedTools||[]}
          if(mcpDiscovered[serverId])mcpDiscovered[serverId].approvedTools=mcpApprovedList(serverId);
          var sum=el("mcpApproved-"+serverId);
          if(sum)sum.textContent="Approved: "+(mcpApprovedList(serverId).join(", ")||"none");
          renderMcpTools(serverId);
          el("mcpMsg").textContent=tool+" approved. The list stays open — approve the next tool, or close Settings.";
        });
      })
      .catch(function(e){ab.disabled=false;ab.textContent="Approve tool";
        el("mcpMsg").textContent=(e&&e.message)||"Could not approve that tool. Try again.";});
    });});
}
function renderMcp(){
  var box=el("mcpList");
  if(!mcpServers.length){box.innerHTML='<p class="hint">No MCP servers yet. Add one below.</p>';return}
  box.innerHTML=mcpServers.map(function(s){
    return '<div class="row"><strong>'+escHtml(s.name)+'</strong><span class="hint">'+escHtml(s.url||s.command||"")+'</span>'
    +(s.signedIn?'<span class="hint">Signed in</span>':"")
    +'<span class="hint" id="mcpApproved-'+escHtml(s.id)+'">Approved: '+escHtml((s.approvedTools||[]).join(", ")||"none")+'</span>'
    +'<button type="button" data-mcp-discover="'+escHtml(s.id)+'">Discover tools</button>'
    +'<button type="button" data-mcp-remove="'+escHtml(s.id)+'">Remove</button></div>'
    +'<div id="mcpTools-'+escHtml(s.id)+'"></div>';}).join("");
  // Re-open any already-discovered tool lists: approving a
  // tool (or any refresh) must never close the list and force
  // another Discover tools press.
  mcpServers.forEach(function(s){if(mcpDiscovered[s.id])renderMcpTools(s.id)});
  box.querySelectorAll("[data-mcp-discover]").forEach(function(b){b.addEventListener("click",function(){
    var id=b.getAttribute("data-mcp-discover");
    mcpDiscovered[id]={loading:true,tools:[],approvedTools:mcpApprovedList(id)};
    renderMcpTools(id);
    fetch("/api/mcp/discover",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:id})})
    .then(function(r){return r.json()}).then(function(d){
      if(d&&d.ok){
        var approved=(d.server&&d.server.approvedTools)||d.approvedTools||mcpApprovedList(id);
        var cur=mcpServerById(id);if(cur)cur.approvedTools=approved.slice();
        mcpDiscovered[id]={tools:d.tools||[],approvedTools:approved.slice()};
      }else mcpDiscovered[id]={error:(d&&d.error)||"Discover failed.",tools:[],approvedTools:mcpApprovedList(id)};
      renderMcpTools(id);
    }).catch(function(){mcpDiscovered[id]={error:"Discover failed. Is Kelik running on this computer?",tools:[],approvedTools:mcpApprovedList(id)};renderMcpTools(id)});
  })});
  box.querySelectorAll("[data-mcp-remove]").forEach(function(b){b.addEventListener("click",function(){
    var id=b.getAttribute("data-mcp-remove");
    fetch("/api/mcp/remove",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({id:id})}).then(function(){delete mcpDiscovered[id];loadMcp()});});});
}
function loadMcp(){
  fetch("/api/mcp/servers").then(function(r){return r.json()}).then(function(d){
    if(!d||d.available===false){el("mcpList").innerHTML='<p class="hint">MCP client is not available in this build.</p>';return}
    mcpServers=d.servers||[];
    mcpServers.forEach(function(s){if(mcpDiscovered[s.id])mcpDiscovered[s.id].approvedTools=(s.approvedTools||[]).slice()});
    renderMcp();
  }).catch(function(){el("mcpList").innerHTML='<p class="hint">Could not load MCP servers.</p>'});
}
loadMcp();
el("mcpAddBtn").addEventListener("click",function(){
  fetch("/api/mcp/add",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    name:el("mcpName").value,url:el("mcpUrl").value,command:el("mcpCommand").value})})
  .then(function(r){return r.json()}).then(function(d){
    el("mcpMsg").textContent=d.ok?"Server added. Press Discover tools, then approve the tools Kelik may call.":(d.error||"Could not add.");
    loadMcp();});
});
function loadExtension(){
  fetch("/api/extension/status").then(function(r){return r.json()}).then(function(d){
    el("extensionStatus").textContent=!d||d.available===false?"Chrome extension bridge is not available in this Kelik build."
      :((d.statusLabel||(d.connected?"Chrome connected.":d.paired?"Chrome paired — open Chrome to reconnect.":"Chrome not paired yet."))
        +(d.extensionVersion?(" Extension v"+d.extensionVersion+"."):"")
        +(d.extensionFolder?(" Extension folder: "+d.extensionFolder+" — in chrome://extensions press Load unpacked and choose this exact kelik-extension folder once (it contains manifest.json; do not choose the parent resources folder); after Kelik updates, press Reload there."):""));
  }).catch(function(){el("extensionStatus").textContent="Could not check the Chrome extension. Is Kelik running on this computer?"});
}
el("extensionPairBtn").addEventListener("click",function(){
  fetch("/api/extension/pair-code",{method:"POST"}).then(function(r){return r.json()}).then(function(d){
    el("extensionPairCode").textContent=d&&d.code?("Pairing code: "+d.code+" — type it into the Kelik extension popup in Chrome within 5 minutes. It works once."):"Could not make a pairing code.";
    loadExtension();
  }).catch(function(){el("extensionPairCode").textContent="Could not make a pairing code. Is Kelik running?"});
});
el("extensionRepairBtn").addEventListener("click",function(){
  el("extensionPairCode").textContent="Repairing Chrome connection…";
  fetch("/api/extension/repair",{method:"POST"}).then(function(r){return r.json()}).then(function(d){
    el("extensionPairCode").textContent=(d&&d.message)||"Repair finished — check the status above.";
    loadExtension();
  }).catch(function(){el("extensionPairCode").textContent="Could not repair. Is Kelik running on this computer?"});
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
loadExtension();setInterval(loadExtension,5000);
fetch("/api/settings").then(function(r){return r.json()}).then(fill)
  .catch(function(){el("saved").textContent="Could not load settings. Is Kelik running on this computer?"});
function loadVoices(selected){
  fetch("/api/voices").then(function(r){return r.json()}).then(function(d){
    var sel=el("voiceName");var keep=sel.value;
    sel.innerHTML='<option value="">Best natural voice on this PC (recommended)</option>';
    ((d&&d.voices)||[]).forEach(function(v){var o=document.createElement("option");o.value=v.name;o.textContent=v.name+(v.culture?" ("+v.culture+")":"");sel.appendChild(o)});
    sel.dataset.loaded="1";ensureOption("voiceName",selected);sel.value=selected||keep||"";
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