# Kelik tutorial — connect your AI coding agent, use every new feature

This tutorial covers the Kelik AI framework, PC-use permissions,
the Kelik Voice interface, the Kelik desktop app — including the
3.20.32 Kelik Mini (Kelik's own small model, trained from scratch, offline English/Roman Urdu intent) plus 3.20.31 desktop features: global shortcut, desktop notifications,
update check, screen capture, mouse action plans, playing a song
via YouTube, and the network devices list — plus Download
Kelik Desktop, the Settings screen, and the Try Kelik
playground. Everything runs on your computer. Kelik never
calls an AI model itself and never stores your data, keys or
logins centrally: your AI coding agent reasons, Kelik remembers,
verifies and guards.

You need Node.js 18 or newer.

## 1. Install Kelik

```sh
npm install -g kelik
kelik --version
```

Or run without installing, for example:

```sh
npx -y -p kelik kelik --version
```

## 2. Connect your AI coding agent (MCP)

Kelik ships an MCP server, `kelik-mcp`, inside the `kelik`
package. Add it to your AI coding agent's MCP configuration.
The generic configuration is:

```json
{
  "mcpServers": {
    "kelik": {
      "command": "npx",
      "args": ["-y", "-p", "kelik", "kelik-mcp"]
    }
  }
}
```

If Kelik is installed globally, this also works:

```json
{
  "mcpServers": {
    "kelik": { "command": "kelik-mcp" }
  }
}
```

Restart your AI coding agent, then ask it to list its tools. You
should see the Kelik tools, including:

| Tool | What it does |
| --- | --- |
| `kelik_grammar` | The Kelik language card. Your agent calls this first. |
| `kelik_compile` | Compile a page or project, with structured diagnostics and fixes. |
| `kelik_verify` | Recompute a page's proof record: pass or fail per claim. |
| `kelik_explain` | Explain a diagnostic code, a construct, or a page. |
| `kelik_generate` | Build a complete site from a business brief. |
| `kelik_repair` | Apply the compiler's machine fixes until the page is clean. |
| `kelik_qa` | Structured quality report for a project. |
| `kelik_proof_report` | One shareable page of every recomputed guarantee. |
| `kelik_agent` | The Kelik AI framework (section 4). |
| `kelik_permission` | PC-use permissions (section 5). |
| `kelik_voice` | Spoken-English understanding with permission enforced (section 6). |

A good first prompt for your agent:

```text
Use the Kelik tools. Call kelik_grammar first, then build a page
for my bakery with kelik_generate, run kelik_qa, and show me the
proof report. Do not invent prices.
```

The MCP server is local: it makes no network calls and only works
on the inputs your agent gives it.

## 3. Library API (no agent needed)

Every feature is also a library function:

```js
import {
  indexProject,
  createProjectMemory,
  contextPack,
  selfDebug,
  regressionBaseline,
  regressionGuard,
  verifyRequirement,
  securityAudit,
  planTask,
  createPolicy,
  guardAction,
  handleVoiceUtterance,
  createVoiceSession,
} from "kelik";
```

A project is a file map: `{ "index.kelik": "…", "style.css": "…" }`.
Kelik, HTML, CSS, JavaScript, PHP and SQL files are all indexed.

## 4. Kelik AI framework, step by step

Through MCP, all of these are actions of `kelik_agent`. Pass
`files` (your project file map) plus the action. Through the
library, call the named function.

### 4.1 Project memory — stop losing context

1. Index the project: `kelik_agent` action `index`, or
   `indexProject(files)`. You get symbols, imports, dependencies
   and the architecture summary.
2. Create memory: `createProjectMemory(files)`. Record decisions
   with `rememberDecision` so they survive between sessions.
   Memory is JSON you store where you choose.
3. Before a task, ask for a context pack: `kelik_agent` action
   `context`, or `contextPack(memory, "add a booking form")`.
   You get the ranked, budget-capped files that matter for that
   task — not the whole project.

### 4.2 Self-debug — reproduce, fix, re-verify

Run `kelik_agent` action `debug`, or `selfDebug(files)`. Kelik
reproduces the failure, groups the root causes, applies the
compiler's machine fixes, re-verifies, and returns a step log.
If a fix does not verify, it is not kept.

### 4.3 Regression guard — changes cannot silently break things

1. Before editing, take a baseline: `regressionBaseline(files)`.
2. After editing, check: `regressionGuard(baseline, nextFiles)`.
   The verdict is accept, reject or rollback, with the evidence.
3. Or use `safeEdit`, which applies an edit and rolls it back
   automatically if the guard rejects it. `checkpoint`,
   `diffCheckpoints` and `restoreCheckpoint` give you named
   restore points.

### 4.4 Structured generation — build inside a contract

1. Declare the contract: `defineContract({ … })` — the sections,
   forms and rules the page must have.
2. Scaffold from it: `scaffoldPage(contract)`.
3. Check any result against it: `checkContract(source, contract)`.
   Missing pieces are named, not hidden.

### 4.5 Database intelligence

- Read a schema: `kelik_agent` action `schema`, or
  `parseSchema(sql)` / `schemaFromProject(files)` — tables,
  columns, foreign keys.
- Plan a change: `kelik_agent` action `migration` with `fromSql`
  and `toSql`, or `planMigration(fromSql, toSql)`. You get the
  statements, a rollback plan, and destructive changes flagged.
- Check a query before running it: `validateQuery(sql, schema)`
  warns on `SELECT *` and errors on unguarded `DELETE`/`UPDATE`
  and injection-shaped concatenation.

### 4.6 Requirement verification — "done" must be proven

Ask `kelik_agent` action `requirement` with, for example,
`"add booking"`, or call `verifyRequirement("add booking", files)`.
Kelik decomposes the requirement into evidence checks and reports
honest pass, fail or unknown per check. It is complete only when
every check passes.

### 4.7 Multi-agent plans

`kelik_agent` action `plan` with your task, or `planTask(task)`,
builds a task graph across the roles planner, developer,
debugger, database, security and testing — always ending in
verification. `createRun`, `completeTask`, `failTask` and
`retryTask` run it as a state machine: dependents block on
failure, retry recovers. `handoff` passes a structured packet
(decisions, changed files, evidence, open risks) between roles.

### 4.8 Audits and generated docs

- `kelik_agent` action `audit`, or `securityAudit(files)`,
  `performanceAudit(files)`, `dependencyAudit(files)`,
  `codeReview(files)` and `visualTestPlan(files)`.
- `kelik_agent` action `docs`, or `generateDocs(files)`, writes
  project documentation from the index, so the docs match the
  code.

## 5. PC-use permissions — your computer, your grant

Your agent must never use your computer without permission.
Every capability is a named scope with a risk level:

| Scope | Meaning | Risk |
| --- | --- | --- |
| `pc.screen.view` | See your screen | medium |
| `pc.mouse` | Move and click your mouse | high |
| `pc.keyboard` | Type on your keyboard | high |
| `pc.apps.open` | Open apps on your PC | medium |
| `files.read` | Read files on your PC | medium |
| `files.write` | Create or change files on your PC | high |
| `files.delete` | Delete files on your PC | critical |
| `terminal.run` | Run terminal commands on your PC | critical |
| `browser.use` | Use your browser | medium |
| `network.access` | Use the internet from your PC | medium |
| `install.software` | Install software on your PC | high |
| `publish.deploy` | Publish or deploy from your PC | high |
| `credentials.use` | Use your saved logins | critical |
| `payments.make` | Make payments | critical |

How it works, through `kelik_permission` or the library:

1. **Classify** the action: action `classify`, or
   `classifyAction("delete the file notes.txt")` returns the
   scope and risk. Unclassified actions are treated as critical.
2. **Guard** before running anything: action `guard`, or
   `guardAction(policy, "…")`. The decision is allowed, denied,
   or needs-approval — with the exact plain-English prompt to
   show you. Run nothing unless it is allowed.
3. **Grant** only when you say yes: action `grant`, or
   `grantPermission(policy, scope, { duration })`. Durations are
   `once`, `session`, `timed` and `always`, and a grant can be
   limited to one target (one app, folder or command) and one
   task.
4. **Deny** records your no: action `deny`, or `denyPermission`.
   A denial beats grants until you grant again.
5. **Revoke** at any time: action `revoke`, or
   `revokePermission`. Action `list` shows active grants and the
   audit log. Every request, grant, denial, use and revocation
   is audit-logged.
6. Policies are JSON you store yourself, for example
   `serializePolicy(policy)` to `~/.kelik/permissions.json`, and
   `parsePolicy(json)` to load it back. The MCP tool is
   stateless: your agent passes the stored policy JSON in and
   stores the updated one it gets back.

Deny by default is the whole design: no grant, no PC action.

## 6. Kelik Voice interface

```sh
kelik voice-app
```

A page opens in your browser (localhost only) with one microphone
button.

1. Tap the microphone and speak full English sentences — "Open
   Chrome", "Create a website for my bakery", "Publish my
   website". Fixed commands are not needed. You can also type.
2. Kelik answers out loud in English and shows the transcript.
3. Before any PC action, a permission card appears: **Allow
   once / This session / Always / Deny**. Answer by button or by
   voice: "yes", "yes for this session", "always allow", "no".
4. Say "What permissions have I allowed?" to hear your grants,
   and "Revoke all permissions" to clear them.

Options: `kelik voice-app --port 4320 --no-open`. Microphone
listening needs a browser with speech recognition (Chrome or
Edge); the typed box works everywhere. The interface hands an
approved action plan to the host — it never pretends an action
ran. Agents get the same brain through the `kelik_voice` MCP
tool (actions `parse`, `utterance`, `answer`).

## 7. Download Kelik Desktop

**Download Kelik Desktop:** <https://github.com/GitZayn/kelik/releases>

The same Voice interface in its own window named Kelik. Each
installer is built on its own operating system in CI (the
`desktop` GitHub Actions workflow) and published on GitHub
Releases — open the release page above and download the
installer for your system:

- **Windows — Kelik-Setup:** `Kelik-Setup-<version>.exe`
- **macOS — dmg:** `Kelik-<version>-<arch>.dmg`
- **Linux — AppImage:** `Kelik-<version>-<arch>.AppImage`

If no installer for your system is attached to the release yet,
or you prefer the command line, install Kelik 3.20.44 from npm
and launch the desktop app:

```sh
npm install -g kelik@3.20.44 --registry=https://registry.npmjs.org/
kelik desktop
```

Install it with the installer for your system:

- Windows: run `Kelik-Setup-<version>.exe`. It installs for your
  user and adds desktop and Start menu shortcuts named Kelik.
- macOS: open `Kelik-<version>-<arch>.dmg` and drag Kelik to
  Applications. macOS asks once for microphone access; Kelik
  listens only when you tap the microphone button.
- Linux: make `Kelik-<version>-<arch>.AppImage` executable and
  run it.

Installers are built on each operating system by the `desktop`
GitHub Actions workflow (on a version tag or a manual run) and
attached to the run. They are unsigned until a signing
certificate is configured, so your system may show a first-run
warning — that is expected for an unsigned build.

Or launch it from the command line:

```sh
kelik desktop          # open the desktop app
kelik desktop --help   # what it is and how to install it
```

If the desktop app is not installed, `kelik desktop` says so in
plain English and points you to the installer and to
`kelik voice-app`. From source:

```sh
npm install && npm run build   # in the Kelik folder
cd desktop && npm install && npm start
```

Inside the app: the page is served on `127.0.0.1` only, the
microphone is granted only to that local page, every other
permission request is denied, and launching Kelik again focuses
the open window. Your voice session and permissions stay on your
computer. Honest note: speech listening uses the speech engine
inside the app; where that is unavailable, type instead, or use
`kelik voice-app` in Chrome or Edge for the microphone.

## 8. New in 3.20.31: desktop shortcut, notifications, updates

Update first, then open Kelik:

```sh
npm install -g kelik@latest
kelik desktop
```

### 8.1 Global shortcut — CmdOrCtrl+Shift+K

1. With Kelik running, switch to any other app.
2. Press **Ctrl+Shift+K** on Windows or Linux, or **Cmd+Shift+K**
   on macOS. The Kelik window comes to the front, ready for voice
   or typing.
3. Press the same shortcut again and Kelik steps aside.
4. If nothing happens, another app may already own that shortcut.
   Kelik says so in its window instead of failing silently; close
   or rebind the other app's shortcut, then restart Kelik.

The shortcut only shows or hides Kelik. It never approves a
permission and never runs an action by itself.

### 8.2 Desktop notifications

1. Kelik uses your operating system's own notifications — for
   example when a newer Kelik version is available, or when a
   task you asked for has finished.
2. Clicking a notification brings the Kelik window to the front.
3. A notification is information only. It never grants a
   permission and never starts a PC action; anything that needs
   your approval still shows the permission card inside Kelik.

If you do not see notifications, check your operating system's
notification settings for Kelik and allow them there.

### 8.3 Update check — notify and link, never silent install

1. Kelik checks the npm registry for the latest published `kelik`
   version and compares it with the version you are running.
2. If a newer version exists, you get a desktop notification
   with a download link. If you are up to date, Kelik stays quiet.
3. Kelik never downloads or installs an update silently. To
   update, you run the command yourself, when you are ready:

```sh
npm install -g kelik@latest
kelik --version
```

4. Restart Kelik after updating so the new version is the one
   running.

## 9. New in 3.20.31: screen, mouse, music, network devices

Each feature below asks your permission first, with the same
permission card as Kelik Voice (section 6) and the same scopes
as PC-use permissions (section 5): **Allow once / This session /
Always / Deny**, by button or by voice. Deny means nothing
happens, and Kelik says so plainly. Say "What permissions have I
allowed?" to hear your grants, and "Revoke all permissions" to
clear them. Your connected AI coding agent (section 2) is bound
by the same grants: connecting an agent never bypasses them.

### 9.1 Screen capture — only after you confirm

1. Say or type, for example: "Capture my screen" or "What is on
   my screen?"
2. Kelik shows the confirmation first, naming what will be
   captured. Nothing is captured yet.
3. Choose **Allow once**, **This session**, **Always** or
   **Deny**. Only after you allow it does the capture happen.
4. The capture stays on your computer and is used for the task
   you approved. If you deny, no capture is taken and Kelik
   tells you it cannot see your screen.

### 9.2 Mouse action plan — honest host executor

1. Ask for a task that needs the mouse, for example: "Click the
   Publish button."
2. Kelik shows the **action plan** first: every mouse move and
   click, in order, in plain English. Nothing has moved yet —
   read the plan before you approve it.
3. Approve it (once, session or always) or deny it. On deny, the
   mouse never moves.
4. After approval, the **host executor** runs the plan step by
   step on your computer and reports what actually happened,
   step by step.
5. Honest reporting is the rule: a step that cannot run — the
   window moved, the button is not there — is reported as not
   run, with the reason. Kelik never claims a click happened
   when it did not.

### 9.3 Play a song — YouTube in your browser, after permission

1. Say or type "Play" followed by the song name, for example:
   "Play lo-fi beats."
2. Kelik asks permission to use your browser (`browser.use`,
   section 5).
3. After you allow it, Kelik opens YouTube in your browser with
   that song. Playback happens in your browser, under your
   account.
4. Pause, skip and volume stay in your browser, under your
   control. Kelik does not play audio itself and does not need
   your YouTube login.

### 9.4 Network devices — name, IP, MAC, online, from local ARP

1. Say or type: "What devices are on my network?"
2. Kelik asks permission first. On deny, nothing is read.
3. After you allow it, Kelik reads your own computer's local ARP
   table — the list of devices your computer already knows on
   your local network — and shows each device with:
   - **name**, where your computer knows one;
   - **IP address** on your local network;
   - **MAC address** (the device's hardware address);
   - **online** status, as your computer currently sees it.
4. Nothing is sent anywhere: the list comes only from your own
   computer's table. A device your computer has never talked to
   may not appear until it does, and a device that has gone quiet
   may show as offline or drop off the list — that is the ARP
   table being honest, not an error.

## 10. Settings — ten sections, all local

Open **Settings** inside Kelik Desktop. There are ten sections,
and everything you set there is stored only on your computer:
your settings, history and account details are never held
centrally, and no raw API key is shown in Settings.

1. **Voice** — how Kelik listens and answers: microphone
   behaviour and the spoken replies.
2. **Permissions** — review, grant and revoke what Kelik may
   do on your PC, scope by scope (section 5). Deny by default
   still applies; a change here is the same grant the
   permission card uses.
3. **Language** — the language Kelik speaks and shows.
4. **Theme** — how the Kelik window looks.
5. **Model** — which AI model or provider Kelik works with.
   Settings never displays a raw API key.
6. **Shortcut** — the global shortcut that summons Kelik,
   `CmdOrCtrl+Shift+K` by default (section 8.1).
7. **Privacy** — what stays on your computer and what, if
   anything, is shared.
8. **Backup** — back up and restore your Kelik settings and
   data.
9. **History** — your past voice sessions and actions on this
   computer.
10. **Account** — your Kelik account details on this computer.

Change a setting and it applies on this computer only.

## 11. New in 3.20.32: Kelik Mini, Kelik's own small model

Kelik now has its own small model, **Kelik Mini**, trained from
scratch for free — no GPU, no paid API, no downloaded pretrained
weights. It understands English and Roman Urdu requests and says
what Kelik would do next, fully offline on your computer:

```sh
kelik model "create a website for my bakery"
kelik model "gaana chalao"
kelik model "website live kar do" --json
```

Try your own sentences: shop, booking, publish, fix a problem,
settings, backup — 16 kinds of request in all. Kelik Mini is a
small intent model (19,952 parameters, trained on 4,563 examples),
not a large language model: a big model you choose in Settings
still does the heavy reasoning. Full guide: docs/KELIK-MINI.md.

## 12. Try Kelik playground

Open the Try Kelik page on the Kelik website
(<https://kelik.zee-developers.co.uk>). Edit the Kelik source on
the left; the real compiler runs in your browser and shows the
compiled page with its proof verdict. Nothing you type leaves
your browser. When you are ready for your own machine:

```sh
npm install -g kelik
kelik compile your-page.kelik
kelik editor
```

## Where to go next

- [KELIK-AI.md](KELIK-AI.md) — the framework reference.
- [MCP.md](MCP.md) — the MCP server in detail.
- [SPEC.md](SPEC.md) — the language specification.
- `kelik --help` — every command.


## 16. New in 3.20.34: the Builder plus button — add inside anything

No dragging needed to put a block inside another block:

1. Open **Builder** and look at **Page order**. Under every section there is a dashed **+ Add inside this section** bar.
2. Click it. A menu opens: **Container** is first, then Heading, Text, Image, Button and Columns, then every other block that can go inside. Use **Search blocks to add inside** to filter.
3. Click **Container** — a container lands inside that section, selected and ready to edit. The same works for a heading, a form, a shop block, anything in the menu.
4. Every element row in **Parts inside this block** also has a **+** button. On an element that can hold blocks (a container, column, form…) it adds inside that element. On an element that cannot hold blocks (a heading, a paragraph…) the menu says so and the new block goes right after it, inside the same parent.
5. Rows with more than two columns: add **3 columns** or **4 columns** from the palette (or from the plus menu inside a section). Each column is a container — use its **+** to put headings, text, images or buttons inside it.

The plus button, menu and words are identical in localhost Studio and hosted Studio.


## 17. New in 3.20.35: desktop voice hears you + Settings inside Kelik

Two real fixes:

1. **Voice hears you on Windows.** The desktop app used the browser speech API, which inside Electron has no speech service behind it — it failed silently and Kelik heard nothing. Kelik now listens with the speech recognizer built into Windows (the same engine as Windows dictation): free, offline, no key. Tap the microphone, speak English, and Kelik answers. If Kelik still cannot hear, check Windows Settings → Privacy and security → Microphone → allow desktop apps to use your microphone. On macOS/Linux, use `kelik voice-app` in Chrome or Edge, or type.
2. **Settings open inside Kelik.** The Settings menu used to open the raw settings JSON file in your default editor (VS Code for many people). Now it opens a graphical Settings page in the Kelik window: Voice (language, speed, pitch, answers out loud), Permissions, Language, Theme, Model (provider picker — Kelik Mini free and offline by default, or OpenAI / Anthropic / Google / Azure with an API key field saved only in the local settings file on your own computer — never sent to Kelik, never shown back, never in a backup), Shortcut, Privacy, Backup (download/restore), History and Account. Click **Save settings** and it applies on this computer only. The voice page also has a **Settings** link at the top.


## 18. New in 3.20.36: real execution + permission once only

When you allow a voice action, Kelik now really runs it on your PC and reports the real result:

- **Open apps and websites** — "Open Chrome", "Open youtube.com", "Search driving lessons", "Play a Pakistani song" (YouTube in your browser).
- **Files** — read a file (shown to you), write a note in Documents (never overwrites), delete moves to the Recycle Bin so you can restore it.
- **Commands** — run a command and see its output. **Install** — Windows installs with winget. **Create a website** — a real starter page in Documents/Kelik Websites, opened in your browser, ready for Studio.
- **Mouse and keyboard (Windows)** — click where the pointer is, type the words you said.
- **Never** — Kelik never types passwords, logs in as you, or makes payments, even if you ask.

**Permission once only:** the card has only **Allow once** and **Deny**. The grant is spent the moment the action runs, and Kelik asks again next time — even if you say "always allow". No standing permission.


### Voice hearing, close apps, mouse, and your API key (3.20.39)

1. **Kelik hears commands better on Windows.** Say "Kelik, close Chrome" — the recognizer is now biased toward Kelik commands, checks its alternate guesses, and understands wake-word mis-hearings like "kelic". Everyday actions still run with no permission card.
2. **Close apps by voice.** "Close Chrome", "shut Spotify", "Chrome band karo" — Kelik closes the app gracefully (save prompts still appear; it never force-kills). If the app was not running, Kelik says so.
3. **Mouse by voice (Windows).** After the once-only permission: "click", "double click", "right click", "scroll down", "move the mouse to the centre".
4. **Save your model API key.** Settings → Model → paste your key (Gemini and Groq offer free keys) → Save settings. The key stays in the local settings file on your computer only: Kelik never receives it, the page only ever shows "saved ••••last4", backups never contain it, and ticking "Remove the saved API key" deletes it.

## 20. New in 3.20.41: real agent — model brain, screen, mouse, keyboard

Kelik is no longer only shortcuts. With a model chosen, it works like an agent:

1. **Settings → Model.** Choose **Google (Gemini)** or **Groq** — both have free API keys — paste your key and **Save settings**. (OpenAI, Claude, OpenRouter, a local Ollama model, or a custom endpoint also work. Leave the model name blank for a vision default.)
2. **Say or type a goal**, in full sentences: "Kelik, open YouTube and play Pasoori", "book a table for two on Friday", "find my invoice file and read it".
3. **Watch it work.** Kelik screenshots your screen, the model thinks with the picture, the mouse glides and clicks, Kelik types, then screenshots again to check — step by step until the goal is done. Everyday steps need no permission card; delete/command/install ask once. Passwords and payments are never typed or made — Kelik stops and asks you for that part.
4. **Terminal:** `kelik agent "open YouTube and play Pasoori"` does the same.
5. **In Kelik source**, declare a task with limits:

```kelik
AGENT "book-table"
    GOAL "Book a table for two on Friday evening"
    ALLOW "look,click,type,key,open_url"
    MAXSTEPS "20"
    CONFIRM "risky"
END AGENT
```

No model key yet? Kelik says so plainly and still does its shortcut commands — it never pretends. Your key and screenshots go only to the provider you chose. Full guide: [KELIK-AGENT.md](KELIK-AGENT.md).


## 21. New in 3.20.42: hears clearly, does it, always replies

1. **Just speak.** "Kelik, close Chrome", "Kelik, play Pasoori", "Kelik, open Notepad and type hello" — everyday commands run straight away with **no model key needed**. Roman Urdu works too: "Chrome band karo", "Pasoori chalao", "notepad kholo hello likho".
2. **Mis-hearings are corrected.** If Windows hears "clothes crome" or "place pasoori", Kelik understands close Chrome / play Pasoori.
3. **Kelik always replies out loud** — what it heard, what it did, or why not. If it is unsure it asks: "I heard X. Did you mean Y? Say yes or no."
4. **Test API + secure entry**: Settings → Model → type your key in the masked secure-entry card (saved only on this PC, OS-encrypted when available, shown back only as ••••last4), then press **Test API**. Kelik makes one tiny real call and shows the plain result: working, wrong key, no key, quota or network, with the time. When a website login is needed, Kelik shows a secure entry card — you type the password yourself in Kelik Browser; Kelik never types passwords.
5. **Kelik Browser**: Settings → Browser chooses Kelik Browser / Chrome / Edge / system. Kelik Browser is Kelik's own browser window (address bar, back, forward, reload; one window for now, tabs next). Inside it, Kelik's own cursor glides to what it is about to click without moving your real mouse — press Stop Kelik any time.
6. **Web answers + learning**: ask a clear question Kelik does not know and it searches the internet and answers in simple words with the source. Correct Kelik with "nahi, mera matlab…" and it learns your words on this PC only (Settings → Learning shows and deletes them). **Learn from my screen** (Settings, off by default) notes your instructions and periodic screenshots only on this PC while the red indicator shows; stop anytime, delete all in Settings, then say "jo kal kiya tha wahi karo" to replay. Password/login/bank/payment pages are never noted.
7. **Kelik Mini v3** is the upgraded free model inside Kelik: 33 intents with slots (app incl. Paint 3D, song, search query, website type, text to type, mouse place), trained on 13,904 English + Roman Urdu examples including real mis-heard and background-noise phrases, fully offline. It understands commands; open-ended multi-step goals still use your chosen model from step 20.


## 22. New in 3.20.43: Kelik hears with Whisper, offline

Windows' built-in dictation kept mis-hearing commands, so Kelik
changed its ear. The desktop app (and `kelik voice-app` on
Windows) now listens with Whisper (base.en model) running on
your own computer. Nothing you say leaves the PC, and no key
is needed.

1. Open Kelik. The first time, it downloads its hearing engine
   (about 69 MB, once) and shows the progress. While it
   downloads, the old Windows recognizer listens as a fallback.
   After that, Kelik hears offline.
2. Look at the line under the heading: it shows your Kelik
   version and which engine is listening, for example
   "Kelik 3.20.43 · Listening engine: Whisper base.en (offline,
   on this PC)".
3. Tap **Test my microphone**, speak, and watch the level bar
   move; Kelik then shows exactly what it heard. Nothing runs
   during the test.
4. Tap **Test mouse**: the pointer glides to the centre of the
   screen and back, proving mouse control in one tap.
5. Speak as before: "Kelik, close Chrome", "Kelik, play
   Pasoori", "Kelik, open Notepad and type hello". Background
   speech without the wake word is ignored quietly — Kelik no
   longer answers noise.

## 23. New in 3.20.44: Browser opens, voice replies

Say "Kelik, open browser" or press **Open Kelik Browser** on the voice
screen. Kelik answers out loud through Windows voice; press **Test
voice** in Settings or on the voice screen if you hear nothing, then
check Windows sound output. Kelik by Zee Developers — source-available:
use it, keep the credit, do not copy it as your own product.

## 24. New in 3.20.45: one workflow, side-panel browser, Mini v5

Every request follows one workflow: hear/type → understand (Kelik
Mini) → decide route (known command / maths / learning / question-web
/ brain / PC only if you say PC) → act (side-panel browser, mouse,
keyboard, app) → verify → reply (voice if spoken, text if typed) →
learn locally. The step log on the voice screen shows
heard → transcript → doing → reply. Kelik Browser opens as a side
panel (voice left, browser right; drag its left edge, ✕ Close hides
it). Speak while Kelik talks to interrupt it. "What is 2+2" is
answered instantly, "open Geo News in YouTube" and "open TikTok"
open in Kelik Browser, and "what have you learned" is answered from
your local learned list. Full method: docs/KELIK-WORKFLOW.md.


## 25. New in 3.20.46: call, camera, images, account

Tap the green call button and just speak — no wake word. The UI is
English; Kelik replies in Urdu only when you speak Urdu. Chats are
saved on your PC (Chats panel, New chat, delete). Attach an image or
text file with the paperclip; ask Kelik to make an image and use the
Download button. Turn the camera on for live talk: a video-call
overlay sits over the chat, which keeps running behind it; video is
never recorded. In Kelik Browser, Take control pauses Kelik and Give
control to Kelik resumes from the same page. Create a Kelik account
or log in from the chat screen. Settings → Connectors lists Gmail,
Calendar, Drive, YouTube and Facebook (browser fallback until one-tap
connect registration is configured). Ask a knowledge question and
Kelik answers from the internet with the source. Say PC/computer for
Windows 10/11 app search and mouse work.

## 26. New in 3.20.47: app starts again, calmer live talk

Install 3.20.47 over your old version — settings, chats and login
stay. This fixes a startup bug that could stop the 3.20.46 app
opening at all. In a voice or camera call, the chat now shows only
your words: no camera snapshot is posted into the chat, and a
snapshot is sent silently only when you ask what Kelik can see.
Knowledge and maths questions during a call answer normally.
Kelik answers sooner after you stop speaking, shows that it is
hearing you, stops talking the moment you speak, and keeps spoken
replies short with the full text in the bubble. Ask "who is" about
a person and Kelik tells you who they are, with the source; if it
gets something wrong, correct it ("I said who is") and it answers
your original question again. Trending and unknown questions are
answered from the internet with the source named, and a name that
could be several people gets a which-one question first. Errors
you see stay clean and plain; the technical detail goes to a
redacted local error log instead. New accounts confirm a six-digit code sent to their email, and
forgot password sends a reset code the same way. Kelik Mini is
now v6.4.

## 29. New in 3.20.51: browser fixes and Thursday learning

Install 3.20.51 over your old version — settings, chats and login
stay. Saying Chrome in a command now means the place, not the
action: "mere chrome pe form bharo" fills the form in your Chrome
with Kelik's visible cursor, field by field, and stops at the
password for you; only "open Chrome" just opens Chrome. Click
Subscribe, Sign in, any video or Live, search YouTube, type in
the search box, and Facebook registration all route correctly.
Learning now changes behaviour: a failed command retries a
different way once, a correction applies next time, and "repeat
yesterday's work" replays yesterday's successful steps. Replies
stay clean — no raw computer text in dialogs.

Scope in 3.20.51: Kelik works inside the Kelik app and
Chrome/Kelik Browser only. "Open Chrome" opens Chrome once and
reuses the same window; form filling uses the page already in
front of you and never reopens Chrome. If the Chrome extension
is off or not paired, browser work happens in Kelik Browser and
Kelik says so. Installed PC apps (Notepad/notebook and others),
files outside the browser and shell commands do not run in
this version — Kelik replies honestly that they come in the
next update ("ye abhi nahi chalega, next update mein ayega").

Thursday learning is new, optional, and OFF by default. Only if
you turn it on in Settings, masked chat text (passwords, codes,
cards, emails and phone numbers removed first) is saved in your
Kelik account. Every Thursday it is used to train Kelik Mini,
then the raw chats are deleted from the database — kept at most
14 days. Turn it off and delete pending chats any time in the
same Settings screen. A new Mini only ships if it measures
better than the current one; nothing is trained from your chats
while the toggle is off.

## 28. New in 3.20.50: desktop starts, camera answers

The desktop app starts reliably with every runtime file included.
Camera questions such as "how many fingers are these" answer from
the camera, never from internet search. Owner questions answer
directly with a source.
