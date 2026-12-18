# Kelik

**Kelik is an AI Website Generation Engine built on a small programming
language for building websites, designed so that AI agents (and people)
cannot produce broken or unsafe pages with it.** An agent writes a
structured business brief; the engine generates a complete multi-page
website, repairs it against the compiler's machine fixes, QA-checks it
visually, and deploys it — deterministically, with verifiable proof at
every step. Underneath, you can also write pages directly in plain,
readable blocks — `PAGE`, `HEAD`, `BODY`, `H1`, `BUTTON` — and the Kelik
compiler turns them into single self-contained files that run in any
browser.

## For better work, download Loyal 27B

**[Download Loyal 27B (Loyal 6GB, 6.16 GB, free)](https://huggingface.co/LoyalAI/loyal-6gb/resolve/main/loyal-6gb.gguf)**
— an optional big model that runs on your own PC, so Kelik can do
better open-ended work with no API key and no per-message cost.
Download the full repository from
[huggingface.co/LoyalAI/loyal-6gb](https://huggingface.co/LoyalAI/loyal-6gb)
(you also need its patched llama.cpp runtime), start it on your PC,
then select **Loyal 27B** in the chat model selector or in
Settings → Model and press Test API. Step-by-step:
[docs/LOYAL-6GB.md](docs/LOYAL-6GB.md). Honest limits: first
checkpoint still being trained, text-only (it cannot see your
screen), needs about 8 GB free RAM/GPU memory. Loyal 6GB by
LoyalAI, built on Qwen3.8-27B by the Qwen team, both Apache
License 2.0. Kelik does not bundle or host the model — every user
downloads and runs it on their own PC.

Compiler 3.20.81 implements spec 3.20. Kelik is two distinct
layers: the **Kelik language** (agent-safe programming language,
compiler/engine, grammar, guarantees, MCP and CLI) and **Kelik
CMS/Studio** (the visual admin app built on the language, with
Kelik Builder and Shop management inside it). Release status:
this repo is **3.20.81**. Kelik is **source-available, not open source**: use is allowed, copying/cloning Kelik into another product is not — see LICENSE. Credits: Zee Developers. New in 3.20.81: checkpoint P0 hardening (recovery checkpoints redact secrets/private identifiers in every stored field, corrupt store quarantined instead of silently overwritten, save failures surface, resume never repeats a done/irreversible step), outcome verification P1 (a criterion is met only by typed/structured evidence, never result prose; "opened" must match the intended host/app; guarded click/button proposals stop for approval in the planner; every non-done exit except user-stop asks one concrete question), obs.buttons wiring (observed page/app buttons reach the outcome planner in production execute.cjs, password/text/disabled/duplicate controls filtered), Windows file ops (create/rename/copy/move folders/files + ZIP create/extract as permission-gated, home-contained, verified ops; existing destination never overwritten on ordinary approval — separate overwrite approval, folder destination never overwritten; Defender status + Windows Update status read-only, quick scan / install updates gated; capability map 61 total: 34 implemented, 8 gated, 13 planned, 6 refused), memory/voice QA gaps fixed (autonomous QA matrix 117/117), and the routing hook (create folder/file, Defender/antivirus/scan status and Windows Update status route to pc-terminal in voice-interface + desktop mirror + decision-router; execute.cjs passes host-only overwriteApproved). Agent benchmark re-run unchanged: 71/74 = 95.9% (routing 32/35, intent/permission/honest-fail 100%; 3 known routing gaps named). Sandbox/unit proof only — Zain PC proof after the 81 installer; Defender/Update scripts mock-verified, not Windows proof. Previously 3.20.80: backend search learning actually performs (unknown tasks now search hidden, the found method is performed and verified, only verified methods are saved as skills — search failure is partial, never done), Downloads folder space + online safe-clean advice (one read-only scan: total, categories, largest/oldest, safe-clean candidates with reasons; never deletes, file names never leave the PC), outcome-planner throw fix (a throwing step returns an honest structured partial with the step trail instead of killing the loop), decision-router QA fixes with an autonomous QA matrix (117 tests, known gaps pinned honestly) and a unified agent benchmark (71/74 = 95.9%; permission and honest-fail 100%, 3 routing gaps named), plus docs/MASTER-SPEC.md, docs/AUTONOMOUS-AGENT-AUDIT-2026-12-18.md and docs/ALL-IN-ONE-ARCHITECTURE.md. Sandbox/unit proof only — Zain PC proof after the 80 installer. Previously 3.20.79: Chrome downloads check ("check what is on downloading in chrome" now reads the real Chrome downloads list via extension 1.6.14 — in-progress first with percent/paused, honest nothing-downloading plus recent done/interrupted, old extension gets a plain reload message, never a web lookup instead). Previously 3.20.78: Loyal 6GB local brain option (Settings > Model, free 6.16 GB download on your own PC, patched llama.cpp, keyless loopback, text-only honest limits, docs/LOYAL-6GB.md; repo + chat heading 'For better work, download Loyal 27B' click opens download, chat Model selector), startup apps check + online safe-to-turn-off advice (real sign-in list, not running programs, app names never leave PC), poem in Notepad one panel with process-verified focus, English-only replies on every path including new-chat Stop. Previously 3.20.77: duplicate files + online safe-delete advice (read-only SHA-256 duplicate scan, keep copy marked, never deletes on an advice ask; explicit delete is permission-first, extras only, to Recycle Bin after re-hash), unused apps 6 months + online speed advice (honest unused/likely-unused buckets, startup-aware advice, nothing disabled or uninstalled), stable window size during work (floating pill/window no longer jumps), conversational understanding like a person (reads normal talk, context and follow-ups), force update (a newer Kelik is a required update, verified background download, one-tap install), and write a poem in Notepad types in Notepad (focus verified), TikTok reels continuous watch loop until stopped, English only everywhere (UI, Settings, chat/voice replies English only; Roman Urdu input still understood), Chrome one tab group reuse, self-healing auto-invoke, YouTube ad skip trusted-click fix, and security/privacy audit fixes (critical auth /verify bypass closed with legacy session revocation, independent learning/chat/robot consents, HTTPS-only account/model routes, OS-encrypted secrets at rest with 0600 files, search rate-limit + PII masking + private cache, dead privacy toggles enforced, redaction gaps closed; docs/PRIVACY-AUDIT-2026-12-18.md; Chrome extension 1.6.11, reload once). Previously 3.20.76: in-app auto-update (checks GitHub itself, background installer download with SHA-256 verification, one-tap Update now, settings/login/learning preserved, never auto-installs), self-healing (detect + diagnose a failure, hidden sanitised backend search, only allow-listed safe fixes, verify with a real health probe, rollback if worse, verified heals learned, circuit breaker), compared search providers (Exa + Tavily + Brave + Serper server-side, answers clustered, highest agreement percentage wins, ties by source quality, free-source fallback with no faked decision; live needs site deploy + server keys), video-editing decisions (sampled frames cluster into scenes, effects matched to scene+style with scored reasons and only >=55% applied, cuts snap to music beats, music ducks under speech, CapCut/generic editor stage workflow clicking only matching on-screen labels, preview verification with specific fix steps). Previously 3.20.75: outcome planner next-step inference (goal + screen state -> next step -> verify -> continue, unknown apps like CapCut learned from visible buttons, never blind click), persistent recovery (multiple searched methods, varied strategies, checkpoint resume, no easy give-up), listening stream overlap + faster STT (partials/understanding/hearing overlap, sized Whisper context, anti-aliased downsample), Windows 11 readiness on real Windows (direct classify, per-check scripts, standard-user TPM/Secure Boot fallbacks, honest partial verdict). Previously 3.20.74: unknown/out-of-box PC tasks learn online then do (TPM/Secure Boot readiness), voice understanding faster, call echo smalltalk fixed, persistent PC session Ready pill, largest/oldest files both halves with sourced advice and no skill on partial. Previously 3.20.73: Zain PC fixes after 3.20.72 — combined PC+online tasks do both halves (Wi-Fi crowded/clear, GPU latest, private facts never leave PC), Notepad exact typed text verified in window, Kelik mascot icon in header/call/pill, YouTube ad skip direct button + Pasoori exact search, Vercel/GitHub multi-step verified to deployment status/release assets (skill only when verified), Chrome window never resized (extension 1.6.8, reload once), learning loop actually learns (hidden search -> apply -> verify -> save -> reuse with no search), battery health hidden-search terminal, MCP approve list stays open, realtime speech-to-text partials + auto-send on pause, call voice reply fixed, website design variety (3 layout archetypes), 3D scene exact colour/object, reminder delivery with notification, ChatGPT workflow phases 1-5 (task record/audit, agent contract, common verification, planner, release gate; existing features preserved). Previously 3.20.72: Zain PC fixes after 3.20.71 — Vercel multi-step exact project click (wake-word no longer eats the project name), Canva poster image shown in chat, GPU/driver and Wi-Fi signal/channel answered from the terminal (search-then-execute, nothing typed in Windows search), song-change follow-up by bare name, Chrome window size kept, mobile 12 games scroll + English UI (Urdu only in chat replies), Roman Urdu website briefs build in chat, relative reminders (2 minute baad), files download in chat, robot action and Library open from chat, extension 1.6.7 (reload once). Previously 3.20.71: long master-prompt website briefs build every named page in chat (Apex Driving Academy 12 pages, prices/colours verified on pages), chat website editing with undo (price/colour/headline/add-remove page, rebuilt + verified), no Studio tab on desktop — Browser tab opens Kelik Browser instead, Canva MCP design routing, action-priority/exact-click, guardrails, error-recovery search, extension 1.6.6. Previously 3.20.70: 3D scene maker (describe in English/Roman Urdu, tiny Three.js diorama preview + downloadable single-file HTML that works offline); two-player games vs Kelik on a separate click-only game screen (tic-tac-toe, chess with Easy/Medium/Hard/Expert level, dice race, clickable number guessing); Design D dark UI everywhere with dark/light toggle in hamburger, centred mascot, monitor opens Kelik Browser, full-width fixed chat; long-term memory on this PC; assistant features (schedules/reminders, email/calendar drafts, file creation with self-check, background jobs); voice call faster and no longer stops mid-speech; web conversation fixed (greetings/identity answered by Kelik itself, kyun explains the real reason); named sites open directly in Chrome with short replies; favicon. Previously 3.20.69: browser games Kelik plays itself (2048, Words of Wonders, jigsaw) with its own visible cursor; Live Mode (skydive) annotations; Robot Simulator with Mini 6.8 robot commands, offline pose/face detection, wave/nod/dance-copy/music-beat and the approved avatar (simulator only, no real robot); London gym website prompt fix; desktop installer packaging restored (games/skydive/robot/avatar/vendor inside app.asar); extension 1.6.4 (reload once). Kelik Review for other stacks (kelik review/fix/proof CLI + MCP tools); terminal PC agent with decision routing and error recovery (scope lock lifted, permission card for dangerous work, passwords/payments never). Watch & Learn / 400-video search stay out of the real desktop app. Previously 3.20.65: chat/browser routing fixed (subscribe, change song, transfer/goal prompts answered correctly); Canva MCP OAuth sign-in and Exa MCP search in chat; website details collected in chat with no automatic Studio, trained design wired into real .kelik output; Studio Design Ideas picker; VS Code Kelik agent + extension; browser benchmark sandbox 150/153 (live/Zain-PC proof still required); extension 1.6.3 (reload once). Previously 3.20.64: all Zain fixes bundled. New in 3.20.55: destination phrases never enter the search box ("play pasoori in kelik browser" searches only "pasoori song"; in chrome / on youtube / kelik browser mein likewise, every route); Kelik mouse cursor visible in Chrome (shadow-DOM host page CSS cannot hide, timer glide, shown on every command, watchdog re-attaches). Previously 3.20.54: realtime cursor painting ("paint a cat" generates the picture, then the brush cursor paints it stroke by stroke on the chat canvas; Stop, Paint again and Download PNG); image attach always routes to a vision route whatever the text brain is; secure-card password flow fills the highlighted password field and continues (never stored, logged or shown in chat); Google sign-in routes to your own Chrome via the paired extension (Google blocks embedded browsers) with pairing that survives restart and update; login screen in the cream/coral/green redesign with the Kelik mascot. Previously 3.20.53: Facebook/email login-box combined commands fill the email step-by-step and never type the password; secure-entry card is absolute bottom-left above the message bar until the user selects, never under the browser. Previously 3.20.52: combined commands split into visible steps on every site (open the named site, then mouse, click, type, search, verify; ads skipped when possible and the requested song verified playing before Kelik says done); standard NW cursor; voice call only for now (video call removed) with stronger echo suppression; chat auto-scrolls on send and receive and duplicate message bubbles are fixed. Previously 3.20.51: Browser agent fixes and consent-based Thursday learning: Chrome mentioned in a command is the place, not the action; form fill with visible cursor (password stays your step); learning retries differently, applies corrections and repeats yesterday's work; clean command replies, no raw shell text. Optional, off by default: share masked chat text so Kelik Mini can train every Thursday, then raw chats are deleted (max 14 days); turn off and delete pending chats any time. Previously 3.20.50: desktop starts, camera answers, direct owner answers. New in 3.20.50: knowledge and memory — Kelik answers Kelik questions from its own documentation with sources and never guesses, long-term memory only with your consent and deletable any time; faster hearing (the hearing model stays loaded); reminders, file and PDF summaries and project resume; chat history sidebar from the hamburger button; web Agent buttons fixed. Previously 3.20.48: Kelik Mini v6.6 (34,747 examples, 1,189,411 parameters, external held-out 83.18%, search 76.82%, Urdu held-out 84.49%); echo suppression so Kelik does not stop on its own voice; visible gliding cursor clicks (Sign in, Subscribe, any video), camera fix, secure entry card at the bottom with OK button; verify-before-claiming so done is only said after checking; Chrome extension to work in your own Chrome with pairing code and Stop; unique per-brief website design with chat edits and 12+ pages; natural conversational replies; faster hearing; Gmail/Calendar/Drive/YouTube/Facebook browser-connect; point-to-colour in images (cursor on the red spot). Previously 3.20.47: the desktop app starts again — a startup-order bug that stopped 3.20.46 opening is fixed, with a regression test; live talk no longer posts camera snapshots into the chat (a snapshot is sent silently only when you ask about what Kelik can see, knowledge and maths questions answer normally); voice feels closer to realtime — shorter silence wait, a hearing indicator, speaking stops Kelik voice straight away, spoken replies stay short; who-is questions answer with a biography and source instead of a news headline, and correcting Kelik re-answers your original question; internet answers with source for trending and unknown questions, with ambiguous names asking which person you mean; clean user-facing errors with a redacted local error log; registration email verification code and forgot-password reset code in the app and on the website; Kelik Mini v6.4 (26,760 examples, 866,531 parameters, external held-out 82.11%, search 70.20%, Urdu held-out 81.44%; conversation 75.84% and booking 83.33% dipped versus v6.3 — not every area improved). Previously 3.20.46: no wake word — tap the call button and speak; English UI (Urdu reply only when you speak Urdu); mascot, clean chat bubbles and chat history on your PC; attach images/files, Kelik reads images and generates realistic images with a Download button; camera mode and live camera talk as a video-call overlay over chat; browser control handover (Take control / Give control to Kelik); Kelik account login; connectors framework for Gmail/Calendar/Drive/YouTube/Facebook (browser fallback until one-tap registration); Kelik Mini v6.3 with natural conversation and internet answers with source; Windows 10/11 PC routing (open-and-type, Windows search, Start-menu apps); no repeated replies; installer upgrades in place and ships hardened. Previously 3.20.45: voice commands always dispatch with an on-screen step log, immediate spoken acknowledgement and barge-in, Kelik Browser side panel, maths/questions routing, Kelik Mini v5 (98.97% real-mix held-out, 99.77% template). Previously 3.20.44: "open browser" opens Kelik Browser (plus a Browser button), desktop spoken replies always use Windows voice with a Test voice button, Groq default model fixed with account model list on Test API 404, Zee Developers credits and source-available licence (use allowed, copying/cloning not allowed). New in 3.20.43: a real hearing engine — Kelik listens with Whisper (base.en, offline on your own PC) instead of Windows dictation, which kept mis-hearing commands; first run downloads about 69 MB once with progress, then works offline, with the old Windows recognizer only as an honest fallback. The voice page shows the version and which engine is listening, plus Test my microphone (live level + what it heard) and Test mouse (pointer glides to the centre and back). Background noise with no wake word no longer gets spoken replies. Mouse/keyboard PowerShell scripts are sent encoded so Windows quoting cannot stop them, and Paint/Paint 3D/Notepad/Calculator launch through the Windows shell like the Start menu. MCP tool calls are time-bounded with an honest timeout error instead of hanging. Settings Test API button with plain working/wrong-key/no-key/quota/network result, secure entry card for the API key (masked, OS-encrypted when available, never shown back), Kelik Browser inside the desktop app with Kelik's own gliding cursor and Stop button (Settings → Browser: Kelik/Chrome/Edge/system; one window, tabs next). Web answers with source when Kelik has no answer, local learning from corrections (this PC only), opt-in Learn from my screen (off by default, indicator, delete-all, replay by name). Kelik Mini v3: 13,904 examples, 33 intents, 124,481 parameters, held-out 98.99% on 2,086 unseen same-distribution examples, unknown-noise intent, free/offline. Previously, 3.20.42 was: hears clearly, does it, always replies — hears clearly, does it, always replies — wider command grammar + mis-hearing correction, everyday commands execute with no model key (Kelik Mini v2: 8,538 examples, 24 intents, slots, clarification), spoken replies via Windows voice when the app has no browser voice. Previously, 3.20.41 was: real agent, not shortcuts — choose a model in Settings (Gemini/Groq free keys, OpenAI, Claude, OpenRouter, Ollama local) and Kelik screenshots your screen, the model thinks, Kelik glides the mouse/clicks/types/opens apps step by step, screenshots again to check, and repeats until done (risky steps ask once; passwords/payments never). `kelik agent "<goal>"` does the same from the terminal. The language gains the declarative `AGENT` task construct (GOAL/ALLOW/MAXSTEPS/CONFIRM/LABEL, KL3185; payment/login tools do not exist). MCP `kelik_generate` returns a downloadable ZIP attachment (compiled site + sources + attached images); connected agents supply website images as attachments — Kelik does not generate photos, and an agent that cannot make images must tell the user plainly. Previously, 3.20.40 was: hearing never dies — the Windows listening script is sent base64-encoded so quoting cannot stop the recognizer, a failed command grammar falls back to plain dictation with the real Windows reason shown, the voice page shows what it heard, clear commands work without the wake word, and a microphone error no longer stops listening. Previously, 3.20.39 was: voice hearing accuracy on Windows (Kelik command grammar + alternates with confidence + wake-word mis-hearing tolerance, so "Kelik, close Chrome" is heard and runs with no permission card), close-app voice command (close/shut/Chrome band karo, graceful — never force-kill), mouse click/double-click/right-click/scroll/move-to-centre-or-corner, and an API key field in Settings saved only in the local settings file on your own computer (never sent to Kelik, never shown back, never in a backup; Gemini/Groq free keys listed). Previously, 3.20.38 was: Alexa-style voice — always listening for the wake word "Kelik" (no tap), everyday actions run with no permission card, songs actually play on YouTube with autoplay. Previously, 3.20.37 was: voice actions really run and report the result in the app (desktop + `kelik voice-app` in Chrome); Windows GUI apps launch detached. Previously, 3.20.36 was: real execution of approved voice plans on your PC (open apps/websites, search, songs, files read/write/trash, commands with output, winget install, website starter, Windows mouse click and typing; passwords and payments always refused) and permission once only — Allow once / Deny, grant spent immediately, Kelik asks again next time. Previously, 3.20.35 was: desktop voice actually hears — the app listens with Windows' built-in speech recognizer (free, offline) instead of Electron's browser speech, which has no service behind it; Settings open as a graphical page inside Kelik (Voice, Permissions, Language, Theme, Model picker, Shortcut, Privacy, Backup, History, Account), never the raw JSON file in VS Code. Previously, 3.20.34 was: Builder plus button — a plus bar under every section and a plus on every element add a block inside that section, container or element (Container first, with search; elements that cannot hold blocks get add-after), no dragging needed, same words in localhost and hosted Studio; plus 3-column and 4-column row blocks (101 palette blocks). Previously, 3.20.33 was: desktop installer fixed — the packaged app now ships a `type: module` marker with its bundled voice build, so it no longer fails on start with "Cannot use import statement outside a module". Previously, 3.20.32 was: Kelik Mini, Kelik's own small model trained from scratch for free (19,952 parameters, 4,563 English + Roman Urdu examples, offline intent understanding via `kelik model "..."` / `predictKelikIntent`; a small intent model, not a large language model). Previously, 3.20.31 was: desktop shortcut (CmdOrCtrl+Shift+K), notifications, auto-update check (notify + download, never silent install), screen capture only after permission, mouse plan, play a song on YouTube after permission, network devices list (name/IP/online), and Settings — voice, permissions, language, theme, model, shortcut, privacy, backup, history, account (local only, no raw API keys stored). Previously, 3.20.30 was: Kelik desktop app — the Kelik Voice interface in its own window named Kelik (`kelik desktop`, or the installer: Windows Kelik-Setup, macOS dmg, Linux AppImage; installers build on each operating system in CI). Tap the microphone, speak English, Kelik answers out loud and asks permission before using your PC; your voice session and permissions stay on your computer. Full walkthrough: [docs/TUTORIAL.md](docs/TUTORIAL.md). 3.20.29 was: Try Kelik playground fixed — the clean-URL rewriter no longer corrupts JavaScript `URL.revokeObjectURL(...)` while rewriting CSS `url()` references, so the in-browser compiler loads and compiles again instead of sitting on "Loading the Kelik compiler…". 3.20.28 was: Kelik Voice interface (`kelik voice-app`) — tap the microphone, speak full English, Kelik answers out loud and asks permission (Allow once / This session / Always / Deny, by voice or button) before using your PC. 3.20.27 was: Kelik AI agent framework — project memory, self-debug, regression guard, requirement verification, database intelligence, multi-agent plans, audits — plus PC-use permissions (the agent never uses your computer without a grant). 3.20.26 was: one Studio, exact words — same 39 tabs, headings, button words, placeholders and clean URLs in localhost and hosted, duplicate hosted screens split into their own screens, Live API connects through Studio on localhost with no address to type. 3.20.25 was: Studio parity and QA fixes: applying a second theme replaces the first cleanly (never overlaps), menus add reliably in localhost, the Builder offers both Inside Studio and Full page layouts in both Studios, the Studio design is clearer and identical in localhost and hosted (parity-lock guarded), and dashboard links, sidebar icons, tab titles and form labels from the full QA walk are fixed. 3.20.24 was: Live API — content, products and orders in your own MySQL/Postgres database update the published static site without rebuilding or redeploying, edited from the same Live API screen in both Studios (localhost + hosted), placed on pages with `LIVECONTENT "slug"`; checkout orders are priced server-side from the database and stay private to owner/editor logins. Clean URLs everywhere: `/about/`, `/prices/`, `/blog/post/` — no `.html` in the address, with old `.html` links redirected. 3.20.23 was: install-time setup — database and site details are asked once at install, never again after opening; Google Reviews plugin (real reviews, EXCELLENT header, carousel); global custom CSS for the whole website with the responsive container/col system shipped by default; your own custom fonts (upload) plus the full Google Fonts list with full weights; Floating WhatsApp and Photo-card-with-badge Builder blocks; full-bleed sections truly edge-to-edge and header social icons no longer clipped. 3.20.22 was: menus apply fixed, header/footer columns selectable with class/CSS, flex-row col-1..col-12 utility classes, container/section width (full or custom) applies, multiple headers/footers with per-page assignment, mobile breakpoint unified at 760px. 3.20.21 was: Studio design depth, content carousel, social SVG icons, map embed, nested-nav hamburger. 3.20.20 was: header/footer save fixed (design no longer spliced into the layout STYLE block), Create Website is optional — answer questions, start blank, or build your own theme, no required fields, created sites open immediately and editing works without a database; custom CSS actually applies (Builder element CSS wins over inline props, header/footer class/CSS saved through the API); Builder Words save fixed. 3.20.19 was: Builder heading is just a heading (no forced supporting line), delete one element without deleting its block, Section/Container are the first palette elements and palette blocks dropped on them nest inside; plus the create-website WhatsApp fix — blank optional fields no longer block creation, WhatsApp field added to both Studios, numbers normalised (+/00/spaces/plain number), friendly errors. 3.20.17 was: Header Builder + Footer Builder — design your own custom header/footer, drag logo/menu/search/cart/social/button/text/image into columns, sticky/transparent, colours/spacing, mobile hamburger settings, applies to every page; theme header/footer is only the starting point. 3.20.16 was: display conditions and popup triggers/rules, align-self/order/mask and gradient/font pickers, full-page Builder canvas with zoom, themes that restructure the homepage with their own generated images. 3.20.15 was: a Builder anyone can use — drag blocks onto the page, section handles, replace photos by clicking, start by describing your business or importing a website address; and six complete themes, each with its own layout, header, footer, sections, images and type.
website — the shared layout (defined once in Studio Appearance →
Site editor / Head & Footer) now applies automatically to every
page, post, archive, single, 404, search and shop page; editing
it once updates all pages, a page hides it only explicitly with
`LAYOUT "none"`, and a page's own duplicate HEADER/FOOTER never
doubles the site chrome. 3.20.12 was: 69 Builder blocks, repeater/group/
relationship fields, entry pages, sending booking reminders,
real Trash, hosted Studio server connect. 3.20.11 was: Studio depth release — Appearance grouping (Themes/
Customizer/Menus/Widgets/Global Styles/Head & Footer), Posts
admin depth, Dashboard home, custom content types/taxonomies/
fields, Builder navigator/history/inline editing, motion +
position CSS controls, QUERY loop block and 19 new palette
blocks (41 total), font library, media edit, theme
install/upload/child/preview, booking reminders — in both
Studios. 3.20.10 was the Studio parity release — Builder nested
element styling, per-side spacing, background image and
flex/grid controls and per-device visibility; sections/patterns
library, synced blocks, global styles, menus, widget areas,
site settings and permalinks/redirects; users/roles, comments
moderation, posts/media depth and whole-site export/import;
SEO, booking, form builder, content REST API and site health
screens — in both Studios.
New in 3.20:
language layer — the speed budget now measures **total page
weight** (document + measured local subresources such as images
and fonts + asset-variant bytes), so `BUDGET` is a contract on
what a visitor actually downloads: over-budget fails KL3022
naming the largest contributors, near-limit warns KL3023,
request overruns fail KL3085 naming the URLs, and a local file
the build cannot measure fails KL3022 instead of counting as
zero (behaviour change). The proof record carries the weight
claim, `kelik verify` recomputes it, and the new shareable
**proof report** (`kelik build --proof-report`,
`kelik verify <dir> --report`, MCP `kelik_proof_report`, the 8th
MCP tool) renders one self-contained page of every recomputed
guarantee — failures shown as failures. CMS/Studio layer — a
**form inbox** (enquiries with new/replied/done status,
role-gated by the dedicated `manage-enquiries` permission;
viewer read-only; local vs backend rows labelled honestly, and
a Web3Forms form is stated to deliver to email and not read
back) and **version history with verify-gated rollback**
(snapshot on publish; a restore that fails verify keeps the
current version untouched). The public extensions registry
exists today as a prepared, publish-ready copy in this repo
(`docs/kelik-extensions-repo/`: two gauntlet-verified
extensions, hash-pinned zips + index) — publishing that folder
as its own repository is the remaining step, so treat any
"live marketplace" reading as planned, not shipped (see
docs/PLUGINS.md §6). Figma import fidelity improves (footer pattern,
stats overlap, geometry padding — closer, never claimed
pixel-perfect). New in 3.19:
language layer — shop parity constructs (§13.23): variable
products (attributes/variations with per-variation price and
stock), categories/tags with catalogue search/filter/sort,
shipping zones/methods/classes, tax classes/rates with incl/excl
display, coupon limits, custom checkout fields, display-currency
rates, downloadable/virtual products, verified-buyer reviews,
related/upsell/cross-sell and consent-gated abandoned-cart
snapshots (KL3167–KL3172, integer-exact totals). CMS/Studio
layer — Kelik Builder, the visual page builder inside Studio
(block palette, drag-and-drop, property panel, undo/redo,
verify-gated publish), and Studio Shop screens for customers,
sales reports with CSV, refunds, review moderation and
abandoned carts, all role-gated (owner/editor/viewer). New in
3.18: Studio Shop
is editable (add/edit products and discount codes through the
build gate), customer accounts get a real sign-in/sign-up +
guest-checkout UI wired to the merchant's own AUTH backend,
Studio gains SMTP settings with a test-email route, an
update-available banner with a verify-gated switch plan, and a
custom-domain DNS wizard with live propagation checks; the
Studio browser bundle builds clean again so SHOP compiles in
preview, media variants group under one photo, and the Publish
screen no longer errors on open. New in 3.17: Kelik Shop —
e-commerce with guarantees (shown price = charged price, stock 0
cannot be ordered, no dead checkout), cart, discount codes,
Stripe/PayPal hosted checkout, Cash on Delivery and WhatsApp
order, Studio Shop & Team tab with orders inbox and low-stock
flags, team roles (owner/editor/viewer) and optional customer
accounts with guest checkout always available. New in 3.14: Studio
Database Choice — the owner picks GitHub, Supabase, MySQL,
Postgres or Local per site; MySQL/Postgres use Kelik's
5-minute database setup (Database name, Username, Password,
Database host, Table prefix) with additive-only prefixed
tables, parameterised queries throughout, credentials held
server-side, verified backend switches, and a health panel
(docs/DATABASES.md). 3.13 added the Studio Power Pack —
themes with a contrast guarantee, a blog CMS with scheduled
posts that cannot leak early, a media library with automatic
responsive sizes, one-click extensions behind the build gate,
and a menus editor (docs/STUDIO-POWER.md). The Plugin SDK
(spec 3.15) lets anyone build and publish extensions:
declarative packages with typed settings, data schemas and
a permissions declaration Kelik audits before install —
`kelik create-extension`, `kelik extension test`, Studio
Community plugins with a plain-language permissions screen,
and a hash-pinned marketplace (docs/PLUGINS.md).

## The engine loop

```sh
kelik brief validate brief.json        # structured KB diagnostics
kelik generate --brief brief.json --out my-site
kelik repair my-site                   # apply compiler machine fixes
kelik qa my-site                       # static + visual QA, screenshots
kelik deploy --target vercel my-site   # or --target github-pages
kelik tools                            # MCP-style manifest for AI agents
kelik mcp                              # MCP server (stdio) — agents call Kelik as a tool
```

Generation is templates + rules over the brief (industry packs for
driving schools, trades, restaurants, salons and generic businesses) —
no LLM runs inside the compiler, and the same brief always produces a
byte-identical site. Prices and facts come only from the brief: missing
data becomes a TODO report, never an invented claim. Full architecture:
[`docs/ENGINE.md`](docs/ENGINE.md); worked example:
[`examples/engine-demo/`](examples/engine-demo/).

Why that matters, in order:

1. **Safe by construction.** Kelik has a *closed vocabulary*: the complete
   set of commands, properties, actions and input types is fixed and
   published in `grammar.json`. Author text is always a quoted string the
   compiler escapes for its context, URLs pass an allowlist (`http:`,
   `https:`, `mailto:`, `tel:`, relative — `javascript:` is a compile
   error), and there is no arbitrary JavaScript in Kelik source. An agent
   writing Kelik **cannot emit broken markup, unclosed tags, or script
   injection** — those are unrepresentable, not merely discouraged.
   (Programmatic `plugin:NAME` renderers are the deliberate exception:
   trusted local code whose `renderHtml()` output is inserted as-is.
   Declarative extension packages run no code and cannot emit raw
   HTML — see Security below.)
2. **Deterministic output.** Same source + same options → byte-identical
   file, every run, proof record included. Diffs and caches are
   trustworthy.
3. **Structured errors with machine-applicable fixes.** Every problem is a
   diagnostic with a stable code (`KL3002`, …), an exact source span, and
   for many errors a `fix` of concrete text edits an agent applies and
   re-checks. Agent output either compiles or fails fixably — never
   silently half-works.
4. **Verifiable output.** Every compiled page embeds a proof record
   (sizes, build hash, visible/mirror text hashes, request count,
   accessibility checks, budget compliance). Anyone can run
   `kelik verify page.html` and recompute every claim from the file
   itself. A page can also carry a weight contract (`BUDGET "20KB"`) the
   compiler enforces at build time.
5. **Lightweight.** Output is a single file with only-needed CSS, system
   fonts, and zero JavaScript unless a button carries an action. A plain
   page is **2,351 bytes** including its proof record (measured below).
   Lightweight is a real benefit, but it is the supporting claim — the
   four points above are the reason Kelik exists.

Kelik was created by Zain (Zee Developers). The language is specified in
[`docs/SPEC.md`](docs/SPEC.md) (spec 3.20); the compiler in this
repo is version 3.20.78 (npm publish — see above).

Nothing here is claimed on trust: features ship behind the test suite,
deterministic proof records and QA gates described below, and
the honest-gap documents (docs/BUILDER-GAP.md,
docs/ROBUSTNESS.md) record what is weak or missing.

## VS Code

Install the Kelik extension from `editors/vscode/kelik-3.20.78.vsix`
(Extensions → Install from VSIX…), or `code --install-extension
editors/vscode/kelik-3.20.78.vsix`. The repo also ships a ready
agent at `.github/agents/kelik.agent.md` and an MCP config example
for VS Code — see [docs/VSCODE.md](docs/VSCODE.md). Marketplace
listing is not verified live; the VSIX is the install route.

## Quick start

From npm (published `latest`, currently 3.20.65):

```sh
npm install -g kelik
kelik compile your-page.kelik
kelik editor        # Kelik Studio on localhost
```

From this repo (3.20.78):

```sh
npm install
npm run build
node dist/cli.js compile examples/zee-developers.kelik
# -> zee-developers.html  (html target, the default since spec 2.0)
```

Pin a page to the canvas target in its `HEAD`, or per compile:

```kelik
HEAD
    TITLE "My Page"
    TARGET "canvas"
END HEAD
```

```sh
node dist/cli.js compile examples/zee-developers.kelik --target canvas
node dist/cli.js check examples/contact.kelik          # diagnostics, no output written
node dist/cli.js verify zee-developers.html            # recompute the proof record
node dist/cli.js build                                 # build a kelik.json project
```

Target selection order: `--target` flag (or `kelik.json` `"target"`)
→ the page's `HEAD TARGET` → **`html`**. An invalid `TARGET` value is
error KL3024 with a fix.

**Migrating from 1.x/2.x:** spec 2.0's breaking change was the
default target; spec 3.0's is layout geometry — background bands
now bleed edge-to-edge and the content column defaults to 860px.
Older files still compile. Add `TARGET "canvas"` to keep 1.x canvas
output; nest a band in a `DIV` for the old inset look, or set
`STYLE WIDTH "1100px"` for the old HTML measure. `kelik migrate
<file>` reports this per file, and compiling an older-major file
warns KL3016 with the same notes.

## Two output targets

### HTML target (default)

Semantic HTML + inline CSS, with a tiny action runtime only when the
page uses actions. Native text selection, native form controls, full
assistive-technology support, the smallest bytes. **This is the
recommended target for SEO-critical pages** — it is a full DOM with
zero hidden-text risk.

### Canvas target (`TARGET "canvas"` or `--target canvas`)

A hybrid document: a minimal shell whose visible layer is a `<canvas>`
drawn entirely by generated JavaScript (layout, text, hit-testing,
scrolling, forms), plus:

- a **visually-hidden semantic mirror** (`.kelik-mirror`) containing the
  *identical* content as real HTML with native landmarks
  (`header`/`nav`/`main`/`footer`), headings, links, image alt text and
  real labelled form controls — hidden with the CSS clip technique,
  never `display:none`;
- a built-in **Reader view** button that swaps the canvas for that same
  mirror rendered visibly (text selection, find-in-page, screen-reader
  parity), and back — one content source, so the two views can never
  diverge;
- full **keyboard support**: Tab/Shift-Tab traverse links, buttons,
  inputs and videos in reading order with a drawn focus outline,
  Enter/Space activate, and Tab past either end reaches the Reader
  view button;
- `<title>`/meta/JSON-LD from `HEAD`, and a `<noscript>` fallback that
  un-hides the mirror.

Canvas costs more bytes (fixed runtime, measured below) and drawn text
is selectable only in Reader view. Choose it when you want identical,
compiler-controlled rendering everywhere; choose HTML for native
behaviour and the smallest, safest-for-SEO output.

## Layout (v3.0)

Spec 3.0 makes real-world page geometry expressible on both targets:

- **Full-bleed bands.** A page-flow `HEADER`, `SECTION` or `FOOTER`
  with a `BACKGROUND` (colour or `linear-gradient(...)`) or
  `BACKGROUNDIMAGE` spans the full viewport width; its content stays
  in the centred column. Nest the band in a `DIV` when you want an
  inset box instead.
- **Content width.** Page-level `WIDTH "1100px"` in `STYLE` sets the
  column (480–1600px; default 860px) for the canvas column, the HTML
  `.wrap`, and the sidebar layout's main column.
- **Columns.** `COLUMNS` lays 2–4 `DIV`/`SECTION` children side by
  side (equal widths, `GAP` gutter) at ≥760px and stacks them below.
  Reading order, focus order and the mirror follow column order.
- **Instance props.** Leading style lines inside a container style
  that one instance (`BACKGROUND`, `PADDING`, `RADIUS`, `BORDER`,
  `SHADOW "card"|"soft"`, margins, …), overriding its element rule —
  how hero, card and call-to-action sections differ on one page.
- **Carousel.** `CAROUSEL` of `SLIDE` blocks (`SOURCE`/`ALT`/
  `CAPTION`) with arrows, dots, five-second auto-advance pausing on
  hover/focus, uniform cover `HEIGHT`, and `VISIBLE "3"` slides per
  view on wide screens.
- **Heroes and media.** `BACKGROUNDIMAGE` + `OVERLAY` + `BGALT` for
  photo heroes; `IMAGE RADIUS` for rounded corners; `IMAGE HEIGHT`
  for cover-cropped uniform photos (`POSITION "top"` anchors the
  crop); an `IMAGE` followed by `TEXT` is the caption pattern.
- **Calls to action.** `LINK` with `BACKGROUND` renders as a pill
  (for `tel:`/`https:` actions); `BUTTON VARIANT "outline"|"pill"`
  and `WIDTH "full"` cover the rest. `HEADER` with `STICKY "true"`
  pins while scrolling.

```kelik
STYLE
    WIDTH "1100px"
END STYLE
BODY
    SECTION
        BACKGROUND "linear-gradient(160deg,#022976,#01173f 55%,#010a1e)"
        PADDING "56px 0px"
        H1 "Learn. Drive. Succeed."
        COLUMNS
            DIV
                LINK
                    TEXT "Call now"
                    URL "tel:+44 7700 900123"
                    BACKGROUND "#d90416"
                    WIDTH "full"
                END
            END
            DIV
                LINK
                    TEXT "WhatsApp us"
                    URL "https://wa.me/447700900123"
                    BACKGROUND "#1faa55"
                    WIDTH "full"
                END
            END
        END
    END
    COLUMNS
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Patient tuition"
            P "Calm, structured lessons."
        END
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Test routes"
            P "Local routes, practised properly."
        END
        DIV
            BACKGROUND "linear-gradient(170deg,#102f63,#0d2b5c)"
            RADIUS "18px"
            PADDING "26px"
            SHADOW "soft"
            H3 "Mock tests"
            P "A full mock before the real thing."
        END
    END
END BODY
```

The full worked example is
[`examples/layout.kelik`](examples/layout.kelik) (sticky header,
photo hero, three-column cards, carousel, rounded cover image);
screenshots are in `docs/screenshots/layout-desktop.png`,
`layout-mobile.png` and `layout-tutorial.png`. Layout mistakes are
diagnostics, not silent breakage: KL3025 (columns/carousel/sticky
placement), KL3026 (invalid sizes, with fixes), KL3027 (hero image
without `BGALT`).

## Click-to-Edit (v2.1)

Compile a page editable, click any text in the browser, type, and
save the updated `.kelik` source — the round-trip is mechanical:
each editable element carries a source span pointing at its string
literal, and a commit replaces exactly that literal (with proper
escaping), so the downloaded source is always a valid Kelik program.

```bash
kelik compile examples/edit-demo.kelik --edit
# -> edit-demo.edit.html  (canvas target, edit mode)
```

Open `edit-demo.edit.html`, click a heading, paragraph, list item,
table cell, link or button text, and edit it in place (Enter
commits, Esc cancels, Tab moves through the page's text in reading
order, Enter on focused text opens its editor). The toolbar's
**Save .kelik** downloads the updated source; recompile it for a
fresh proof record. **Copy source** and **Reset** do what they say,
and a dirty indicator tracks unsaved changes.

- `HEAD EDIT TRUE` makes every compile of a page an edit compile;
  `--edit` does it for one compile. Editing is a canvas feature, so
  edit mode selects the canvas target — if the page declares
  `TARGET "html"`, the CLI prints a note that edit mode overrides it.
- Editing is **text-only** in v1: blocks cannot be added, removed or
  reordered, and styles/URLs are not editable. Elements whose text
  has no source literal (a link defaulting to its URL, the proof
  badge) are not editable.
- Edit pages carry a valid proof (`kelik verify` passes unedited);
  after in-browser edits, recompile the saved source. Budgets count
  the edit runtime (reported as the `edit-runtime` part).
- Normal compiles are unaffected: no edit runtime is emitted, and
  output matches the current spec apart from proof version fields.

![Click-to-Edit: the edit-demo page with its toolbar and an open heading editor](docs/screenshots/edit-mode.png)

## EXPLAIN mode (v2.2)

`kelik explain page.kelik` prints a plain-English walkthrough of a
page: what it says, how it is structured, what it costs, and what
to fix. Everything in it is measured — compiled sizes for both
targets, WCAG contrast ratios from the proof record, the real
heading outline — and its suggestions come only from checks that
actually failed, each with the Kelik snippet that fixes it. A file
with compile errors still gets a walkthrough of what the parser
recovered, with plain-English "what to do" guidance per error.

```sh
kelik explain examples/zee-developers.kelik
```

Real output (excerpt):

```
# Explain: examples/zee-developers.kelik

## Page summary

- Title: "Zee Developers | Web Design"
- Description: "Professional website development services"
- Target: html (the default: native semantics, smallest output, recommended for SEO-critical pages)
- Sizes: html 4,944 bytes, canvas 45,095 bytes (no BUDGET set).
- Reading: 2 paragraphs, about 27 words — roughly 1 minute to read.

## Structure

- A header at the top of the page with 3 links.
- The main content area headed "We Build Modern Websites", with 1 paragraph, 1 image, 1 button, 3 list items.
- A footer at the bottom of the page with 1 paragraph.
- In total: 1 list (3 items), 1 image.

## Heading outline

- H1 We Build Modern Websites
  - H2 Our Services
…
## Suggestions

1. The button colour pair #ffffff on #1677ff measures 4.1:1, below the WCAG 4.5:1 minimum for body text — some readers will struggle to read it. #000000 on the same background passes.
   Fix:
     STYLE
         BUTTON
             COLOR "#000000"
         END
     END STYLE
2. The image /images/website.jpg declares no WIDTH, so the page layout shifts when it loads. Reserving its width keeps text still.
```

`kelik explain --json` emits the same report as structured JSON
(title, target, sizes, budget, outline, blocks, forms, links,
style/contrast, checks, suggestions, diagnostics — schema in
SPEC §13.2), and `explain()`/`renderExplainText()` expose it in
the API. Diagnostics and explain headings can be localised with
`--lang` (English complete; Urdu is a stub locale proving the
mechanism — untranslated messages fall back to English and are
marked `fallback` in JSON):

```sh
kelik check page.kelik --lang ur --json
kelik explain page.kelik --lang ur
```

## Voice authoring (v2.3)

`kelik voice` turns spoken-style commands into Kelik source with a
deterministic, rule-based parser — no AI, no network, works offline.
You (or a speech-to-text tool) supply the transcript as text; the
parser understands commands, and the generated page is checked
before it is written.

```sh
kelik voice --transcript examples/voice-demo.txt   # writes my-bakery.kelik
kelik voice --help                                  # every understood command
```

A real transcript → output pair:

```text
create a page called My Bakery
set the description to Fresh bread baked daily
add a heading Welcome to My Bakery
add a list with items Sourdough, Croissants and Cakes
add a dark button Order Now
make the heading kelik green
add a contact form
set a budget of 20 KB
```

```kelik
PAGE "My Bakery"

HEAD
    TITLE "My Bakery"
    DESCRIPTION "Fresh bread baked daily"
    BUDGET "20KB"
END HEAD

STYLE
    H1
        COLOR "#04AA6D"
    END
    …
END STYLE

BODY
    H1 "Welcome to My Bakery"
    LIST
        ITEM "Sourdough"
        ITEM "Croissants"
        ITEM "Cakes"
    END
    BUTTON
        TEXT "Order Now"
        VARIANT "dark"
    END
    FORM "Contact Form"
        …
    END
END BODY

END PAGE
```

(The full pair is committed: [`examples/voice-demo.txt`](examples/voice-demo.txt)
→ [`examples/voice-demo.kelik`](examples/voice-demo.kelik), 16 commands,
checks clean, compiles inside its 20KB budget.)
Ununderstood lines never abort the run: they are reported with a
reason and the closest understood command, the rest still generates
a page, and the exit code distinguishes clean (0) from partial (1).

**Can Kelik listen?** The microphone half lives in Kelik Studio
(browser Web Speech API → transcript → this same parser); the
contract is specified now, Studio comes later. **"Make a website
like this"?** Free-form descriptions are the AI-agent path
(`grammar.json` + [`docs/AGENTS.md`](docs/AGENTS.md) + the
check/explain/verify loop) — the deterministic parser does not
understand descriptions, and says so. All three paths are
documented honestly in [`docs/VOICE.md`](docs/VOICE.md), including
the Zarvik alias commands (`keli page …`) with their guide
citations. API: `voiceToKelik(transcript)` →
`{ source, diagnostics, skipped, ok, partial, … }`.

## SEO: what we know and what we are measuring

- **HTML target:** ordinary semantic HTML. Nothing hidden, nothing
  unusual for a crawler to process. Use it when search matters most.
- **Canvas target:** the mirror makes the page **indexable** — a crawler
  can read the same headings, paragraphs, links and alt text a visitor
  sees drawn, because the mirror text is identical to the visible
  content by construction. That is an accessibility pattern (the text
  equivalent of the canvas, like `alt` text for an image), not
  cloaking, and the equivalence is machine-verifiable: the proof record
  hashes both texts and `kelik verify` recomputes them. The proof
  guarantees the mirror matches the canvas — it is **not** a guarantee
  from Google about indexing or ranking.
- **What we do not claim:** ranking equivalence between canvas and HTML
  output. Indexable is not the same as ranking the same; ranking
  depends on relevance, links, authority and many other factors.
  Whether search engines extract canvas-mirror content as completely
  as HTML content is an empirical question, and Kelik ships the
  measuring instrument instead of an assertion:
  [`examples/seo-test/`](examples/seo-test/README.md) contains two
  identical-content pages (one per target) and a Search Console
  comparison protocol (URL Inspection rendered HTML, heading
  extraction, exact-phrase indexing, 7/28-day repeats, success
  criteria).

## Commercial readiness — what Kelik is for today

Kelik's direction is a complete AI Website Generation Engine
(brief → generate → repair → QA → deploy), and the language now
covers the full shape of a small-business website: multi-page
projects with shared layouts and design tokens, working contact
forms that deliver to an inbox (Web3Forms or any https endpoint,
with a honeypot and honest success/error states), GA4 analytics,
schema.org LocalBusiness structured data, and — for simple record
keeping — Kelik Data on GitHub or Supabase. Output is static,
deterministic and proof-verified, so an agent (or a person) can
build, check and ship a site with evidence at every step.

What that means in practice:

- **Landing pages and small-business sites: yes.** Service
  businesses, trades, driving schools, restaurants, salons,
  portfolios — the engine's industry packs cover these shapes,
  and the language expresses them without hand-written HTML/CSS.
  Forms deliver, pages share one layout, SEO basics (titles,
  descriptions, structured data, sitemap) are built in.
- **Shops and complex applications: no.** There is no cart,
  checkout, user-account system, or arbitrary application logic,
  and the closed vocabulary deliberately excludes custom
  JavaScript. A full e-commerce platform (or a real app framework)
  remains the right tool for e-commerce and anything needing
  payments, memberships or bespoke interactivity beyond the
  built-in safe interactions.
- **Client production work: judge per project.** Kelik sites are
  static files with no CMS — a client who must edit content
  themselves needs either the engine loop (an agent edits the
  brief/source and redeploys), Click-to-Edit for text tweaks, or
  a CMS platform. For hands-off client editing today, a mature
  CMS platform is still the safer recommendation; Kelik fits
  agent-maintained sites, landing pages and generated microsites.

## What Kelik is not

- **Not a general HTML replacement.** The vocabulary is closed by
  design: no arbitrary HTML, CSS or JavaScript, no custom elements, no
  escape hatch. If a page needs a widget Kelik cannot express, Kelik
  is the wrong tool for that page (declarative extension packages add
  components within the same safety model; programmatic plugins are
  trusted local code, not part of that guarantee).
- **Not a backend.** `FORM`s deliver to an external endpoint
  (Web3Forms or your own https handler) — Kelik itself runs no
  server. Kelik Data stores records in GitHub, Supabase or a
  generated MySQL/PostgreSQL API: still no server of yours to
  operate, but the backend's rate limits apply. The GitHub
  backend fits small record sets (enquiries, bookings, lists);
  Supabase adds real SQL — foreign keys, row-level security,
  transactions via RPCs, generated Edge Functions (§13.8) — for
  application data like orders and stock. Payment card data
  never touches Kelik or the database (Stripe Payment Links;
  see [`SECURITY.md`](SECURITY.md)).
- **Canvas is not native HTML.** Even with landmarks, Reader view and
  keyboard support, canvas text selection exists only in Reader view,
  mobile virtual keyboards/IME have no native field to attach to, and
  form fields lack native autofill. The HTML target has none of these
  limits and is the recommended target for SEO-critical pages.

## Measured output sizes

Compiler `stats.bytes` / `stats.gzipBytes` via the programmatic
`compile()` API (same numbers `kelik bench` reports), Kelik
3.20.11, bundled examples, measured 2026-12-13 (historical table; re-measured plain/contact/zee sizes for 3.20.23 are in the comparison PDF). Every size
includes the embedded proof record and, on canvas, the Reader
view and mirror. Canvas runtime chunks are feature-gated: pages
that use columns, carousels, sticky bands, forms or hero images
pay for those engines; a page with no form ships no form runtime.

| Example | HTML target | gzip | Canvas target | gzip |
| --- | ---: | ---: | ---: | ---: |
| `plain.kelik` | 2,351 B | 1,048 B | 33,071 B | 11,949 B |
| `contact.kelik` | 6,191 B | 2,534 B | 36,277 B | 13,061 B |
| `zee-developers.kelik` | 6,383 B | 2,498 B | 47,470 B | 16,665 B |
| `budget.kelik` (budget 26,000) | 3,655 B | 1,602 B | 41,112 B — over budget, build fails (KL3022) | — |
| `tutorial.kelik` (TARGET canvas) | — | — | 67,435 B | 23,075 B |
| `layout.kelik` (TARGET canvas) | 14,809 B | 4,767 B | 89,112 B | 29,732 B |
| `edit-demo.kelik` (edit mode) | — | — | 73,528 B | 24,486 B |

The edit-mode row includes the edit runtime (edit JS + toolbar +
the embedded source and span map, which grow with the page),
reported per compile as the `edit-runtime` part. Growth since
3.7.0 (plain page 1,967 B html / 31,143 B canvas then; this
table's previous edition) and since 3.1 (1,484 B / 17,070 B) is
stated plainly: the
HTML target gained the skip link, focus-visible styles and a
larger proof record (accessibility claims); the canvas base
runtime grew with the pixel-perfect layout engine (exact header
geometry, state styles, text strokes), safe interactions,
keyboard focus order with a live region, and the asset pipeline.
Feature gating still holds — the form runtime, carousel, table,
code, data and interaction chunks are emitted only when the
scene uses them — but the always-on layout/drawing core is
heavier than it was. The `budget.kelik` canvas row shows the
budget contract doing its job: at 41,112 B against a 26,000 B
budget the build fails with KL3022 naming the runtime (32,427 B)
as the largest contributor. Canvas authors should budget
≈45 KB, or use the HTML target where a 20 KB budget is realistic.

How to read this honestly:

- The **HTML target** is small because the compiler emits only what
  the page uses: CSS rules only for elements present, **zero
  JavaScript** when the page has no actions, system fonts, minified
  output, lazy images (the hero image loads eagerly for LCP).
  The test suite enforces budgets including the proof record
  (plain page < 2,400 B; the Zee Developers page < 6,400 B), and
  authors can enforce their own with `BUDGET`.
- The **canvas target** pays a fixed cost: the layout/drawing/
  hit-testing/keyboard runtime + Reader view +
  scene/theme/mirror/proof (≈33 KB plain, ≈12 KB gzipped).
  Content growth on top is the engines the page actually uses
  (plain → full marketing page ≈ +14.4 KB: header/nav geometry,
  image handling, menu), and optional chunks (columns, carousel,
  sticky, hero backgrounds, pill links, forms, interactions) are
  emitted only when the scene uses them — measured per compile in
  `parts` (`runtime`, `reader`, `mirror`, `proof`, …).
- Both targets are single self-contained files (images the page
  references are the only extra requests). `stats` reports `bytes`,
  `gzipBytes` and `requests` so page weight is never a guess.

A fuller comparison — a four-page driving-school site in Kelik vs the
same site hand-written in HTML/CSS/JS, with line counts, per-page
weights, first-visit vs repeat-visit costs, and the errors the
compiler caught during authoring — is in
[`docs/SHOWCASE.md`](docs/SHOWCASE.md).

## Language tour

```kelik
// kelik: 3.20
PAGE "Hello"

HEAD
    TITLE "Hello Page"
    DESCRIPTION "My first Kelik page"
    LANGUAGE "English"
    BUDGET "20KB"
    BADGE TRUE
END HEAD

STYLE
    BACKGROUND "#F5F8FC"
    COLOR "#172B4D"
    FONT "Arial"

    BUTTON
        BACKGROUND "#1677FF"
        COLOR "#FFFFFF"
        RADIUS "8px"
    END
END STYLE

BODY
    H1 "Hello, world"
    P "This page was written in Kelik."

    BUTTON "Learn More"

    FORM "Contact Form"
        INPUT
            TYPE "EMAIL"
            NAME "Email"
            PLACEHOLDER "Enter your email"
            REQUIRED TRUE
        END

        BUTTON
            TEXT "Submit"
            ACTION "SUBMIT_FORM"
        END
    END
END BODY

END PAGE
```

- **Blocks** open with a keyword and close with `END` (named closers
  like `END BODY` preferred). Mismatched ends are KL2005.
- **HEAD props:** `TITLE`, `DESCRIPTION`, `LANGUAGE`, `AUTHOR`,
  `BUDGET`, `BADGE`, `TARGET` (`"html"` | `"canvas"`).
- **Leaf commands** take one string: `H1`, `H2`, `H3`, `P`, `TEXT`,
  `ITEM`, `CODE` (monospace box), `CELL` (table cell).
- **Containers:** `HEADER`, `NAV`, `MAIN`, `SECTION`, `FOOTER`, `DIV`,
  `LIST`, `TABLE` (with `ROW`/`CELL`), `SIDEBAR` (tutorial chapter
  nav), `COLUMNS` (2–4 `DIV`/`SECTION` columns), `CAROUSEL` (of
  `SLIDE`s), `FORM` (optional title string). Containers may start
  with instance style props (`BACKGROUND`, `PADDING`, …) that style
  that one instance.
- **Property blocks:** `IMAGE` (`RADIUS`, cover `HEIGHT`/`POSITION`),
  `LINK` (pill form with `BACKGROUND`), `BUTTON` (`VARIANT`
  `primary|dark|outline|pill`, `WIDTH "full"`), `INPUT`, `VIDEO`,
  `SLIDE` take `KEY "value"` / `KEY TRUE` lines; `BUTTON "text"` is
  inline shorthand.
- **Actions** are closed (`OPEN_CONTACT`, `SUBMIT_FORM`); anything
  else is KL3004. No arbitrary JavaScript exists in Kelik source.
- **Strings** support `\"`, `\\`, `\n`; `//` starts a comment;
  keywords are case-insensitive (write UPPERCASE).

Full language: [`docs/SPEC.md`](docs/SPEC.md). Examples:
[`examples/`](examples/README.md).

## Safe interactions, accessibility & assets (v3.7)

Interactivity without arbitrary JavaScript. Interactions are
declared with a fixed vocabulary and compiled to a small fixed
runtime — feature-gated, so a plain page ships none of it:

```kelik
BUTTON
    TEXT "Show prices"
    ONCLICK "TOGGLE prices"
END
SECTION
    ID "prices"
    P "Manual lessons from £38/hour."
END

TABS
    TAB "Manual"
        P "Manual lessons in a dual-control car."
    END
    TAB "Automatic"
        P "Automatic lessons, same instructor."
    END
END

ACCORDION
    ITEM "How many lessons will I need?"
        P "Most learners need 30–40 hours."
    END
END

BUTTON
    TEXT "Book now"
    ONCLICK "OPEN book"
END
MODAL "book"
    TITLE "Book a lesson"
    P "Call 07700 900123 to book."
END

COUNTDOWN "2027-01-01T09:00"
OPENHOURS
    HOURS "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"
    OPEN "Open now — closes {closes}"
    CLOSED "Closed — opens {next}"
END
```

- **Click verbs:** `TOGGLE`/`SHOW`/`HIDE` (element `ID`), `OPEN`/
  `CLOSE` (a `MODAL`), `COPY "text"`, `SHARE` — on `BUTTON` via
  `ONCLICK`. Unknown targets fail the build (KL3047, with
  did-you-mean fixes); an unopened modal warns (KL3049). HTML gets
  real ARIA wiring (`aria-expanded`, WAI-ARIA tabs, native
  `<dialog>`); canvas gets focusable hit regions, arrow-key tabs,
  and a focus-trapped modal. All widget content stays in the HTML
  source and the canvas mirror — nothing exists only in JS state.
- **More widgets:** `REVEAL "fade|slide|zoom"` (scroll-in
  animation, reduced-motion safe) and form-field `SHOWIF
  "experience EQUALS Yes"` (hidden fields never submit).
- **Accessibility is compile-time:** missing `ALT` is an error
  (KL3014), plus heading-order (KL3050), contrast with computed
  ratios and suggested fixes (KL3051), 44px tap targets (KL3052),
  landmarks (KL3053) and accessible names (KL3054). Every page
  ships a skip-to-content link and `:focus-visible` styles.
  `kelik a11y page.kelik` prints the full report.
- **Assets:** `kelik assets` generates responsive webp+jpg
  variants (480/960/1440) and `kelik-assets.json`; compiles then
  emit `srcset`/`sizes`/`width`/`height` (first image eager, rest
  lazy) and canvas picks variants by viewport×DPR. Asset bytes
  count toward `BUDGET` and the proof. `FONT "Inter"` +
  `SOURCE "fonts/inter.woff2"` self-hosts a font (swap + preload);
  `SOURCE "google:Inter:400,700"` opts into Google Fonts.

The proof record lists the interaction kinds and asset totals a
page uses; `kelik verify` re-derives both from the emitted file.

## Page-weight budgets and proof records

`HEAD BUDGET "20KB"` (decimal units; `KiB`/`MiB` binary) makes page
weight a contract: over budget fails compilation with KL3022 naming
the size, overage and largest contributors; within 10% warns KL3023;
a malformed budget is KL3021 with a fix. A `kelik.json` `"budget"`
sets the project default; a page `BUDGET` overrides it. Budgets are
checked per target against the whole emitted document.

Every output embeds a **proof record** (same compact JSON in an HTML
comment and `<meta name="kelik-proof">`): byte/gzip sizes, a
deterministic build hash, SHA-256 of visible text and mirror text
(equal on every valid page — the anti-cloaking rule, machine-checked
by third parties with `kelik verify`, and explicitly not a Google
guarantee), external-request count, accessibility checks (ALT
coverage, heading order, WCAG contrast pairs), budget and badge
claims. `kelik verify` recomputes all of it from the file; flipping
any content byte fails. `BADGE TRUE` renders a small verified footer
badge ("Built with Kelik · {size} · verified"); absent, it costs zero
bytes.

## CLI reference

```
kelik compile <input.kelik> [-o output.html] [--target html|canvas] [--edit] [--lang en|ur] [--assets kelik-assets.json] [--json]
kelik check   <input.kelik> [--target html|canvas] [--edit] [--lang en|ur] [--json]
kelik explain <input.kelik> [--target html|canvas] [--lang en|ur] [--json]
kelik verify  <file.html|dir> [--json] [--report[=proof-report.html]]
kelik a11y    <input.kelik> [--json] [--strict]
kelik assets  [dir|files...] [--out dir] [--manifest kelik-assets.json] [--widths 480,960,1440] [--quality 80] [--json]
kelik build   [dir] [--target html|canvas] [--out dir] [--admin] [--proof-report]
kelik editor  [dir] [--port 4317]
kelik ast     <input.kelik>
kelik grammar
kelik migrate <input.kelik>
kelik bench   [files...] [--json]
kelik voice   --transcript <file|-> [-o page.kelik] [--stdout] [--json]
kelik db create [name] [--file page.kelik] [--json]
kelik db create --backend supabase [--url <project-url>] [--anon-key <key>] [--out dir] [--json]
kelik db create --backend mysql|postgres [--api-url <url>] [--target worker|vercel] [--out dir] [--json]
kelik db user add <email> [--role owner] [--json]
kelik admin --from page.kelik [--out admin.kelik] [--compile] [--json]
kelik db migrate [--file page.kelik] [--json]
kelik db status  [--file page.kelik] [--json]
kelik db sealkey [--export | --import <base64> | --regen] [--force] [--json]
kelik db unseal [--json]
kelik db compact [--days N] [--force] [--json]
kelik db rotate-password [--json]
kelik brief [--port 4318] [--out <dir>]
kelik brief validate <brief.json> [--json]
kelik generate --brief <brief.json> --out <dir> [--force] [--json]
kelik repair [dir] [--max-iterations N] [--dry-run] [--json]
kelik qa [dir] [--out <qa-dir>] [--no-browser] [--json]
kelik deploy --target vercel|github-pages [dir] [--dry-run] [--json]
kelik tools
kelik mcp
kelik fmt     <files...> [--check] [--json]
kelik lsp
kelik add <name> [--registry <url>] [--dir <project>] [--json]
kelik registry list|search <term> [--registry <url>] [--json]
kelik new <template> [dir] [--force] [--json]   (kelik new --list lists templates)
kelik figma <file-url-or-key> [--token <t>] [--out <dir>] [--force] [--json]
kelik figma --save-token
kelik create-extension <name> [--dir <parent>] [--force] [--json]
kelik extension test [dir|zip] [--json]
kelik extension pack [dir] [--out <file.zip>] [--json]
kelik extension install <dir|zip> [--dir <project>] [--yes] [--json]
kelik live serve [dir] [--port 4319]
kelik --version | --help
```

### Live-Data Mode (v3.12)

Content bound to a backend updates on the live site when edited
in the admin — no rebuild — while the page shell stays static.
`DATA "prices" GITHUB "owner/repo" LIVE` marks a typed
collection live-bound; `BIND "prices"` renders one `TEMPLATE`
row per record with `{field}` placeholders. The build bakes a
snapshot into the HTML (SEO, no-JS, first paint); the live
runtime fetches fresh rows, validates them against the typed
schema, and swaps them in place with no layout shift. Any
failure keeps the last good snapshot. Writes go through a
schema-validated server API; `kelik live serve` runs the whole
flow locally (demo: `examples/live-gym`). See
[`docs/LIVE-DATA.md`](docs/LIVE-DATA.md).

### Kelik MCP server (v3.9)

Any Model Context Protocol client — Claude Code, Cursor, or another
MCP host — can call Kelik as a tool with guarantees. `kelik mcp`
(or the standalone `kelik-mcp` bin) serves MCP over stdio:

```json
{
  "mcpServers": {
    "kelik": { "command": "npx", "args": ["-y", "-p", "kelik", "kelik-mcp"] }
  }
}
```

Tools (8): `kelik_grammar` (the language card), `kelik_compile`
(source or project files → proof + structured diagnostics with
fixes; never partial success), `kelik_verify` (proof PASS/FAIL),
`kelik_explain`, `kelik_generate` (brief → generate → repair →
QA), `kelik_repair`, `kelik_qa`, `kelik_proof_report` (shareable
proof report page). The server is fully local: no
network calls, no file access beyond the inputs it is given.
Full guide: [`docs/MCP.md`](docs/MCP.md).

### Developer experience (v3.10)

`kelik fmt` rewrites `.kelik` files into canonical form —
4-space indentation, uppercase keywords, named END lines,
properties in grammar-table order — preserving comments and
blank lines, idempotently; `--check` reports a diff summary
instead of writing (CI-friendly). Fixable diagnostics in
`check`/`compile` output now show a "yours → fixed" snippet of
the lines the machine fix changes, and `kelik explain` (and MCP
`kelik_explain`) carries the same snippet per diagnostic.

`kelik lsp` (or the `kelik-lsp` bin) serves the Language Server
Protocol for editors: compiler diagnostics with quick fixes,
hover documentation from the grammar tables, block-aware
completion, and formatting — compiled with your `kelik.json`
project context, so the editor matches `kelik check`. The
VS Code extension in [`editors/vscode`](editors/vscode) wires
it up (with a check-on-save fallback). Full guide:
[`docs/LSP.md`](docs/LSP.md).

Exit codes: `0` success (warnings allowed), `1` compile/read errors,
`2` usage errors. (`voice` exits 0 when every command was understood
and the generated source checks clean, 1 on partial success — skipped
lines reported, source still written; `explain` exits 0 whenever a walkthrough could be
produced, even for a page with errors; 1 only when no `PAGE` could be
read; `fmt --check` exits 1 when a file is not in canonical form.)
`--json` modes exist so agents and editors never
parse human output. `check` codegens internally, so budget
diagnostics measure the real output for the resolved target.

Project format (`kelik.json`, optional): `name`, `entry` (default
`main.kelik`/`index.kelik`), `outDir` (default `dist`), `target`
(`"html"`/`"canvas"`; overrides `HEAD TARGET` in builds; unset =
page `TARGET`, then html), `budget`, `plugins`, `data` (Kelik Data
connection, written by `kelik db create`). Invalid fields are
KL4001/KL4002.

## Kelik Data — GitHub-as-Database (v3.3)

A page can carry a real database with no server: records live as
JSON in a GitHub repository, and the compiled page reads and
writes them from the browser through the GitHub Contents API.

```kelik
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "phone" TEL PRIVATE
    FIELD "item" TEXT
    SUBMIT "pr"
END DATA
BODY
    DATATABLE "orders"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        TITLE "Place an order"
        SUBMIT "pr"
        BUTTON "Send order"
    END DATAFORM
END BODY
```

- `kelik db create orders` makes the private repository, writes
  `schema.json` + empty table files, and records the connection in
  `kelik.json` (no secrets). It also creates the owner seal
  keypair: the public key is published as `sealKey` in
  `schema.json`, the private key stays in the gitignored
  `.kelik-secrets.json` beside `kelik.json` (back it up with
  `kelik db sealkey --export`). `kelik db migrate` applies schema
  changes (records preserved); `kelik db status` shows counts,
  sealed-pending submissions and drift; `kelik db unseal`
  converts sealed submissions to password encryption;
  `kelik db compact` prunes old deletion tombstones;
  `kelik db rotate-password` re-encrypts everything under a new
  password. The token
  comes from `KELIK_GITHUB_TOKEN` or a prompt.
- **PRIVATE fields are encrypted in the browser** (AES-GCM-256
  format v2: PBKDF2-HMAC-SHA256 at 600 000 iterations, HKDF key
  separation, ciphertexts bound to repo/table/record/field and
  padded) — GitHub stores only ciphertext. The compiler *fails
  the build* if PRIVATE fields
  target a public repository (KL3033), and a token in source is a
  hard error (KL3030). Tokens live only in the visitor's browser,
  encrypted under a separate token key. A 2026-12-10 security
  audit hardened sign-in (transactional, verifier-checked,
  auto-locking), conflict handling (monotonic revisions,
  tombstones, offline queue) and repository parsing (fails
  closed) — see `docs/SECURITY-AUDIT-3.3.md`.
- `SUBMIT "pr"` turns public submissions into Pull Requests the
  owner merges to accept. PRIVATE fields in a submission are
  **sealed to the owner's X25519 seal key** (ephemeral ECDH +
  HKDF + AES-GCM), so the submission branch never carries
  plaintext; the owner unseals them on sign-in (optional seal-key
  field) or with `kelik db unseal`. Browsers without WebCrypto
  X25519 refuse anonymous PR submission of PRIVATE fields rather
  than sending them unsealed. Writes merge through SHA conflicts
  with bounded retry; reads fall back to a local cache with an
  honest offline banner. The proof record carries schema-hash
  claims that `kelik verify` recomputes.

Honest limits: every write is a GitHub commit, so this suits
small sites (orders, enquiries, bookings — tens of writes a
day), not high-volume apps and never payment data; concurrent
edits to the same record resolve deterministically by revision
and the conflict is reported, but one edit still wins;
anyone with the password + a repo token can read PRIVATE fields
(lose the password, lose those values; lose the seal private key,
lose still-sealed submissions); anonymous submissions to a
*private* repository need sign-in (fully anonymous forms need a
public repository, which cannot hold PRIVATE fields). Never
store payment or regulated data. Full semantics: SPEC §13.5;
threat model: SECURITY.md.

## Kelik Data — Supabase backend + payments (v3.7)

The same `DATA` language with one word changed — `SUPABASE`
instead of `GITHUB` — targets Postgres on Supabase: realtime
tables, owner/staff/kitchen roles, atomic transactions and
Stripe checkout. Choose GitHub for free, low-write sites where
every write being a commit is a feature; choose Supabase when
the page needs a live kitchen board, stock that cannot oversell,
or card payments.

```kelik
ACCOUNT
    LOGIN "supabase"
END ACCOUNT
DATA "orders" SUPABASE "https://your-ref.supabase.co"
    ANONKEY "eyJ..."   // anon (public) key — RLS is the boundary
    SEALKEY "<owner public key>"
    SUBMIT "queue"
    FIELD "name" TEXT PRIVATE ENCRYPTED REQUIRED
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
END DATA
ACTION "sell-item"
    TABLE "menu"
    DECREMENT "stock"
    INSERT "orders"
END ACTION
PAYMENT "stripe"
    LINK "https://buy.stripe.com/..."
END PAYMENT
```

`kelik db create --backend supabase` generates the migration
(tables, RLS policies, realtime, RPCs), the Stripe webhook
snippet and a 3-minute setup guide; the Supabase project itself
is the owner's free account. The compiler fails the build for a
service-role key anywhere (KL3030), `PUBLIC` + `PRIVATE`
(KL3058), realtime/RPC on the GitHub backend (KL3060) and
non-Stripe payment links (KL3061). Free tier: 500 MB database,
realtime and auth included; free projects pause after 7 idle
days (a trading business will not), Pro is $25/mo when grown.
Full working example: `examples/restaurant/` (menu, order queue,
live kitchen board, sell-item RPC, Stripe button) with
screenshots and a mock-tested end-to-end suite
(`tests/supabase.test.ts`). Spec: §13.7.

## Kelik Data — full-stack completion (v3.8)

3.8 closes the remaining full-stack gaps, mostly on Supabase
(spec §13.8):

- **Relations & joins** — `FIELD "customer_id" RELATION
  "customers"` is a real foreign key (`ONDELETE
  RESTRICT|CASCADE|SETNULL`); forms render a picker of target
  records; `DATATABLE … JOIN "customers.name"` displays related
  fields (PostgREST embedding server-side). On GitHub the id is
  stored and resolved client-side — integrity is not enforced
  there, and the docs say so.
- **Per-user permissions** — `ROLES` + `PERMIT "READ
  owner-row,owner,staff"` compile to row-level-security
  policies; `FIELD "owner_id" OWNER` (defaults to `auth.uid()`)
  scopes rows to their owner, so signed-in customers see only
  their own orders while staff see everything. `ENCRYPTED
  PERUSER` derives the AES-GCM key per user instead of one
  shared password key.
- **Backend logic** — `FUNCTION "order-confirmation"` generates
  a typed Supabase Edge Function scaffold (auth check +
  FIELD-derived validation; the handler body is yours — Kelik
  does not invent business logic). `ON INSERT "orders" CALL
  "order-confirmation"` wires a database trigger;
  `SCHEDULE "daily-report"` + `CRON "0 8 * * *"` registers a
  pg_cron job.
- **Public API** — `API "menu" PUBLIC` publishes a
  column-restricted read-only view (PRIVATE/ENCRYPTED columns
  excluded); `db create` writes `API.md` with endpoints, curl
  examples and rate-limit guidance.
- **Server-side queries** — `PAGE "50"`, `SEARCH "item"`,
  `SORT "created desc"` and `FILTER` compile to one indexed
  PostgREST request per screen (GitHub: client-side, honestly
  noted). Guidance on when each backend stops fitting is in
  §13.8.

Honest limits: functions run on Supabase (Kelik generates and
validates the shell); there is no general transaction language
beyond ACTION RPCs; the GitHub backend cannot enforce foreign
keys, per-user rows or server-side queries. The restaurant
demo now exercises all of it — customers relation, owner-row
isolation, joined boards, pagination/search, confirmation
function, daily-report schedule and the public menu API
(`tests/fullstack.test.ts`).

## Website Builder ecosystem (v3.8)

Spec 3.8 grows Kelik into a website builder ecosystem over the
same `.kelik` source (architecture: [docs/BUILDER.md](docs/BUILDER.md)):

- **Components** — `COMPONENT "PriceCard"` declares a reusable
  template with `PROP`s and one `SLOT`; `USE "PriceCard"` fills
  it. Expansion is compile-time, with structured diagnostics
  (KL3070–KL3072) and printer round-trip.
- **Kelik Studio** — a visual editor (`studio/`, deployable
  build in `studio/dist`): multi-page projects, section/
  component palette with drag-to-reorder, live preview at
  desktop/tablet/mobile widths, property panel over design
  tokens and classes, click-to-edit text, brief → generate,
  repair/QA/deploy panels, data panel with API docs, and a
  role simulator. Every visual edit rewrites `.kelik` source
  deterministically — the text stays the source of truth.
- **Admin generator** — `kelik admin --from page.kelik`
  generates a role-gated dashboard (login, stats, searchable
  editable tables, moderation queue, add forms) as Kelik
  source from the page's `DATA` schemas.
- **MySQL/PostgreSQL backends** — `DATA "orders" MYSQL` /
  `POSTGRES`: `kelik db create --backend mysql|postgres`
  generates the SQL schema plus a deployable serverless API
  (Vercel function or Cloudflare Worker) with parameterized
  queries, token auth and the `PERMIT` matrix enforced
  server-side. Database credentials live only in the API's
  environment — never in the page.
- **DATASTATS** — live counts, sums and latest-record panels
  computed identically on all four backends.
- **Robustness audit** — [docs/ROBUSTNESS.md](docs/ROBUSTNESS.md)
  maps every documented feature to its module, tests and
  known gaps, with reproduced verdicts. It is a historical
  snapshot of the 3.7.0 baseline, not a current-state audit.

## Ecosystem: registry, templates, share links (v3.10)

- **Component registry** — `kelik add pricing` installs a
  reusable `COMPONENT` into your project's `components/`
  directory and records it in `kelik.json`; pages `USE` it
  like a local component. The package ships twelve components
  (navbar, hero, pricing, reviews, gallery, faq,
  contact-form, footer, process-steps, mosaic-gallery,
  stat-counters, consent-banner); `kelik registry list|search` explores
  them. Remote registries are https index URLs (GitHub-hosted
  works), validated before anything installs. Full format +
  publishing guide: [docs/REGISTRY.md](docs/REGISTRY.md).
- **Templates** — `kelik new business my-site` scaffolds a
  complete project (business, restaurant, portfolio,
  landing) that compiles and passes `kelik verify` out of the
  box, with honest placeholders ("Your price") instead of
  invented facts.
- **Playground share links** — the Try playground's *Copy
  share link* button encodes the editor source into the URL
  hash; opening the link loads that exact program.

## For AI agents

- **`kelik grammar`** prints `grammar.json`: every command, property,
  action, input type, target (plus `defaultTarget`) and error code,
  generated from the compiler's single source of truth
  (`src/grammar.ts`) so it cannot drift from the analyzer.
- **`kelik check --json`** returns structured diagnostics with stable
  codes, spans, and `fix` edits. Apply fixes in reverse document
  order (`applyFix`/`applyEdits` in the API), recompile, repeat.
- **`kelik explain --json`** returns the structured walkthrough
  (SPEC §13.2): measured sizes/budget, outline, block summaries,
  forms/links inventories, contrast pairs, pass/fail checks, and
  suggestions with fix snippets — an agent's fastest way to review
  a page it (or a person) wrote.
- **Programmatic API:** `compile(source, { target, plugins,
  defaultBudget, edit, lang })` → `{ output, diagnostics, ast, target,
  stats, proof, parts, edit, editNote, editSpans }`;
  `explain(source, { lang })` → the walkthrough report;
  `voiceToKelik(transcript)` → `{ source, diagnostics, skipped, ok, partial }`;
  `pageTarget`/`resolveTarget`, `buildScene`/`buildSceneWithEdit`/
  `focusOrder`, `applySpanEdit`/`escapeKelikString` (the same
  span-replacement logic the edit runtime uses),
  `verifyDocument`, `print` (AST round-trips through the printer).
  `compile()` never throws.
- **Plugins** add `plugin:NAME` commands through a documented API
  (see `examples/plugins/`); `kelik bench` measures size/speed so
  improvements are proven.
- **Agent docs:** [`docs/AGENTS.md`](docs/AGENTS.md) (workflow +
  one-screen language card) and [`llms.txt`](llms.txt).

## Editor support

[`editors/vscode/`](editors/vscode/README.md): TextMate highlighting
generated from `grammar.json` (`scripts/gen-textmate.mjs`), snippets,
and live diagnostics via `kelik check --json` on open/save
(`kelik.cliPath` setting).

## Security model

Safe by construction, not sanitised afterwards: all text escaped per
context (HTML text/attributes, JS string literals, `</script>`
breakout — adversarial strings are in the test suite); closed action
and input-type vocabularies (KL3004/KL3008); URL allowlist (KL3003);
style values cannot break out of their declaration (KL3019);
duplicate form ids are errors (KL3013); the canvas mirror is
generated from the same scene the canvas draws and its equivalence
is proof-checked. Programmatic plugins (`plugin:NAME`) are local code
with compiler-level trust: the compiler does not sandbox them and
does not sanitize `renderHtml()` output, which is inserted into the
page as-is — plugin authors must escape with the provided
`escapeHtml` / `escapeAttr` / `safeUrl` helpers, and you should only
load plugins from sources you trust. Declarative extension packages
(`docs/PLUGINS.md`) are the opposite model: no code, no raw HTML,
permission-audited against their manifest before install.

## Architecture

```
page.kelik → Lexer → Parser → AST → Semantic Analysis → CodeGen ─┬─ html target
                                                                  └─ canvas target
                                                       (proof record embedded by both)
```

Every phase reports structured diagnostics instead of throwing.
`src/grammar.ts` is the single source of truth for language tables;
the analyzer imports it and `grammar.json` serializes it.

## Milestone status

| # | Milestone | Status |
|---|-----------|--------|
| 1–12 | Foundation → project format | Done |
| 13 | Agent-first layer (grammar, fixes, AST JSON, migrate) | Done |
| 14 | Self-improvement loop (plugins, bench) | Done |
| 15 | Budget contract + proof records (1.2) | Done |
| 16 | External-review fixes (2.0): html default, canvas a11y + Reader view, honest positioning, VS Code extension, npm prep, showcase + SEO test | Done |
| 17 | Click-to-Edit (2.1): editable canvas pages, source-span round-trip, Save .kelik | Done |
| 18 | EXPLAIN mode + i18n mechanism (2.2): plain-English walkthroughs with measured checks/suggestions, `--lang en|ur` | Done |
| 19 | Voice authoring (2.3): deterministic transcript parser, `kelik voice`, Studio microphone contract, Zarvik aliases | Done |
| 20 | Layout parity (3.0): full-bleed bands, COLUMNS, CAROUSEL, sticky/hero/component styling, WH Driving School acceptance rebuild | Done |
| 21 | Mobile parity + renderer quality (3.1): hamburger nav, CALLBAR, ACCENT, collapsible chapters, CODE chrome | Done |
| 22 | Native scroll (3.2): fixed-canvas scrolling, touch direction lock, DPR cap, SVG supersampling | Done |
| 23 | Kelik Data (3.3): GitHub-as-Database — DATA/ACCOUNT/DATATABLE/DATAFORM, compiler-enforced encryption, PR submissions, `kelik db` | Done |
| 24 | Styling system (3.4): STYLES/CLASS with variants, EXTENDS, precise style controls | Done |
| 25 | Multi-page + integrations (3.5): INCLUDE/LAYOUT/PAGES, design tokens, working forms, ANALYTICS, BUSINESS schema | Done |
| 26 | AI Website Generation Engine (3.6): brief → generate → repair → QA → deploy, industry packs, MCP-style tool manifest | Done |
| 27 | Playground (Kelik Studio) | Done — Studio shipped (`kelik editor` + hosted Studio; Builder, Shop, admin screens) |
| 28 | Testing | Historical audited baseline at 3.7.0 milestone start: 696 passed / 1 failed (TextMate staleness) / 1 skipped — see `docs/ROBUSTNESS.md` (snapshot, not current counts) |
| 29 | Release | Published on npm (`latest` 3.20.65; repo 3.20.73) — see RELEASE.md |

Full reports: [`docs/MILESTONES.md`](docs/MILESTONES.md). Changelog:
[`CHANGELOG.md`](CHANGELOG.md).

## Contributing / testing

```sh
npm install
npm run build        # tsc -> dist/
npm test             # vitest run (docs/ROBUSTNESS.md is the historical 3.7.0 audit)
npm run typecheck    # tsc --noEmit
npm run gen-grammar  # regenerate grammar.json + TextMate grammar
```

Suites by phase: lexer, parser, semantic, codegen, canvas,
target-a11y (target selection, focus order, Reader view), cli,
budget-proof, edit-mode (Click-to-Edit spans, round-trips, goldens),
layout (3.0 bands/columns/carousel/sticky/hero geometry via a vm
runtime harness, KL3025–KL3027, proof + determinism),
explain (walkthrough, suggestions, JSON schema), i18n (catalogs,
fallback marking, --lang), voice (transcript fixtures, partial
success, Zarvik aliases, CLI/stdin/JSON),
agent, plugins, bench, tutorial-layout, showcase,
vscode-grammar. House rules: new language behaviour needs a spec
entry, a stable diagnostic code, and a test; output-size regressions
fail the byte-budget tests; the canvas mirror must always match the
drawn content exactly; ranking claims require measurement, not
assertion.

## License

Source-available (not open source, not MIT). You may view, study and use Kelik to build your own websites and projects, and use it inside your own business. You may not copy or clone Kelik, in whole or in substantial part, to make, sell or give away a competing or clone product, and you must keep the credit "Kelik by Zee Developers". Websites you create with Kelik are yours. Full terms in [LICENSE](LICENSE).
