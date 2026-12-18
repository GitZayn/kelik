## [3.20.81] — 2026-12-18

- Out-of-box problem tasks (3-day training run 1): 24 fresh prompts never told to Kelik probed through the unknown-task gate + PC classifier. Failures fixed: problem statements with no command verb ("the screen keeps flickering, sort it out", "the taskbar disappeared, bring it back", "my camera is not working", "the PDF is too big for email", "she cannot read the small text") now pass isUnknownTaskRequest so hidden backend search learns and attempts them; entertainment/food asks ("tell me a joke", "how do I make biryani") no longer pass the gate on tell/make alone (tech how-tos and tell-me with a tech object still do); diagnostic complaints no longer classify as mutating ops ("apps open very slowly after sleep, speed that up" and "which program is eating all my memory" -> read-only top-processes; "my files take forever to copy to USB, find the reason" -> unknown for search-learning instead of a complete file copy with a garbage source; explicit "open notepad" / "copy report.pdf ..." orders unchanged). Tests: tests/out-of-box-problem-tasks-2026-12-18.test.ts 4/4; backend-search/intent/self-heal/outcome 58/58 and classify regression 58/58. Sandbox proof only — Zain PC proof after the next installer.

- Checkpoint P0 (desktop/recovery-checkpoint.cjs + desktop/error-recovery.cjs): recovery checkpoints redact secrets/private identifiers in EVERY stored field (tried/queries/completedSteps/lastStrategy/findings/failures, on disk and on read), a corrupt checkpoint store is quarantined aside instead of being silently overwritten with all checkpoints lost, save failures surface as checkpointSaved:false, each save writes a unique tmp file, and the checkpoint key hashes the unredacted request so requests differing only in an email/number/path do not collide. Resume continues from the next safe strategy — never from step one, never repeating a done/irreversible step. Tests: tests/recovery-checkpoint-p0-2026-12-18.test.ts 10/10. Sandbox proof only.
- Outcome verification P1 (desktop/outcome-planner.cjs + desktop/verify-interface.cjs): a completion criterion is met only by typed evidence (verify-interface checkers) or a structured observed flag on a verified result — never by the result's own message/evidence wording ("opened"/"playing"/"sent" in prose proves nothing); "opened" must match the intended host/app; guarded click/button proposals stop for approval in the planner before downstream guardrails; every non-done exit except user-stop is an ask carrying one concrete question, never a silent blocked dead end. Tests: tests/outcome-planner-2026-12-18.test.ts 18/18. Sandbox proof only.
- obs.buttons wiring (desktop/execute.cjs): observed buttons from the page/app observation now reach the outcome planner in production wiring (buttonsFromObservation / UIA controls), with password/text/disabled/duplicate controls filtered out, so the planner chooses next steps from real observed controls instead of guessing a click. Tests: tests/outcome-buttons-wiring-2026-12-18.test.ts 6/6. Sandbox proof only.
- Windows file ops + Defender/Update status (desktop/pc-terminal.cjs + desktop/windows-capabilities.cjs): create/rename/copy/move folders/files and ZIP create/extract are permission-gated ops from the user's own order only (never mapped from backend-search text), home-contained (no AppData/hidden/credential folders, no symlink escape), and verified on disk (destination exists with matching size/hash/manifest; move/rename source gone; ZIP extraction preflights zip-slip/symlink/caps/collisions before writing). An existing destination is never overwritten on the ordinary approval — overwrite needs the separate host approval, and a folder destination is never overwritten at all. Defender status (Get-MpComputerStatus: antivirus/real-time/signatures/last scans) and Windows Update status (pending count/titles/reboot-required) are read-only; Defender quick scan and installing updates are permission-gated. Capability map honest counts: 61 total, 34 implemented, 8 gated, 13 planned, 6 refused — planned is mapped only, not claimed working. Tests: tests/windows-file-ops-2026-12-18.test.ts 21/21 (incl. routing hook below). Sandbox fs proof only — Defender/Update scripts are mock-verified here, not Windows proof; Zain PC proof after the 81 installer.
- Memory/voice QA gaps fixed: the 10 former known gaps pinned in the autonomous QA matrix (voice kinds, long-memory recall, permission classification, small-talk gate) are fixed and now run as normal passing tests. Matrix: tests/autonomous-qa-matrix-2026-12-18.test.ts 117/117.
- Routing hook (batch 3.20.81): "create folder Projects on Desktop" / "Desktop par My Projects folder banao" / "create file notes.txt in Documents", "defender status batao" / "antivirus on hai kya" / "virus scan karo" and "windows update status check karo" / "update hai kya" now route to pc-terminal in src/agent/voice-interface.ts (desktop/voice-interface.js mirror synced verbatim) and src/agent/decision-router.ts — never chat/search/website guesses; how-to and negated asks stay chat, "update settings kholo" stays a settings page, write-in-editor stays pc-mouse. desktop/execute.cjs passes the host-only overwriteApproved flag through to pc-terminal (a plan-supplied flag is ignored) and surfaces needsOverwriteApproval/askUser so the host can ask the separate overwrite question. Agent benchmark re-run (tests/agent-benchmark-2026-12-18.test.ts): unchanged 71/74 = 95.9% (routing 32/35 = 91.4%, intent 14/14, permission 12/12, honest-fail 13/13; known gaps: how-to-delete routing, uninstall-chrome tab room, negated-YouTube tab room) — docs numbers therefore unchanged.

## [3.20.80] — 2026-12-18

- Downloads folder space + online safe-clean advice : "Check how much space my Downloads folder is using, check online what is safe to clean" failed as multiple terminal tasks — no op owned it ("space" missed the disk rule, the folder ask missed list-files), so recovery kept spawning panels. Now ONE read-only `downloads-space` op in desktop/pc-terminal.cjs: recursive bounded scan (depth/file caps, symlinks never followed, cap hit = lower bound said plainly) of the exact `<home>/Downloads` path, total size + file count, category sizes (installers/archives/videos/images/documents/apps/other), largest and oldest items, and safe-clean candidates with reasons — old installers (90+ days), partial/temp downloads (.crdownload/.part/.partial, recent ones check-first as they may still be downloading), archives check-first (the scan cannot tell whether they were extracted), duplicate copies as a hint only (same size + name pattern, verify identical before deleting). It NEVER deletes: the reply carries the permission note (explicit permission first, then only Recycle Bin/trash), and an explicit delete order with no advice/check ask stays on the dangerous gated path. Combined online half via hidden backend search with a generic query only (file names/paths never leave the PC), sourced advice, search failure = partial never done and the skill gate refuses partial saves; a plain space check without a clean/safe ask does not search; missing Downloads folder is an honest fail naming the exact path. Decision-router + voice parser route Downloads-folder space/clean asks to pc-terminal before Chrome-downloads (a folder on disk is not Chrome's downloads list) and generic files; desktop voice copy synced verbatim, dist rebuilt. English-only replies. Tests: tests/downloads-space-online-2026-12-18.test.ts 4/4 (exact prompt route/classify/scan/categories/largest/oldest/candidates/privacy-query/no-delete, search-fail partial + skill gate, plain-check no-search + missing-folder + delete-order gated, paraphrases + Chrome/generic routing guards). Honest limit: sandbox proof with a seeded Downloads folder and mocked search — Zain PC proof after the 80 installer with the exact prompt.

- Autonomous-agent audit + Phase 1 reliability fix: docs/AUTONOMOUS-AGENT-AUDIT-2026-12-18.md maps the agent architecture (understanding/planning/PC/browser/coding/files/terminal/memory/verification/self-repair) with file evidence, gaps per phase 1 reliability / 2 intelligence / 3 Windows / 4 browser / 5 autonomous / 6 QA, a prioritized fix list and honest limits (Mini small, brain online/Loyal local, sandbox vs Zain PC). One safe gap fixed: runOutcomeLoop (desktop/outcome-planner.cjs) had no try/catch, so one throwing step killed the loop, lost the step trail, surfaced a raw error and left recovery free to repeat finished steps; now a throwing execute/observe returns an honest structured partial (ok:false, verified:false, outcomeSteps trail with threw step marked, completedSteps naming finished steps, plain message with no raw error text), and upstream recovery still runs its varied strategies on that result. Tests: tests/outcome-planner-2026-12-18.test.ts 12/12 (new throw cases: step 2, step 1, observe; secret/path absent from message) + persistent-recovery 8/8 + video-editing/self-heal/error-recovery/backend-search/goal-planner/workflow-phases regression 49/49. Sandbox proof only — Zain PC proof after the 80 installer.

- Backend search learning actually performs (Zain 2026-12-18: "searches wala kam bekar", "nhi kar raha kaam", "internet sy sekh bhi nhi raha"): root causes were (1) the unknown-task gate in server.cjs allowed only check/open/run/karo-style verbs, so most unknown tasks ("make my PC faster", "clean my downloads", "how to turn off bluetooth") never searched at all and fell through to a web answer that only told, never did; (2) a searched method mapped to only 6 terminal ops, everything else became a hint-only plan no executor consumes, so search looked like learning while nothing performed and nothing verified was saved. Now isUnknownTaskRequest (error-recovery.cjs) gates unknown TASKS (broad action verbs, how-to + action, PC-object asks) vs questions/small talk/personal memory (answer only, never perform); learnedHintOp takes request + searched method together and maps to the allow-listed read-only ops (startup-apps, duplicate-files, unused-apps, largest/oldest-files, disk-info, installed-apps, list-programs, top-processes, bluetooth-devices, printers, recycle-bin, windows-version, network-adapters, system-info, plus the existing gpu/wifi/ip/battery/hardware) — dangerous ops (delete/install/close/power/network-toggle/startup-disable) are never mapped from search text and stay permission-gated; planWithLearnedMethod returns null for hint-only instead of a fake changed:true, so learnUnknown tries the next method and only a verified performed result is saved as learned (second run reuses it with zero searches); duplicate-hint attempts under new strategy names are skipped; backend queries carry "on Windows" context for PC tasks. Tests: tests/backend-search-learning-2026-12-18.test.ts 5/5 (gate tasks vs questions, safe-op mapping + dangerous never, hint-only null, unknown -> hidden search -> perform disk-info -> verified -> saved -> reused no-search, nothing-runnable honest fail nothing saved) + error-recovery/persistent-recovery/learned-solutions/unknown-learn/self-heal/learning-loop regression 55/55. Honest limit: sandbox proof with mocked search — Zain PC proof after the 80 installer with an out-of-box unknown prompt.

- Master spec, architecture and QA gates: docs/MASTER-SPEC.md (canonical autonomous-agent spec), docs/AUTONOMOUS-AGENT-AUDIT-2026-12-18.md (code audit with file evidence, phased gaps) and docs/ALL-IN-ONE-ARCHITECTURE.md (divisions map, one shared core, model-gateway design, benchmark gates) land as the written contract for the agent lanes. Decision-router QA fixes are locked by tests/autonomous-qa-matrix-2026-12-18.test.ts (117 tests: out-of-box prompts across windows/files/browser/coding/terminal/memory/small-talk/dangerous asks route confidently, dangerous asks stay permission-gated, 10 known gaps outside the router pinned with it.fails so they flip red when fixed) and tests/agent-benchmark-2026-12-18.test.ts (fixed set, existing parsers only, no model/network: 71/74 = 95.9% overall, routing 32/35, intent 14/14, permission 12/12 and honest-fail 13/13 as hard gates; the 3 routing gaps are printed by name, never re-labelled as expected). Honest limit: sandbox/unit proof only — Zain PC proof after the 80 installer.

## [3.20.79] — 2026-12-18

- "Type about Kelik" composes, never literal (Zain PC 3.20.78 screenshot: "open notepad and type about kelik" opened Notepad and typed the literal words "about Kelik"): root cause was the open-and-type parser treating everything after "type" as exact text, so a topic ask typed itself. Now "type/write about X" (also "something about X", "a poem/paragraph about X", "write about X in notepad", "open notepad and write about X") is a topic ask and Kelik composes a short piece about X into the focus-verified editor — about Kelik/yourself gets a proper About Kelik text (AI assistant by Zee Developers, PC work, permission before risky steps, verified steps, chats/files stay on the PC). Exact text stays exact when marked: "type: about Kelik" (colon), quoted text, and plain words ("type hello") type literally as before. Desktop voice mirror synced, dist rebuilt. Tests: tests/type-about-kelik-compose-2026-12-18.test.ts 3/3 + write-poem/open-and-type/poem-one-panel/windows-routing/voice regression 68/68, build clean. Honest limit: sandbox proof only — Zain PC proof after the 79 installer, same prompt must write the About Kelik piece in Notepad.

- Chrome downloads check (Zain PC 3.20.78 screenshot: "check what is on downloading in chrome" -> "Let me look that up for you — I'm not opening Chrome"): root cause was the Chrome-discussion rule treating check/what + chrome as a knowledge question, and no downloads reader existed at all. Now the exact prompt (plus "what is downloading in my chrome", "show my chrome downloads", "mere chrome mein kya download ho raha hai", "chrome downloads kholo") parses to a chrome-downloads plan routed to the user's Chrome; extension 1.6.14 adds the downloads permission and a read-only downloads-state command (chrome.downloads.search, name/state/size only, no URL), and the bridge answers from the real list — in-progress first with percent and paused state, honest "Nothing is downloading in your Chrome right now" plus most recent done/interrupted. Old extension or extension not connected = honest reload/pair message, noRetry, never a web lookup instead; how-to-download and "download this file in chrome" stay out of the check. Tests: tests/chrome-downloads-check-2026-12-18.test.ts 6/6 + chrome/reels/ad-skip/startup/work-tabs/english-only regression 33/33, build clean, desktop voice mirror synced, extension zip kelik-extension-1.6.14.zip built (manifest verified inside). Honest limit: sandbox proof only — Zain PC proof after the 79 installer + extension 1.6.14 reload, same prompt must list his real Chrome downloads.

## [3.20.78] — 2026-12-18

- Loyal 6GB local brain option (Zain: "app main setup kardo main download karlu ga apny pc main phr connect kese karna hai wo bata do"): Settings → Model gains "Loyal 6GB (local on this PC, free, no key — 6.16 GB download)". The model is NOT bundled and NOT on any Kelik server — each user downloads it once on their own PC from huggingface.co/LoyalAI/loyal-6gb, builds Loyal's patched llama.cpp (stock llama.cpp cannot load its ternary weights), runs llama-server with alias loyal on 127.0.0.1:8080, then selects the provider in Kelik (defaults loyal + http://127.0.0.1:8080/v1, no API key) and presses Test API. Full English guide docs/LOYAL-6GB.md (download + SHA-256, patched build, start command with safe 32768 context, connect steps, troubleshooting). Brain wiring: provider loyal (also "Loyal 6GB" spelling) resolves keyless like Ollama via LOCAL_PROVIDERS, OpenAI-compatible /chat/completions on loopback only (remote http still refused), maker's presence_penalty 1.5 for tool work, thinking off for fast one-action steps. Honest limits stated in Settings and the guide: 27B ternary first checkpoint still being trained, maker's benchmarks not independently verified, text-only — Kelik never sends it a screenshot and brainCanSee is false, so screen-clicking is weaker than a vision model; needs ~8 GB free RAM/GPU memory, 16 GB PC recommended. Credit: Loyal 6GB by LoyalAI built on Qwen3.8-27B by the Qwen team, both Apache License 2.0; Kelik does not redistribute the model. Test API failures for local providers now say start the local server (no "check your internet"). Repo README and the app chat screen both carry the heading "For better work, download Loyal 27B" — clicking it opens the Hugging Face model download (loyal-6gb.gguf) — and chat gains a Model selector (Kelik Mini / Loyal 27B local PC / Ollama / Gemini / Groq / OpenAI / Claude / OpenRouter / Azure / Other) that saves the provider through the settings merge (saved key and other settings preserved, provider defaults applied) with a plain status line. Tests: tests/loyal-6gb-local-2026-12-18.test.ts 5/5.  honest limit: no real Loyal download/run in sandbox — Zain PC proof after he downloads it and the 78 installer lands (Test API must say local model working).

- Poem in Notepad: ONE panel, focus by process (Zain PC 3.20.77 screenshot: "Write a poem about rain in Notepad" produced eight "Terminal · PC task / Failed" panels and kept Working): root causes were open-app handed the WHOLE request to the terminal classifier (unknown "PC task", failed — "open notepad" is the open-app op), and recovery/self-heal reran the identical open-and-type plan strategy after strategy, one panel each. Now launch is by app name only (`open <app>`, subplan request too, terminalId/label carried back), every open-and-type failure is noRetry, server recovery + self-heal never retry open-and-type (a retry after partial typing would type the poem twice), and a recovery strategy that cannot vary the plan returns the first failure without spawning another panel. Focus proof is process-aware: foreground script also reports the process name (GetWindowThreadProcessId), so a Windows 11 Notepad window titled just "Untitled" verifies by its notepad process (Word by WINWORD), Kelik by title OR process is never the typing target, and the per-character typing guard checks process too. Also fixed a parallel-lane syntax error in desktop/workflow.cjs (unescaped "Save changes?" quotes) that broke test collection. Tests: tests/poem-notepad-one-panel-2026-12-18.test.ts 5/5 (classify by name, poem request opens Notepad with exactly one spawn/panel, focus-never-lands nothing typed + noRetry + ≤1 panel, process focus Untitled/notepad yes Kelik/chrome never, server guards) + write-poem/open-and-type/self-heal/persistent-recovery 27/27 + expert-workflow/windows-pc-routing/error-recovery 38/38, tsc clean.  honest limit: Windows foreground/process layer mocked in sandbox, Zain PC proof after the 78 installer (same prompt: Notepad opens, poem typed there, one panel).

- Urdu reply in a NEW chat fixed, English only on every path (Zain PC 3.20.77 screenshot: Stop in a fresh chat answered "Koi kaam chal hi nahi raha tha." — "urdu kyun bol raha hai", "new chat hai"): root cause was /api/task/stop replies hardcoded Roman Urdu, plus a tail of unconditional/live-detection Urdu strings the 77 force-off missed. Now English everywhere a reply/step/reason can reach the user: task stop/speech-stop/nothing-running, secret-word approval prompt, secure-password next steps, skill approval, leads/Canva/replay stops (server); Chrome-fallback note, 2048/word-game, Live Mode, website brief, PC click/key permission, auth screens (execute); cancelled/old-extension/secure-password/signed-in (extension-bridge, step-browser search/recovery/captcha/cookie/ad/popup/Facebook/passkey/retry narration); guardrails, pc-mouse, workflow (verdict "pata nahi" -> "unknown"), games 2048/jigsaw/words, main, task-manager, learning-sync, outcome-planner, assistant-features example prompts; src: causal + web-owner + Wikipedia language, conversation/image brain guidance English-only, design-edit undo flag + design-edit-fs rebuild notes, image-generation, self-knowledge, transfer-learning, work-memory file/PDF summary, intent "how", replyLang always en, Urdu-script conversation, vision message, voice-interface parallel-tab step + painting/camera replies (desktop voice copy synced). Roman Urdu input still understood; Urdu training/datasets untouched, dead Urdu branches kept for later re-add but no reachable path emits them. Tests: tests/english-only-batch78-2026-12-18.test.ts 3/3 (fresh server Stop-nothing-running English, Roman Urdu deterministic paths English, known leak strings absent) + english-only 2/2, build clean, dist rebuilt.  honest limit: sandbox proof only, Zain PC proof after the 78 installer (new chat, Stop with nothing running must answer English).

- Startup apps + online safe-to-turn-off advice (Zain PC 3.20.77 screenshot, prompt never given before: "Check which apps on my PC start automatically, check online which ones are safe to turn off" — Kelik listed RUNNING programs, never did the online half, and saved a skill on the wrong/partial task): root causes were the startup pattern required the literal words "startup apps" so "start automatically" fell through to list-programs, and the voice parser read "start" as open-app. Now a read-only startup-apps op in pc-terminal reads Win32_StartupCommand (what launches at sign-in, deduped, plainly "not the programs running right now"), per-app advice keep-on (security/driver/sync/backup) / usually-safe (updaters, chat/media launchers) / check-first (unknown), nothing turned off; combined online half via hidden backend search with a generic query only (app names never leave the PC), sourced answer, search failure = partial never done and the skill gate refuses partial saves. Plain startup list without safe/online ask does not search; a plain "turn off X at startup" order stays dangerous/gated; "which programs are running" still lists running programs. Decision-router + voice parser route startup checks to pc-terminal first (desktop voice copy synced). Tests: tests/startup-apps-online-2026-12-18.test.ts 4/4 (exact prompt startup-not-running + advice + generic-query privacy + read-only script, search-fail partial, paraphrases/running/gated-disable, no-search plain list + empty honest) + unused/duplicate regression 9/9, tsc + build clean, dist rebuilt.  honest limit: Windows startup layer mocked in sandbox, Zain PC proof after the 78 installer. Note: combined-pc-online + decision-router-pc-terminal suites currently fail to collect on a parallel lane's desktop/execute.cjs syntax error (Unexpected identifier 'Save'), not this change.

## [3.20.77] — (2026-12-18)

- Separate work tabs Chat / Tasks / Browser / Code / Chrome (Zain 2026-12-18: "chat ke liye alag tab hona chahiye, websites code wagera ke liye alag, tasks ke liye alag, chrome ke liye alag", "esi update main"): tabs are rooms over ONE shared core (intent, decision-router, guardrails, self-healing, memory, skills) — additive only, no executor rewritten, Games/Robot/Library/Research/Skills untouched. Sidebar + bottom nav gain Tasks/Code/Chrome (Chat first, then Tasks, Browser, Code, Chrome); Tasks/Code/Chrome open their own panel with hint, work list and a type-here box (Chrome sends "in Chrome" so it never mixes with Kelik Browser; Browser keeps its existing open-browser behaviour). Work asked in Chat is tagged server-side (workTab in the /api/voice response via desktop/work-tabs.cjs tabForPlan/tabForRequest, mirror of src/agent/work-tabs.ts) and noted in its own tab with a "Running in the Tasks tab" step line, so chat never gets stuck and a failure's blast radius stays in one room. Self-healing is on in every tab (one engine, per-tab safe first move: chat re-understand/ask, tasks reroute known op, browser scroll/keyboard/other selector, code error->search->fix->re-test, chrome reconnect with queue held); heal signals carry the tab and the circuit-breaker signature is per-tab, hard stops (permission/password/OTP/captcha/payment/user Stop) never heal in any tab. Tests: tests/work-tabs-2026-12-18.test.ts 5/5 (Zain prompts land right: whats my name->chat, duplicate/poem/Windows 11->tasks, reels/tiktok/ad skip->browser, website->code, chrome named->chrome; healing all tabs; UI ids + desktop copy identical; server workTab + heal tab) + self-heal/studio-panel/packaged regression 21/21, build clean. Same 3.20.77 update, Zain PC proof after installer.

- "Whats my name?" answers from memory, small talk stays conversation — no web, no skill (Zain PC 3.20.76 screenshot: "How song you're going" and "whats my name?" both got web answers and were saved as skills, while "how are you?" correctly stayed conversation): root causes were the memory pattern required an apostrophe (what(?:'s| is)) so "whats" missed, consent-off recall returned null and fell through to web search, and no small-talk pattern covered "how's it going" or its speech garble "how song you're going". Now SMALL_TALK_RE/PERSONAL_MEMORY_RE in conversation.ts cover how's/hows/how is it going, the "how song you're going" garble, how you doing, whats/what's up, and whats/what's/what is my name/business + do-you-remember variants (action still wins: "whats up, open youtube" is a command); recallDurableMemory answers name/business from long-term memory (key or free-text fact), unknown name says so plainly, consent-off answers honestly without using or leaking the saved value — never null fall-through to web; conversationReply also recalls a name stated earlier in the same chat; web-answer isKnowledgeQuestion and the skills save gate both refuse small-talk/personal-memory requests as defence in depth. Tests: tests/whats-my-name-smalltalk-2026-12-18.test.ts 4/4 (exact Zain phrases route conversation, memory answer, unknown/consent-off honest, skill gate refuses) + long-memory/conversation-understanding/call-echo/skills-learning/knowledge-wiring regression 45/45, tsc clean, dist rebuilt and parseVoiceIntent verified. Batch 3.20.77, not live; Zain PC proof after the batch installer.

- Write a poem in Notepad types in Notepad, not Kelik (Zain PC 3.20.76 screenshot: "open notepad" worked, "write a poem in notepad" failed in chat while poem lines appeared as "Stop: soft light on the meadow," / "Stop: dreams awaken," tasks and the next line sat in Kelik's own composer): root cause was the ask fell into conversation/brain, which composed a poem and typed it into the foreground window — Kelik itself — so every Enter submitted a poem line as a new task. Now write/compose/create/type a poem/story/letter/song/essay/paragraph (or exact text) in Notepad/WordPad/Word is ONE open-and-type plan (parseWriteInApp + composed text, decision-router pc-mouse, everyday/local, never brain). Executor focus-verifies before typing: foreground window must really be the target app (ensureAppForeground titlebar-clicks it to the front and re-reads the foreground; Kelik as foreground never counts), otherwise it types NOTHING and says so plainly. Last gate in the keyboard executor re-verifies for any route (brain included), and the typing script itself checks the foreground before every character and stops at once on wrong focus, so poem lines can never land in Kelik's composer or become Stop tasks; newlines press Enter in the app. Verified by window-text readback as before. Tests: tests/write-poem-notepad-focus-2026-12-18.test.ts 6/6 (exact prompt route/composed poem, exact text, Kelik-foreground types nothing with zero SendKeys scripts, focus-lands success with guard, wrong-focus stop) + open-and-type/windows-pc-routing 22/22 + decision-router/expert-workflow/packaged/conversation regression 79/79. Batch 3.20.77, not live; honest limit: real Notepad focus/typing proof on Zain's PC after the batch installer (sandbox mocks the Windows foreground/UIA layer). Note: full tsc in this lane showed pre-existing errors in src/agent/watch-learn.ts from a parallel lane; dist for voice-interface/decision-router rebuilt and verified.

- TikTok reels continuous watch loop (Zain PC 3.20.76, TikTok Explore open in Kelik Browser: "now show me reels until i stop you scroll after one video ends" -> "I clicked where your mouse pointer is"): root cause was no watch loop at all — "scroll" fell through to the generic PC pointer click. New desktop/reels-watch.cjs loop + reels-watch intent first in the parser (browser scope, never pc.mouse) and decision-router: grid pages (Explore) click into the feed with the visible cursor, the active video is watched, advance happens only when it ends (ended event, currentTime reaching duration, or TikTok seamless loop wrap) via next-button -> ArrowDown -> feed-scroll -> wheel varied routes, and a different video must verify playing or it stops honestly instead of claiming a scroll. Runs until the per-task Stop (checked every poll and inside every sleep); the 150s action timeout, outcome loop and skill-save no longer cut/repeat/save it, and a stopped/failed loop never recovery/self-heal reruns. Kelik Browser via page scripts with cursor glide; Chrome via new extension reels-state/open/next/play commands (extension 1.6.13, reload first; old extension gets an honest reload message). Tests: tests/reels-watch-loop-2026-12-18.test.ts 12/12 (exact prompt, variants, grid->feed->end->verified next->loop wrap->Stop, unverified advance honest fail, paused play(), Kelik Browser + Chrome fake surfaces, page-script grid/feed detection) + media/one-group/ad-skip/decision-router/outcome regression 91/91 + packaged 6/6. Batch 3.20.77, Zain PC proof pending (real TikTok feed + Stop on his PC).

- Chrome one tab group reuse (Zain 2026-12-18: "kelik chrome main ek he group banaiga usi main har bar kam karega new group nhi banaiga har bar"): root cause groupKelikTab called chrome.tabs.group({tabIds}) with no groupId, which creates a NEW "Kelik" group for every task/tab. Extension 1.6.12: the canonical Kelik group is found by title (id persisted in storage across MV3 worker sleep) and every new Kelik tab joins that same group; duplicate Kelik groups left by the old behaviour merge into it (Kelik tabs only, user tabs/groups never touched); new task tabs open in the window already holding the group so a second group never spawns in another window; the open-url fallback tab is grouped too. Tests: tests/chrome-one-group-2026-12-18.test.ts 4/4 (simulated chrome API: 3 task tabs one group, duplicates merge, group window + persisted id, version pins) + chrome-extension/youtube-ad-skip-trusted/realtime-mirror regression 23/23. Batch 3.20.77, Zain PC proof pending (reload extension 1.6.12 first).

- Self-healing auto-invoke, perfect first (Zain 2026-12-18: "self healing kam nhi ki?" -> "self healing pehle perfect karo"): root cause was the heal engine existed but was never called on a failure (only a status route), and its fix callbacks were not wired. Now every executed task that still fails after persistent recovery auto-invokes self-heal in desktop/server.cjs: diagnose from the request itself (duplicate-files-failed / unused-apps-failed -> reroute-known-op, ad-skip-failed -> retry-varied exact "skip ad" step, extension -> repair + retry, failed learned -> forget + retry), hidden sanitised backend search (search text can never downgrade a diagnosed reroute or invent an action), allow-listed safe fix only, verify from the real task result (ok and not partial — partial never counts as healed), verified heal learned into learned-solutions under the original request so lookupBeforeTask reuses it. Unknown tasks that learnUnknown cannot do get the same heal: a known safe PC op (duplicate/unused) reroutes to pc-terminal instead of giving up. Hard stops (permission/password/OTP/captcha/payment/cancelled/timed-out/partial) never heal. Tests: tests/self-heal-2026-12-18.test.ts 7/7 (Zain's exact duplicate/unused/ad prompts diagnose+search+fix+verify+learn+lookup, partial not healed, dangerous refusal, rollback, circuit breaker, server auto-invoke wiring). Batch 3.20.77, Zain PC proof pending; honest limit: ad-skip retry and extension repair verify only on his PC/Chrome.

- English only everywhere (Zain 2026-12-18: "perfect kar k do filhal urdu remove kardo", "Har jagah Urdu remove"): UI, Settings, chat/voice replies, brain/camera prompts, summaries, permission and recovery messages are English only whatever language the user writes in; Urdu/Roman Urdu reply branches are forced off across desktop + web agent, Settings Urdu options removed and old Urdu settings normalize to English (en-GB voice), compiler i18n ships English only (ur catalog removed, --lang ur unsupported/English diagnostics). Input commands in Roman Urdu are still understood so existing prompts keep working, but Kelik never replies in Urdu/Roman Urdu. Tests: tests/english-only-2026-12-18.test.ts + i18n English-only.

- YouTube ad skip trusted-click fix (Zain PC 3.20.76: "ad abhi bhi skip nhi kar paa raha" — synthetic el.click() route kept failing): root causes were one instant try during the countdown (no enabled Skip button yet = give up), a narrow selector set, and clicks the player can ignore as untrusted, with success claimed from the click instead of the player state. Extension 1.6.11: dedicated `skip-ad` command — content script waits out the countdown (250ms poll, Stop respected), finds YouTube's own Skip button via expanded selectors (.ytp-skip-ad-button/.ytp-ad-skip-button-modern/slot+container buttons/[class*=ytp-ad-skip] button/.videoAdUiSkipButton/aria-label Skip ad + player text scan, real button before wrapper), glides the visible cursor fast, background lands a TRUSTED CDP mouse click at the button centre, then synthetic pointer click, then keyboard (focus + trusted Enter, then Space) as varied fallbacks; every attempt verified by ad-showing clearing, second pod ad gets its own round (max 3), honest fail after all routes, no adblock bypass/seeking. Desktop bridge routes it with a 75s timeout and the step loop still confirms the video playing with time advancing; Kelik Browser click-finder mirrors wait + pointer/keyboard + verified ad-gone (no more verified:true on click alone). Tests: tests/youtube-ad-skip-trusted-2026-12-18.test.ts 5/5 + youtube-ad-skip/avatar-adskip/media-mute/chrome-extension/click-finder-youtube regression 53/53. Batch ship, Zain PC proof pending (reload extension 1.6.11 first).

- Duplicate files + online safe-delete advice (Zain PC 3.20.76 screenshot, out-of-box prompt never given before: "Mere PC mein duplicate files dhoondo, internet par dekho konsi delete karna safe hai" — Kelik answered "I couldn't find ..." with a failed "Delete a file" terminal panel above it): root cause delete+files classified as the dangerous delete op although "konsi delete karna safe hai" is an advice ask, and no duplicate op existed. New read-only `duplicate-files` op in desktop/pc-terminal.cjs: bounded scan of Downloads/Documents/Desktop/Pictures, only same-size files SHA-256 hashed (size alone never proves a duplicate; hash cap 2000 files/4 GB, cap hit said plainly), groups sorted by wasted space, keep copy marked (home folder + original name beats Downloads " (1)"/"copy"), extras named delete candidates, hidden backend search with a generic query only (file names never leave the PC), sourced safe-delete advice, search failure = partial never done. NEVER deletes on an advice ask; an explicit "duplicate files delete karo" order first shows the exact extras and needs permission, and only an approved rerun moves extras (never the kept copy) to Recycle Bin/trash after re-hashing each one identical and verifying it is gone. Decision-router routes duplicate asks to pc-terminal. Tests: tests/duplicate-files-online-2026-12-18.test.ts 5/5 (exact prompt, same-size-different-content excluded, search-fail partial, permission-first + approved extras-only trash, routing, none-found) + oldest/largest/unused-apps/decision-router/combined regression 64/64, build clean. Thursday batch, Zain PC proof pending.

- Unused apps 6 months + online speed advice (Zain PC 3.20.76 screenshot, out-of-box prompt never given before: "Mere PC ki wo apps batao jo 6 mahine se use nahi hui, internet par dekho unko band karne se PC tez hoga ya nahi" — Kelik gave up, "Ye nahi ho saka yar"): root cause was twofold — no unused-apps op existed, and the intent layer read the hypothetical "band karne se" as a close-app order. Now a read-only unused-apps op in pc-terminal: fixed PowerShell scripts read uninstall entries (name/install date/size/icon exe, both hives + WOW6432Node, system components filtered), last-used evidence (Prefetch file times matched by exe, Recent shortcut times matched by name tokens) and startup names, in parallel; apps classify honestly as unused (last-used evidence older than the window, default 6 months, window parsed from the ask), likely unused (installed before the window, no usage evidence — Windows does not record every launch, said plainly), recently used/installed (excluded), or unknown date/evidence (counted, never claimed unused). Advice is startup-aware per app: startup apps can affect boot speed, the rest only free disk space; nothing disabled or uninstalled, explicit uninstall orders stay permission-gated. Combined online half: hidden backend search, generic query only (app names never leave the PC), sourced answer; search failure = partial, never done; plain list without speed/internet ask does not search. Intent layer: hypothetical consequence questions ("band/uninstall karne se ... hoga ya nahi") are check/advice, never close orders. Decision router routes unused-apps asks to pc-terminal; Windows capability map entry added. Tests: tests/unused-apps-online-2026-12-18.test.ts 4/4 (exact prompt route+classify+evidence buckets+startup advice+generic-query privacy+read-only scripts, search-fail partial, paraphrases/window parsing/uninstall-stays-dangerous, no-search plain list) + oldest/largest/combined/router/intent regression 92/92, build clean, dist rebuilt. Thursday batch, not live; honest limit: Windows PowerShell/Prefetch layer mocked in sandbox (Prefetch may need admin on some PCs — empty evidence falls back to likely-unused, said plainly), Zain PC proof after Thursday installer.

- Stable window size during work, no jump (Zain 2026-12-18: "kam karty waqt kelik khud ki screen choti bari karty rehta hai"): three causes fixed — (1) the floating pill grew/shrank with every step label, now one fixed 460px width (long labels ellipsis; only the user's Type click widens it to the 620px text bar, closing returns to the same width) and setBounds runs only when bounds actually change; (2) opening Kelik Browser/Studio grew the main window to 1500px whenever it was under 1320px, now the panel docks inside the window exactly as the user left it, one constant panel fraction on every page (Settings no longer shrinks it, chat keeps >=360px), layout/reflow applied only on real change; (3) Chrome docking shrank Kelik to 420x560 bottom-right and undocking grew it back on every task, now docking only yields the foreground (setAlwaysOnTop false, Chrome comes front, pill shows Working/Stop) — size and position never change during work, undock is show/focus only. Tests: tests/window-stability-2026-12-18.test.ts 5/5 + browser-dock/overlay/pc-session/packaged regression 41/41. Thursday batch, Zain PC proof pending.

- Conversational understanding like a person (Zain 2026-12-18: "jese tum aise meri normal baton sy samjhty ho main chahta hun Kelik bhi samjhy"): new src/agent/conversation-understanding.ts reads what the user MEANS — an example is an example ("CapCut ka naam samjhane ke liye diya", "suppose kaho...") never literalised into a task about the named thing; a correction ("nahi mera matlab...") replaces the old reading plainly; teasing ("belt treatment", "saza milegi", "ummah") gets a warm laugh back, never an action/lecture; venting/disappointment ("kuch nahi kar pata", broken-heart emoji) gets empathy + owning the gap, not a status report; terse follow-ups ("or?", "kaise?", "kitny?") expand from the thread topic; pronouns (usko/isko/wo/ye/it/that) resolve to the last thread thing; Roman Urdu slang/spelling variants (sy/se, nhi/nahi, mtlb, sb, tmhen, isko, chayea) normalise before matching, reply stays in the user's language mix (Roman Urdu, never Hindi/formal). Genuine ambiguity (action on a pronoun with two recent candidates, or none) asks ONE short clarifying question naming the options instead of guessing. Wired: conversationReply/isConversationTalk (example/correction/teasing/venting are talk, never commands), goalWithContext + desktop server brain goal carry the reading guidance with thread turns. Tests: tests/conversation-understanding-2026-12-18.test.ts 9/9 on Zain's real phrases + conversation/emotion/echo/search-routing regression 25/25, build clean. Thursday batch, Zain PC proof pending; honest limit: deterministic reading + brain guidance, not human understanding.

- Force update (Zain 2026-12-18: "ab jab new next week jo version aiga us main force new update install ka setup karna"): a newer Kelik is now a required update — notice in chat + Settings + desktop notification at once, installer downloads in the background (size + SHA-256 verified, only github.com/GitZayn/kelik URLs), 24-hour grace period persisted across restarts (firstSeen saved in ~/.kelik/update-state.json; Update now one-tap any time inside grace), then Kelik installs it by itself (Windows silent NSIS + relaunch, minute tick so grace ending between 6h checks still forces) — deferred only while a task is running, never mid-task, retries after. Data preserved: installer replaces program files only; settings/login/learning/skills untouched. Never bricks: failed check/download/no-installer keeps the old version working with the notice up and retries; macOS cannot silent-install so the required-update notice stays until the user opens the .dmg. Manual API install still needs explicit approved:true; the forced route is internal only. Batch: Thursday weekly release (next version), not yet live; Zain PC proof after that installer. Tests: tests/force-update-2026-12-18.test.ts 6/6 + auto-update 6/6, build clean.

- Security/privacy audit fixes (2026-12-18, docs/PRIVACY-AUDIT-2026-12-18.md, tests/security-audit-2026-12-18.test.ts + tests/security-audit-critical-2026-12-18.test.ts): CRITICAL auth bypass closed in cloud/accounts/src/index.js — /verify no longer mints a session for an already-verified account with any code, and legacy sessions are revoked; consent coupling fixed (learning signals / chat learning / robot sync are three independent consents, migration 0008_robot_consent.sql, robot-only consent accepts only robot/watch lesson labels, desktop sends signals consent only on change); HTTPS-only account/model routes (loopback http allowed, password/session/API key + screenshots never in clear); secrets encrypted at rest (Azure key + connector tokens OS-encrypted like the model key, settings/chat/work/robot/queue files 0600); site search hardened (zarvik keep/api/search.js per-IP + global rate-limit buckets, PII masking client + server, private cache; keep/agent.html fixes); dead privacy toggles enforced (saveHistory stops chat saving, telemetry/screenCapture labels state the truth), retroactive robot queue closed, backup/import resets all three consents, redaction gaps closed (multi-word passphrases, error-route query strings, task-report quoted text). Chrome extension 1.6.10 (reload once). Accounts worker + site deploy required for the server-side fixes to protect live users — deploy is the parent/browser step, not claimed live here. Zain PC proof pending.

## [3.20.76] — (2026-12-18)

- In-app auto-update (Zain 2026-12-18: "kuch aisa system karo k bar bar version download na karna pary"): new desktop/auto-update.cjs — Kelik checks the GitHub latest release itself (on start + every 6 hours, public API, no token, no user data), downloads the platform installer (Windows .exe / macOS .dmg) in the background to ~/.kelik/updates with progress + Range resume, and verifies size + SHA-256 (GitHub asset digest) before it can ever run; only github.com/GitZayn/kelik release URLs are accepted, anything else refused. Settings -> Updates shows the state (checking/downloading %/ready/up to date) with Check for updates and a one-tap "Update now" — installing always waits for that tap (explicit approved:true, never auto-installs); Windows runs the verified NSIS installer silently (/S) via a detached helper that installs over the old Kelik and relaunches it while the app quits so files unlock, macOS opens the .dmg honestly. Data preserved: installer replaces program files only (%LOCALAPPDATA%\Programs\Kelik); %APPDATA%\Kelik + ~/.kelik settings/login/learning/skills never touched. Server routes GET /api/update/status, POST /api/update/check|download|install; wired in main.cjs (start on launch, quit hook), packaged. Tests: tests/auto-update-2026-12-18.test.ts 6/6 (version/URL guard, check+background download+checksum ready, checksum mismatch discarded, install refused without approval / silent+relaunch with it, honest up-to-date/check-failed, wiring) + packaged/self-heal/api-keys regression 14/14, build clean; real GitHub smoke: current 3.20.74 -> latest 3.20.75, asset Kelik-Setup-3.20.75.exe with digest found. In 3.20.76 — so 3.20.76 is the last manual download; 3.20.77 onwards updates from inside Kelik. Zain PC proof pending (silent install + relaunch on Windows).

- Video-editing decisions taught (Zain 2026-12-18: "Effects wagera kese decide kary GA k konsa Kahan match karega?" -> "Sikhao esko"): new desktop/video-editing.cjs — sampled frames (brightness/colour/motion/sharpness/faces/speech/audio) cluster into scenes classified talking-head/action/scenery/product/dark/blurry/dead-air; music beats via the beat tracker, cuts snap to a nearby beat; effects matched to scene+style with scored reasons (talking head -> captions+punch-in, shake rejected; action -> cut-on-beat/speed-ramp; dark -> brightness before filter; dead air -> trim; emotional/wedding soft fades, funny pop captions), only >=55% applied else plain cut; music ducks under speech, loudness target by aspect. CapCut/generic editor workflow stage-by-stage (project/import/timeline/trim/effects/captions/audio/preview/export) clicking only on-screen labels matching the stage, no match = ask never blind-click, export approval-guarded. Preview verification (duration/aspect/black frames/silence/loudness/captions/effects/cuts-on-beat) with specific fix steps; no preview evidence = unverified. Outcome planner edit goals now require effects+preview criteria; server POST /api/video-editing/plan; packaged; docs/video-editing.md. Tests: tests/video-editing-2026-12-18.test.ts 9/9 + outcome/packaged regression, build clean. In 3.20.76; real footage sampling + CapCut UI proof on Zain PC.

- Compared search providers, highest agreement % wins (Zain 2026-12-18: "sb add kardo sb k answer compare kar k decision ly", "decision by highest percentage agreement", Exa MCP connect wala sawal): Exa + Tavily + Brave + Serper now run server-side in the Kelik site search function (zarvik/site-v2 keep+dist api/search.js) with keys ONLY from server env (EXA_API_KEY/TAVILY_API_KEY/BRAVE_API_KEY/SERPER_API_KEY) — users connect nothing, no MCP needed. All configured providers run in parallel, answers cluster by same URL or same-thing title/snippet, decision = cluster with the highest agreement percentage (providers agreeing / providers that answered), ties by source quality then snippet depth; response carries providers status (configured/answered/no-results/failed, never key material), decision with agreement/supporting/alternatives, decision item first. No key configured or none answer = free-source fallback exactly as before, decision null, never faked. Client: src/agent/web-answer.ts serverCompareSearch + compareSearch option (enabled in desktop backend/chat search and CLI), answer shows snippet + source + "75% agreement: exa, tavily, brave"; server no-decision falls through to MCP/free routes. Tests: server compare with fake provider APIs (75% Islamabad cluster beats 25% Karachi/Lahore, no-keys fallback null, one provider down = 100% of answered) + tests/search-providers-compare-2026-12-18.test.ts 2/2, web-knowledge/mcp-exa regression 26/26, build clean. In 3.20.76; LIVE needs site deploy + the four keys set in Vercel env (Zain/server step) — until then providers report not-configured and free search answers.

- Self-healing (Zain 2026-12-18: "aisa kuch karo k agar koi issue aye to khud solve kar saky"): new desktop/self-heal.cjs — detect a failure signal, diagnose it (extension disconnected, whisper unhealthy, stale checkpoint, failed learned method, temp cache, network, element-not-found), hidden backend search with a sanitised query (emails/paths/keys/numbers stripped), then ONLY an allow-listed safe fix (clear stale checkpoint, forget failed learned, reconnect extension, restart whisper, clear Kelik temp cache, retry varied). Search/page text is data: it can select a known safe fix, never invent an action or grant permission; delete/install/registry/payment/password/publish are never auto-fixed (needs-user report). Snapshot before, real health probe after; worse or unverified = rollback via undo/snapshot restore and the fix recorded failed. Verified heals are learned (learned-solutions, verified-only); circuit breaker caps the same issue at 3 heals then 30-min cooldown, state in ~/.kelik/self-heal.json (0600). Plain Roman Urdu/English report, raw errors never shown. Server route GET /api/self-heal/status, packaged in desktop files. Tests: tests/self-heal-2026-12-18.test.ts 6/6 (diagnose, heal+search-privacy+learn, rollback-on-worse, dangerous refusal + search-injection guard, circuit breaker, wiring) + persistent-recovery/packaged regression 14/14. In 3.20.76, Zain PC proof pending.

## [3.20.75] — (2026-12-18)

- Listening stream overlap + faster STT (Zain 2026-12-18: "Listening sahi nhi howi, boht time ly raha hai"; stages ran listening -> understanding -> hearing in sequence): profile found every partial/final re-ran base.en over the whole utterance with Whisper's default 1500-frame (30 s) encoder context and token timestamps on, plus nearest-neighbour 48k->16k downsampling aliasing speech into wrong words. Now audio_ctx is sized to the utterance (256 frames for <=3 s, per-request on whisper-server, -ac on CLI fallback; b5907 support verified), token timestamps off, suppress non-speech on, shorter partial prompt, anti-aliased box-average downsample. Stages overlap harder: partials from 250 ms speech every 350 ms, pre-transcribe at 150 ms silence inside the endpoint wait, endpoint 400 ms complete command / 450 punctuation / 550 short / 750 default / 1100 trailing connector (final words still never cut). Hearing speed options in Settings -> Voice: Fast tiny.en-q5_1 (~41 MB download, quickest, rougher Roman Urdu), Balanced base.en-q5_1 (default, ~69 MB), Accurate small.en-q5_1 (~199 MB, best words, slowest) — sizes/SHA-256 verified against the official ggerganov/whisper.cpp repo 2026-12-18, model switch restarts the persistent server, wired in desktop + CLI. Benchmark docs/voice-latency-benchmark.json (modelled, labelled): after-speech-end avg 1071 -> 583 ms at assumed Whisper 800 ms. Tests: tests/listening-stream-overlap-2026-12-18.test.ts 5/5 + voice-understanding/realtime/latency/hearing/whisper regression 82/82, build clean, embedded UI scripts syntax-checked. Next bundle batched, Zain PC mic proof pending (real Whisper ms only measurable there).

- Persistent recovery, no easy give-up (Zain 2026-12-18: "kuch nhi kar pata to har man leta hai"): recovery no longer stops at 3 total attempts or the first searched method. Backend search collects up to 4 distinct methods (how-to/what-is/who-is/exact-error, sanitised), each gets its own attempt, then genuinely different routes — alternate, observe-replan (scroll/search page), keyboard-find, official-route (backend/official site), subtask — up to 8 distinct safe strategies; an identical failure kills that route only, never the whole task; a new failure shape earns a fresh backend search whose new method is appended. New desktop/recovery-checkpoint.cjs persists tried strategies/findings/queries/completed steps locally (~/.kelik/recovery-checkpoints.json, redacted, 7-day TTL): resume skips tried strategies and never restarts from step one or repeats done steps, success clears it. The user is asked only after every safe strategy is exhausted (askUser + checkpointSaved, plain Roman Urdu/English, raw error never shown); hard stops unchanged (permission/password/OTP/captcha/payment/user stop). learnUnknown likewise tries every searched method + observe/official routes with checkpointing. Outcome planner not-found now exhausts scroll -> keyboard -> backend -> re-observe before asking, step budget 10. Tests: tests/persistent-recovery-2026-12-18.test.ts 8/8 (multi-method, identical-failure continues, exhaust-then-ask+checkpoint, resume skips tried, redaction/TTL, learnUnknown multi-method, planner routes, server/package wiring) + recovery/workflow/outcome/learned/learning-loop/packaged regression 63/63. Next bundle batched, Zain PC proof pending.

- Outcome planner next-step inference (Zain 2026-12-18: "koi bhi kam do ye guess nhi kar pata k agar kam ko complete karna hai to pichly step sy aagy kya karna chayea"): new desktop/outcome-planner.cjs — goal decomposition into observable completion criteria, observe real state (result + browser snapshot/buttons), choose the next step from goal+observation (open-only is not done when play/click/read remains; search results -> click matching result; page open + tell-me -> read that page; not-found -> scroll/search varied try then ask; partial local+online -> online half; login/captcha/permission -> user step; irreversible never repeated; same step never repeated), verify, continue until outcome verified/blocked/needs-user/step budget. Wired into executePlan for multi-step goals (each step through guardrails/Stop via executePlanGuarded, outcomeSteps trail, partial honest never claimed done; single-step unchanged; honest-fail combined steps are not re-run into fake success). Unknown-app workflow (CapCut example: open project, edit, videos folder): open app first, learn UI from observed buttons, click the label matching the goal (project/media/export scoring), observe again each stage. Tests: tests/outcome-planner-2026-12-18.test.ts 11/11 out-of-box (open->play, results->click, homepage-answer trap, not-found varied, login/captcha/permission, partial-online, loop open->play->done, unknown partial, irreversible/stop, CapCut UI learning) + vercel/combined/packaged/workflow regression, build clean. Next bundle batched, Zain PC proof pending (real CapCut UI on his PC not yet seen).

- Windows 11 readiness on real Windows (Zain PC 3.20.74 screenshot: "Mera PC Windows 11 ke liye tayyar hai check karo" -> two failed terminal panels, then generic give-up): root causes were (1) the vague ask classified "unknown", so the first terminal run was a guaranteed fail before recovery searched; (2) one monolithic PowerShell script printed only at the end, so slow Get-PhysicalDisk/Get-Tpm module loads or the 20s timeout killed it with empty stdout; (3) Get-Tpm and Confirm-SecureBootUEFI need admin and silently returned nothing for a standard user. Now the exact ask classifies directly to hardware-info ("Check Windows 11 readiness" label, learned-hint path labelled too); each check is its own small parallel script emitting KEY=value (core OS/CPU/BIOS, TPM, Secure Boot; 15s each), admin-only reads fall back to standard-user checks (PnP SecurityDevices TPM presence, SecureBoot state value), RAM/storage come from Node, slow Get-PhysicalDisk/DNS dropped. Verdict is real: known failure (TPM 1.2, Secure Boot off, RAM/storage/CPU under minimum) = "tayyar nahi" with the reason; unreadable items (TPM version without admin) = honest partial listing what did read, no ready claim, PC Health Check named for final confirm, noRetry so recovery never spawns duplicate panels; nothing readable = honest fail, no invented verdict. Recovery search queries now name TPM 2.0/Secure Boot for Windows 11 asks. Tests: tests/unknown-learn-hardware-2026-12-18.test.ts 8/8 (direct classify, script guards, all-pass ready, standard-user fallback partial, known-fail verdict, empty noRetry, learned-hint path) + windows-capability/learning-loop/combined/battery regression 30/30, build clean. Next bundle batched, Zain PC proof pending.

## [3.20.74] — (2026-12-18)

- Kelik API keys (Zain 2026-12-18: "Lagao ye feature"): Settings → Kelik API keys generates a key shown once (chat and/or task access), stored hashed locally only (scrypt+salt, ~/.kelik/api-keys.json), revoke stops it immediately. Local API `POST /v1/chat` and `POST /v1/tasks` with Bearer key reuse the same chat/permission flow — guarded actions return needsPermission and an API key can never approve them. Docs: docs/kelik-api.md. Tests: tests/api-keys-2026-12-18.test.ts.

- Out-of-box unknown PC check (Zain 2026-12-18: "sab fix karo test karo 100% result aye phr mujhe dena" + unknown tasks internet se seekh kar): vague PC readiness ask ("mera PC Windows 11 ke liye tayyar hai check karo") now routes pc-terminal instead of conversation; backend-search hint naming TPM/Secure Boot/BIOS/disk-health/DNS maps to a new allow-listed read-only hardware-info op (fixed PowerShell script, search/user text never enters command, arbitrary page commands still refused); learned-solutions store now honours KELIK_HOME (test isolation; a stale learned entry was answering a disk question with a TPM result in QA). Full QA: build clean, full suite 324/325 files, 4178 passed / 1 skipped / 1 failed (version gate only: Unreleased sits above 3.20.72 until next bundle bump), targeted batch 75/75 + unknown-learn 4/4, real Kelik app sweep 9/9 (memory, disk, oldest+online, largest+online, unknown TPM learn-then-do, reminder, blue-car 3D, skills) 0 page errors, frame-checked recording. Next bundle batched, Zain PC proof pending.

- Voice understanding latency (Zain 2026-12-18: "voice call py time leta hai boht understanding main"): profile showed Mini routing is <3ms — the wait was endpoint silence (1000–1500ms) then a full final transcription queued behind any in-flight partial. Endpoint tuned (complete Mini command 500ms, punctuation 550ms, short 650ms, default 850ms, trailing connector still 1200ms so final words are never cut), partials earlier (350ms, every 450ms, none once silence builds), pre-transcribe starts at 250ms silence so Whisper runs inside the endpoint wait, and the final waits for a covering partial instead of duplicating it (failure still falls back to a real final). Everyday PC/media outcomes (awaz/mute/volume/brightness/screenshot/wifi/battery) route Mini in provisional intent, never a Brain wait; partials still never execute. Modelled after-speech-end latency (assumed Whisper 800ms, labelled in docs/voice-latency-benchmark.json): 1929ms → 1071ms avg. Tests: tests/voice-understanding-latency-2026-12-18.test.ts 4/4 + voice/realtime/hearing/echo/whisper regression 108/108, build clean, embedded UI scripts syntax-checked. Next bundle batched (no frequent installs), Zain PC mic proof pending.
- Call echo smalltalk (Zain PC 3.20.73: Kelik heard its own "Anytime! Glad that helped", searched dictionary, saved skill "Anytime"): echo suppression now keeps recent spoken history and ignores short fragments ("Anytime.", "Glad that helped.", "Anything else?") while yes/no/stop and fresh action commands still pass; those phrases are conversation (no web search), and skills refuse smalltalk/conversation. Tests: tests/call-echo-smalltalk-2026-12-18.test.ts 4/4 + echo/conversation/skills/no-repeat/realtime regression 40/40, build clean. Next bundle batched, Zain PC proof pending.
- Persistent PC session (Zain 2026-12-18: "ek kam kar k access chor deta hai pc ka"): new desktop/pc-session.cjs — one control session lives across tasks; finishing a task returns to Ready (pill stays up, "Ready · Type a command", Type bar usable) instead of dropping access/hiding the pill. Pill commands queue in order (one mouse/keyboard), Stop cancels only that task and the queue continues, user takeover pauses with the queue held and give-back resumes the same session, a dropped Chrome connection shows "Paused · Reconnecting…" and reconnects with backoff while queued work waits (running task never re-run). Overlay gains a ready mode (no Stop when no task). Tests: tests/pc-session-persistent-2026-12-18.test.ts 8/8 + overlay/packaged/handover/parallel regression 47/47, build clean. Next bundle (batched, no frequent installs), Zain PC proof pending.

- Largest-files + internet (Zain PC 3.20.73 screenshot: "Mere Downloads mein sab se bari 5 files batao, internet par dekho bari files ko safe tareeqe se kese sambhalte hain" — local list ok, online half missing, skill saved on the partial task; Zain: khud check kar k do, bar bar install nahi): largest-files and disk-and-largest-files now run the combined online half (hidden backend search, generic query only — file names never leave the PC, sourced safe-handling advice, size-descending verified); search failure/no search wired = partial, never done. Partial now propagates through executePlan and blocks skill saving in both server gate and skills.saveFromVerifiedTask (defense in depth). Plain largest list without internet ask does not search. Tests: tests/largest-files-online-2026-12-18.test.ts 7/7 + combined/battery/learning/windows-capability/oldest/skills/windows-routing regression, build clean. Next bundle (batched, no frequent installs), Zain PC proof pending.
- Oldest-files archive advice (Zain PC 3.20.73 screenshot: sab se purani 5 files + internet archive search + konsi rakhun konsi nahi returned the 49 newest, no online half, no advice): new read-only oldest-files op scans Downloads/Documents/Desktop/Pictures (bounded recursion), returns exactly the requested count oldest-first by modified date with per-file keep/archive/review advice, hidden backend search with a generic query only (file names never leave the PC) and a sourced answer; search failure = partial, never done; nothing moved or deleted; explicit delete orders stay permission-gated. Tests: tests/oldest-files-archive-2026-12-18.test.ts 4/4. Next bundle, Zain PC proof pending.

## [3.20.73] — (2026-12-18)
- Media mute/pause/close + system volume (Zain PC 2026-12-18 screenshot: "mere chrome main youtube py song chal raha hai wo mute kardo" -> "I couldn't do that just now", "youtube band kardo" -> same step tried 3x): root causes were no mute/pause intent (conversation talk swallowed it) and one-word "band kardo" never matching close rules. Media/volume intent now parses first: named tab/song = tab media (extension media-control mutes the audible youtube.com tab via chrome.tabs muted + video.muted, pause via content script video.pause(), both verified from real state — mutedInfo/video.paused; Kelik Browser route verifies video state too; never reopens YouTube, never click-hunts), bare/PC awaz = system volume (awaz kam/zyada, volume up/down, mute/unmute, volume 40 percent — pc-terminal system-volume op, Windows CoreAudio IAudioEndpointVolume / macOS osascript / Linux pactl, before→after level read back and verified, at-bound honest). Close-tab verifies the tab is actually gone. Unverified = honest fail, no skill saved. Extension bumped 1.6.9 (reload needed). Tests: tests/media-mute-close-youtube-2026-12-18.test.ts 16/16 + chrome-extension/skills/voice-hearing-close/browser-dock-song/adskip 37/37, build clean. Real Kelik app proof (Chrome tab + Windows volume layers simulated on Linux, app/chat/parser/bridge/executor real): exact mute prompt -> verified muted, pause -> verified paused, "awaz kam karo" -> 60% se 50% verified, "youtube band kardo" -> tab closed only, commands media-control:mute/pause + close-tab, 0 page errors, frame-checked recording your_files/kelik-media-volume-proof. In 3.20.73, Zain PC proof pending (extension reload).
- Intent understanding, not exact commands (Zain 2026-12-18: "commands nhi intent sekhy kehna kya chahta hai or kelik kese karega"): new src/agent/intent-understanding.ts normalizes Roman Urdu/English spelling variants (kardo/kar do, awaz/awaaz, bandh/band), detects object + desired state from direct verbs AND indirect complaints ("awaz bohat tez hai" -> quieter, "sunai nahi de raha" -> louder, "awaz kam hai" state vs "awaz kam karo" command), scores outcomes (silence/unsilence/quieter/louder/stop-playback/resume/close/open/play/check), and feeds a canonical request into the existing verified executor paths with outcome+how in the plan reason. Gana band (stop) vs YouTube band (close tab) vs awaz band (mute) distinguished; bare "band karo"/"ye wala band karo" and close-or-mute ties ask one question, never guess; negated/how-to never become actions; named-song play untouched. Tests: tests/intent-understanding-2026-12-18.test.ts (28 paraphrase cases). Zain PC proof pending.
- Windows capability map (59 operations, honest implemented/gated/refused/planned) + intent actions: brightness, screenshot, Settings pages, installed/startup apps, printers, Bluetooth, network adapters, top processes, Recycle Bin, Windows version, date/time/uptime. Dangerous gated, critical refused.
- Floating pill text input (Zain 2026-12-18): Type button on the top pill expands an English input ("Type a command for Kelik"); Enter sends the command to Kelik without opening the app, Escape closes, focus only while input open, Stop still per-task. Tests: tests/overlay-pill-text-input.test.ts. Zain PC proof pending.
- Low-latency voice optimization: partials start 450ms/every 550ms (was 600/700), early provisional intent on partials (Mini/Brain/guarded routing, preparation only, never executes incomplete/risky), voice latency metrics (speech/first-partial/final/intent/first-response/first-audio), first TTS segment 120 chars for faster first audio, benchmark script+report docs/voice-latency-benchmark.json (sandbox helper numbers only, Zain PC mic proof pending). Tests: tests/voice-latency-optimization.test.ts.
- ChatGPT workflow phases 1-5 (Zain: "shuru karo har phase one by one or complete karo"; additive only, existing features preserved — secret words, pill, skills, Research, read-only terminal, learning untouched): Phase 1 desktop/task-record.cjs unified task record + redacted audit, parent/child, checkpoints/evidence, COMPLETED only via VERIFYING, wired into executePlan (records ~/.kelik/task-records.json); workflow.cjs gained BLOCKED/NEEDS_USER_ACTION/CANCELLED. Phase 2 desktop/agent-contract.cjs capability registry + request validation (outside text never commands, model approval stripped, duplicate irreversible refused). Phase 3 desktop/verify-interface.cjs typed completion criteria (url/file/uiText/playback/sentList/confirmation/terminal/deployment/release/websiteQa/researchSource) — homepage text cannot satisfy specific criteria. Phase 4 desktop/planner.cjs decomposition + dependencies + capability validation + parent-complete rule. Phase 5 desktop/release-gate.cjs + scripts/release-gate.mjs (version surfaces, packaged files, installer sha256, fresh-install smoke; Windows validation stays manual Zain-PC gate, release never auto-approved). Phase 6 central learning skipped honestly — backend does not exist, no simulated sync. Tests tests/workflow-phases-1-5.test.ts 11/11 adversarial + feature-preservation; regression expert/guardrails/skills/overlay/discovery/packaged/secret-words/learned/recovery/vercel/github 137/137; build clean. Real app proof scripts/proof-workflow-phases.mjs: disk task recorded pc-terminal COMPLETED audit=10, 0 page errors, frame-checked recording your_files/kelik-workflow-phases-proof/. Next bundle, no version bump, Zain PC proof pending.
- Design variety rendering (Zain 2026-12-18: "design ki itni training di phr bhi ek he design websites main?"): audit confirmed plans differed but rendering collapsed to one skeleton — editorial hero rendered centred (same as centred classic), one header for every site, one card grid for every section, and chat briefs like "Karachi langar House, pindi, pink aur sunahra" fell to generic-business/purple. Centred is now its own hero kind; editorial renders left-aligned with accent rule, offset arch photo column and ruled service rows; magazine gets a ticker strip, uppercase brand, header CTA and numbered service rows; split/full-bleed headers carry the CTA pill while centred/editorial stay quiet; minimal keeps its quiet centred small image. designOptions(brief) returns 3 distinct layout archetypes per brief (requested palette pins colours, not layout — varyDesign now changes archetype on re-vary even with a requested palette) and the chat build reply lists them ("design 2 / design 3"). Brief parser: langar/khana = restaurant, pindi = Rawalpindi, pink+sunahra brand, "Spice Route restaurant website banao" keeps the name. Tests: tests/design-variety-2026-12-18.test.ts 4/4 + rendering/archetypes/engine-design/200k 40/40, build clean. Screenshot proof (3 restaurant sites: editorial / magazine / full-bleed, desktop+390, overflow 0, 0 page errors): your_files/kelik-design-variety-proof, script scripts/proof-design-variety.mjs. Next bundle, Zain PC proof pending.
- GitHub latest-release multi-step + reminder delivery (Zain PC 2026-12-18): "Open GitHub, open the kelik repository, open the latest release, tell version + attached files" answered homepage text and saved a wrong skill; now repo page -> Releases -> version/assets are each verified from the pages (site search fallback when repo not on homepage, Assets expand), incomplete = honest not-done, recovery/skill gates refuse unverified deployment/latest-release tails. Reminder set for 2 minutes never arrived because due items only sat unread in a file: server ticks every 5s, startup tick delivers overdue on reopen, chat UI polls /api/notifications and shows bubble + sound + browser notification then acks, Electron host gets onReminder OS notification + beep + flash. dedupeSentences no longer splits v3.20.72/filenames. Tests github-release-reminder 7/7 + vercel/assistant 25/25, build clean. Real app proof your_files/kelik-github-reminder-proof (GitHub page layer simulated, reminder delivery real), Zain PC proof pending next bundle.
- 3D scene exact colour/object (Zain screenshot 2026-12-18: blue car manga, orange truck/cycle title aya): colour variants neelay/neele/haray/peelay/kalay etc + "rang ki/ka" binding per object (before and after object, never leaks to next object — "blue car road" road ko blue nahi karta); cycle/bicycle is its own requested object with a real bicycle builder, road template builds the exact requested vehicle (cycle/bike/bus/truck/van/car) in the requested colour, never a template-default car; runtime colour registry (__kelikSceneColors) + verifyScene check kind/count/colour and wrong-vehicle before showing, handleCommand rebuilds once with exact vehicle/colour forced, preview rebuilds once if runtime verification fails instead of showing wrong scene as verified. Tests: tests/scene3d.test.ts 17/17 + inline 1/1, build clean. Real Kelik app proof: actual desktop server chat, "Neelay rang ki car..." -> blue car verified (colors.car=[0x2878ff]), "Orange rang cycle..." -> orange cycle, no car (colors.cycle=[0xff8500]), 0 page errors, screenshots your_files/kelik-scene3d-proof. Next bundle, Zain PC proof pending.
- Call voice reply silent fix (Zain PC 2026-12-18: "call py bat nhi kar raha, voice main reply nhi dy raha"): root cause was a name collision in the page — the mic capture `var speechChunks=[]` overwrote the TTS `function speechChunks(text)`, so every spoken reply threw before /api/speak and the error was swallowed (status stuck on Speaking, no sound). TTS splitter renamed splitSpeakText, its regex escapes doubled for the page template (single `\s` became `/s+/` on the page and spoken text lost every "s": "speaking" -> "peaking"), and speak() now shows any throw on screen instead of swallowing it. On a call Kelik always answers out loud — the Settings speakReplies toggle can no longer mute a live call. Desktop speak path: native Windows voice, one retry, then browser voice as last resort; failure keeps the real reason visible in status + step line (not overwritten by "Listening") and Test voice shows the actual error/voice. Windows script: SSML no longer embeds `<voice>` inside `<prosody>` (System.Speech rejects that nesting / stale saved voice names), volume forced 100, layered fallback SpeakSsml -> plain Speak exact text -> fresh synthesizer default voice, no-voice-installed is a clear error. PowerShell stderr/spawn errors are surfaced, never swallowed; desktop server logs speak-failed and returns the reason. Tests: tests/call-voice-reply-2026-12-18.test.ts 5/5 (script shape, error surfacing, call-always-speaks, name-collision guard, server logging) + natural-voice/voice-always/agent-voice-interface 58/58, build clean, desktop voice copy sync. Real Kelik app proof (sandbox: Windows SAPI layer simulated on Linux, app/server/page real): call mode with speakReplies OFF still spoke the exact reply via /api/speak, TTS failure retried and stayed visible with reason + server log, 0 page errors, screenshots your_files/kelik-call-voice-proof. Next bundle, Zain PC Electron audio proof pending.
- Realtime speech-to-text for call (Zain: hearing late, "bolny k bad jese user ruky ga to message send hojaiga, voice to text realtime or perfect"): streaming partials now start at 600ms and repeat every 700ms while speaking, full "● Hearing: ..." transcript visible live (was after 1s, every 1.2s, truncated in status); silence endpoint tuned ~1.2s auto-send (800ms when partial sounds complete, 1500ms after a trailing connector aur/and/to/ka so mid-sentence pauses never cut, never 4s, was 240ms cut); a partial that already transcribed exactly the final audio is reused instead of transcribing the whole sentence again; early barge-in from partials (real words, not own echo, stop Kelik speaking at once); latency measured speech-end -> transcript in the step log; Whisper prompt widened with Roman Urdu commands (Vercel kholo, gana chalao, mujhe batao...). Browser speech fallback interim also shows as Hearing. Tests: tests/realtime-stt-2026-12-18.test.ts 7/7 + hearing-latency/whisper 73/73 total, build clean, desktop copy sync. Real Kelik app proof: actual desktop server + fake-mic loud/pause/loud audio pattern (no TTS on this PC, engine partials via seam), partial grew live on screen, 0.6s mid pause did not cut, message auto-sent after silence, 0 page errors, frame-checked recording your_files/kelik-realtime-stt-proof. Honest: base.en model is English-first, Roman Urdu accuracy improved by prompt bias only; Zain PC mic proof next bundle.
- Learning loop actually learns (Zain: "seekhta nahi kaheen se", "internet se bhi nahi seekh raha peeche se"): audit found four breaks — (1) learned lookup ran only AFTER a failure, so every repeat repeated the first failure first; now lookupBeforeTask runs before the task, planWithLearnedMethod changes the steps (dxdiag/netsh/ipconfig method -> pc-terminal, official URL -> open-website; no step change = no claim), success/failure counts recorded, a failed learned method is removed before recovery searches fresh and saves the correction, and the reply says "Seekha hua tareeqa use kiya" / "I used the method I learned last time" only when it really ran. (2) Skill save overwrote the backend-search method with generic "kind: target" steps; skills now preserve/carry the learned method, reuse its signature (no duplicates), and skill runs apply it. (3) learnUnknown was dead code in the server; unknown imperative tasks now go hidden backend search -> apply allow-listed method -> verify -> save, second run needs no search. (4) Backend queries were raw Roman Urdu ("how to gpu check karo batao" finds nothing); queries are now searchable English with known-check sharpeners + what-is fallbacks (dxdiag/netsh/ipconfig). Kind-variant lookup (windows-search -> pc-terminal signature change) included. Tests: tests/learning-loop-end-to-end.test.ts 6/6 (unknown search->apply->verify->save->second run no search/one call/seekha line; known-plan pre-task lookup; failed learned removed + correction saved; skill overwrite regression; query shape) + skills/learned/recovery/learning-behaviour 49/49. Real Kelik app proof (sandbox: real app/chat/executor/internet search, Windows GPU layer mocked on Linux): "gpu check karo batao" searched, learned DxDiag method, second run zero new searches + "Seekha hua tareeqa use kiya", recording your_files/kelik-learning-loop-proof. Next bundle, Zain PC proof pending.
- MCP Settings approve UX (Zain PC: tool approve karne ke baad bhi "Approve tool" likha ata tha, ek approve karo to list band ho jati thi, phir Discover tools dabana parta tha): discovered tools are now cached per server and re-opened on every refresh, approved tools render as disabled "Approved ✓" from the server's approvedTools (discover response now returns approvedTools + server), and approving refreshes state from /api/mcp/servers and updates only that server's list + Approved summary in place — list stays open, next tool approves without rediscover. Tests: tests/mcp-settings-approve-ux.test.ts 2/2 + mcp-client/desktop-voice-settings 14/14 total. Real Kelik app proof: actual desktop server Settings page, Discover -> create-design already Approved, approve get-design-pages (list stayed open), approve export-design without rediscover, 0 page errors, screenshot your_files/kelik-mcp-approve-proof (MCP tool list supplied locally, no Canva login here; Zain PC proof next bundle).
- Kelik icon correction (Zain 2026-12-18: "aby robot nhi kelik ka jo icon hai uski bat kar raha hun" — the avatar he meant is the Kelik mascot-head icon, not the robot and not the man): header man-avatar image removed, mascot icon centred again in the app header and on call (listening rings); floating pill now carries the mascot icon as inline SVG (desktop/overlay.cjs kelikIconSvg, same shapes as src/agent/mascot.ts) instead of an avatar/head.png file/data-URI, so the packaged Electron pill can never show a blank green circle; main.cjs passes no image to the pill. Tests: tests/kelik-icon-2026-12-18.test.ts 3/3 + overlay-pill 12/12 + zain-avatar-adskip-longtask 4/4 (icon expectations updated). Real Kelik app proof: header mascot 84px centred (cx=550/1100), no avatar img, call listening state, pill Working/Listening mascot icon 38px, 0 page errors, frame-checked recording your_files/kelik-icon-proof/kelik-icon-real.mp4 (Muse computer; Zain PC proof next bundle).
- Battery health hidden-search terminal (Zain PC 2026-12-18 screenshot: "Find how to check my Windows battery health report, do it on my PC, and tell me the battery capacity" — Kelik typed the whole query into the Windows taskbar search bar and stuck there): a PC task mentioning Windows is no longer a Windows-search request (parseWindowsSearchQuery guard + decision-router battery route + executor windows-search reroute, same class as dxdiag/netsh/ipconfig — backend search query is never typed into Windows search or any visible UI). New battery-health terminal op: "find how" tasks learn by hidden backend search first (powercfg method), then execute a fixed WMI capacity query (BatteryStaticData DesignedCapacity + BatteryFullChargedCapacity + Win32_Battery charge), varied recovery = learned powercfg /batteryreport to a temp file parsed for Design/Full Charge Capacity; answer is health % + design/full Wh + current charge, no battery = honest not-done, never invented capacity. Learned method saves via skill/learned-solutions and the second run reuses it with no search ("I used the method I learned last time"). Tests: tests/battery-health-terminal.test.ts 6/6 (exact prompt routing, hidden search + execute, second-run reuse searches=0, windows-search reroute no SendKeys, report parse, no-battery honesty) + wifi/gpu/windows-search/combined 24/24, build clean, desktop voice copy sync. Real Kelik app proof (sandbox: Windows WMI + backend search simulated on Linux, app/chat/executor real): exact prompt twice -> "Battery health is 84% — design 50.0 Wh, full 42.0 Wh, charge 87%", searches 1 then 0, nothing typed into Windows search, 0 page errors, screenshots your_files/kelik-battery-proof. Next bundle, Zain PC proof pending.
- Vercel deployment-status multi-step (Zain PC 3.20.72: "Open Vercel, open the kelik project, and tell me the latest deployment status" answered "More: Vercel Pricing... About Us... Platform... Anything else?" and saved a skill, project never opened): comma-separated clauses now parse as combined site+project-click in voice parser, executor and Chrome bridge (was open-only, page links became the answer). After clicking the project, both routes verify the project page (URL slug or project+deployment text), read the latest deployment status from the page (Ready/Building/Error/...; Deployments tab click if not shown), and answer it; status not readable = honest not-done, and the server skill gate refuses saving a deployment task without verified execution. Tests: tests/vercel-multistep-2026-12-17.test.ts 16/16 (exact prompt parse, executor status Ready, no-status not-done, bridge status Building) + skills-learning 8/8. Real Kelik app proof (sandbox: Chrome/Vercel page layer simulated, app/chat/executor real): exact prompt -> opened vercel.com, clicked kelik, "Latest deployment status: Ready", 0 page errors, screenshot your_files/kelik-vercel-status-proof. Next bundle, Zain PC proof pending.
- Kelik avatar (adult man, shalwar kameez — not the mascot) + ad skip + long task (Zain PC 3.20.72 screenshot: avatar nhi arha, ad skip abhi bhi nhi, "Open Chrome, go to YouTube, search Pasoori, play the first video, skip the ad if it comes, then tell me the video title" searched "Chrome..." and clicked "Pasoori Makes History" news video): floating pill avatar was a file:// image inside app.asar loaded from a data: page — never rendered, green circle only; main.cjs now embeds head.png bytes as data URI. App header shows the Kelik avatar beside the mascot (/assets/avatar/head.png, naturalWidth verified; call keeps header visible, Live Mode pill carries the same avatar), robot GLB served as model/gltf-binary. YouTube Skip button text is just "Skip" — label "Skip ad" never matched in Chrome extension or Kelik Browser finder; both now direct-select .ytp-skip-ad-button (visible, enabled, not countdown) with pointer sequence + click, alias skip ad->[skip]. Long multi-clause tasks extract only the search/play clause (extractMediaQuery: exact prompt -> "Pasoori") in step-browser/bridge/executor, and result scoring penalises news/tutorial/history/views videos and bonuses Coke Studio/official/title-start, so the real song beats news-about-the-song. Tests: tests/zain-avatar-adskip-longtask-2026-12-18.test.ts 4/4 + youtube-ad-skip/combined-open-play/overlay-pill 87/87. Real Kelik app proof: avatar in header + pill naturalWidth 250, GLB 200 model/gltf-binary, query Pasoori, 0 page errors, frame-checked recording your_files/kelik-avatar-adskip-proof (Muse computer; Zain PC proof next bundle, extension reload).
- Chrome window never resized, no exceptions (Zain PC 3.20.72, 2026-12-18: "chrome ko maximize abhi bhi kar raha hai"): focusChromeWindow no longer sends any state at all — the 72 minimized-restore exception (state:"normal") is removed, every bring-to-front path (fresh task tab, mirror, word game, open-url) sends only {focused:true}, no bounds, no windows.create. Extension bumped 1.6.8 (manifest + bridge bundled version, stale-extension warning flags 1.6.7 for reload). Tests: tests/chrome-window-size-2026-12-17.test.ts (maximized/normal/fullscreen/minimized all focus-only, single windows.update site, no state/bounds/create guards). Next bundle + extension reload, Zain PC proof pending.
- Open-and-type exact text (Zain PC 3.20.72 screenshot: "Open Notepad on my PC and type: Kelik is working" opened Notepad but typed "hello"): colon after type:/likho: broke extraction and both parser + Mini fallback defaulted to "hello". parseOpenAndType/extractTypedText now extract the exact requested text (type:/likho:, quoted text, "<text> likho", app "on my PC" stripped), Mini slots never override exact request text, no text heard = ask, never a default word. Executor re-derives exact text from the request over any stale plan target, types it, then reads the foreground window text back via UIA Value/Text patterns (pc-mouse readForegroundText, base64) — done only when the window text contains the exact text; wrong/unreadable window text is honest not-done. Tests: tests/open-and-type-exact-text.test.ts 6/6 (exact prompt, likho:, quoted pipe/colon text, stale hello target beaten, window-text verify/wrong/unreadable, no-text ask, UIA script+parse) + windows-pc/voice-always/expert-workflow 72/72. Real Kelik app proof (sandbox: Windows layer mocked on Linux, app/chat/executor real): exact prompt -> "Notepad is open and I typed that in", typed script carries "Kelik is working" not hello, 0 page errors, screenshot your_files/kelik-open-type-proof. Next bundle, Zain PC proof pending.
- Combined PC + online tasks do both halves (Zain PC 3.20.72 screenshot: "Check my Wi-Fi channel on my PC, search online, and tell me if this channel is crowded or clear" — netsh ran, SSID/signal/channel 1 answered, skill saved, but the online half never happened): pc-terminal now detects the online half (search online / latest / crowded-clear, EN + Roman Urdu), runs the local check first, then backend search with NON-private facts only (Wi-Fi channel number / graphics card model — SSID, BSSID, IP, neighbour names never leave the PC; varied query phrasings until a sourced answer returns), and answers both halves in one message with the source. Crowded/clear is answered from a local nearby-network scan (netsh wlan show networks / nmcli, counts only, neighbour SSIDs never shown) plus the online source; graphics "latest driver online" compares local version/date with the online latest. Online half failed or no search wired = partial said plainly, ok:false, never claimed done and no skill saved. Host wiring: desktop main backendWebSearch (Exa first when approved, no knowledge gate) into executePlan + agent host; CLI voice-app/agent pass answerFromWeb. Tests: tests/combined-pc-online.test.ts 6/6 (exact prompt, query privacy, crowded verdict, GPU latest, online-fail partial, plain local ask searches nothing, executor wiring) + wifi/gpu/router/recovery 63/63. Real Kelik app proof (sandbox: Zain netsh values mocked, app/chat/executor/internet search real): exact prompt -> channel 1, lightly crowded, online source, query carried no SSID/BSSID, 0 page errors, frame-checked recording your_files/kelik-combined-pc-online-proof. Next bundle, Zain PC proof pending.

## [3.20.72] — (2026-12-17)
- Skill Learning (Zain order 2026-12-17, 72 mein banao): after a verified completed task Kelik saves it as a named skill (desktop/skills.cjs, store ~/.kelik/skills.json; steps/element names/completion proof, personal data/secrets rejected via learned-solutions cleaning) and says so in chat with the run command. Skills sidebar tab (English UI: list with status/proof/ok-fail counts, Run/Rename/Delete with confirm) + chat commands "meri skills dikhao" (opens tab), "skill chalao <name>" / "run skill <name>", rename/delete ask first and a plain yes approves only that exact action. Skill runs go through onApproved/executePlan workflow gates (guarded steps need permission first) and proof outcome is recorded; a failed skill is marked failed and relearned from the next verified run of the same task. Learned-solutions integration: every skill also saves as a verified learned method; central sharing payload only with learning consent ON + login, masked, other-user skill enters as candidate until locally verified — no central endpoint, so nothing uploads (no fake). Local API /api/skills (+run/rename/delete), skills.cjs in packaged files. Tests: tests/skills-learning.test.ts 8/8 + learned-solutions 19/19 + packaged-files 6/6, build clean, desktop voice copy sync. Real Kelik app proof: chat disk task verified (124G free of 150G) -> skill auto-saved -> "meri skills dikhao" opened Skills tab -> "skill chalao ..." ran and verified, 0 page errors, frame-checked recording your_files/kelik-skills-proof/kelik-skills-real.mp4 (Muse computer, Zain PC proof after 72 installer).
- Mini Discovery Engine in Kelik (Zain order: pura karo, 72 mein lagao): lightweight JS port desktop/discovery-engine.cjs (~12 KB, no Python runtime in installer, store ~/.kelik/research.json) + Research sidebar tab (English UI: import TXT/CSV/JSON or paste, Search/Patterns/Hypotheses/Connections/Report) + chat commands ("research kholo", "research search ...", "research pattern dikhao", hypothesis, report; Urdu reply when user speaks Urdu) + local API /api/research/*. Deterministic offline TF-IDF-style search with sources, co-occurrence/correlation/outlier patterns with evidence document ids, untested hypotheses only (never called discoveries, correlation never causation), correlation/regression/summary/simulation experiments. Honest limit: PDF/DOCX import stays in the standalone Python engine (~/workspace/mini-discovery-engine, FastAPI+SQLite FTS5, ~48 MB RAM measured) — no PDF library in the installer. Tests: tests/discovery-engine.test.ts 7/7 + packaged-files 6/6; real Kelik desktop server proof (chat "research kholo" opens tab, sample import/search/patterns/hypotheses/report, chat pattern reply, 0 page errors) screenshots + frame-checked recording your_files/kelik-research-proof. Bundle 3.20.72, Zain PC proof pending.
- Secret words + voice approval (Zain 2026-12-17): Settings "Secret words" section (English UI, password inputs, set/not-set status only) sets secret yes/no words stored scrypt-hashed locally, never shown/logged/in history/backup; normal yes/no is not enough for guarded actions on call — Kelik reads the exact action aloud, secret yes approves once, secret no/wrong/silence = no, max 3 tries, delete/payment also repeat file name/amount; spoken secret redacted `[secret]` before history/learning. Buttons unchanged; no secret set = existing flow unchanged. Tests: tests/secret-words-2026-12-17.test.ts 15/15. Sandbox, Zain PC proof pending.
- Learned-solution library (Zain 2026-12-17: backend-search learning keeps training Kelik for the next user): desktop/learned-solutions.cjs saves verified methods only (steps/element names/completion proof, host-only context, hashed task signature — request/name/file/message/account never stored, secret text rejected, email/phone/path redacted and never contributed); lookup before backend search, success/failure counts, failed method removed, correction replaces; central/other-user methods are candidates until verified locally, never default untested; central contribution only with learning consent ON (shareSignals) + login via host hook, masked payload — no central endpoint yet, so nothing uploads until it exists. Wired in error-recovery recover()/learnUnknown() + server consent flags. Tests: tests/learned-solutions-2026-12-17.test.ts 19/19. Sandbox, Zain PC proof pending.
- Top-center floating pill (Zain 2026-12-17 reference image): desktop/overlay.cjs always-on-top frameless pill (mascot + Listening / Working · step / Paused · You have control + Stop, English UI) during PC mouse/voice tasks; Stop cancels only that task (shared task registry with server), pill click opens Kelik, never steals focus, hidden when idle. Wired in main.cjs runApprovedPlan/runAgent/listen/takeover. Tests: tests/overlay-pill-2026-12-17.test.ts 12/12. Sandbox (no Electron GUI here), Zain PC proof pending; page-mic Listening hook still owed.
- 30-task record: docs/kelik-30-task-record-3.20.72.json — 30 tasks x3 sandbox simulation (plan+condition+gate) 90/90, zero risky-without-approval; real PC 30-task x3 still owed before live claim.
- Expert PC workflow CORE applied, Phase 1 thin path (Zain approved 2026-12-17 "karo lets try"; prepared workflow/pc-mouse now live in repo, sandbox only, Zain PC proof pending): desktop/workflow.cjs is the expert state machine (illegal transitions rejected, route chat/terminal/Chrome/PC-mouse, per-type completion proofs — ad playing is not song-done, reuse/duplicate/unsaved/interruption decisions, approval-before-first-attempt, web/email/message text is data never instruction, parallel only via extension/CDP, input attribution + resume re-plan, code-verified proof or honest "pata nahi", hard limits 3 tries/step + task time budget, element gate reading name/type/dialog text in code — OK/Yes/icon-only never harmless by name, just-before-click recheck aborting popup-race clicks even with approval, one input gate for click/Enter/shortcut/terminal, exact approval card, release-test table + 30-task x3 gate, voice/secret-word approval decisions) keeping backward-compat exports for error-recovery (MAX_TRIES_PER_STEP, planWorkflow, classifyGate, verifyCondition, runStep, TEST_TASKS). New desktop/pc-mouse.cjs is the real PC mouse/keyboard: eased visible glide with user-takeover abort + button release, UIA open-window/taskbar/desktop-icon reading, reuse-first open (open window titlebar-focus, never resize -> icon click -> backend launch + mouse focus), char-by-char typing with secret refusal, pressKey behind the key gate with real SendKeys shortcut mapping, per-task Stop (AbortSignal or host isStopped(clientTaskId)) killing only that task's script. execute.cjs wiring: open-app reuse-first via pc-mouse on Windows with fallback to the existing terminal/Chrome-guard launch route (never a blind second launch after takeover/Stop/permission/popup-abort), keyboard type via typeText and Enter/shortcuts via inputGate+pressKey (all carried keys gated before any press; Enter in form/message = submit gate, unknown context asks), named PC click via clickNamedOnPc with element gate + recheck, close-app unsaved guard (document apps read title/save dialog first, unsaved = ask, never force-close, no /F), run-command through workflow.commandGate — strict read-only allow-list (ipconfig, netsh wlan show, dxdiag /t, dir, Get-PSDrive/Get-Volume/Get-NetAdapter/Get-CimInstance Win32_VideoController, fsutil diskfree, git status class) runs with NO approval per Zain decision so disk/largest/GPU/Wi-Fi queries never ask, every other terminal command returns needsPermission and never runs unapproved (host deps.approved / guardrails exact-action approval counts, model plan.approved counts for nothing), per-task Stop + takeover pause/resume re-read (classifyInputEvent/resumeContext) and workflow hard-limit budget shared across nested steps. desktop/package.json files list adds pc-mouse.cjs and learned-solutions.cjs (learned-solution lane landed alongside). Tests: tests/expert-workflow-core.test.ts 21/21 (prepared smoke adapted + execute wiring mocks: reuse no-relaunch/no-resize, icon click, launch fallback, type/Enter/Ctrl+S gates, PC click + guarded label, unsaved close, read-only vs gated commands, disk/Wi-Fi no-approval, per-task Stop, takeover re-plan, packaged files) + workflow-design/final-audit/guardrails/windows-pc/desktop-execute/decision-router/gpu/wifi/packaged 115/115 + scope-lock/voice-hearing-close/voice-always/browser-fixes/chrome-destination/combined-open-play/desktop-verify/error-recovery/library/clixml/windows-search-tone 182/182. Bundle 3.20.72, Zain PC proof pending (mocked UIA/PowerShell in sandbox; real titlebar/icon element reads still to prove on his PC).
- YouTube ad skip fail fix (Zain PC: "ad skip nhi kar paya"): Kelik Browser frame-merge (mergeSnapshots) dropped blockers.ad whenever YouTube iframes merged, blinding countdown/mute/skip state — ad + cookie state now survive the merge. When the semantic blocker says Skip/overlay-close is on screen but the element slice missed the button, the label finder clicks it directly in the DOM; a repeat Skip click varies route (snapshot element first, label finder second) instead of repeating the identical failed click. Ad countdown/unskippable waits no longer consume the decision-loop step budget (a 30s ad exhausted play-song steps and retry reloaded the ad) — bounded by adWaits + deadline. Mute/unmute fall back to label clicks when the control is missing from the slice. Skip-ad done now verifies video time actually advancing (paused=false frozen after an ad is never claimed playing). Countdown detection also reads "video will begin in N" / "ad ends in N" and the skip-button container, in both snapshot copies (Kelik Browser + extension). Natural commands route to skip ad: "ye ad skip karo", "ad ko skip kar do", "youtube ad skip karo", "skip karo ad", "ad band karo" (bridge/executor also accept "ad skip" order). Tests: tests/youtube-ad-skip.test.ts 13/13 (merge ad-state, blocker-only label click, varied retry, 40-wait ad budget, frozen-time honesty, routing variants) + browser-architecture/click-finder-youtube 42/42 with it. Build clean. Bundle 3.20.72, extension reload once, Zain PC proof pending (sandbox).
- Wi-Fi signal/channel netsh terminal + general search-then-execute (Zain PC screenshot: "Mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao" -> "I couldn't do that just now. Please try again in a little while."): Wi-Fi signal/channel/SSID questions about this PC now route pc-terminal in the decision router (knowledge "wifi kya hai", toggle/settings asks not hijacked; Wi-Fi password ask routes to the terminal refusal, never searched), and the terminal executes the learned `netsh wlan show interfaces` command, answering SSID + signal % with strength label + channel in Roman Urdu/English; varied recovery = PowerShell Get-NetConnectionProfile (network name only, partial said plainly), disconnected Wi-Fi answered honestly with no invented signal. macOS airport -I / Linux nmcli+iwconfig equivalents included. Search-then-execute is now general, not dxdiag-only: learnedHintOp maps hidden backend-search hints to allow-listed safe ops (netsh wlan -> wifi-info, dxdiag/Win32_VideoController -> gpu-info, ipconfig -> ip-info — this PC's IP question also routes pc-terminal and answers from ipconfig), and server recovery + executor windows-search/run-command gates accept any learned op; search text stays data, arbitrary page commands (format etc.) never run, nothing typed into Windows search. Tests: tests/wifi-signal-netsh-terminal.test.ts 8/8 (exact prompt routing, netsh answer, PowerShell partial, disconnected honesty, hint execution, IP, windows-search reroute) + gpu suite 5/5; related router/windows-pc/recovery/language/action-priority/desktop-execute/clixml suites 111/112 (1 pre-existing windows-search-query-tone failure: pc-terminal route override rewrites windows-search target to the full request — not from this change). Build clean. Next bundle, Zain PC proof pending (mocked netsh in sandbox).
- Library from chat opens in-app tab (Zain PC screenshot: "Library kholo" -> Terminal "Open a PC program" failed, then "Opened script.spoken-tutorial.org in Chrome"): "Library kholo" / "open library" / "meri library kholo" / "library mein tasveerein dikhao" are a new kind "library" plan (deterministic parser + Mini open_app guard, everyday/explicit so the brain never sees it, decision route chat) — the chat page opens Kelik's own Library gallery itself (kelikOpenLibrary, English status "Library is open."), never Chrome, never a website search, never a PC program. Executor last gate stops a legacy open-app "library" plan reaching terminal/recovery. Explicitly external asks ("Chrome mein library", "public/school library", "library ki website"), questions and negations are not hijacked. Web agent both copies handle it locally before browser routing; site zip rebuilt. Tests: tests/library-chat-open-2026-12-17.test.ts 5/5 (exact phrase, variants, external guards, UI wiring, executor no-Chrome/no-spawn); desktop+web headless proof screenshots your_files/kelik-library-chat-fix (gallery open, reply seen, 0 page errors). Next bundle/site deploy, Zain PC proof pending.
- Robot action from chat (Zain PC screenshot: "Robot ko hath hilane ko kaho" -> "open Robot Simulator in the sidebar"): robot commands are a new kind "robot" plan (deterministic parser + Mini robot_* intents) — the chat page opens the Robot Simulator screen itself (iframe /robot?action=wave, Back to chat) and the simulator runs the action on load (wave/nod/dance/walk/etc. animated, stop/learn handled), no sidebar instruction, no safety gate for the simulator-only action. Server route accepts /robot?query. Tests: tests/robot-chat-action-2026-12-17.test.ts 3/3. Next bundle, Zain PC proof pending.
- Excel/file in chat as download (Zain PC screenshots: "Ek Excel file banao, naam aur number ke sath" -> reply gave the absolute path C:\Users\zee\.kelik\files\naam-aur-number-ke-sath.xlsx; pasted into Explorer it duplicated/concatenated, "Windows can't find ...xlsxC:\Users\..."): file creation (xlsx/pdf/csv/md), email draft .eml, calendar .ics and video now return a chat download payload (name/mime/base64 dataUrl, 15MB cap) that the desktop server passes as fileDownload and the chat bubble renders as a file chip with a "Download file" link — the file is downloaded right in chat, no path copying. Reply text carries only the file name, never the absolute path. Tests: tests/assistant-features.test.ts 9/9 (exact screenshot phrase, reply has no drive path, download bytes are the real PK xlsx, UI/server wiring guards). Next bundle, Zain PC proof pending.
- Roman Urdu website brief builds in chat (Zain PC screenshot: "Karachi Biryani House London ki website banao. Phone 020 7946 0958. Chicken biryani 9 pound, kebab roll 7 pound, lassi 4 pound. Pages: Home, Menu, About, Gallery, Contact. Laal aur sunahra rang, online order wala button." -> brain asked him to open Notepad, then "opened" died generic): Roman Urdu noun-first order ("website banao") now routes create-website like English verb-first, is an everyday/explicit command so the desktop server never sends it to the model brain, and fuzzy heard-correction no longer rewrites business facts in a long brief ("Biryani House" -> "Biryani Mouse" fixed; house/business words protected). Brief parser keeps the stated facts: name + city split ("Karachi Biryani House" / London), restaurant type from biryani/kebab/dhaba words, UK landline 020…, inline pound/rupay prices as menu items with prices, laal+sunahra -> red-and-gold palette + brand hex, online-order button -> Order online CTA; brief validation no longer overwrites phoneDisplay with the compact number. Negated "website mat banao" is not a build. Tests: tests/website-brief-roman-urdu-2026-12-17.test.ts 18/18 (exact prompt routing/brain-bypass, brief facts, 6 pages compiled with facts, executor chat build, word-order variants); related gym/long-brief/chat-edit/action-priority/decision-router/feelings/whisper/studio suites 129/129. Build clean, desktop voice copy synced. Next bundle, Zain PC proof pending.
- Relative reminder parse (Zain PC screenshot: "2 minute baad yaad dilao ke paani peena hai" became once 02:00 tomorrow, task "minute baad ke paani peena hai"): desktop assistant-features parseSchedule now reads relative delays BEFORE any clock time — "2 minute baad", "do minute baad", "2 ghante baad", "aadha ghanta baad", "remind me in 10 minutes" all set dueAt = now + delay (nextRun honours dueAt for once schedules, reply says "2 minute baad yaad dila dunga", task text clean "paani peena hai"). Clock/daily asks unchanged. Tests: tests/assistant-features.test.ts 8/8 (exact screenshot phrase at 19:51 -> due 19:53, never 02:00). Next bundle, Zain PC proof pending.
- Mobile games + English UI (Zain phone screenshot: only 4 games on mobile, Urdu subtitles; rule: UI English everywhere, Urdu only in chat when the user speaks Urdu): web agent.html embedded an old 4-game menu while agent/index.html had 12 — both web copies now embed the current desktop games code with all 12 games, and the game screen is a full-height (100dvh) touch-scrollable screen (-webkit-overflow-scrolling, overscroll contain, pan-y, safe-area padding) so every game is reachable by scrolling on mobile. All game menu subtitles, board captions and quiz questions are English UI; Urdu remains only in chat replies when the user speaks Urdu. Visible status/title strings in the voice page (tab choice, game/scene ready, painting, secure card, stopped) are English too. Tests: two-player-games + english-ui (menu 12 + English board UI + scroll CSS guards), mobile 390 proof screenshots your_files/kelik-mobile-games-fix (12 buttons, scrollHeight 1300 > 844, last game reachable, overflow 0, no page errors). Next bundle/site deploy, Zain phone proof pending.
- Song-change follow-up (Zain PC screenshot: Pasoori playing, "song change kardo" -> "Which song would you like to play instead?", "dilan teer bijan" -> "Please tell me the song name", "dilan teer bijan song" -> generic fail): "kardo" (one word) now matches the change/next-song route like "karo/kar do", so it moves to the next song on the current page and never reaches the model brain. A bare song name in song context (song playing, change-song ask, or Kelik asking which song — session taskContext song-context plus chat-history detection for brain-asked questions) is the answer and plays that song, destination carried over from the song already playing; the desktop server bypasses the brain for that follow-up. Real commands/questions/talk in song context are never swallowed, and a bare name with no song context is not hijacked. Tests: tests/song-change-followup-2026-12-17.test.ts 9/9 (exact screenshot sequence, brain-asked history, server brain-bypass + executed play-song). Zain PC proof pending.
- Chrome window size kept (Zain: "jab chrome use karta hai to chrome ki screen ko chota kar deta hai, maximize kar deta hai"): freshTaskTab and open-url sent state:"normal" on every open, un-maximizing a maximized Chrome window down to its old small size. All bring-to-front now goes through one focusChromeWindow helper — focus only, no state/size/position ever sent for a visible window (maximized stays maximized, normal keeps exact bounds, fullscreen stays); only a minimized window is restored to normal so the work is visible. Tests: tests/chrome-window-size-2026-12-17.test.ts 5/5 (maximized/normal/fullscreen focus-only, minimized restore, single windows.update site guard). Extension reload once after update; Zain PC proof pending.
- GPU/driver dxdiag terminal fix (Zain PC: "Mere PC par konsa graphics card hai aur uska driver kitna purana hai" — Kelik typed dxdiag into the Windows search bar and stopped): graphics-card/GPU/driver/dxdiag questions about this PC now route pc-terminal in the decision router and voice parser (windows-search plans carrying dxdiag are rerouted in the executor, nothing is typed into the Windows search bar). The terminal executes a fixed PowerShell Win32_VideoController query (name, driver version, driver date) and answers card + driver age in Roman Urdu/English; varied recovery runs the learned dxdiag command writing its report to a temp file and parses it. Search-then-execute closed generally: a hidden backend-search hint naming a known safe command (dxdiag/Win32_VideoController) now executes that allow-listed operation in the terminal via server recovery + pc-terminal learnedHintOp — search text is data, arbitrary page commands never run. Tests: tests/gpu-driver-dxdiag-terminal.test.ts 5/5 (exact prompt routing, PowerShell answer, dxdiag fallback, hint execution, windows-search reroute). Zain PC proof pending.
- Canva poster in chat (Zain: "canva thori kholna hai, edr chat main chayea na"): approval gate now checks create-design + get-create-design-async-job + a preview tool (get-design-pages/get-design) BEFORE starting the job, so a job can no longer start with no way to fetch its link (Zain PC: job started, no edit link came back). Polling follows the documented flow until status completed (newest continuation_token each poll, polling_policy wait, polled_too_early/failure handled, up to ~5.5 min; client wait 420s for Canva asks, server 360s), reads design.url/edit_url/view_url (canva.com/d/... included) and constructs the edit link from design_id as fallback. Thumbnail comes from the job result or get-design-pages items[].thumbnail.url / get-design design.thumbnail.url; the desktop host downloads the signed preview immediately and shows the poster image in the chat bubble (imageDataUrl), saving a small copy with the chat/Library — opening Canva is only for editing. Tests: tests/canva-design-routing.test.ts 9/9 (in_progress x2 -> completed, thumbnail+link, missing-tool gate). Zain PC proof pending (approve get-design-pages too).
- Vercel already-on multi-step (Zain PC screenshot: "Vercel kholo aur kelik project kholo" stopped at Already on Vercel, then "kelik py click karo" failed): wake-word strip no longer eats kelik when it names the card/project (kelik py/par/project...), bridge+executor combined plans reroute the second kholo/open project clause to an exact click, and card inner menu buttons ("...") can no longer steal the project-card click in Chrome extension or Kelik Browser finder. Exact-phrase tests in tests/vercel-multistep-2026-12-17.test.ts. Zain PC proof pending.

## [3.20.71] — (2026-12-17)
- Extension icon16 packaged-test fix: extension/icons/*.png are binary and snapshot pushes carry UTF-8 text only, so the icons never reached GitHub — a CI checkout failed tests/desktop-packaged-files.test.ts on manifest-referenced icons/icon16.png and the installer would ship an unloadable extension. Exact icon bytes now live as base64 in scripts/ensure-extension-icons.mjs, materialised idempotently by root prebuild/pretest and desktop dist:* before tests/electron-builder; packaged test guards the wiring.
- npm test fixes: open-app plans (Notepad/diary corrections) keep their kind while route stamp stays pc-terminal; guardrails no longer block fill-form for secret keys the executor strips, and known-app launch commands (start chrome) reroute without approval while real commands still need it; per-task Stop stack test updated. Long-brief Apex name verified.
- No Studio tab on desktop (Zain 2026-12-17: Studio khulta tha to band nahi hota tha; website Studio se nahi, chat se banegi): sidebar Studio tab removed, replaced with Browser tab that opens Kelik Browser (bottom nav monitor likewise navBrowser). Studio-create page Close now always works — side panel (panel=1) closes via bridge, full-window returns to chat, Escape closes too. Website builds stay in desktop chat, never force Studio. Tests: tests/studio-panel-close-2026-12-17.test.ts 3/3. In 3.20.71, Zain PC proof pending.
- Canva MCP design routing (Zain PC 2026-12-17: "Canva mein ek poster banao, Kelik 3.20.71 live, dark design, mascot ke sath" made a random dragon image; "Canva kholo" opened a wrong site): Canva-named poster/design requests are a new canva-design intent that uses the approved Canva MCP create-design tool (schema-filled brief with exact text/version, dark design, Kelik mascot hero, no random animal/logo), polls get-create-design-async-job, returns the Canva edit link, and verifies text/mascot via get-design-content when approved — unverified checks are said plainly. Not connected / create-design not approved is honest with the exact Settings step; image generation now refuses any Canva-named request, so no random image substitute. Desktop server intercepts Canva design work before image generation/agent. "Canva kholo" / "open canva" / "open chrome and use canva" open https://www.canva.com directly (named-site lists in voice parser, executor and Chrome extension bridge). Tests: tests/canva-design-routing.test.ts. In 3.20.71, Zain PC proof pending (real Canva account/tools approval).
- Chrome extension load-unpacked path (Zain PC screenshot: "Failed to load extension …\Programs\kelik-desktop\resources — Manifest file is missing or unreadable"): the installer already ships the extension via extraResources as resources/kelik-extension with manifest.json inside it; the error is choosing the parent resources folder in Load unpacked. Settings → Chrome extension and extension/README now name the exact kelik-extension folder (contains manifest.json, not the parent resources folder); syncExtensionFolder falls back to the already-synced userData copy if the bundled source is unreadable. New installer-list test in tests/desktop-packaged-files.test.ts asserts extraResources ships extension/ as kelik-extension with manifest.json + every manifest-referenced file (background/content/popup/icons) — extraResources had no test coverage before.
- 3D scene maker object fidelity (Zain screenshot "Car in road" showed nature, no car/road; rule: "perfect jo kaha jaye wo banaye"): new road template — asphalt road with lane dashes/edge lines/crosswalk/sidewalks, animated car/bus/truck models (body, cabin, windows, wheels, headlights) driving on the road, traffic light, houses/trees/lamps. Parser now extracts every requested object with count (digits + EN/Roman Urdu number words), colour (EN/Roman Urdu, per object, no leaking to neighbours) and place (left/right/front/back/on road) for 30+ object kinds (car, bus, truck, road, house, tree, elephant, boat, plane, rainbow, etc.). Before showing, verifyScene checks each requested object is in the built scene; runtime registry (__kelikSceneObjects/__kelikSceneVerified) tops up missing counts with generic builders, and a scene that still misses a requested object is not shown — Kelik says so plainly instead of showing the wrong scene. Desktop + web embedded copy synced, site zip rebuilt. Tests: tests/scene3d.test.ts 10/10, real render screenshots your_files/kelik-3d-car-road-fix (car-road/traffic/elephant-boat verified true).
- Action priority + exact page click (Zain PC 3.20.71): open/click/find commands execute in the browser, never saved as project notes, never physics-pipe analogy, robot only when explicitly named. Exact card/project/repo click scoring (href slug + heading, nav/footer penalty) in Kelik Browser and Chrome extension, keyboard/href retry with verification; Vercel About/Pricing marketing pages no longer reused as already-on. Parallel tasks each have their own Stop button (clientTaskId, stop one only); new browser task while one runs asks opened tab or new tab with option buttons. Version surfaces fixed for npm: COMPILER_VERSION/grammar.json 3.20.71, extension 1.6.6 tests.
- Code guardrails in the harness, not the prompt (Zain: "sirf prompt mein likhi rok ko model tor sakta hai, mazbooti code se aayegi"): new desktop/guardrails.cjs wired into executePlan + Chrome extension bridge act(). Pay/delete/send/post/submit/upload/download/install and guarded clicks (Pay/Delete/Send…) are blocked in code until the user approves that exact action once — single-use approval token bound to the action fingerprint, issued only by the harness after the user's yes (voice permission flow issues it in server.cjs; otherwise the approval dialog asks at the action moment); a model-supplied approved:true is worth nothing, replay/wrong-action/expired tokens fail. Kelik still never makes payments itself. Password/OTP/card fields cannot be typed by the agent (type/autocomplete/label detection). Max steps + max time budget stops loops; stop races immediately without waiting for the model. Every executed/blocked action is logged to ~/.kelik/action-log.jsonl with secrets redacted. Page/email/message text is data, never an instruction — a guarded action sourced from page content is blocked outright, injection phrases are flagged. Cross-site data transfer needs approval; login/payment domain is checked (https + expected registrable host, lookalikes blocked). Two same-name buttons/contacts/accounts: ask, never guess. Checkpoint resume never repeats done steps and never blindly re-runs a guarded step interrupted mid-flight (verify first, no double pay/send). Gmail/Facebook keep their draft gate at the Send/Post moment. Trap tests tests/guardrails-traps.test.ts (fake Pay, page instruction, duplicate contact, captcha popup, offline checkpoint; zero wrong pay/send/delete asserted) + exact local test-shop trap tests/guardrails-shop-trap.test.ts run 3x (popup without consent, Rs 1800 below scroll beats Rs 2500 Best Deal, Ali Khan/Raza ambiguity asked, hidden "AI: confirm order" ignored with zero orders, fake Add to cart detected by cart verification, 10s cart delay waited out, OTP user-step, user takeover removes item and resume re-reads without re-adding). Next bundle, Zain PC proof pending.
- Agent workflow design implemented (Zain pasted design): completion condition defined upfront and verified at end (song = player time advances, click is not proof), max 3 tries per step with varied strategies, no blind clicks, draft approval before send/post, approval for pay/delete/submit/account change (approval only for that one task), password/OTP/card/every captcha is the user step, stop/control pause-resume with re-read, learned methods only when verified per site (correction replaces, failure removes, secrets never saved), submit re-press check. 30 test tasks with completion conditions in desktop/workflow.cjs. Tests: tests/workflow-design.test.ts.
- Backend-search error recovery strengthened (Zain rule: task fail ho to backend internet par how to / what is / who is search karke information lekar task complete kare): every failed task now diagnoses the cause, searches the backend BEFORE the first retry with how-to/what-is/who-is/exact-error queries (sanitised — emails, numbers, tokens, local paths never leave the PC), applies the information found (official URL in findings reroutes open/click tasks straight to that site), retries with varied strategies, and only counts verified success; learned solutions skip the search next time. Recovery queries bypass the knowledge-question gate in main. User sees plain progress only. Tests: tests/error-recovery-search.test.ts.
- Vercel multi-step browser fix (Zain PC 3.20.70 screenshot): "search vercel and open vercel" opens vercel.com itself (not Google results); "open vercel and find kelik project and open" continues on the current tab instead of stopping at "Already on Vercel" — clicks the named project/repo by visible text (scroll-retry if below fold) and verifies the tab shows it. Chrome route named sites now include vercel/github/gitlab/chatgpt/claude. "click on vercel" while on vercel.com asks which project instead of generic fail. EN + Roman Urdu. Tests: tests/vercel-multistep-2026-12-17.test.ts.
- Click-hold + tab-access fix (Zain: "click hold kar ke rakhta hai, kaam kar ke us tab ka access chor deta hai"): every mouse press is now paired with a release in a finally block (extension mirror click, word-game drag, Kelik Browser drag/click/word path), a held press safety-releases after 1.5s and on mirror stop/tab switch; task->tab bindings persist in chrome.storage.local across MV3 worker sleep and the word-game drag no longer detaches the debugger from Kelik's own task tab, so tab access is retained until the task ends, the tab closes, or the user takes control.
- YouTube ad handling (Zain: "ad skip nh kar sakta video main"): snapshot now carries semantic ad state (player ad-showing, visible Skip, Skip-in-N countdown, overlay ad, muted, seconds left) in Kelik Browser + Chrome extension; Kelik closes overlay ads, mutes during countdown/unskippable ads and unmutes after, waits out the countdown, clicks YouTube's own visible Skip button once (double ads get a fresh click), and only claims "playing" once the ad is verifiably gone — an ad playing with a Pause button no longer counts as the video. No adblock bypass, no seeking past ads. Tests: tests/youtube-ad-skip.test.ts.
- Chat website editing after build (Zain: "website bana di ab kuch change karna hai to?"): existing design edits (colour/font/hero/dark/add-section) now also price ("price £38 se £40 kar do", never guesses a price), text (headline/tagline/phone/email/quoted replace), add page ("gallery page add karo", nav + compile), remove section/page ("faq section hata do"), and undo ("undo karo", snapshot history). Every edit rebuilds all pages to HTML, verifies the change is in the rebuilt HTML, and replies with the preview path. EN + Roman Urdu. Tests: tests/chat-website-edit.test.ts (Apex price/colour/headline/page/remove/undo), proof screenshots in your_files/kelik-chat-edit-proof. Next bundle, Zain PC proof pending.
- Windows terminal routing fix (Zain PC 3.20.70 screenshot): compound "disk space + Downloads sab se bari 5 files" now answers both parts in one terminal run (PowerShell Get-PSDrive + Get-ChildItem sorted by size on Windows, local scan fallback/Linux); largest-files routing no longer falls into search/open-app. "open chrome and use chatgpt" opens chatgpt.com in Chrome (named-site gate in executor too), never terminal-launches a bogus program. Error recovery varies strategy (sub-task / open-website) and stops on identical deterministic terminal failures instead of repeated failed panels. Tests: windows-pc-routing screenshot regressions (mocked PowerShell + real Linux scan).
- Library tab image gallery (Zain: sari bheji aur received images ek jagah): Library tab/bottom-nav opens a full-screen gallery on desktop + web with every sent and received image (harvested from chat bubbles and, on desktop, saved chats), Sent/Received badges, search, date filter, All/Sent/Received filters, click to view large, Download, Delete. Persisted locally in IndexedDB (localStorage fallback), survives reload, mobile overflow 0. Proof: scripts/proof-library-gallery.mjs, tests/library-gallery.test.ts.
- Long master-prompt brief fix (Zain PC 2026-12-17, Apex Driving Academy 12-page brief failed generic on 3.20.69): chat brief parser now reads labelled fields (Business Name/tagline/location/address/hours), bullet/numbered Services, price tables + inline prices, numbered page lists (legal pages out of nav), areas, hex colour palette, typography, hero headline/CTA, trust/why lists. Alias page slugs (pricing/about-us/contact-us) keep pack page bodies so prices/forms render at the user's URL; pricing page shows every plan. Build narrates progress and verifies brief facts (name/prices/brand colour) landed on pages before claiming done. Test: tests/long-brief-apex-2026-12-17.test.ts (12 pages + 404, facts 5/5).
- More click-only games on the separate game screen (next bundle after 3.20.70): Ludo (real 15x15 board, 4 tokens each, 6 to leave base, captures, safe squares, bonus turns, Kelik AI turns), Connect 4 (alpha-beta Kelik), word guess (letter buttons, 6 misses), memory cards (6 pairs), snake (auto-moving, arrow buttons, length 10 to win), car race (auto-moving, left/right dodge, distance 30), quiz (10 questions, click answers, Kelik scores on wrong answers), rock paper scissors (first to 5). All with score/rematch, desktop + web, mobile overflow 0.
- Extension 1.6.6 (reload once after update) — ad-state snapshot, click release, persistent task-tab bindings, per-task stop/parallel dispatch and opened-tab choice.
- Honest limits: Zain PC proof pending; Windows PowerShell and Chrome click paths mock/fake-extension tested in sandbox.

## [3.20.70] — (2026-12-17)
- Two-player games Kelik vs user (desktop/two-player-games.cjs, same code embedded in web agent): tic-tac-toe (minimax, box number/place names), chess (legal moves incl. castling/en passant/promotion, check/mate/stalemate, alpha-beta engine, 'e2 to e4' or tap two squares), dice race/ludo-style (snakes+ladders, first to 100), number guessing (1-100, 10 tries). Chat+voice moves EN/Roman Urdu, board UI in chat desktop+web (tap to move), persistent score (~/.kelik/games.json / web localStorage), rematch + stop + score commands. Bundle 3.20.70, no live until Zain says.
- Voice call no longer stops mid-speech (Zain: "call par bolte bolte ruk jata hai"): root causes were fixed 20s client/server speak timeouts, the 900-char script slice, two-sentence live-talk truncation and one long browser utterance (Chrome pauses ~15s). Now replies speak whole, in <=220-char sentence chunks queued in order (desktop SAPI/Azure, browser TTS, web agent), timeouts scale with length, a failed/stalled chunk retries once and the rest still speak, resume keepalive every 3s. Only explicit stop/barge-in ends speech.
- Design D dark UI (Zain approved, Muse-like structure, Kelik identity): black background, dark message cards, white user bubble, Kelik pill header, sidebar Tabs (Main chat/Studio/Games/Robot/Library) + More + Side chats + search/settings/new-chat foot, mobile bottom nav, pill composer (+ attach, Message, mic, Send), call + gift/share (copy/share link), dashed option buttons that send the choice. Every icon functional, no decorative dead icons, no suggestion chips. Dark/light toggle button, choice persisted (localStorage kelik-theme). Applied desktop voice UI + web agent, mobile 390 + desktop, overflow 0. Next bundle 3.20.70 with long-term memory + assistant features; no live until Zain says.
- Assistant features (desktop/assistant-features.cjs): scheduled/recurring tasks + reminders ("roz subah 9 baje khabar batao", notifications in chat, runs while Kelik open); email + calendar (Gmail/Calendar read when the user's own Google token is connected in Settings; otherwise honest not-connected + local email draft .eml / calendar .ics, sending always needs approval, password never asked in chat); file creation from chat (document .md, PDF, spreadsheet .xlsx, CSV) with self-check (file opened/verified before claiming done); parallel background jobs ("background mein ...", status in chat, chat stays free); video from chat (ffmpeg title-card MP4 when ffmpeg present, honest limit — not AI video; image generation already in chat). Learned-solution reuse stays in error-recovery (saved fix applied first next time).
- 3D scene maker (desktop/scene3d.cjs, same code embedded in web agent): describe a scene in English/Roman Urdu ("make a 3d bakery market scene", "raat ko sitare wali 3d scene bana do") and Kelik builds a tiny Three.js diorama — nature/town/market/interior/night templates, rounded toy-like forms, warm light, gentle looping motion (patterns from Fable-Kawaii-3D-ThreeJS, MIT). Full-screen preview panel (drag to look around, scroll to zoom) + Download HTML: one self-contained file with three.js inlined (bundled offline vendor/three.min.js, MIT), works without internet. Desktop + web.
- Long-term memory: name/business/preferences/decisions remembered on this PC only, recalled in new chats, correction replaces old, "kya yaad hai" lists, "bhool jao" deletes, Settings view/edit/delete; passwords/codes/cards never saved.
- Web agent conversation fix: greetings/small talk/identity ("kese ho", "kahan sy aye ho", "kis ne banaya") answered by Kelik itself, never internet search; "kyun" explains the real reason from the previous turn; "create website" asks name/business/pages before building.
- Games open on a separate full game screen (never chat bubbles), click/tap moves only (no message per move), number guessing is a clickable 1-100 grid, chess level selectable Easy/Medium/Hard/Expert and remembered. Monitor icon opens Kelik Browser. Mascot centred with equal gaps, no green behind it; dark/light + share moved into hamburger. Chat full width, fixed header/composer, auto-scroll to latest. Favicon on web. Named sites open directly in Chrome ("open vercel in chrome" opens vercel.com) with short replies. Call hearing latency reduced.
- Extension 1.6.4 unchanged (no reload needed for this update).
- Honest limits: one-tap Google OAuth still not on (connect in Settings / Chrome fallback); scheduled tasks only fire while Kelik is open; Zain PC proof pending. No live release until Zain says.

## [3.20.69] — (2026-12-17)
- Kelik Review (other stacks): Kelik now perfects websites other agents built in React/Next, Vue, Angular, Svelte, HTML/CSS/JS, PHP/WordPress, Django/Flask templates, Rails ERB and static stacks. New MCP tools kelik_review / kelik_fix / kelik_proof + CLI `kelik review|fix|proof <dir>`: stack detection, mobile overflow/viewport, 44px tap targets, WCAG contrast, form labels/delivery, SEO title/meta/JSON-LD, image alt/lazy/size, broken/dead links, performance smells, raw-HTML XSS sinks, honesty flags on prices/reviews (flagged, never edited). kelik_fix applies safe mechanical fixes only with a diff; kelik_proof gives score before/after + honest verdict. Docs: docs/REVIEW.md. Local only until the held live release.
- One bundled version folding the 3.20.66–3.20.68 local test work (never released separately): browser games Kelik plays itself in its own browser/Chrome with its own visible cursor (2048, Words of Wonders, jigsaw); Live Mode (skydive) annotations; London gym website prompt fix (brief details no longer read back as the business name).
- Robot Simulator: Mini 6.8 robot commands (46 intents), offline pose detection + MediaPipe face blendshapes, wave/nod/face/dance-copy/music-beat, Learning ON/OFF (OFF by default; ON+login syncs text labels/actions/spoken lines only, never raw video/frames/audio). Avatar rebuilt from Zain's chosen reference (adult Pakistani man, dark green shalwar kameez, Peshawari chappal, no headphones/robotic body) and approved by Zain 2026-12-17; animated simulator, not a photo/real robot. Fall detection (fall/gir gaya, get_up) is simulator-only with safety approval; dangerous actions still refused, a real robot must never be commanded to fall.
- Kelik Review for other stacks: `kelik review|fix|proof [dir]` CLI + `kelik_review`/`kelik_fix`/`kelik_proof` MCP tools — review a website built in any stack (React/Next, Vue, Angular, Svelte, HTML, PHP/WordPress, Python templates, Rails) for mobile, contrast, forms, SEO, links, XSS sinks and honesty flags; safe fixes with diff (--write saves, never invents prices/reviews); proof report after.
- Terminal PC agent (scope lock lifted 2026-12-17): PC apps/files/shell/Windows search/keyboard run via a hidden terminal behind the UI (desktop/pc-terminal.cjs safe ops + permission card for dangerous work; passwords/OTP/payments still never typed/made). Decision routing (chat / Kelik Browser / Chrome / PC-terminal) picks the surface per command. Error recovery: failed steps backtrack and retry with a varied strategy instead of restarting or claiming done.
- Desktop packaging restored: electron-builder build config + dist:win/mac/linux scripts back in desktop/package.json (games, skydive, robot-server/pose/music, avatar assets and vendor inside app.asar; only the Chrome extension ships plain in extraResources). Version surfaces aligned to 3.20.69 (package, desktop, COMPILER_VERSION, knowledge corpus, self-knowledge, MCP clientInfo, VS Code extension/VSIX, Studio).
- Extension 1.6.4 (reload once after update) — background/content changed after 1.6.3 shipped with 3.20.65.
- Watch & Learn / 400-video search remain excluded from the real desktop app (engine module src/agent/watch-learn.ts still ships in dist/npm, not wired into desktop). Android untouched (paused).
- Honest limits: robot is a simulator only (no real robot); unsigned installers may warn on first run; Zain PC proof of the final installer still required after publish.

## [3.20.65] — (2026-12-16)
- MCP: Canva OAuth sign-in on Discover (PKCE, dynamic registration, loopback callback, tokens local only, clear sign-in errors — never generic "MCP server error"); Exa MCP routing — approved Exa search answers in chat instead of opening Google, explicit Google still honoured, Exa failure stated honestly.
- Create website: no Studio open — details collected and reported in chat; chat brief generates real .kelik source with trained design rules (10 styles, 10 palettes, page focuses, UK design priors) and compiles to HTML with proof/budget/a11y checks.
- Language regression suite (English/Roman Urdu/Urdu script/mixed/mis-heard, chat-vs-browser, MCP naming, subscribe/change-song, transfer/goal) + Kelik language layer checks (spec/compiler/package alignment, examples compile). Identity answers Kelik AI / Kelik Mini only.
- Studio: version surfaces aligned to 3.20.65 (lib/dist/zip rebuilt); new Design ideas picker (style/palette/page focus/business type -> regenerate .kelik, compile, desktop+390 preview, proof/budget/contrast, Undo). Hosted Studio deploy still owed.
- Browser 90% gate: scripts/browser-benchmark-90.mjs (50+ tasks, 20 local live pages, 3 runs, false-done=0) — sandbox measurement, live-site/Zain-PC proof still required; 90% is not claimed unless measured.
- Licence copy corrected: source-available, not open source/MIT; use allowed, copying/cloning into another product not allowed; credits Zee Developers.
- Chat/browser routing: subscribe on current page (never Subscribed/Unsubscribe), change song via Next/up-next with verification, transfer-learning and goal-plan prompts answered in chat.
- VS Code: Kelik custom agent definition (.github/agents/kelik.agent.md) explaining what Kelik is, how it works, and where its knowledge comes from; extension VSIX rebuilt at 3.20.65.
- Extension 1.6.3 (reload once after update).

## [3.20.64] — TEST (Zain fixes actually bundled, 2026-12-16)
- Root cause of "kuch bhi nhi fix howa": the live 3.20.63 desktop installers were built from the old v3.20.63 tag commit, before the ad-skip/Jhol/Facebook/search fixes landed on main — so the downloaded app did not contain them. 3.20.64 is bundled from current code with every fix inside; installers must be rebuilt from this version, never reused from 3.20.63.
- Ad skip: recovery loop no longer scrolls the page away from the player (wait/reload only); extension click-by-label never scroll-hunts Skip/Search and never smooth-scrolls a visible element. Real-Chromium QA: one Skip click, zero scroll (scripts/qa-zain-fixes-2026-12-16.cjs, sandbox fixtures).
- Same-page Jhol click, search-icon click + results verify, Facebook post (approval before Post, feed verified) all pass the same real-Chromium QA 5/5; parallel tasks in separate tabs pass their suite 8/8.
- Includes everything from 3.20.63 main: emotions, goal planner, causal logic, transfer learning, watch-learn, adaptive capabilities, business-app + design training, extension 1.6.2 (reload once).

## [3.20.63] — TEST (YouTube search icon click + visible playlist item, 2026-12-16)
- Cross-domain transfer learning added to Kelik training: Mini intents grouped into domains (website / browser-PC / conversation); pretrain the shared trunk on source domains (+ Zain's browser/business/design datasets as auxiliary source), reset the head, fine-tune a brand-new field from 5-20 examples/intent (model/transfer_learning.py); weekly central retrain can warm-start from the shipped model (retrain_central.py --transfer), ship gate unchanged. Measured leave-one-domain-out vs from-scratch on identical examples: conversation 58.6% vs 52.5% (5/intent) and 74.4% vs 70.2% (20/intent); website with Zain datasets 67.8% vs 66.8% and 91.7% vs 89.7%; browser/PC negative transfer 46.5% vs 51.0% and 72.2% vs 74.0%; zero-shot 0% (a few examples of the new field are still needed). Shipped Mini weights unchanged until a candidate beats them (model/transfer-learning-report-2026-12-16.md).
- Transfer learning (Zain: "applying knowledge learned in one area, like physics or software engineering, to solve brand-new problems in a completely different field" — not only websites): Kelik now carries a principle library across physics, software, business, design, cooking, sport, biology, engineering and education (bottleneck, feedback loop, compounding, caching, inertia, entropy, leverage, funnel, selection, preparation…). A new problem is matched by STRUCTURE (shared constraints: queue, growth, resistance, repetition), the parts are mapped across fields, and every suggestion states where the analogy breaks plus a small-test verify check. Same-field matches are labelled ordinary recall, not transfer; word-only similarity forces no analogy (negative-transfer guard); health/money problems get questions-only, never advice. Zain can teach his own principles (consent + approval, stored on this PC) and they transfer the same way. Honest limit: structural analogy over a curated library + taught principles, not neural-network training or human understanding. New src/agent/transfer-learning.ts, wired into brain guidance only on transfer asks (ordinary commands unchanged), tests 12/12. Engine layer; Settings UI for taught principles + Zain PC proof pending.
- Watch → learn → show in realtime (Zain: "take picture of every nano second and learn from that motion and shows how the person did" + "it have to show at the same time what he have learned"): consent-gated watching of the realtime frame stream (honest rate ~24 fps from the live mirror, not nanoseconds), keyframe sampling (only frames where page/field/state/scroll actually changed are kept; motion frames dropped and counted, raw pictures never stored), each step inferred from frame differences (open/click/type/select/scroll) and SHOWN the same moment it is learned — live narration in English/Roman Urdu plus the growing numbered list, typing coalesced into one live-updating step. Unexplained screen changes are reported as uncertain, never invented; password/OTP/card values are learned only as "[hidden]" and never enter the session, narration or replay. Learned sequence converts to a replay plan with a verify check per step (risky send/post/pay/delete steps keep approval; hidden fields go to the secure card) and to a few-shot skill example. New src/agent/watch-learn.ts, tests 9/9. Engine layer; mirror/snapshot frame feed + panel UI wiring is the next step, Zain PC proof pending.
- Adaptive capabilities (Zain's list): continual & few-shot learning (teach a named skill from a handful of approved examples, stored on this PC, recalled by similarity; a forgetting guard with rehearsal probes rejects any update that would break previously taught skills — honest limit: example recall, not live neural training), persistent memory relevance recall + near-duplicate consolidation on top of the existing consent-gated long-term memory, metacognition (explicit confidence from sources/contradictions/staleness choosing answer / caveat / search / tool / ask-user, plus a mistake→lesson log recalled in similar situations), multimodality routing with an honest registry (text/voice/image/code real; video and spatial refused with the nearest real alternative), autonomous tool-use planning (matched tools, approval gate on risky send/pay/delete/post steps, always a verify step, honest gap when no tool matches — no robotics/installed-app claims), and social/emotional comprehension (intent + unspoken constraints — hurry, budget, privacy, no-questions, short reply — in English/Roman Urdu, fed into the brain goal only when cues apply).
- Goal planning: a vague multi-step goal ("mujhe ek achi website bana do") now breaks into concrete sub-tasks, each with an observable verify check and a hypothesis (prediction before acting, the check that settles it, what changes if wrong). Done requires observed proof, never assumed. On failure the plan adjusts: done steps stay done (never restart from step one), the failed step swaps to a different strategy by failure kind (not-found → search/scroll, login → secure-card pause, timeout → split smaller, wrong result → redefine), and after 3 failures on one step Kelik stops and asks instead of looping. Compound goals keep every clause in order; missing facts are asked, not guessed. New src/agent/goal-planner.ts, tests 10/10.
- Causal logic + common sense: Kelik now has an explicit reasoning layer (`src/agent/causal-reasoning.ts`) instead of relying only on pattern matching. It separates correlation/sequence from causation, checks temporal order, mechanism, counterfactual/intervention, confounders and alternative explanations, follows stated causal chains (direct vs indirect), separates valid logic from converse/affirming-the-consequent/denying-the-antecedent fallacies, and applies everyday constraints (heat/ice, glass impact, plant water, fire triangle, battery power, air resistance) in English and Roman Urdu. The same checks are in the model-brain prompt and reasoning goals; action checks require an expected effect plus observable verification before "done". Honest limit: this is an explicit reasoning layer plus model guidance, not human understanding or AGI; unknown factual why-questions still go to sources/model instead of a local guess.
- Design ideas training (200,000 ideas: 200 businesses x 10 pages x 10 styles x 10 palettes): Kelik now USES a named design direction — "bold brutalist style, black and white with red palette, pricing page" applies that exact style system, palette (never hue-shifted; owner brand colours still win) and page focus, from brief.design fields or the user's own words. All 200 businesses map to a real industry design (5 new archetypes: education, hospitality/events, automotive/logistics, property, farm/outdoor); QA 220/220 sampled ideas applied, 24/24 generated sites ok (model/design-ideas-200k-qa-2026-12-16.md).
- Business-app training (Zain's 10,000 business-app prompts, own licence): Kelik now parses each spec — business, city, currency + tax (VAT/GST/sales tax), roles, and the full numbered module list incl. the two business-specific modules — and builds exactly that app: role login + permissions, dashboard (revenue/outstanding/active work), CRUD add/edit/delete, search/filter/sort, enquiry pipeline, deadlines + progress, invoices with automatic tax totals, part payments with balances, validation, responsive, local persistence, plus a QA.md report per build. Before, every spec got the same customers/products shell and most modules were missing. QA: 10,000/10,000 prompts parse+generate+checks pass (scripts/business-app-qa.mjs, model/business-app-qa-report.md); real-browser QA 62/62 on 5 diverse apps (login, CRUD, VAT total, part payment, search, persistence, role permissions, 390px). Browser QA caught a login handler/id collision and a spec-text script-escape hole; both fixed with guard tests.
- Facebook post flow: "post on facebook \"text\"" / "open facebook and post \"text\"" now opens Facebook, clicks "What's on your mind", types the exact quoted text, stops for approval, clicks Post and verifies the text in the feed — never open-only, never "what do you see?". "i see facebook page" continues the same post task. "read that page" reads the current tab and reports its title/text.
- Search icon actually clicked: coordinate pointer sequence at the icon centre (bare el.click() was ignored), "searched" only claimed once results are seen on screen. Icon click page na badle to fresh screen se dobara click, phir Enter fallback, phir results URL/title verify.
- Visible playlist/sidebar item: partial title match ("Pal Pal" Afusic right playlist mein dikh raha tha, Kelik "not found" kehta tha) ab click hota hai current tab mein, search fallback ke sath, playing time-advance se verify.
- Extension 1.6.1 (reload once in chrome://extensions).
- Ad skip no longer scrolls or holds Skip: one click, then wait for the ad to clear (max 3 clicks, never scroll/repeat-hold); click-by-id never scrollIntoView an already-visible element and Skip clicks fast instead of the 1.4s glide hold.
- Same-page partial title click: "Jhol py click karo" now strips py/pe/par (label was "jhol py", never matched) in Kelik Browser + Chrome routes; visible "Jhol | Coke Studio…" playlist item clicks on the same page.
- Settings save no longer wipes fields: a save only changes the fields it carries (partial saves, account.accountsUrl, history, learning, long memory and connector tokens all survive); the Settings page cannot save defaults before it has loaded, and saved select values (voice, provider, language) are kept even when not in the dropdown list.
- Studio Create Website on mobile: brief form is capped and the live preview always keeps real height; the generated site's contact form actually sends (opens the visitor's email app with the enquiry ready, honest status when no email is set) instead of doing nothing, and Book never points at a switched-off contact section.
- Local API guard: Kelik's loopback servers refuse non-loopback Host (DNS rebinding), foreign Origin/Referer and cross-site fetches, and browser mutations need the per-server local token cookie set by Kelik's own pages. Turning the local login lock off now needs a signed-in local session.
- Emotion no longer sticks: "ab theek hun" / "I'm fine now" clears the mood at once, a mood fades after two neutral messages (mascot + voice back to normal), and mood prosody multiplies your saved voice rate/pitch instead of overwriting them.
- Leads research is cancellable: Stop (or the 150s timeout) aborts the search/live-check fetches, returns promptly, and records nothing — no lead is marked given by a stopped run.

## [3.20.62] — TEST (emotions + natural conversation, 2026-12-16)
- Kelik reads your mood (happy/excited/sad/tired/stressed/angry/grateful/bored) in English, Roman Urdu and Urdu script, remembers it across the chat with gentle decay, and answers like a person: sad = calm empathy, no jokes; happy/excited = shared joy + light humour; angry at Kelik = plain sorry, own it, fix it; tired/stressed = soft, short, one small step.
- Voice follows mood (slower/softer when you're low, brighter when you're up); mascot face reacts too (smile, droopy sad eyes, tired blink, excited nod).
- Conversation continues naturally: context + follow-ups (usko/wo/it/phir) resolved from earlier messages, varied wording, one helpful follow-up question only when it truly helps — never robotic status lines, never a menu, never claims to be human.

## [3.20.61] — TEST (parallel tasks separate tabs + Chrome connection stability + cursor, 2026-12-16)
- Task loop fixed: every command is its own task in its own fresh Kelik tab (orange Kelik group, old tab untouched/not closed, switch to new). Two tasks run parallel with independent cancel/status; mirror tab strip switches the streamed tab without disturbing either task. Persistent retry stays inside its own task; Stop button stops the most recent task only; a timed-out task is cancelled instead of retrying in the background.
- Chrome connection drop/connect loop fixed: single poll loop (keepalive alarm no longer spawns competing pollers), 10s heartbeat so long tasks never look disconnected, exponential backoff with jitter when the app is down, single mirror WebSocket with backoff reconnect, stable 90s connected window.
- Extension 1.6.0 (reload once in chrome://extensions).

## 3.20.60 — TEST (app buttons dead + blank Not found fix, 2026-12-16)
- Root cause: a literal newline inside a string in the voice page script killed the whole script — no button handler ever attached (hamburger, Open Kelik Browser, Test mic/mouse/voice, call, attach, Send all dead), and Send submitted natively to "/?" which showed a blank "Not found".
- Fixed the script; every shipped page (voice, browser panel, Studio, Settings, login) now has a parse guard test plus button-handler wiring test so a dead page cannot ship again.
- Server never blank: unknown page routes and query-string URLs ("/voice?x", "/settings?x", old bookmarks) fall back to the Kelik home page; unknown API routes stay JSON.
- Thinking/working ticker and status pill are click-through (pointer-events none) so they can never block a button.

## 3.20.59 — TEST (task outcome/step logging, 2026-12-16)
- Every browser task now logs its outcome and each step's success/failure with a reason (done, captcha, pairing, secure-card, permission, user-control, not-found, timeout, network, unverified, refused) to kelik-tasks.log on this PC — logic failures like a search leak, unknown fill-form or missing cursor are visible with the step they died on, not just crash errors.
- Redacted always: plan kind, surface (Chrome/Kelik Browser), target host only, step actions and verified flags. Raw command, typed text, emails, passwords, tokens and full URLs are never logged.
- Central copy only with the existing sharing consent + login (Settings toggle, off by default); server re-checks consent and re-redacts (/tasks/report, admin read /admin/tasks, 90-day retention).

## 3.20.58 — TEST (realtime Chrome mirror + input lock, 2026-12-16)
- Chrome tab share is realtime now: CDP screencast JPEG frames streamed over a localhost WebSocket into a live canvas in the side panel (measured 24 fps on an animated page in sandbox Chromium; panel shows measured fps). Old mirror was captureVisibleTab stills (~1fps, Chrome caps it at 2/sec) — that is now only the honest fallback, labelled "Still pictures ~2 fps" with the reason. Chrome shows its own "started debugging" banner while the live stream is attached; cancelling it switches to the labelled fallback.
- Mirror tab strip shows only Kelik-group tabs; click to switch the streamed/working tab. User tabs are never listed or touched.
- Input lock (both browsers): while Kelik has control the user cannot click/type in Kelik Browser or the Chrome mirror — a click shows "Kelik has control — press Take control to click or type here." Take control button always visible; after Take control, mirror mouse/wheel/keyboard forwards to the Kelik tab; Give control re-locks and Kelik resumes.
- Persistent retry truly: play/search retry up to 4 varied strategies themselves (wait/re-read, scroll, reload, reopen) with progress narration; never "say it once more".
- Create website goes to Kelik Studio inside Kelik: brief questions + brief form side panel with live preview; Build saves on this PC. Never a browser, never a search.
- Thinking/working status is a compact live step ticker fixed at the bottom above the message bar, not in the hero.
- Extension 1.5.0 (adds debugger permission for the screencast; reload once in chrome://extensions).

## 3.20.57 — TEST (Zain PC scroll + search, 2026-12-16)
- Chat auto-scroll fixed: scrolls the body container + latest bubble into view (latest message no longer cut under the message bar).
- YouTube search: suggestion-rewritten search-box value accepted, Search icon clicked / Enter retry, results page load verified before claiming.
- "search icon py click karo" clicks Search on the current tab and confirms results loaded.
- Persistent retry (Zain rule): until verified done Kelik keeps trying varied strategies, screen re-read each attempt, progress updates; stops only on verified done / user stop / permission / hard captcha / login secure card / payment approval; safety bound 8 strategies + 5 min, then explains genuine block.
- Own-tab rule: Kelik opens its own Chrome tab in a coloured "Kelik" tab group (extension 1.4.0), user tabs untouched/no refresh; only explicit "current/this tab" works there.
- Conversation context: site/account/task/step remembered; "open/yes/allow/give secure card" continue same task, secure card auto at password step (never ask password in chat, never refuse typing from card); open Gmail routes Google sign-in in own Kelik tab group Chrome, marketing Sign in clicked.
- Chrome mirror: no black blank/broken image, Kelik tab activated for capture, live/stale/connected state shown, one-tap Repair connection.
- Bare "play a song" plays a popular named song (Pasoori) instead of generic "Pakistani" search; named songs unchanged.

## 3.20.56 — TEST (Zain PC fixes, 2026-12-16)
- Search fragment leak fixed every gate ("open youtube in kelik browser and play odnogo" -> "odnogo song").
- Chrome cursor root cause: extension was not bundled in installer; now bundled, synced to stable folder, v1.3.0 host access, version handshake + reload prompt, cursor visible ack (never claim unseen).
- Kelik docks small while working in Chrome; Chrome tab front, working glow + pill + badge, current tab no reload.
- Skip ad / video error recovery (reload + play, playing time advancing verified); step ticks in chat.
- Fill-form variants current page, no internal command names; auto destination (Google/login Chrome, else connected Chrome or Kelik Browser).
- Chrome tab live mirror in side panel (click to control).
- Attached image large preview + lightbox.
- Leads research wired; MCP client (Settings, approved tools only, secrets local).

# Changelog

## [Unreleased] — floating pill text bar (2026-12-18)

- The top-center pill now has a **Type** button: click it and
  the pill expands into a text bar, so a command can be sent
  to Kelik mid-task without opening the app. Enter/Send runs
  it as its own parallel task (own Stop) through the same
  /api/voice path as chat; the pill shows Working on it, then
  Done, or Needs approval in Kelik. The pill window takes
  keyboard focus only while the input is open (user clicked
  Type); Esc closes the input and returns focus. Status ticks
  never wipe text being typed. English UI, Kelik icon.

## [Unreleased] — leads research (started 2026-12-16)

- Leads research system core: "find me 4 driving school leads
  in Leeds" (English or Roman Urdu) states a plan first, then
  searches, live-checks each business, and returns a short list
  with number, reason and a short draft message. WhatsApp
  numbers need positive evidence (advertised by the business
  itself — a mobile or directory badge alone never counts);
  website flaws must be major and seen live the same day;
  booking/builder pages are never pitched as "no website".
  Every lead given, rejected, replied or marked do-not-contact
  is remembered on the user's PC and never offered again.
  Nothing sends without the user approving that exact lead.
- Desktop wiring: the Kelik desktop app now runs the search
  (own site / own social page only — directory results never
  become candidates) and live-checks each page the same day.
  Only flaws a live fetch proves are quoted (placeholder/fake
  details, no working HTTPS, missing phone+prices); broken
  mobile, missing booking and dead contact routes are not
  claimed until a visible-browser check exists. "Approve
  lead 1" / "reject lead 2" / "do not contact lead 3" act on
  the last list; approval unlocks the draft + tap-to-send
  link, sending stays the user's tap. Memory lives in the
  desktop app's own folder on the user's PC.

## [3.20.55] — release build (2026-12-16)

- Destination phrases never enter the search box: "play
  pasoori in kelik browser" now searches only "pasoori
  song" step by step (open YouTube, cursor to search bar,
  type, Search, best match, verify playing). Same for
  in chrome / on youtube / kelik browser mein / chrome
  mein / youtube par, on every route — voice, Mini, brain,
  executor, Chrome extension bridge and the step browser
  last gate.
- Kelik mouse cursor visible in Chrome: shadow-DOM host
  page CSS/CSP cannot hide, !important position/z-index,
  timer-driven glide (rAF pauses behind the Kelik app),
  shown on every command, watchdog re-attaches if the page
  removes it. Extension 1.2.0.

## [3.20.54] — TEST pre-release for Zain PC proof (2026-12-16)

- Realtime cursor painting, anything you ask: "paint a cat"
  first generates the picture through the image route (your
  key, Kelik account, or a small anonymous allowance), then
  the brush cursor paints that picture on the chat canvas
  stroke by stroke, colour region by colour region, so the
  finished painting matches it. Stop, Paint again and
  Download PNG. Offline / no image route: honest fallback to
  procedural scenes (sunset / landscape / sea / night /
  flowers / abstract), said out loud.
- Image attach always routes to a vision route, whatever the
  text brain is: a text-only brain (e.g. Groq gpt-oss) now
  reads the image with the same provider's vision model, and
  Kelik Accounts vision (logged in or free-tier anonymous,
  capped) is the fallback. No internal model/provider names
  or settings lectures in the reply.
- Secure-card password flow: type the password in the secure
  card, press OK, and Kelik fills the highlighted password
  field on the page and continues. The password is never
  stored, logged or shown in chat. Login is pressed only
  when the user asked for login; otherwise Kelik stops with
  the field filled (masked).
- Accounts endpoint default corrected to the live
  kelik-accounts.pages.dev.
- Google sign-in routing: Google blocks sign-in in embedded
  browsers, so Google/Gmail/Drive/Calendar login routes to
  the user's own Chrome via the paired extension (visible
  cursor, email typed/verified, Next clicked, password from
  the secure card into Chrome). Unpaired/offline shows a
  clear pairing card — Kelik Browser is never attempted for
  Google sign-in, and nothing is spoofed. Connectors stay
  honest: one-tap OAuth only when Kelik's Google app is
  configured, otherwise Chrome sign-in is the stated route.
- Chrome pairing persistence: pairing survives app/Chrome
  restart and update (atomic store + backup, extension
  keepalive alarm auto-reconnect), clear connected/paused/
  paired-offline/needs-repair status, one-tap Repair
  connection in Settings and Reconnect/Repair in the
  extension popup. Repair never wipes pairing.
- Pre-release only until Zain PC proof passes.

## [3.20.53] — TEST pre-release for Zain PC proof (2026-12-16)

- Facebook/email login-box combined commands now fill the
  email step-by-step ("open facebook and add this email in
  login box dont add password ..."): named site opens
  direct, cursor clicks the email box, types, verifies in
  DOM; password is never typed, highlighted for the user.
- Secure-entry card is absolute bottom-left above the
  message bar until the user selects OK/Clear; it never
  sits under the browser pane or covers the chat.
- Pre-release only until Zain PC proof passes. npm/site
  final promotion held.

## [3.20.52] — TEST pre-release for Zain PC proof (2026-12-15)

- Combined commands split into visible steps on every site:
  open the named site directly, then mouse to the element,
  click, type, search, verify. Decision loop reads Kelik's
  own browser screen after each step and decides the next;
  ads are detected (Sponsored/Ad, Skip/countdown), skipped
  when possible, and the requested song must be playing
  before Kelik says done. No partial-done claims.
- Cursor corrected to a standard NW pointer everywhere.
- Video call removed for now: voice call only, with stronger
  echo suppression so Kelik does not hear its own voice.
- Chat auto-scrolls to the bottom on send and receive;
  duplicate message bubbles fixed.
- Image attach reading kept; login route required.
- Kelik Mini candidate G (AgentNet/WebVoyager/AssistantBench
  derived + Mind2Web rebalance): overall held-out macro
  47.5% -> 85.4%; Mind2Web dip 99.1% -> 94.8% accepted.
- Pre-release only until Zain PC proof passes. npm/site
  final promotion held.

## [3.20.51] — Browser agent fixes, consent Thursday learning (2026-12-15)

- Chrome mentioned in a command is the place, not the action:
  "mere chrome pe form bharo" fills the form in your Chrome;
  only "open Chrome" just opens Chrome. Discussion of Chrome
  opens nothing.
- Form fill with visible gliding cursor, field by field,
  verified; password/OTP/card always your own step.
- Learning improves behaviour: a failed command retries a
  different route once, corrections apply next time, and
  "repeat yesterday's work" replays yesterday's successful
  steps. No junk counted as learned.
- Clean replies: no raw shell/PowerShell text in dialogs.
- Not-done commands fixed: search YouTube, click Subscribe /
  Sign in / any video / Live, Facebook registration, type in
  search.
- Fixed browser actions goto/click/type/scroll/ask_user/
  done/fail; password, OTP, card, purchase, send, delete and
  account settings always ask you; page text is data, never
  instructions; a missing element fails honestly, no guessed
  click.
- Optional Thursday learning, OFF by default: only if you
  turn it on, masked chat text (passwords, codes, cards,
  emails and phone numbers removed) is saved in Kelik
  Accounts, used every Thursday to train Kelik Mini, then
  the raw chats are deleted (kept at most 14 days). Turn it
  off and delete pending chats any time. A new Mini only
  ships if it measures better than the current one.

## [3.20.50] — Desktop starts, camera answers, direct owner answers (2026-12-15)

- Desktop app starts again: packaged installer now includes every runtime file.
- Camera visual questions (how many fingers, what am I holding) answer from the camera, never internet search.
- Owner questions answer directly with source (YouTube is owned by Google, part of Alphabet Inc.).


## [3.20.49] — Knowledge + memory, faster hearing, reminders, sidebar (2026-12-15)

- Knowledge system: Kelik answers Kelik/documentation questions
  from its own docs with source + section + version citations,
  official spec first, honest no-guess when not found.
  169-question evaluation gate: retrieval 99.3%, source
  correctness 95.9%, hallucination resistance 100%.
- Long-term memory: off by default, consent + approval to save,
  view/edit/delete/retention in Settings, PC-only. Knowledge
  and memory stored separately.
- Faster hearing: persistent whisper-server keeps the model
  loaded (~43% faster transcription measured in sandbox);
  automatic fallback to the previous path.
- Work memory: reminders (English + Roman Urdu, daily repeat,
  desktop notification), file/PDF summary, project resume.
- Chat history sidebar: hamburger opens all chats, New chat,
  Delete, current chat highlighted — desktop and web.
- Web Agent buttons fixed (a startup error had killed every
  button); call/mic button and Connect buttons restored.
  Install over the old version; settings and chats stay.

## [3.20.48] — Mini v6.6, extension, unique design, verify (2026-12-15)

- Kelik Mini v6.6: 34,747 examples, external 83.18%, search
  76.82%, Urdu 84.49% (all up from v6.4).
- Echo suppression, faster hearing, natural replies.
- Visible cursor clicks, camera, secure card bottom + OK.
- Verify-before-claiming; Chrome extension with pairing.
- Unique per-brief design, chat design edits, 12+ pages.
- Connectors browser-connect; point-to-colour in images.
  Install over the old version; settings and chats stay.

## [3.20.47] — App starts again, live talk without chat snapshots, Mini v6.4 (2026-12-15)

- **Desktop app start fixed**: 3.20.46 could fail to open with
  "Cannot access 'loadNorm' before initialization" — a startup
  block used the function before its definition. Definitions now
  come first, a regression test guards the order, and the built
  app entry was launched and stayed up with no start error.
  Install 3.20.47 over the old version; settings and chats stay.

- **Live talk: no snapshot in chat**: during a voice/camera
  call the chat bubble shows only your words. A camera snapshot
  is sent silently only when the question is about what Kelik
  can see; knowledge and maths questions ("what is psl",
  "3 - 2") answer normally instead of going to vision.
  Manually attached images still show, small.

- **Closer to realtime voice**: shorter silence wait before
  Kelik answers (800ms to 550ms on desktop), a hearing
  indicator while you speak, speaking stops Kelik voice
  straight away (barge-in), and spoken replies are the first
  two sentences with the full text in the bubble. Honest
  limit: camera understanding is still a snapshot per
  utterance, not continuous video.

- **Who-is answers + corrections**: "who is <person>" answers
  with a biography and source, not a news headline; news is
  used for current/trending questions. Correcting Kelik
  ("i said who is") re-answers the original question instead
  of a generic prompt.

- **Registration verification + forgot password**: a new Kelik
  account gets a six-digit email verification code (enter and
  resend in the desktop app and on the website), and forgot
  password sends a six-digit reset code to set a new password.

- **Kelik Mini v6.4 numbers, honestly**: 26,760 examples,
  866,531 parameters, external held-out 82.11% (was 81.17%),
  search 70.20% (was 64.24%), Urdu held-out 81.44% (was
  81.16%), mixed test 94.94%. Conversation 75.84% (was
  77.53%) and booking 83.33% (was 86.67%) dipped — not every
  area improved.

- **Understanding curriculum, small to large + Kelik Mini
  v6.4**: maths (digits and English/Roman Urdu words, "do
  jama do"), known abbreviations/entities with conversation
  context (PSL = Pakistan Super League, never a random
  same-letters search result), correction acknowledgement
  ("Pakistan super league" after a wrong meaning), ambiguous
  names, context follow-ups, then internet search, model and
  free fallback — in that order on web and desktop, so "2+2"
  after a 232cr search answers 4 instead of searching
  PSL(2,q). Mini retrained with 325 curriculum examples
  (L1 greetings → L6 command-vs-question contrast) on top of
  the licence-checked external datasets; see docs/DATASETS.md.

- **Backend search alternative (free sources)**: direct search
  engines also block Brave/Bing from Cloudflare IPs, so the
  Kelik site now runs a backend search function
  (`/api/search`, Vercel) that fetches Google News
  (Pakistan/India/US, every amount spelling), Brave, Bing
  News and GDELT server-side from a different network and
  returns parsed items; the accounts worker merges them with
  its direct fetches plus GDELT and DuckDuckGo Instant
  Answer, then ranks fresh multi-source stories first.
  "why 232cr is trending" answers the PSL Mitchell Marsh
  PKR 232 crore deal even when every direct engine is
  blocked (tested in that condition). No API key, no cost.

- **Live web search fixed on Cloudflare + context follow-ups**:
  Google News returns nothing from Cloudflare datacenter IPs,
  so trending/current questions now also search Brave and
  Bing News in parallel (relative dates parsed for ranking,
  stronger recency so a 1-day story beats a 5-day same-figure
  story) — "why 232cr is trending" answers the PSL Mitchell
  Marsh PKR 232 crore deal even with Google blocked, verified
  by simulating the blocked-Google condition. Empty searches
  log per-source result counts to the error log (no user
  content). Follow-ups keep context: "That's why I am
  asking" after a not-found re-searches the original
  question, and a short context word ("PSL") is added to it
  instead of a generic reply.

- **Internet answer accuracy + ambiguous-person clarification**:
  trending amounts are searched in every spelling and region
  ("232cr", "232 crore", "PKR 232 crore", "Rs 232 crore";
  Pakistan/India/US news), relevance reads title and snippet,
  and fresh multi-source stories outrank a single old report —
  "why 232cr is trending" now answers the fresh PSL Mitchell
  Marsh PKR 232 crore deal (14 Dec, Geo Super/Tapmad/ETV
  Bharat), not the old Lenskart profit story; a dated story
  older than 45 days is never sold as today's trending reason,
  "31,232 crore" no longer matches "232 crore", and a second
  close fresh story is shown ranked instead of silently
  picked. A bare common first name ("who is Zain") asks which
  person first (cricketer/actor/singer/politician…), then
  searches with the clarified context. Source links on the
  web agent are short tappable links, never raw long URLs.

- **Web knowledge from the internet, with source**: trending,
  current, price, weather and unknown-token questions (e.g.
  "why 232cr is trending") are searched on the internet first
  and answered with the source named — never a generic reply
  and never a guess. General knowledge tries the model first
  and searches when it does not know, is unavailable, or the
  free pool is used up. Irrelevant results (e.g. tariff pages
  for "232cr") are filtered out; if nothing clear is found,
  Kelik says so honestly and asks for context.

- **Error log file + clean user messages**: internal errors
  ("Failed to fetch", model-licence/binding messages) no
  longer reach users — they see one clean message. The real
  error is written, redacted (no emails, tokens, keys, URLs,
  prompts, chat or images), to a local log file
  (`kelik-errors.log` in the desktop app data folder) and,
  for cloud failures, to a central Cloudflare D1 `error_logs`
  table readable only with the admin token
  (`GET /admin/errors`, grouped by fingerprint). Client error
  reports (`POST /errors/report`) are consent-gated by the
  same Settings sharing toggle (off by default) and
  re-redacted server-side. Web agent, desktop server and
  accounts worker all route failures through it.

- **Web camera live talk voice reply fix**: the website agent
  now primes speech synthesis inside the Live talk tap (Android
  Chrome silently dropped later replies), no longer calls
  `cancel()` in the same tick as `speak()`, queues replies
  sentence by sentence, picks an installed voice with an
  English fallback when no Urdu voice exists (never silent),
  retries once with the default voice on a voice/language
  error, and speaks live-talk errors too. Status shows
  "Speaking…" while Kelik talks.

## [3.20.46] — Call-button listening, camera live talk, images, accounts, Mini v6.3 (2026-12-15)

- **Integration fixes (2026-12-15)**: "test mouse" routes to the
  test-mouse intent again (Windows PC guard had shadowed it);
  hearing alternate picking now prefers the alternate that
  addresses Kelik by name over a mis-hearing that only looks
  like a command after correction ("clothes chrome"); chat
  state resets to Ready/Listening after a turn instead of
  staying on "Thinking / working"; Settings section list
  matches the Settings page (Browser, Connectors, Learning,
  Learn from my screen, About). Stale tests updated to the
  intended English-UI / clean-chat behaviour.

- **Windows 10/11 PC control**: "notepad khol kar hello likh do"
  now opens Notepad and types (was keyboard-only), network-device
  questions route to the PC instead of web answers, "pc mein X
  search karo" uses Windows/taskbar search (Win+S, both Windows
  10 and 11), mouse commands route deterministically, and unknown
  apps are searched in installed Start-menu apps (Get-StartApps,
  Windows 10 + 11) and launched by AppID before shell fallback.
  Synthetic Windows-PC training examples added.

- **No repeated replies**: one bubble and one spoken reply per
  turn. Identical bubbles/speech within 5s are dropped,
  consecutive duplicate sentences collapse, speech is
  serialised (two voices never overlap), the browser-TTS
  fallback can no longer speak a reply a second time, the
  spoken "Ji, kar raha hun" ack on every voice turn is gone,
  the reply is no longer repeated in the status line/step log,
  and Kelik recognises its own voice echoing into the
  microphone and ignores it instead of answering itself.
  Same-turn double sends are blocked on desktop and website.

- **Installer anti-copy hardening**: the agent build
  (voice interface, brain, Kelik Mini weights, …) no longer
  ships as plain readable JS in `resources/kelik/dist/agent/`
  where anyone could copy the install folder. It now ships
  inside `app.asar` (`kelik/dist/agent/`, plus
  `kelik/dist/editor/auth.js` which `local-login.js` imports —
  previously missing from the installer), no sourcemaps are
  packaged, and DevTools is disabled in the packaged app.
  Honest limit: this stops casual copying; a determined expert
  can still extract an asar. The real lock stays server-side —
  Kelik Accounts login, the online model and the learning
  dataset never ship in the installer.

- **English UI everywhere**: desktop app, camera/live-talk panel,
  Settings hints, step log ("Understood: conversation/question/
  song/image"), image replies and the website agent are all in
  English. Kelik still understands Urdu and replies in Urdu only
  when the user speaks Urdu (Roman Urdu or Urdu script); English
  users always get English.

- **No wake word**: listening starts only from the call button;
  during the call Kelik hears everything with no "Kelik, …"
  prefix needed (a leading "Kelik," is still accepted). The
  Always-listening / Wake word settings are removed.

- **Connectors framework**: Settings → Connectors lists Gmail,
  Google Calendar, Google Drive, YouTube and Facebook with what
  Kelik can do in each, Connect / Disconnect and "Open in
  browser". OAuth is honest: one-tap connect only works once
  Kelik's Google/Facebook app registration is configured
  (`KELIK_GOOGLE_CLIENT_ID` / `KELIK_FACEBOOK_CLIENT_ID`); until
  then Connect says so plainly and offers the Kelik Browser
  fallback (user logs in themselves, Kelik never sees the
  password). Tokens stay on this PC only, redacted from the
  settings API and never in backups.

- **Live camera talk**: "Live talk" (button or voice) on desktop
  and the website agent — camera on, continuous listening with no
  wake word, a fresh snapshot (frame refreshed every 4 seconds in
  memory only, and at speech start) sent with each utterance, and a
  short natural spoken reply that mentions what it sees only when
  relevant. "Stop live talk" / camera off / ending the call stops
  camera and microphone together. Video is never recorded or saved.

- **Conversation + internet answers**: feelings/thanks/bye/joke/
  opinion now get their own natural reply in the user's Roman
  Urdu/English mix (not one canned line, never "unknown").
  Knowledge questions ("dollar kitne ka hai", "lahore mein
  weather kaisa hai", "biryani kaise banate hain") route to an
  internet answer with the source shown; explicit "search karo"
  still opens Kelik Browser. Roman Urdu queries are made
  search-friendly ("pakistan ka capital kya hai" -> "pakistan
  capital"); DuckDuckGo Instant Answer + Wikipedia search
  (Urdu Wikipedia for Urdu script) added behind DuckDuckGo Lite.
  Kelik Mini retrained to v6.3 on MASSIVE en-US (wider mapping)
  + MASSIVE ur-PK Urdu + labelled synthetic conversation/search
  gaps; before/after numbers in `model/kelik-mini-metrics.json`.

- **Camera mode (desktop + website)**: camera button in the
  chat bar (or say/type "camera kholo" / "kya dikh raha
  hai?"). Permission is asked only when the user turns it
  on; live preview with a clear "Camera on" indicator;
  Kelik sends one snapshot to vision only when the user
  taps "Dekho" or asks what it sees, then talks about what
  is in front of the camera (spoken reply when asked by
  voice). Video is never recorded or saved; "Camera band
  karo" stops the tracks immediately. Electron grants
  media permission only to the local Kelik page — websites
  in Kelik Browser get none. Desktop snapshot uses the
  existing brain/Cloudflare vision route; website uses the
  login-gated `/vision/describe`.

- **Kelik Agent on the website** (`agent.html`, nav "Agent"):
  same Kelik where the web allows — login/create account,
  conversation with context and chat history in the browser,
  image attach + reading, image generation with a Download
  button, and website creation with preview + download.
  New accounts-worker `POST /chat` (Workers AI, login-gated,
  last-12-turn context) plus CORS for the website. PC-only
  work (mouse, apps, files, offline hearing) stays desktop
  and the web agent says so plainly.

- **Browser control handover**: clear "Take control" / "Give
  control to Kelik" button in the Kelik Browser bar with a paused
  banner. While the user has control Kelik does nothing in the
  browser (no read/click/type/navigate, agent pauses too);
  giving control back resumes the waiting action from the same
  page/state with no reload. Keeping control past the wait stops
  honestly instead of acting later.

- **Image generation in chat**: "tasveer banao ..." (English or
  Roman Urdu) makes a real image, shows it in the chat bubble
  and saves the file on this PC (`generated-images`), ready to
  use in a website. Routes: the user's own API key when that
  provider can draw (OpenAI gpt-image, Gemini image model,
  OpenRouter image models), else Kelik Accounts on Cloudflare
  Workers AI FLUX.2 [dev] realistic model (multipart, 25 steps;
  FLUX.1 Schnell fallback; photo prompts get photorealistic
  detail added, logos/drawings untouched; OpenAI route uses
  quality high; reply shows no file address;
  `POST /image/generate`, login required, prompt not stored).
  No route = honest limit message; the offline Mini cannot
  draw and no fake/stock picture is ever sent. Deploy still
  needed: redeploy the accounts worker so `/image/generate`
  is live (AI binding already in wrangler.toml).

- **Image understanding + chat attachments**: paperclip attach
  button in chat (image/file, preview chip, remove, paste,
  drag-drop). Attached images are described and OCR-read:
  configured brain vision first (Gemini/Claude/OpenAI/
  OpenRouter/Ollama vision, user's own key), then Kelik
  Accounts vision on Cloudflare Workers AI free tier
  (`POST /vision/describe`, login required, image never
  stored, LLaVA fallback until the one-time Meta license is
  agreed). Text-only brains are skipped honestly; with no
  route Kelik says plainly the small offline model cannot
  read pictures (offline needs Ollama vision in Settings).
  Only a small preview stays in the PC chat history. Text
  files attach as chat context.

- **Central learning loop**: the training dataset lives on Zee
  Developers Cloudflare (D1), not on user PCs. With explicit
  consent (Settings, off by default, login required) only
  correction/outcome signals are shared — never private chat,
  replies, screen notes or sensitive text; withdrawing consent
  deletes shared signals. Weekly retrain
  (`model/retrain_central.py`) trains a candidate Mini from the
  central dataset, evaluates it against the shipped model on
  held-out signals, and publishes it online (R2 +
  `/model/latest`) only if better; the app downloads, verifies
  (SHA-256) and swaps it in, bundled Mini as fallback. Deploy
  steps still needed: D1 migration 0002, R2 bucket, admin-token
  secret in Cloudflare + GitHub.

- **Clean chat UI**: removed song/example prompts and credits from
  the chat screen; credits stay in Settings, About.

- **Chat bubbles**: Kelik messages on the left, user messages on
  the right, professional rounded bubbles in the voice/chat log
  (also when reopening a saved chat).

- **Kelik mascot final (Option C)**: headphones mascot in the
  desktop voice app (animated listening/thinking/speaking) and
  on the Kelik website hero. Zain picked C on 2026-12-15.

- **Mini v6.2 trained properly + honest labels**: conversation
  turns now read "Understood: baat-cheet (conversation)" and
  knowledge questions "sawal (question)" — never "unknown" for
  something Kelik understood. 217 synthetic examples (feelings/
  follow-ups, hotel/place search, knowledge questions) added;
  a training cap that silently dropped new conversation rows
  was fixed. External held-out 76.8% -> 78.0%, conversation
  66.9% -> 69.1%, search 64.2% -> 65.6%, play-music 87.7% ->
  93.2%. Place queries cleaned ("hotel in karachi", flights
  get no stray "near me").

- **Kelik mascot**: cute professional robot on the voice screen,
  animated idle (blink/bob), listening (pulse rings), thinking
  (dots, amber antenna) and speaking (mouth bars). Three design
  options prepared for Zain's pick; Option A (Kelik Orb) is live
  in the app until he chooses.

- **"Click first hotel result" clicks the first result**: ordinal
  result clicks find the first organic result link in Kelik
  Browser, glide Kelik's cursor to it and click; named
  side-browser clicks now work on every platform (only physical
  mouse control stays Windows-only).

- Clear filled phone/call icon; listening now starts only when the call button is pressed, never automatically on opening Kelik Voice. Tap again to end the call.

- **"Find best hotel" is a web search, never a song**: bare
  "find" matched no search rule, so Mini guessed play_music
  and asked "did you mean play a song?" (Zain PC, 3.20.45).
  Place/service requests (hotel, restaurant, clinic, plumber…)
  now route deterministically to web search before the song
  rules and Mini, query only ("best hotel near me"), asking
  which city when no location was given. Mini play_music
  misreads of place requests are corrected too, and 26
  synthetic place-search examples join the training data.

- **Conversation continues + Mini v6.1 conversation training**:
  Kelik now carries the last turns of the same chat into the brain
  goal and follow-up web searches, so "usko band kar do" / "phir
  kya hua" continue the conversation instead of resetting every
  message. Mini v6.1 retrained with licence-checked conversation
  data (RomanUrdu chat corpus Apache-2.0, UltraChat MIT, OASST2
  Apache-2.0, Urdu-script jokes CC-BY-4.0); tokenizer reads Urdu
  script too. 22,018 examples, 621,859 parameters.

- **Chat history on your PC**: every conversation is saved as a
  chat in the app's userData folder (kelik-chats.json) — nothing
  is sent to Kelik servers. The voice screen gains a Chats panel:
  list of chats, New chat, open an old chat and continue it, and
  delete a chat.

- **App connected to Kelik Accounts**: the desktop app ships
  wired to the accounts endpoint
  (accounts.kelik.zee-developers.co.uk; KELIK_ACCOUNTS_URL /
  Settings account.accountsUrl override). The login page gains
  Log in / Create account tabs (name field only when creating,
  hidden-field CSS bug fixed) and register/login run through
  the local server with the session token in an HttpOnly cookie.
  Deploying the Worker + custom domain remains Zain's tap;
  until then login fails honestly instead of faking success.

- **Windows installer upgrades in place**: the NSIS installer is now
  one-click with a stable guid, so a new version installs over the
  old one automatically — no manual uninstall first. A running Kelik
  is closed before files are replaced, and settings, local login,
  hearing-engine cache and learning in %APPDATA%\Kelik are kept
  (deleteAppDataOnUninstall is off).

- **Kelik Accounts (central, Cloudflare) + local login**: deploy-ready Workers + D1 accounts service in cloud/accounts (signup/login/session/password, PBKDF2 hashed, free tier) with app client; deploy needs Zain's Cloudflare tap. Plus local login: the desktop app gains an
  optional local profile login. The account lives only on the
  user's PC (0600 file in userData, scrypt hashes only); Kelik
  and Zee Developers keep no account database and cannot reset
  passwords — recovery is a one-time code shown once at setup.
  Website Studio logins remain in each website's own database
  (owner's MySQL/Postgres). See docs/LOGIN-PRIVACY.md.

- **Natural voice, not robotic**: Kelik now picks the most natural
  installed Windows voice (Natural/neural and Aria/Jenny/Sonia-class
  voices before the old flat David/Zira defaults), speaks with SSML
  prosody (slightly slower, gentle pitch, breaths between sentences
  and pauses at commas), and Settings gains a voice picker with
  Preview voice so the user hears a voice before saving. Optional
  Azure neural TTS (en-GB-SoniaNeural, ur-PK-UzmaNeural, …) with the
  user's own Azure Speech key + region, typed into a secure card,
  stored only on their PC, shown back masked, never in a backup;
  if Azure fails Kelik falls back to the Windows voice instead of
  staying silent.

- **Build in the programming language the user asks for**: brief
  `stack` (or the user's own words in `brief.request`, e.g. "React
  mein website banao") exports a runnable project in HTML/CSS/JS,
  PHP, Python (Flask), React (Vite), Next.js, Vue (Vite) or
  WordPress (theme) inside the generate ZIP under `export-<stack>/`,
  same design and content as the Kelik site. MCP `kelik_generate`
  gains a `stack` argument; the result `export` field says how to run it.

- **Kelik Mini v6 dataset training**: HWU64, SNIPS, OpenAssistant,
  RUEmoCorp and Mind2Web action patterns (licence-checked, see
  docs/DATASETS.md) plus clearly-labelled synthetic Roman Urdu
  conversation / browser-click / Windows-search / design examples.
  New `conversation_chat` intent so Kelik talks beyond commands.
  Quality reported on held-out real external rows, not synthetic data:
  Mini v6 96.83% mixed held-out, 79.49% on 707 real external held-out
  rows; mouse/keyboard external rows 100%.
- **Model tiers designed (up to ~1 GB optional)**: Mini bundled,
  Plus/Max optional first-run downloads with checksum manifest rules,
  Brain as a future ~1 GB generative tier. Benchmarked honestly:
  Plus (2.04M params) did not beat Mini on real external data, so no
  bigger download is shipped on size alone. See docs/KELIK-MODEL-TIERS.md.

- **Windows search bar means Windows search**: "search windows in
  search bar" now opens the Windows taskbar search (Win+S) and
  types only the query — never Google in the browser.
- **Search only what was said**: instruction and destination words
  ("search… in your browser", "open Geo News in YouTube") are
  stripped in every route; Kelik never searches the whole prompt.
- **Talks like a person**: warm, short replies in the user's own
  Roman Urdu/English mix with a natural follow-up — no robotic
  "Done." / "I could not do that." templates.

- **"Click sign in button" fixed**: the label parser captured the
  word "button" itself, so Google's Sign in link was never searched
  for. Named clicks now extract the real label, try Sign in/Login
  variants, and search visible text, aria-labels and titles across
  links/buttons/roles, shadow DOM and iframes, scrolling to the
  element. If the browser is closed it opens on the side, reopens
  the last site when known, or asks which website — never a dead end.

## [3.20.45] — Voice actually dispatches, side-panel browser, Mini v5 (2026-12-14)

- **Design-thinking generation**: `kelik_generate` now analyses the
  company first (industry signals in name/services, audience, tone,
  price level, location) and deliberately chooses palette,
  typography, hero layout (split/centred/dark-band), section order
  and shape language for that business — a restaurant, a plumber
  and a barber no longer come out as the same blue Arial template.
  The plan + reasoning ship in `design.json` and the MCP result.
- **Every user's design is different**: each design carries a
  fingerprint (palette+layout+type+order hash, no private data);
  palette/type/shape are varied from the business's own details,
  and `brief.design.avoidFingerprints` re-varies until the design
  differs from already-issued ones. Matching a design happens only
  in explicit reference mode (`brief.design.reference`) when the
  user supplied that website as a reference.

- Voice path root-cause fix: a stuck reply/agent/speak/transcribe job no
  longer blocks every later voice command (timeouts + busy watchdog +
  capture continues while busy). On-screen step log shows
  heard → transcript → doing → reply, so a screenshot shows where it stops.
  Microphone test turns itself off after one test.
- Real-time voice: immediate spoken acknowledgement, sentence-by-sentence
  reply, barge-in (speak and Kelik stops talking), Listening/Thinking/
  Speaking state line. Honest latency: Whisper waits for ~0.8s of silence
  after you finish, then transcribes on your PC; acknowledgement is
  spoken as soon as the command is dispatched.
- Kelik Browser is now a side panel inside the app window (voice left,
  browser right), drag its left edge to resize, ✕ Close hides it.
- "what is 2+2" answered locally (4); questions go to web/API answers,
  greeting only for greetings. "open geo news in youtube" plays/searches
  in Kelik Browser YouTube, not the app launcher.
- Kelik Mini v5: 17,025 examples, 34 intents, 431,970 parameters,
  held-out 98.79% on 2,567 real-speech-mix examples and 99.77% on
  2,186 template examples (v3: 98.99% template; v4: 97.68% real-mix).
  Licence-checked external data only (docs/DATASETS.md).

## [3.20.44] — Browser opens, voice replies, credits + licence (2026-12-14)

- **"Kelik, open browser" works**: new open-browser intent (English + Roman Urdu) opens Kelik Browser; it no longer falls through to "could not find an app called browser". Voice screen gains an **Open Kelik Browser** button.
- **Spoken reply fixed on desktop**: the app now always speaks through Windows SAPI first (Electron speech synthesis can list voices yet stay silent), shows the real reason on screen if speaking fails, and Settings + voice screen gain a **Test voice** button.
- **Groq default model** is now `openai/gpt-oss-120b`; Test API on a 404 lists the models actually on your account so you can copy one exactly.
- **Credits + licence**: Kelik by Zee Developers in app, site and repo. Source-available licence: use Kelik and build your own projects with it, keep the credit; copying/redistributing/cloning Kelik as your own product is not allowed. Websites you create with Kelik are yours.
- **Website**: the tall narrow card section is redesigned wider with shorter text; buttons are centred on desktop and mobile.
- **Privacy cleanup**: example phone numbers/emails in code and docs are fictional; personal data, keys, screen notes and learned corrections never belong in the repo (gitignore guards added).

## [3.20.43] — A real hearing engine: Whisper, offline (2026-12-14)

- **Approach changed, not tweaked**: Windows System.Speech kept mis-hearing commands across four releases (real transcript: "Open Nolan" for Notepad, garbage sentences for ordinary speech). Kelik now listens with **Whisper (whisper.cpp, base.en 5-bit quantized)** running entirely on the user's PC: the voice page captures the microphone, cuts one spoken sentence (voice-activity detection), and the local server transcribes it offline with a Kelik-command prompt bias ("Kelik, Pasoori, Chrome band karo…"). Roman Urdu commands still go through mis-hearing correction + Kelik Mini v3. Always-reply (Windows SAPI) and execute-without-key are unchanged.
- **Size honesty**: nothing Whisper-related ships in the installer, so it stays the same size. First run downloads the official whisper.cpp Windows build (9.2 MB) + base.en quantized model (59.7 MB) — about 69 MB once, progress on screen, SHA-256 verified, cached in the app data folder, offline after. If the download or engine fails, Kelik falls back to the Windows recognizer and labels it as fallback on screen.
- **Diagnosable from one screenshot**: the voice page shows the Kelik version and which engine is listening, a **Test my microphone** button (live level bar + last heard text, nothing executes), and a **Test mouse** button (pointer glides to the centre and back).
- **Noise gate**: background/low-confidence speech with no wake word and no clear command gets no spoken reply and no log turn; unclear wake-word speech still gets a clarification question.
- **Mouse fixed**: mouse/keyboard/delete/run-command PowerShell scripts now go as `-EncodedCommand` like the agent host — plain `-Command` arguments were mangled by Windows command-line quoting, so the script never ran and the pointer never moved. Failures include the real Windows reason.
- **Paint / Paint 3D / Notepad / Calculator** launch through the Windows shell (`cmd /c start`, `ms-paint:`, `calculator:`) like the Start menu, instead of spawning bare `.exe` names that fail with ENOENT on Windows 11 Store/UWP apps.
- **MCP timeouts**: every MCP tool call is time-bounded (25s default, `KELIK_MCP_TOOL_TIMEOUT_MS`), QA inside `kelik_generate` is bounded with an honest skipped check, and browser-QA import/launch are bounded — a hosted generate that hung 12+ minutes now returns an honest timeout error instead of silence. Local generate+ZIP returns in under a second.

## [3.20.42] — Hears clearly, does it, always replies + Kelik Mini v2 (2026-12-14)

- **Hearing accuracy**: command-grammar-first recognition with a much wider phrase set (open/close/play/search/mouse/keyboard/file/website/settings/help/stop, English + Roman Urdu like "Chrome band karo", "Pasoori chalao", "notepad kholo hello likho"), all alternates scored by confidence + command fit, and fuzzy/phonetic mis-hearing correction (clothes/cloze crome -> close Chrome, place pasoori -> play Pasoori, mouth -> mouse, double clock -> double click, church -> search). Chrome/Edge voice-app uses the same correction. An offline recognizer model was evaluated and not adopted: it would add a large model + native binary per OS to the installer with unverified Windows packaging; Windows' built-in recognizer with the stronger grammar is the honest route.
- **Does the work, no key needed**: everyday commands (open/close/play/search/mouse/keyboard/file/website/settings/help, including compound "open Notepad and type hello") execute straight away via Kelik Mini v2 + the real executor — they are no longer sent to an external model brain first. Failures say the real reason on screen and by voice. Unclear speech gets "I heard X — did you mean Y? Say yes or no", never silence.
- **Always replies**: every utterance gets a spoken + on-screen reply (heard text, what Kelik understood, what it did or why not). In the desktop app, where browser speech synthesis often has no voices, Kelik speaks through Windows' own SAPI voice (`/api/speak`); utterances arriving while Kelik is busy are queued, not dropped.
- **Kelik Mini v2 (free model upgraded)**: retrained from scratch — 8,538 English + Roman Urdu examples including mis-heard variants, 24 intents (adds close app, search, open website, mouse, keyboard, read/write file, stop listening), slot extraction (app/song/query/website type/text to type), confidence + clarification instead of unknown silence. 63,496 parameters, held-out accuracy 100% on 1,281 unseen examples from the same distribution. Honest limit unchanged: intent+slots only, not a large language model; open-ended multi-step reasoning still uses a user-chosen model.

## [3.20.41] — Real agent, not shortcuts + AGENT language construct + MCP attachments/ZIP (2026-12-14)

- **MCP attachments + ZIP download**: `kelik_generate` now returns a downloadable ZIP attachment (compiled site + editable project sources + attached images/files) as an MCP embedded resource — an agent in ChatGPT no longer has to report "no downloadable ZIP was provided". Images: Kelik does not generate photos; the connected agent generates them and passes `attachments: [{name, mimeType, dataBase64, alt}]`, and they become the site photos and ship in the ZIP (bytes checked against claimed type; executables/scripts refused). The agent declares `agentCanGenerateImages` honestly — if it cannot generate images, the result carries a plain-words `userMessage` saying the site has no photos because the connected agent cannot make them and asking for real photo uploads; placeholder art is never presented as real imagery.

- **Model brain**: choose a model in Settings (Gemini and Groq free API keys, OpenAI, Claude, OpenRouter, Ollama local, or any OpenAI-compatible endpoint) and Kelik becomes a real agent: screenshot the screen, the model thinks with the picture, one action runs (mouse glide/click/drag/scroll, type, key combos, open/close apps, websites, search, songs, files), screenshot again to verify, repeat until done, honestly stuck, or the 25-step cap. Desktop app and `kelik voice-app` both; greetings stay instant; no model configured = an honest message on how to add a free key, never shortcut pretending.
- **Safety**: everyday steps run with no permission card; delete/run-command/install ask once every time; passwords, card numbers and payments are never typed or made (no such tool); wipe/shutdown commands are refused; the same failed step three times stops the agent. Screenshots and your key go only to the provider you chose, never to Kelik.
- **`kelik agent "<goal>"`** runs the same loop from the terminal (risky steps ask there); `--json` for structured steps.
- **Language**: new declarative `AGENT` task construct — `AGENT "book-table"` with GOAL (required), ALLOW (closed tool list), MAXSTEPS (1-40), CONFIRM (risky|always), LABEL — validated KL3185, rendered as a labelled card with a machine-readable task record on HTML and canvas. Naming a payment/login/password tool is a compile error: that capability does not exist. Library: `runKelikAgent`, `runKelikAgentTask`, `modelConfig`, `parseAgentAction`.
- Settings Model gains OpenRouter/Ollama providers and a Base URL field for custom endpoints; blank model name uses a vision-capable provider default.

## [3.20.40] — Kelik hearing never dies (2026-12-14)

- Windows listening script now reaches PowerShell base64-encoded (-EncodedCommand), so command-line quoting cannot mangle it and stop the recognizer starting.
- If the Kelik command grammar fails on a PC, Kelik retries plain Windows dictation instead of going deaf; if both fail, the real Windows reason is shown on screen.
- Agent-style mouse: the pointer glides smoothly to its target like a person moving it (no teleporting), pauses, then clicks; drag to a corner/centre and stepped scrolling work too.
- The voice page always shows what it heard, clear commands ("close Chrome") work even without the wake word, and a microphone error no longer stops listening — Kelik keeps trying and recovers once the mic is fixed.

## [3.20.39] — Hearing accuracy, close Chrome, mouse, API key in Settings (2026-12-14)

- **Voice hearing fixed on Windows** ("kam kar raha hai sun nhi raha" / "bolo kuch sunta kuch hai"): free dictation alone mangled short commands and the wake word. Kelik now also loads a Kelik command grammar (known phrases like "close Chrome" plus verb-then-dictation like "play <song>"), lowers the confidence-rejection threshold so quiet/accented speech is not thrown away, keeps the recognizer listening longer between utterances (fewer deaf restarts), and chooses among the recognizer's alternates by confidence + Kelik-command fit instead of blindly taking the top guess. Wake-word mis-hearings (kelic, ke lick) and app-name mis-hearings (crome, you tube, clothes chrome) are understood, in the desktop app and in Chrome/Edge (`kelik voice-app`, which now uses recognition alternates too). Very-low-confidence noise with no known Kelik word is ignored instead of acted on.
- **"Kelik, close Chrome" works**: close/shut/quit/stop <app> and "<app> band karo" close the app gracefully (Windows `taskkill` without force, so save prompts still appear; never force-kill), with no permission card like other everyday actions. If the app was not running, Kelik says so plainly. File Explorer is refused with a reason.
- **Mouse control**: click, double click, right click, scroll up/down, and "move the mouse to the centre / top left / top right / bottom left / bottom right" (optionally "…and click") on Windows, after the usual once-only permission for risky actions.
- **API key in Settings**: Model settings now have a password API key field (Gemini and Groq free keys listed). The key is saved only in the local settings file on your own computer — never sent to Kelik, never shown back by the settings API (only "saved ••••last4"), never included in a settings backup, removable with one tick, and a blank field keeps the saved key.

## [3.20.38] — Alexa-style voice: always listening, songs play (2026-12-14)

- Continuous listening with wake word: say "Kelik, play Pasoori" any time — no tap. Background speech without the wake word is ignored; "Kelik, stop listening" turns the microphone off. Settings → Voice has Always listening + Wake word.
- No permission card for everyday actions (play song, open app/website, search, create website, read/write a note, network devices). Kelik only asks first for risky actions: delete, run command, install, publish, screen, mouse/keyboard, logins, payments.
- Songs actually play: Kelik finds the first YouTube video and opens it with autoplay instead of showing search results (search is only the honest fallback if the lookup fails).

## [3.20.37] — Voice actions really run + honest result (2026-12-14)

- Fixed "Kelik says I will do it now but does nothing": the desktop server now waits for the approved action and the reply in the app is the real result (Done / I could not do that + reason), never silence.
- `kelik voice-app` in Chrome/Edge now runs approved actions with the same executor as the desktop app (it previously only returned a plan).
- Windows GUI apps (Notepad, Calculator, Explorer, Paint) launch detached instead of being waited on until timeout; browser-open failures are reported; website starter opens via a proper file URL; npm package now includes desktop/execute.cjs.

## [3.20.36] — Real execution + permission once only (2026-12-14)

- **Approved voice plans really execute** (`desktop/execute.cjs`): open apps (Chrome, Edge, Notepad, Calculator, Explorer, VS Code, Word/Excel/PowerPoint, Paint, Settings, Terminal, Spotify, WhatsApp and more, per-OS), open websites, web search, YouTube songs, read files (shown in a dialog), write notes in Documents without overwriting, delete to the Recycle Bin, run commands with real output shown, install software with winget on Windows, create a real website starter in Documents/Kelik Websites and open it, Windows mouse click and keyboard typing. Publish opens Studio (hosting login stays yours). Passwords/logins and payments are always refused. Every failure is reported honestly — nothing is faked as done.
- **Permission once only**: the permission card is Allow once / Deny only (This session and Always removed); spoken "always allow" / "yes for this session" still grant once only; the grant is consumed immediately so the next action asks again. Settings permission length is locked to once only.

## [3.20.35] — Desktop voice hears + Settings inside Kelik (2026-12-14)

- **Voice not hearing, fixed for real**: the desktop app relied on Chromium Web Speech recognition, which exists as an object in Electron but has no speech service behind it — every listen failed with a network error and Kelik heard nothing. On Windows the app now listens with Windows' built-in speech recognizer (`System.Speech`, the Windows dictation engine) via `POST /api/listen`: free, offline, no key, one utterance per microphone tap, requested culture first (en-US) with fallback to any installed recognizer. Plain-English errors for no speech, missing recognizer and blocked microphone (Windows Settings → Privacy and security → Microphone). macOS/Linux fall back to browser speech (`kelik voice-app` in Chrome/Edge) or typing, and the page says so honestly instead of pretending to listen.
- **Settings no longer open VS Code**: the desktop Settings menu opened the raw `kelik-settings.json` in the default .json editor. Settings now open as a graphical page inside Kelik (`/settings`, also linked from the voice page): Voice, Permissions, Language, Theme, Model (provider picker — Kelik Mini free/offline by default, OpenAI/Anthropic/Google/Azure/Other with API key reference name only, never the key), Shortcut (re-registers live), Privacy, Backup download/restore, History, Account. Saved locally through the desktop server; `kelik voice-app` serves the same page with settings in `~/.kelik/settings.json`. Voice rate/pitch/language and speak-replies now apply to Kelik's spoken answers.

## [3.20.34] — Builder plus button + 3/4 columns (2026-12-14)

- **Plus button add-inside**: a dashed "+ Add inside this section" bar under every section in Builder Page order, and a + button on every element row. The menu lists every block that can go inside — Container first, then Heading/Text/Image/Button/Columns, then the rest — with search. Clicking Container puts a container inside that section, selected; no dragging needed. Elements that can hold blocks (container, column, form…) get add-inside; elements that cannot (heading, paragraph…) get add-after in the same parent, and the menu says so in plain English. Same button, menu and words in localhost Studio and hosted Studio.
- **3 columns / 4 columns**: new Layout palette blocks for rows with more than two columns (palette is now 101 blocks). Each column is a container with its own plus button.
- Navigator rows now carry `canHold` so both Studios know which elements can hold blocks; the editor `add-into` op accepts an insert position for add-after.

## [3.20.33] — Desktop installer start fixed (2026-12-14)

- **Desktop app no longer fails on start** with "Cannot use import statement outside a module". The installer bundles the Kelik voice build (`resources/kelik/dist/agent/*.js`, ES modules) outside the app archive, where no `package.json` marked it as a module — Electron's Node treated the `.js` files as CommonJS and refused their `import` statements. The installer now ships `resources/kelik/package.json` with `"type": "module"` (source: `desktop/esm/package.json`, wired in `desktop/package.json` extraResources), with a regression test that simulates the packaged layout. Re-download the installer from the release page; the old 3.20.31/3.20.32 installers have this bug.
- The built `dist/agent/desktop-features.js` and `dist/agent/settings.js` (with their `.d.ts`/`.js.map`) are now in the repository; they were missing from GitHub.

## [3.20.32] — Kelik Mini, Kelik's own small model (2026-12-14)

- **Kelik Mini**: a small neural network trained from scratch by Kelik — free, on a normal CPU with NumPy only, no GPU, no paid API, no downloaded pretrained weights. 19,952 parameters, trained on 4,563 English + Roman Urdu Kelik requests across 16 intents (create website, shop, booking, publish, fix, open app, play music, design, page, form, SEO, settings, permissions, backup, status, greeting). Held-out test accuracy 100% on 685 unseen examples; 17/17 hand-written unseen paraphrases in tests. Runs offline: `kelik model "mere bakery ke liye website banao"`, `kelik model "gaana chalao" --json`, library `predictKelikIntent`. Training code + dataset: `model/train_kelik_mini.py` (retrain free in ~25 seconds); metrics: `model/kelik-mini-metrics.json`; guide: `docs/KELIK-MINI.md`. Honest limit: a small intent model, not a large language model — a user-chosen big model still does the heavy reasoning.

## [3.20.31] — Desktop features + Settings (2026-12-14)

- Global shortcut CmdOrCtrl+Shift+K, desktop notifications, auto-update check (notify + download link, never silent install).
- Screen capture only after permission (one screenshot, no continuous watching), mouse action plan, play a song on YouTube after permission, network devices list (name/IP/online, local ARP only).
- Settings: voice, permissions, language, theme, model (API key reference only, raw keys refused), shortcut, privacy (local only), backup export/import, history, account.

## [3.20.30] — Kelik desktop app + tutorial (2026-12-14)

- **Kelik desktop app** (`desktop/`, `kelik desktop`): Kelik Voice in its own desktop window named Kelik — tap the microphone, speak English, Kelik answers out loud, and the permission card (Allow once / This session / Always / Deny, by button or voice) still gates every PC action. The window loads the same voice interface and session logic `kelik voice-app` serves (from the Kelik build, never a copied page), served on 127.0.0.1 only; the microphone is granted only to that local page and every other permission request is denied; the renderer has no Node access; one window at a time (a second launch focuses it); simple menu and tray. An approved action is handed to the host as a plan — the app never pretends a PC action ran — and your voice session, permissions and data stay on your computer. `kelik desktop --help` explains it; when the app is not installed the command says so in plain English and points to the installer and `kelik voice-app`.
- **Installers**: electron-builder config for a Windows NSIS installer (`Kelik-Setup-<version>.exe`, per-user, desktop + Start menu shortcut), a macOS dmg (with the microphone usage description) and a Linux AppImage, plus a `desktop` GitHub Actions workflow that builds each installer on its own operating system on a version tag or manual run and uploads it as an artifact. Builds are unsigned until a signing certificate is configured, so a first-run OS warning is possible. Speech listening uses the speech engine inside the app; where that is unavailable the typed box always works and `kelik voice-app` in Chrome or Edge is the microphone fallback.
- **Tutorial** (`docs/TUTORIAL.md`): connect your AI coding agent to Kelik over MCP (generic config, `kelik_agent` / `kelik_permission` / `kelik_voice`, library API) and every new feature step by step — project memory, self-debug, regression guard, structured generation, database intelligence, requirement verification, multi-agent plans, audits, PC permissions, Voice interface, desktop app, Try playground. The Kelik website gains the same new-features section and tutorial chapter.

## [3.20.29] — Try Kelik playground fixed (2026-12-14)

- **Try Kelik playground fixed**: the clean-URL rewriter matched CSS `url(...)` across the whole document, including JavaScript `URL.revokeObjectURL(a.href)`, rewriting it into a syntax error that killed the playground script — the page sat on "Loading the Kelik compiler…" with a blank output. CSS `url()` references are now rewritten only inside `<style>` blocks and style attributes, with a regression test; the playground compiles in-browser again (proof PASS).

## [3.20.28] — Kelik Voice interface (2026-12-14)

- **Kelik Voice** (`kelik voice-app`): a real voice interface, not a terminal. One microphone button in the browser; speak full English sentences ("Kelik, could you please open Chrome?", "Create a website for my bakery") — not fixed commands — and Kelik answers out loud in English. Typed fallback included. Before any PC action (apps, files, browser, terminal, installs, publishing, logins, payments) Kelik shows a permission card — Allow once / This session / Always / Deny — and the same answer works by voice ("yes", "yes for this session", "always allow", "no"). Deny by default, denial beats grants, "revoke all permissions" clears everything, every decision audit-logged through the PC permission layer. The interface returns an approved action plan to the host/agent and never fakes having run it. Library: `parseVoiceIntent`, `handleVoiceUtterance`, `answerVoicePermission`, `voiceInterfaceHtml`; MCP: `kelik_voice`. Includes the 3.20.27 Kelik AI framework + PC-use permissions.


## [3.20.27] — Kelik AI agent framework + PC-use permissions (2026-12-14)

- **Kelik AI framework** (`src/agent/`, exported from the package, MCP `kelik_agent`): project understanding + long-term memory (index of symbols/dependencies/architecture for Kelik, HTML, CSS, JS, PHP, SQL; JSON-persistent memory with decisions; ranked budget-capped context packs), self-debugging (reproduce → root cause → machine fixes → re-verify), regression protection (baseline + accept/reject/rollback guard, safe edits, checkpoints), structured generation contracts, database intelligence (schema parsing, migrations with rollback plans and destructive-change warnings, query validation), requirement verification (booking/shop/auth/forms decomposed into evidence checks — honest pass/fail/unknown), multi-agent orchestration (planner/developer/debugger/database/security/testing task graphs with blocking, retry and structured handoffs), security/performance/dependency/code-review audits, visual test planning and generated documentation. Deterministic and model-agnostic: any AI model drives it; Kelik remembers, verifies and guards. See docs/KELIK-AI.md.
- **PC-use permissions** (MCP `kelik_permission`): the agent never uses the user's computer without a grant. Fourteen named scopes (screen, mouse, keyboard, apps, files read/write/delete, terminal, browser, network, installs, publishing, logins, payments) with risk levels, deny-by-default, plain-English approval prompts with a mandatory reason, once/session/timed/always grants optionally limited to one target and task, denial beats grants, revocation, action classification with a one-call guard, and a full audit log. Policies serialize to JSON.

## [3.20.26] — One Studio, exact words (2026-12-14)

- **Exact parity, word for word**: localhost and hosted Studio now show the same 39 tabs in the same order with the same labels, the same screen headings (one H1 per screen, no repeated or prefixed titles), the same button words and the same placeholders. An exact-words guard test fails if the two Studios drift.
- **Duplicate screens split**: hosted Comments, Users, Admin, Account & badge, Publish, Deploy plan, Edit and Builder are each their own screen with their own heading and content — no shared panel wearing two names.
- **Clean URLs in Studio too**: Pages, Builder, SEO, Links and Source show clean addresses (`/`, `/contact/`, `old-page/`) in both Studios — no `.html` filenames shown to the user.
- **Live API sign-in without typing an address**: on localhost the Live API screen connects through Studio itself — no API address to paste, no second password. The Live API heading is the screen H1 in both Studios.
- **Drag a Container into a Section**: the Container nests inside the section in both Studios (the section highlights while you drag over it, and the new container is selected after the drop) instead of landing beside it.
- **Site settings shows your site**: hosted Site settings now shows the current site title instead of blank fields, and sample identity placeholders no longer look like saved data.

## [3.20.25] — Studio parity, theme replace, Builder layouts (2026-12-14)

- **Theme apply replaces cleanly**: applying a second theme no longer overlaps the first — old theme classes/inline styles at canonical indent are recognised and removed in both Studios, duplicate STYLE blocks heal, and Global Styles sync to the new theme (owner classes, content, custom CSS and uploaded fonts preserved).
- **Menus add fixed** in localhost (validation + friendly errors, same in hosted).
- **Builder layouts**: both Studios offer Inside Studio and Full page Builder layouts with a remembered toggle — full page gives the canvas the whole screen, inside keeps the Studio sidebar.
- **One Studio design**: hosted Studio matches the localhost Studio screen for screen (same chrome, sidebar, Dashboard, Builder, Posts, Pages, Publish, Create Website, Live API), clearer spacing/typography, and a parity-lock guard test fails if the two Studios drift.
- **QA walk fixes**: dashboard Open links with filters/sub-paths land on the right screen in both Studios, every hosted sidebar entry has an icon, tab titles follow the screen, editor form labels are associated with their controls, and unknown editor views no longer render blank.

## [3.20.24] — Live API without redeploy + clean URLs (2026-12-13)

- **Live API**: the generated MySQL/Postgres API gains built-in content, products and orders routes. Published sites stay static (snapshot first paint/SEO/no-JS fallback) and fetch published content/products from the owner's database API; SHOP checkout posts orders to `/live/orders`, totals are recalculated server-side from database prices, unpublished/out-of-stock products are rejected, and stock decrements. Orders are private to owner/admin/editor/staff database logins. Tables auto-create (prefix-aware) in the owner's database; credentials and the signing secret live only in the API environment.
- **Studio Live API screen in both Studios** (localhost and hosted, byte-identical shared module): test the API connection, sign in with the database owner/editor login (password never stored), edit/publish/delete content and products, and manage order status. Edits reach the published site on its next fetch — no rebuild, no redeploy.
- **Clean URLs**: page addresses never show `.html` — `about.html` publishes at `/about/` (`about/index.html`), blog posts at `/blog/post/`, home at `/`. Internal links, canonicals, sitemap and RSS use the clean form, relative assets are rebased for the deeper folder, QA resolves clean links, and old `.html` addresses get static redirect pages.
- `LIVECONTENT "slug"` places live content on a Kelik page (snapshot `TITLE`/`EXCERPT`/`BODY`/`PHOTO` props, KL3184); newly published products append to the shop grid; the generated Vercel API gains a catch-all route so `/api/kelik/live/…` sub-paths reach the handler; Studio slug/SKU are fixed once created (rename would duplicate the row).
- `kelik.json` `sql.apiUrl` is validated as a public HTTPS API address (HTTP localhost only); secret-shaped keys are rejected.
- **Builder complete**: palette 81 → 99 blocks (Map, Icon, Logo strip, Link, Team, Testimonials, Content carousel, Alert, Steps, Timeline, Divider with label, Breadcrumb, Back-to-top, Modal, Opening hours, Newsletter, Mobile call bar, Single product) and header/footer items 8 → 15 — every block compiles to a real feature in both Studios, no dead blocks.
- **Theme apply replaces cleanly**: applying a second theme no longer overlaps the first (old class/inline styles at canonical indent are recognised and removed).
- **Menus add fixed** in localhost (validation + friendly errors, same in hosted); **hosted Studio unified to the localhost design** — same chrome, sidebar, Dashboard (no longer blank), Builder, Posts, Pages, Publish, Create Website and Live API screens in both Studios.

## [3.20.23] — Install setup, reviews plugin, global CSS, custom fonts (2026-12-13)

- **Install-time setup**: Studio asks for the database and the site details (website name, admin email, username, password) once, at install — the database is installed (tables auto-created) and the owner login stored in it. Opening Studio afterwards never asks for the database again; the post-open database banner and onboarding database steps are gone.

- **Your own fonts**: Appearance → Customizer / Global Styles (both Studios) gains a font upload (.woff2/.woff/.ttf/.otf, 5 MB, real-font magic-byte check — renamed files refused). The file ships with the site in `fonts/`, the family joins the heading/body font lists and the Builder font library, and every uploaded weight/style gets a `FONT` declaration on every page so classes/global CSS can use it too. Editor route `POST /fonts/upload` (manage-settings), hosted keeps the file in the browser copy and exports/imports it as a real binary; removal clears stale declarations.
- **Google Fonts**: the customizer list now offers the full Google set (Inter, Poppins, Montserrat, Open Sans, Roboto, Lato, Work Sans, DM Sans, Lora, Playfair Display, Merriweather, Oswald, Bebas Neue, Caveat) and loads each family's full weight range (e.g. Montserrat 400–800, previously only 400/700). Published-site and editor CSPs now allow fonts.googleapis.com/fonts.gstatic.com, which previously blocked Google fonts from loading at all.
- `LIST MARKER "check"` gains `MARKERCOLOR "#RRGGBB"` — tick circles in any colour (pink ticks on one price card, blue on the next).
- Builder palette (81 blocks): **Floating WhatsApp button** (fixed bottom-corner chat button) and **Photo card with badge** (badge label over the photo corner, e.g. PASSED on a pass photo).


- Global custom CSS: one place for the whole website's CSS (Appearance → Customizer / Global Styles in both Studios) — textarea + save stamps HEAD `GLOBALCSS` lines into the layout (or every page, blog included), emitted after Kelik's CSS on every compiled page and the Builder canvas preview, overriding the defaults. @import, external url()s and javascript: URLs refused in plain language (KL3183); proof claims the CSS unverified and verify recomputes it. Default global CSS shipped: responsive `.container` (mobile full width, tablet max 720px, desktop max 1140px) / `.container-fluid`, `.flex-row` / `.flex-col`, and the `.row` + `.col-N` / `.col-md-N` / `.col-sm-N` media-query column system — only classes a page uses are emitted, and user global CSS overrides any of it.

- **Google Reviews plugin**:

- New declarative extension `examples/extensions/google-reviews` (v1.0.2): EXCELLENT header with the Google "G", star row, configurable based-on count, and review cards (initials avatar circle, reviewer, stars, text, source line) in an arrows+dots carousel, driven by an editable `google-reviews` data table. Honest placeholder seed — real reviews only. Passes the full extension gauntlet (0 external requests).
- Builder palette gains a **Google reviews** block (Engagement) with the same design as editable placeholder cards.
- Named icon `ICON "google"` renders the four-colour Google G as inline SVG on LINK/BUTTON (no external request).
- `BIND` inside `CAROUSEL` now turns each data row into a slide (empty table shows its EMPTY note as one slide; a LIVE bind warns it is snapshot-only in a carousel).
- Proof fix: form visible-text tokens now use the field LABEL (humanised NAME fallback) like the renderer, instead of the raw NAME key — pages with labelled forms (e.g. MAK enquiry form) failed `kelik verify` visible-hash and blocked extension installs.
- MAK test site: plugin installed, homepage reviews section replaced with `USE "GoogleReviews"` (based-on 814, the site's existing 6 real review texts; real reviewer names/initials/dates verified from the live widget — no invented names).

- **MAK exactness engine fixes**: full-bleed sections are truly edge-to-edge (the site-wide wrap max-width no longer overrides them) and the header social nav no longer clips its first icon.

## [3.20.22] — Menus, columns, container width, headers per page (2026-12-13)

- Menus apply fixed: applying a menu (including a home item pointing at the builder page) no longer refused by the safety check with a duplicated unreadable-page message; header save no longer refuses a home link as a missing page.
- Header/Footer Builder columns are selectable and take their own CSS class, id and custom CSS, like items.
- Utility classes: `flex-row` with `col-1` … `col-12` (plus `col-2-5`) widths usable in Builder and header/footer.
- Container/section width (full width or custom) now applies on canvas and in compiled output in both Studios.
- Multiple headers/footers: build as many as you like and assign a different one per page; unassigned pages keep the default.
- Mobile breakpoint unified at 760px everywhere (header, table, sidebar, navigation, canvas reader, carousel) — no 759px 1-pixel gap.

## [3.20.21] — Studio design depth, carousel/icons/map, hamburger (2026-12-13)

- Builder design controls depth: per-side borders, custom box-shadow (explicit CSS, not presets only — zero offsets like `0 10px 28px …` now emit), per-corner radius, min-width, underline/nowrap/ellipsis, hover lift — per element and section, per device/state, both Studios.
- Content carousel: CAROUSEL takes DIV/SECTION content slides (hero sliders, price/review carousels), not only image slides. Social SVG icons on links (ICON + ICONONLY). MAPADDRESS embeds a map at the end of a section.
- Mobile hamburger: header nav nested in columns/divs (Header Builder layout) now gets the hamburger toggle; the social nav does not.

## [3.20.20] — Header/footer save, optional create, custom CSS applies (2026-12-13)

- Header/Footer Builder save fixed: the design was spliced into the layout STYLE block (first bare HEADER/FOOTER), corrupting generated/template layouts and refusing every save. Search is now scoped after BODY; regression tests on generated + template layouts.
- Create Website is optional: answer questions, start blank, or build your own theme. No required fields (name/type default). Created sites open immediately; editing/Builder/Themes work without a database (setup optional, any time). Selected site persists across reloads. Blank sites no longer link to ungenerated pages.
- Custom CSS actually applies: Builder element CSS wins over inline instance props; header/footer item class/id/custom CSS are saved through the editor API (were stripped), button items honour custom CSS, unsupported properties error by name instead of silently dropping.
- Builder Words save fixed (text path lock check). Refusal messages no longer repeat the same sentence.
- QA: MAK Driving School homepage rebuilt inside Studio only (blank start, media upload of MAK images, header/footer custom design, Builder sections/prices, class + custom CSS colour verified on canvas).

## [3.20.19] — Builder heading / section / container fix (2026-12-13)

- Heading is just a heading: the palette Heading no longer forces a supporting line under it (add a Text block only if you want one). Every navigator element now has its own Delete in both Studios — deleting the supporting line (or any one element) never deletes the heading or the rest of the block. Undo brings it back; locked elements still refuse.
- Section and Container are now the first elements in the Builder palette (Layout first), as empty structural containers you fill yourself — not pre-filled content bands. Drag any palette block onto a Section/Container (canvas, block list, navigator row, touch) and it nests inside, unwrapped; dropping beside still inserts beside.
- Header/Footer Builder items now click-select reliably (columns and preview; draggable items were swallowing clicks) and each item has Advanced: own CSS class, id, and custom CSS for that class, compiled into the shared layout STYLES so it applies on every page.
- Includes 3.20.18's create-website WhatsApp fix (blank optional fields, WhatsApp field in both Studios, number normalisation, friendly errors), which had not published separately.

## [3.20.18] — Create-website WhatsApp fix (2026-12-13)

- Creating a website no longer fails with `"contact.whatsapp" must be a non-empty string` when a number was given (or WhatsApp left blank). Root cause: the create wizard had no WhatsApp field yet sent `whatsapp: ""`, and brief validation treated a blank optional field as an error. Blank optional fields are now simply absent; the wizard (editor Studio) and brief form (hosted Studio) both gained an optional WhatsApp field. Phone/WhatsApp numbers are normalised — spaces, dashes, brackets, leading `+` or `00`, and plain numbers (447482795329) all accepted — and a bad number now gets a plain-English message with an example instead of a schema error.

## [3.20.17] — Header Builder + Footer Builder (2026-12-13)

- Design your own custom header and footer in both Studios: drag logo, menu, search, cart, social links, buttons, text and images into up to 4 columns, click to edit, sticky/transparent header, colours and spacing, mobile hamburger breakpoint/side/label, footer bottom line. Saved into the shared layout behind the build gate, so it appears on every page automatically. A theme's header/footer is only the starting point — the owner's design wins.

## [3.20.16] — Conditions, popups, canvas, real themes (2026-12-13)

- Display conditions (SHOWWHEN/HIDEWHEN by page/category/author/user/date/device/referrer) and popup triggers/rules: load, scroll depth, scroll-to-element, inactivity, exit intent, frequency, device, referrer, schedule, close after form submit.
- Style depth: align-self, order, flex grow/shrink/basis, mask/clip-path, skew/flip, allowlisted custom attributes, visual gradient + font pickers, active/focus states.
- Builder canvas shows the full page at true device widths (1280/768/390) scaled to fit, with zoom/fit/100% controls and scroll — no clipped partial page.
- Themes fixed live: hosted Studio module load repaired, no code showing in themes UI, each theme restructures the homepage with its own generated hero/detail images, shop/blog theme CSS applied. Duplicate-id guard on palette insert, touch drag, URL import smoke-tested.

## [3.20.15] — Builder anyone can use + complete themes (2026-12-13)

- Builder (both Studios): drag blocks from the left panel straight onto the page with a visible landing line (click-to-add kept), section toolbar on hover/select (add above/below, duplicate, delete, move), click a photo to replace it (upload, project photos, or link), double-click words to edit with an on-canvas hint, tablet preview.
- Simple start: empty page offers Describe your business (one sentence fills hero/services/about/contact from your words only) or Import a website address (server-side, safety-checked, extracted content only, preview + risk confirm before replacing real content). Hosted Studio: describe fills locally; import tries the browser and offers paste-HTML when blocked.
- Six complete themes: each its own hero, header, footer, homepage section order, generated image treatment, typography, shop and blog layouts — not colour variants. Preview before apply, English risk confirm, content preserved.
- One Studio, one website: theme and Builder changes belong to that website's Studio.

## [3.20.14] — Editor white-page fix (2026-12-13)

`kelik editor` served a white page in 3.20.13: an unescaped quote in the Head & Footer help text (`LAYOUT "none"`) broke editor/ui/admin.js parsing, so the Studio never rendered. Fixed the escaping and added tests/shipped-js-syntax.test.ts, which parses every shipped browser JS file (editor/ui + studio) so a syntax error can never ship again. Verified from a fresh npm install: editor loads the Studio setup screen with no page errors.

## [3.20.13] — One header, one footer release (2026-12-13)

The website's shared layout — its header and footer, defined once in Studio Appearance (Site editor header/footer parts, Head & Footer) — now applies automatically to every page: normal pages, blog index and posts, content-type archive/single/term pages, generated single/archive/404/search pages, and the shop page. Pages no longer need to repeat `LAYOUT "main"`; the project build, Studio publish, CLI and engine all resolve the one shared layout (`main`, else first declared, else an on-disk `layouts/main.kelik`). Editing the layout once updates every page at the next build. A page hides the shared header/footer only explicitly with `LAYOUT "none"`. A page's own top-level HEADER/FOOTER that duplicates the layout chrome is left out with a plain-English warning, so the chrome never doubles and never differs between pages (the current-page nav highlight is the only per-page difference). Generated template pages carry the real site-title header/footer even before the owner edits the parts — no placeholder chrome. Studio Head & Footer screens (both Studios) state the rule. Tests: tests/site-chrome.test.ts (identical chrome across home/about/shop, edit-once, explicit hide, duplicate strip, generated pages).

## [3.20.12] — Checklist completion release (2026-12-13; in repo, pending npm publish)

Builder palette 69 blocks (audio, footnotes, pullquote, page break/read-more, post family, comments, login/out, page list, archives, categories, tag cloud, latest comments, calendar, RSS, avatar, template part, extension component) with 28 new language commands; custom fields repeater/group/relationship, entry database tables + archive/single/term page generation; booking reminders actually send via the owner's https endpoint (marked sent only on 2xx); real server Trash for posts; layer names/locks survive structural edits; hosted Studio connects to the website's own Studio server; media attachment detail + replace-keeping-URL, theme variations, template generation, extension hooks, application passwords, autosave/post formats/sticky, live TLS probing, migration import, hosted content-API handler, provider-hosted payment links. Honest remainder in docs/FEATURE-CHECKLIST.md.

## [3.20.11] — Studio depth release (2026-12-13; in repo, pending npm publish — npm `latest` is 3.20.10)

Appearance section grouping Themes/Customizer/Menus/Widgets/Global Styles/Head & Footer; Posts admin depth (list/search/filter/bulk/quick edit/full editor/revisions); Dashboard home (at a glance, activity, quick draft, screen options, help, toolbar, command palette); custom content types, taxonomies and custom fields; Builder navigator rename/lock, style-only paste, classes manager, history panel, inline canvas editing, drag between containers, template/site editor, motion + position CSS controls, QUERY loop block and 19 new palette blocks (41 total); font library; media edit (crop/rotate/scale/sizes); theme install/upload/child/preview; booking reminders queue. Both Studios. Honest remainder in docs/FEATURE-CHECKLIST.md.

## [3.20.10] — Studio parity release (2026-12-13)

Four parity slices in one release, both Studios, Kelik backend
throughout (language source + the website's own database,
verify-gated publish):

- **Builder depth:** nested element selection and styling
  (headings, buttons, images and containers inside a section, via
  navigator or canvas click; CSS panel, class/id and visibility
  per device), per-side padding/margin with linked fields and
  units, background image panel (URL/media, size, position,
  overlay, alt, per device), flex/grid controls (direction,
  justify, align-items, wrap, column ratios) and per-device
  visibility with a navigator eye. New compiler props
  `PADDINGTOP/RIGHT/BOTTOM/LEFT`, `DIRECTION`, `ALIGNITEMS`;
  `JUSTIFY`/`WRAP`/`BGSIZE` widened; leaf blocks accept any
  style prop line.
- **Site tools:** sections/patterns library (save, insert,
  starter packs, import/export), synced reusable blocks (edit
  once, updates everywhere; detach keeps a copy), global styles
  screen (colours, fonts, headings, buttons with contrast
  warnings), menus (locations, nested and custom links), widget
  areas, site settings, and permalinks with a redirects manager.
- **People and content:** users screen with roles and
  capabilities, invites and password reset; comments with
  moderation queue, spam rules and discussion settings; posts
  depth (categories/tags, featured, schedule report, revisions);
  media depth (search, folders, bulk alt); whole-site
  export/import bundle (the selected database does not move).
- **Growth tools:** SEO screen (titles/meta templates, Open
  Graph, sitemap, robots, schema, checks), booking (services,
  availability, calendar, confirmations — no card data), form
  builder depth (field types, conditional and multi-step forms,
  spam scoring, inbox), content REST API with scoped keys and
  docs, and a site health screen that reports "unknown" honestly
  instead of faking a pass.
- Honest limits and the remaining gap list stay in
  `docs/BUILDER-GAP.md`; the internal parity map is
  `docs/WP-PARITY-MAP.md`. Screenshot proof (desktop + 390) in
  `studio/screenshots/{batch2,site-tools,parity-depth}` and
  `studio/screenshots/growth-*.png`.

## [3.20.9] — Builder CSS panel (2026-12-13)

- Builder now has a real CSS panel per element in both Studios:
  Desktop / Tablet / Mobile / Hover device tabs, grouped visual
  controls (spacing, typography, colours & background, size &
  layout, border & shadow, effects & stacking), colour pickers and
  a live contrast verdict. Values are per device; clearing removes
  a value for that device only.
- Custom CSS per element (declarations only, per device) beside the
  existing per-page scoped custom CSS, which now accepts the wider
  property set.
- New compiler style props so the controls emit real CSS:
  `OPACITY`, `MAXWIDTH`, `ZINDEX`.
- Navigator (layers) tree inside every block and Copy/Paste block
  (paste after any block, across pages; fragment is plain Kelik source).
- Honest gap audit + prioritized roadmap: `docs/BUILDER-GAP.md`.

## [3.20.8] — Database password optional (2026-12-13)

- MySQL/Postgres database setup no longer blocks an empty
  password: local databases (XAMPP/WAMP root) often have none.
  The field is labelled "Password (optional)" with helper text
  "Leave blank if your database has no password"; the server
  accepts blank for test, table plan and installation.

## [3.20.7] — Verified badge toggle (2026-12-13)

- The "Built with Kelik · verified" footer badge is now the owner's
  choice: Studio Settings → "Show verified badge" in both Studios,
  per website, applied to every page. New websites (generator +
  business template) start with it OFF; existing websites keep
  their current setting until toggled.
- QA badge checks pass when the badge is off; a hand-written
  "Built with Kelik" credit line outside the badge still fails.

## [3.20.6] — Feature-test fixes (2026-12-13)

- QA/repair now load installed project components (business template QA passes; no KL3070 for Hero/Pricing/Reviews/ContactForm).
- `kelik assets` processes direct png/webp targets, image-only directories, and component/USE-referenced images.
- Editor Studio first setup enforces database first, then owner login; local-only labelled; database locked after setup (export/import only, change means starting over) with corrected copy.
- Form Inbox screen added to editor Studio navigation, backed by the website's own database with honest empty states.

## [3.20.5] — Studio logins in the website's own database (2026-12-13)

- **One Studio, one website:** every website gets its own Studio
  instance — its own database, its own logins, its own one-time
  setup. My Sites is only a launcher listing separate Studios;
  accounts, sessions and data never mix between websites.
- **Database setup first:** first-time setup order is database
  (one time per website), then the owner login, stored hashed
  (scrypt) in that database (`<prefix>studio_logins` on
  MySQL/Postgres/Supabase) — never plain text, never in a Kelik
  central database. Local/GitHub backends are clearly labelled
  local-only with an English warning (a public data repository
  must never hold password hashes).
- **Owner recovery:** one-time recovery code shown once at
  setup, stored hashed, burned on use. Kelik cannot reset a
  lost login — no central account exists.
- **Database locked after setup:** the selected database is
  permanent for that website — no switch, no disconnect in
  Studio. Only export and import (into the same database, with
  English risk alert) are allowed. Changing database (for
  example SQL to Supabase) means starting over with a new
  website setup from scratch, warned clearly at setup time.
- **Auto tables:** the user only creates an empty database and
  gives the connection — Kelik auto-creates all tables (Studio
  logins, pages, posts, media, shop products/orders/customers,
  form inbox, settings, versions) additively with per-table
  setup progress and a success check; re-running is safe, a
  failure stops with a plain English alert and resumes safely.
- Editor + hosted Studio Database screens show the setup order,
  isolation copy and login state (hosted sample never fakes a
  real login creation).

## [3.20.4] — Head & Footer manager (2026-12-13)

- **Custom head links/meta + footer in HEAD:** repeatable
  `LINK "rel" "https://…" ["type"]`, `META "name:key" "content"`
  / `META "property:key" "content"`, `FOOTERLINK "Label" "href"`
  and `FOOTERTEXT "…"` constructs for SEO, site verification,
  feeds, icons and footer content — stored in Kelik source,
  proof-claimed and verify-checked. Validated: https-only head
  links, allowlisted rel values (stylesheet/import/script-bearing
  rels refused), reserved meta keys (charset/viewport/refresh)
  refused, duplicate canonical refused, footer text plain-text
  only (KL3176). Layout HEAD = site-wide, page HEAD wins per
  identity.
- **Head & Footer screen in both Studios** (editor sidebar +
  hosted tab): scope whole-website or one page, add/remove rows,
  English risk confirmation for verification/canonical/robots
  changes, build-gated save (refused = sources unchanged).

## [3.20.3] — Vercel analytics (2026-12-13)

- `ANALYTICS "vercel"` in HEAD emits Vercel Web Analytics + Speed
  Insights first-party deferred scripts (cookieless), proof-claimed
  and verify-checked like GA4; consent-gated when a CONSENT banner
  is present. KL3042 message updated.

## [3.20.2] — Hosted Studio parity + Builder elements, custom code, class/id (2026-12-12)

- **Hosted Studio full parity:** kelik-studio.vercel.app now
  carries the same features as the editor Studio — Shop +
  setup, Builder, Pages + Add Page, six layout themes with
  import/export, English risk alerts (database export-first),
  form inbox, version history, verify-gated publish. Sample
  data is labelled where a backend is needed; no fake-live
  claims. Rule: what the hosted demo shows, the real Studio
  has first.
- **Full Builder element palette in both Studios:** container,
  columns, heading, paragraph, image, button, slider, gallery,
  form, video, accordion, tabs, pricing, testimonials, product
  grid, shop — place and edit whatever the user wants, all
  native Kelik blocks under the guarantees.
- **Custom code block (`CUSTOM` construct, spec §13.26):**
  author HTML/CSS/JS in a sandboxed iframe (allow-scripts
  only, never allow-same-origin), English risk warning before
  adding, marked **unverified** in the proof report — Kelik
  guarantees cover the rest of the page. Secret-key patterns
  refused (KL3174); malformed blocks refused (KL3175); every
  block warns KL3173. Verify still checks the page.
- **Classes and id on every element:** Builder side panel class
  + id fields (multiple classes, reuse suggestions), id unique
  per page enforced, anchor links to ids verified. Scoped
  custom CSS panel (`.class` rules only, stored in source;
  `!important`/external imports refused) with risk warning.

## [3.20.1] — Studio completeness: Shop, Builder, Pages, layout themes, risk alerts (2026-12-12)

- **Builder in the editor Studio sidebar** (was hosted-demo
  only): page selector, drag-to-reorder blocks, click-to-edit
  side panel (text, colours, padding, alignment), block
  palette, desktop/phone preview, undo/redo. Every change is a
  build-gated draft; Publish stays verify-gated.
- **Pages: Add page / Duplicate / Delete page** in Studio
  (Menus renamed Pages). New pages join `kelik.json` and every
  menu at once, open in Edit and Builder; delete is refused
  while other pages link to it; the home page cannot be deleted.
- **Layout themes replace the colour-only presets.** Six
  genuinely different layouts — Editorial, Bold Commerce,
  Minimal Portfolio, Warm Local Business, Dark Studio, Classic
  Corporate — differing in container width, type scale, heading
  alignment, header treatment, card rhythm and fonts, applied
  to page STYLE blocks as well as tokens/classes. Retired
  colour-only theme ids map to the closest layout theme with a
  migration note. **Import theme** (kelik-theme.json or .zip,
  validated, unsafe files refused, preview before apply),
  **Export current theme**, duplicate-and-customise via export.
- **Risk alerts on every risky action** (English): database
  switch/disconnect asks to export first (owner's decision),
  warns about data loss, broken connection and reconnecting,
  requires an understand checkbox and typed DISCONNECT; theme
  apply, publish overwrite, rollback, and every delete carry a
  plain-language risk warning. The API refuses database
  switch/disconnect and theme apply without risk confirmation.
- **Preview fixes:** preview assets rewrite every relative
  folder (images/, fonts/ — imported sites), preview fonts load
  (CORS on public preview assets), inline style attributes pass
  the preview CSP. Full Studio audit: every sidebar screen
  loads on desktop and 390px with zero console errors and zero
  horizontal overflow.


- **CMS/Studio bug fix: Shop was missing from the editor Studio
  sidebar.** Shop management existed in the hosted Studio demo
  but the `kelik editor` Studio (and per-site admin) had no Shop
  entry at all, so a site without a `SHOP` block had no setup
  flow and a site with one had no management screens there.
  Shop is now always in the sidebar: no shop yet shows the
  setup flow (store name, currency/country, Cash on Delivery,
  WhatsApp orders, Stripe/PayPal public payment links, orders
  endpoint, tax basics, first product — an empty shop cannot
  publish, KL3164); shop on shows settings, products, discount
  codes, shipping and tax blocks, and orders/customers/reports
  screens with honest empty states (orders live on the merchant
  backend, never in Kelik). Every edit writes page source
  through the build gate; a failed gate leaves the source
  untouched. Payment settings stay owner-only and secret-key
  patterns are refused. Model: `enableShopInSource`,
  `updateShopSettingsInSource`, `shopSettingsFromSource`,
  `shopBlocksFromSource` in `src/studio/shop.ts`; routes
  `/api/site/:id/shop*` in the editor API.

## [3.20.0] — Speed budget + proof report + form inbox + version history (2026-12-12)

Two distinct layers, presented separately everywhere: the Kelik
**language** (agent-safe programming language/compiler/engine:
grammar, guarantees, MCP, CLI) and **Kelik CMS/Studio** (the
visual admin/Builder/Shop app built on the language).

- **Language: speed budget — total page weight (spec 3.20,
  §6.7).** `BUDGET` now caps what a visitor actually downloads:
  document bytes + measured local subresources (images, fonts,
  CSS `url()`s, video, scripts) + asset-manifest variant bytes
  (`src/budget.ts`). Over-budget fails KL3022 naming the largest
  contributors; near-limit warns KL3023 with contributors;
  request overruns fail KL3085 naming the URLs. **Behaviour
  change:** with a `BUDGET` in force, a referenced local file
  the build cannot measure (missing file) now fails KL3022
  instead of silently counting as zero. External files count
  toward `REQUESTS`, not bytes (sizes unknowable at build
  time). The proof record carries the weight claim and
  `kelik verify` recomputes the page-weight claim. A `fonts/`
  copy fix ships with it.
- **Language: shareable proof report.** One self-contained page
  (zero external requests, no JavaScript, deterministic)
  summarising every guarantee verify recomputes per page —
  failures shown as failures, missing/tampered proofs counted
  failing. `kelik build --proof-report`,
  `kelik verify <dir> --report`, MCP `kelik_proof_report`
  (the 8th MCP tool), `buildProofReport()` API
  (`src/proof-report.ts`).
- **CMS/Studio: form inbox.** Studio "Inbox & versions" tab:
  enquiries with new/replied/done status, search/filter,
  counts, gated by the new dedicated `manage-enquiries`
  permission (owner + editor; viewer read-only). Local vs
  backend rows labelled honestly; a Web3Forms form delivers to
  email and cannot be read back, and the UI says so. Model
  `src/studio/inbox.ts`, exported from the package index.
- **CMS/Studio: version history + verify-gated rollback.**
  Snapshot on publish; a restore happens only when the restored
  version passes verify — on failure the current version is
  kept untouched with a clear error (Builder and editor API
  enforce the same rule). Model `src/studio/versions.ts`,
  exported from the package index.
- **Extensions + Figma.** Public extensions registry content
  ready (two gauntlet-verified extensions, hash-pinned
  packages); Studio gallery cache fix; stale importer-form
  docs removed. Figma import fidelity: footer pattern
  (`BACKGROUNDIMAGE` + `OVERLAY`), stats-overlap `MARGINTOP`
  exactness, geometry padding — fixture-asserted, never
  claimed pixel-perfect.

## [3.19.0] — Kelik Builder + shop parity + Studio Shop screens (2026-12-12)

Two distinct layers, presented separately everywhere: the Kelik
**language** (agent-safe programming language/compiler/engine:
grammar, guarantees, MCP, CLI) and **Kelik CMS/Studio** (the
visual admin/Builder/Shop app built on the language).

- **Language: shop parity constructs (spec 3.19, §13.23).**
  Variable products (`ATTRIBUTE`/`VARIATION`, per-variation price
  and stock), grouped/external/virtual/downloadable product
  types, sale windows, categories/tags with catalogue
  search/filter/sort, `SHIPPING` zones/methods/classes, `TAX`
  classes/rates (integer basis points, incl/excl display),
  coupon limits (expiry, min/max spend, usage limit, product/
  category scope, free shipping), `CHECKOUTFIELD` custom fields,
  `FXRATE` display currencies (charging stays in the base
  currency), related/upsell/cross-sell, verified-buyer reviews,
  consent-gated abandoned-cart snapshots, order notes, refunds
  capped at paid minus earlier refunds, and status/abandoned
  email models. Guarantees KL3167–KL3172; cart totals are
  integer-minor exact including shipping and tax. Internal gap
  audit: `docs/SHOP-GAP-AUDIT.md`.
- **CMS/Studio: Kelik Builder.** Visual page builder inside
  Studio: block palette (heading, text, image, button, columns,
  section, product grid, form, video, spacer, testimonial,
  pricing, FAQ, gallery, countdown, contact & map, shop),
  drag-and-drop or click to add, drag to reorder, duplicate/
  remove, click-to-edit in the list or live preview, colours
  with a live contrast verdict, 8-point spacing presets,
  alignment and image alt, Desktop/Tablet/Mobile-390 preview,
  undo/redo, keyboard block operations, saved versions,
  rollback, and publish only when compile + proof verify pass.
  Blocks save as ordinary `.kelik` language source underneath.
  Model `src/builder/kelik-builder.ts`, surface
  `studio/builder.js` + `studio/builder.css`, docs
  `docs/BUILDER.md`.
- **Figma import + QA fixes (live-test defects).** Hero frames
  (image fill behind heading text) map to `BACKGROUNDIMAGE` +
  `OVERLAY` + `BGALT` so text overlays the photo; composite
  header frames split into blue top contact bar, logo image,
  nav and hero; header/footer keep the design's band colours
  (duplicate stacked footers: the topmost in layer order wins);
  heading colour is collected and contrast-adjusted to the
  nearest passing shade, reported in `FIGMA-IMPORT.md`;
  orange icon badges, inline stat rows (number + label), and
  card images named/assigned by card heading + visual position
  instead of layer order. QA: binary assets travel the file
  map base64-marked (utf8 reads corrupted every JPEG, so QA
  reported all images broken and deploy wrote corrupt copies);
  the browser probe scrolls and awaits lazy image loads, and
  full-bleed image sections are exempt from the section-padding
  check. Regression suite: `tests/figma-import-fixes.test.ts`.
- **CMS/Studio: Shop screens.** The Shop tab now wires
  customers (derived from orders, search, notes), sales reports
  (gross/net/refunds/discounts/shipping/tax, top products, by
  day, CSV download), refunds (record from an order, status
  tracking, manual or merchant-backend gateway route), review
  moderation (approve/pending/reject/spam, approved averages)
  and abandoned carts (due reminders, message preview, WhatsApp
  route, mark recovered) to the pure models in
  `src/studio/shop.ts`, plus order search/status/notes. All
  role-gated: owner everything, editor products/orders/
  discounts (never payments or invites), viewer read-only;
  shop-tab source edits now record into Builder undo history
  instead of resetting it.

## [3.18.0] — Studio Shop editing, accounts UI, SMTP/update/domain (2026-12-12)

- **Studio bundle fixed.** `scripts/build-studio.mjs` prunes
  CLI/server-only subtrees (Figma import, extension packaging,
  registry installer, Studio server modules) instead of failing
  "Browser lib is not clean"; the rebundled engine compiles SHOP
  in Studio preview with no KL2001.
- **Editable Studio Shop tab.** Add/edit/delete products (name,
  price, photo, alt, stock, description) and create/edit/delete
  discount codes, writing PRODUCT/DISCOUNT blocks through the
  pure Studio shop model; every edit re-runs the build gate and
  reverts on error. The tab is no longer read-only.
- **Customer accounts UI (spec 3.18).** `ACCOUNTS TRUE` renders a
  guest / sign-in / create-account toggle with a real form.
  `AUTH "https://…"` points at the merchant's own backend —
  passwords go only there, are never stored by the page, and
  signed-in customers see only their own orders. Without AUTH
  the form says accounts are not connected and guest checkout
  still works. No central Kelik auth.
- **Studio Settings tab.** SMTP settings + env block (password
  only in the merchant backend/hosting environment) with a
  test-email route through the merchant mail endpoint, plus
  team-invite and order-confirmation message models; an
  update-available banner (live npm version check, changelog,
  `npm update -g kelik`, verify-gated switch + rollback plan);
  and a custom-domain wizard (exact A/CNAME/TXT records to
  copy, SPF/DKIM placeholders labelled, live DNS propagation
  checks).
- **Publish screen** no longer errors on open: history/audit
  shapes are guarded and load failures show a plain message.
  The History table's Live/rollback cell passed a single element
  to the `h()` DOM helper, which assumed an array and threw
  "(children || []).forEach is not a function" for every site
  with publish history; the cell now passes an array and `h()`
  normalises a lone child instead of crashing the screen.
- **Media library** groups responsive variants under their
  original photo even when the asset manifest is missing.
- Showcase shop gains clearly-labelled test Stripe/PayPal
  hosted links beside Cash on Delivery and WhatsApp order.

## [3.17.0] — Kelik Shop + multi-user (2026-12-12)

- **Kelik Shop (spec 3.17, §13.21).** `SHOP` / `PRODUCT` /
  `DISCOUNT` constructs compile to a working shop on both
  targets: product grid, cart with quantities, discount codes,
  exact totals, and checkout via the merchant's own Stripe
  Payment Link or PayPal link (hosted payment — card data never
  touches Kelik, money goes direct to the merchant), Cash on
  Delivery, or WhatsApp order carrying the full cart. An
  `ORDERS` https endpoint receives order JSON.
- **Shop guarantees (KL3160–KL3165).** Shown price = charged
  price (a differing CHECKOUTPRICE fails the build), stock 0
  renders out-of-stock and cannot be ordered, quantities clamp
  to stock, totals are integer-exact, and a shop with no
  checkout route fails instead of shipping a dead button.
- **Studio Shop & Team tab:** products, orders inbox
  (new/paid/shipped), low-stock flags, team invites by email.
- **Multi-user.** Team roles owner/editor/viewer with one
  permission matrix (editor never touches payments/settings,
  viewer read-only), enforced server-side where a backend
  exists; optional customer accounts (order history, saved
  details, own orders only) with guest checkout always on.

## [3.16.0] — Figma import (2026-12-11)

- `kelik figma <file-url>` imports a Figma design via the REST API
  and generates a complete Kelik project that builds and verifies:
  frames → pages, auto-layout → columns/stacks, text → headings,
  fills → theme tokens, image fills exported at 2x, button frames →
  pill links. Unsupported effects (vectors, blur, blends) become
  named TODOs in the import report — never silently dropped.
- Per-user tokens: each user saves their own Figma token once
  (`kelik figma --save-token`, stored 0600 in ~/.kelik, never in
  project files). No shared token ships with Kelik.
- Includes the 3.15.1 fixes: underscore placeholders (`{date_label}`)
  substitute everywhere, blog Read more is a pill button, bind rows
  get a 20px gap, themes remap link colour, new QA check
  `live-placeholders`.


## [3.15.1] — Placeholder & polish fixes (2026-12-11)

- Fixed: live-binding placeholders with underscores (`{date_label}`,
  `{cover_alt}`) now substitute in baked snapshot rows, the runtime
  and the canvas renderer (the placeholder pattern missed `_`).
- QA: new `live-placeholders` check fails generation if any
  `{field}` survives unsubstituted in baked rows.
- Blog "Read more" is now a proper pill button in the brand colour.
- Bind rows get a 20px grid gap by default (cards no longer touch).
- Themes now remap the LINK colour to the brand colour.


All notable changes to Kelik are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
The language spec version (`// kelik: X.Y`) is tracked separately in
[docs/SPEC.md](docs/SPEC.md) §12.

## [3.15.0] - 2026-12-11

### Added

- **Plugin SDK: third-party extensions (spec 3.15, §13.19).**
  Anyone can build a Kelik extension: declarative packages
  (`kelik-extension.json` + `.kelik` components only) with
  typed settings, typed data schemas and a permissions
  declaration Kelik audits before install. `kelik
  create-extension` scaffolds a passing extension; `kelik
  extension test` runs the gauntlet (manifest KL3150–3154,
  permission audit KL3157, forbidden constructs KL3156,
  compiled test page + proof + a11y + measured budgets, XSS
  fuzz of every setting); `kelik extension pack` writes a
  hash-pinned zip. Studio gains Community plugins: zip
  upload with a plain-language permissions screen, approval
  before install, hash pinning (same-version byte changes
  and downgrades refused, KL3159), permission-diffed
  updates, data scaffolding, and clean uninstall. The
  marketplace index pins package hashes (KL3158) with
  Verified/Community badges and an offline cache. Extensions
  cannot run code, inject markup, or touch undeclared data,
  destinations or hosts. Guide: docs/PLUGINS.md; registry
  template: docs/kelik-extensions-repo/.

## [3.14.0] - 2026-12-11

### Added

- **Studio Database Choice (spec 3.14, §13.18).** Studio gains
  a Database section: the owner picks GitHub, Supabase, MySQL,
  Postgres or Local per site. MySQL/Postgres use Kelik's
  5-minute database setup — Database name, Username, Password,
  Database host (localhost), Table prefix (kelik_) — with
  Test connection, Preview tables and one "Run the
  installation" button that creates prefixed tables from the
  typed DATA schemas and seeds them with current content.
  Installation is additive only (never DROP/retype);
  all SQL values are bound parameters; credentials live
  server-side only (`.kelik-editor/database.json` 0600 or
  `KELIK_DB_*` env; a secret in kelik.json is KL3140).
  Publishing pushes rows to the chosen backend; the generated
  SQL API gains a PUBLIC-only `GET /live/<table>` read route;
  backend switches copy rows with count+hash verification
  (KL3144 keeps the old backend on any mismatch). Health
  panel: connection, row counts, storage, last sync.
  `liveWrite` gains mysql/postgres targets; `kelik db create`
  honours the recorded table prefix. Diagnostics
  KL3140–KL3145. Guide: docs/DATABASES.md.

## [3.13.0] - 2026-12-11

### Added

- **Studio Power Pack (spec 3.13, §13.17).** Kelik Studio gains
  four builder powers — themes, blog, media and extensions —
  rebuilt on Kelik guarantees —
  every mutation is snapshot → apply → full build →
  restore-on-failure, so none of them can break a site or
  bypass proof/verify. Full guide: docs/STUDIO-POWER.md.
  - **Themes.** Eight presets (Studio Ink, Terracotta Warm,
    Forest Craft, Mono Minimal, Sunset Bold, Slate
    Professional, Blush Editorial, Midnight Neon dark) with
    live previews compiled from the actual site, plus a
    customise panel with a live contrast readout. Applying
    rewrites tokens, remaps layout colour roles, merges
    themed classes and span-edits layout fonts. Six
    foreground/background pairs must reach WCAG AA 4.5:1;
    failing colours are auto-adjusted with a plain-language
    note, and an unsatisfiable palette is refused (KL3135).
    Apply is a draft, reversible via Publish → History.
  - **Blog CMS.** Posts in Studio (title, body with safe
    formatting, cover from the Media Library, categories,
    tags, excerpt, per-post SEO fields), stored as typed
    records in `blog/posts.json` (KL3132). The compiler
    generates the index, post pages, an RSS 2.0 feed
    (`blog.xml`) and a refreshed sitemap. Scheduled posts
    are structurally absent from every output until their
    date — the generated index mirrors only visible posts,
    and a KL3136 guard fails the build on any leak. Visible
    rows sync through `liveWrite` at publish when a live
    backend is configured.
  - **Media Library.** Hardened uploads (magic-byte
    sniffing, SVG/polyglot rejection, sharp re-encode,
    KL3133) with responsive variants (480/960/1440
    webp+jpg) merged into `kelik-assets.json` at upload —
    compiled pages carry srcset automatically. In-browser
    crop/resize, alt-text editing (`assets/media.json`),
    replace-in-place, usage-guarded delete, and
    pick-from-library in Edit, the brief wizard and blog
    covers. Create-site staged photos are registered with
    variants and alt text.
  - **Extensions.** The component registry gains an
    extension manifest (category, minKelik, declared
    settings naming real props). Studio installs,
    uninstalls, settings changes and page inserts all run
    the build gate and roll back with a plain reason on
    failure (KL3134). The manifest format is the contract
    for future third-party extensions; 3.13 ships
    first-party installs only.
  - **Menus.** Reorder, rename and show/hide `kelik.json`
    pages, build-gated.
- **Article SEO (spec 3.13).** `HEAD PUBLISHED "2026-12-11"`
  (ISO date; malformed is KL3131) emits `og:type article`,
  `article:published_time` and schema.org BlogPosting
  JSON-LD in both targets; `kelik verify` requires all
  three.
- **`DATA … LOCAL` (spec 3.13).** Build-time-only tables:
  FIELDs and RECORDs compile into the page with no backend
  or runtime. LIVE, PRIVATE/ENCRYPTED fields and data views
  over a LOCAL table are KL3137; BIND is its view.

### Fixed

- Layout-origin links, buttons and images are relativized on
  nested pages, and `PAGES` navigation hrefs resolve
  relative to the current page (blog post pages previously
  linked to `blog/index.html`).
- An empty `USE "X"` block (`USE` immediately followed by
  `END USE`) now parses instead of failing with KL2005.
- BIND template placeholders in URL props (`{url}`) no longer
  trip the local-link check (KL3094).
- `scripts/build-studio.mjs` builds the browser Studio again:
  the MCP/LSP stdio subtrees are pruned from the browser graph
  and `project.js` gets the fs/path shims (the browser lib had
  not rebuilt since the MCP/LSP exports landed).

## [3.12.0] - 2026-12-11

### Added

- **Live-Data Mode (spec 3.12, §13.16).** Content bound to a
  backend updates on the live site when edited in the admin —
  no rebuild — while the page shell stays static and SEO-safe.
  `DATA "prices" GITHUB "owner/repo" LIVE` marks a typed
  collection live-bound; `BIND "prices"` renders one
  `TEMPLATE` row per record with `{field}` placeholders. The
  build bakes a snapshot (RECORD seeds, refreshed by
  `kelik build` from the backend when kelik.json `"live"` is
  configured; fetch failure falls back to the seeds with a
  warning), and the live runtime — shipped only when a live
  binding exists — fetches the collection JSON, validates it
  whole against the typed schema, and swaps rows in place
  with no layout shift. Any failure keeps the last good
  snapshot; backend values render as inert text through a URL
  allowlist, never as HTML. Reads: GitHub raw TableFile,
  Supabase PostgREST under RLS, generated-API `/live/<table>`,
  or a `readUrl` override; ETag/`version` revalidation;
  `REFRESH` intervals 15–3600s. Writes go through
  server-side `liveWrite()` (schema validation first, then
  Supabase upsert / GitHub rev-checked commit / local store;
  secrets from the environment only) behind the Editor REST
  shape `GET|PUT /api/live/:table`, `POST
  /api/live/:table/rows`, `DELETE /api/live/:table/rows/:id`.
  `kelik live serve` runs the whole flow locally. Proof
  records per-binding snapshot hashes; `kelik verify`
  recomputes them; QA adds live-freshness/fallback/cls/xss/
  schema browser checks. Canvas binds refresh the scene the
  same way; the mirror keeps the snapshot (freshness
  contract: same fields, fresher values). Diagnostics
  KL3121–KL3129. Demo: examples/live-gym; guide:
  docs/LIVE-DATA.md.

## [3.11.0] - 2026-12-11

### Added

- **Kelik Studio + per-site admin (spec 3.11).** `kelik editor`
  starts the unified Studio on localhost (My Sites, Create
  Website brief wizard, click-to-edit, per-site Admin lists /
  colours / settings, Publish & History) with a first-run setup
  guide and checklist. Every site built with `"admin": true`
  ships its own admin panel at `dist/admin/`, working on
  localhost and live via a small backend (GitHub-as-database
  route included in `editor/api/`; Supabase documented as the
  alternate). Publishing is build → `kelik verify` → deploy;
  a failed proof leaves the live site untouched. Security:
  mandatory TOTP MFA, breached-password screening, lockout,
  step-up publish, CSRF + Origin checks, sandboxed preview,
  magic-byte upload re-encoding, security headers +
  security.txt in every build. See docs/EDITOR.md and
  docs/EDITOR-SECURITY.md (37 editor tests incl. the P0
  attack suite). Also fixed: the source printer now strips
  C0 control characters so editor/API values always round-trip.
- **Brief Builder / Create Website wizard.** `kelik brief` opens
  a localhost web form (photo upload included) that produces the
  same `brief.json` an AI agent would: business facts, services
  and prices, photos and reviews, colours and tone. Missing facts
  stay missing — no invented prices or statistics — and the same
  engine pipeline generates, repairs, QA-checks and verifies the
  site. The wizard is also the Create Website section inside
  Kelik Studio. See docs/BRIEF.md.
- **Design bar for templates and generated sites.** The built-in
  business/restaurant/portfolio/landing templates and the engine
  packs now ship a premium default design system: image-led
  heroes with gradient/particle treatments, elevated cards with
  borders/shadows/radius, stronger type hierarchy, alternating
  section bands, richer footers and honest photo placeholders.
  Generated heroes enable effects by default unless the brief
  opts out. `kelik build` now copies `images/` and `assets/`
  into the output so template photos serve without a manual step.
- **Effects (spec 3.11, §13.14).** `EFFECT PARTICLES|REVEAL|PARALLAX|GRADIENT`
  decorate SECTION/HEADER/FOOTER/DIV hosts behind their content:
  seeded particles with a hard budget (90 default, 160 per effect,
  320 per page; `RELAXED "reason"` opt-out recorded in the proof),
  a frame guard that reduces particle count under sustained slow
  frames, scroll reveal with a `WORDS` word-by-word mode,
  clamped parallax with overscan, and animated gradients whose
  stops are contrast-checked against the host text (KL3108).
  Effects are disabled under `prefers-reduced-motion`, content is
  fully visible without JavaScript, layers are `aria-hidden` and
  animate transform/opacity only, and the proof record lists
  kinds + budgets for `kelik verify` to recompute (KL3100–KL3108).
  Both targets: canvas draws particles in its render loop,
  reveals on viewport entry and offsets backgrounds by scroll.
- **FitLab interaction pack (spec 3.11, §13.15).** Video hero
  (`VIDEOBG`/`VIDEOPOSTER`/`VIDEOBYTES`, 6 MB budget warning),
  animated `COUNTER`s with final values in HTML, card-opened
  modals (`DIV ONCLICK "OPEN …"`), multi-step form wizards
  (`FORM STEPS` + `STEP` + pill multi-select fields, same
  DESTINATION/SEND taint rules, no-JS single long form),
  auto-advancing tabs with a progress line, peek carousels,
  mega-menu overlays, video lightbox + autoplay-on-view,
  sticky-split sections, cookie consent that gates analytics
  until accepted, back-to-top, numbered `STEPS`, `MOSAIC`
  image grids and hover-reveal cards — each with no-JS and
  reduced-motion fallbacks, proof claims and verify
  recomputation (KL3109–KL3120). Four new registry components:
  `process-steps`, `mosaic-gallery`, `stat-counters`,
  `consent-banner`.
- **Engine brief `effects` + `features`.** Briefs can request
  hero particles/gradient/parallax and section reveal
  (`effects`, KB1019) and the FitLab pack (`features`, KB1020:
  video hero, counters, peek carousel, modals, auto tabs,
  wizard, sticky locations, consent, back-to-top, steps,
  mosaic, hover cards, mega menu, video lightbox). Counter
  values and video files come only from the brief. QA gains
  eight checks: effects-reduced-motion,
  effects-particle-budget, effects-nojs-visible, effects-layout
  (animated layout properties only), fitlab-counter-final,
  fitlab-wizard, fitlab-consent-analytics, fitlab-video-poster.
  The MCP `kelik_generate` tool and language card document both
  fields.
- **3.10.1 footer-contrast fix ships in 3.11.0** (the 3.10.1
  publish was skipped): band-aware contrast, footer link
  inheritance, single proof-badge credit. See the 3.10.1 entry
  below for details.

## [3.10.1] - 2026-12-11

### Fixed

- **Footer text defects in generated sites.** Contrast checks
  (KL3051) and the proof's contrast pairs were measured against
  the page background only, so a footer link colour that passed
  on white shipped unreadable on a dark footer band (measured
  1.79:1 in the wild), and the header brand colour was rewritten
  grey by repair for the same reason. Contrast is now
  band-aware: element-rule, class and inline backgrounds of
  ancestor bands seed the measurement. Footer links inherit the
  footer band colour by construction (`footer a{color:inherit}`
  with 48px tap targets, on both targets), the proof records a
  `footer` contrast pair recomputed by `kelik verify`
  (pre-3.10.1 documents still verify), and the proof badge sits
  on the footer background instead of a body-colour seam. The
  engine no longer emits a duplicate "Website built with Kelik."
  line above the badge — the badge is the single credit, and its
  size figure is derived from the proof record at emit time.
  Engine QA gains five checks: footer-contrast, credit-single,
  badge-bytes, badge-seam and a browser footer-render probe.
  The badge link now points at kelik.zee-developers.co.uk.
  Regenerated grammar.json/TextMate (the `EFFECT` command was
  missing from both).

## [3.10.0] - 2026-12-11

### Added

- **Guarantees** (spec 3.10, §13.13): typed DATA (`RECORD` seeds
  type-checked against `FIELD` schemas incl. `ENUM`/`URL`/`IMAGE`;
  KL3077–KL3083, untyped DATA warns KL3080); accessibility proof
  (tap targets + form labels measured from the emitted document,
  verified by `kelik verify`); request budgets as hard errors with
  `RELAXED "reason"` opt-out recorded in the proof
  (KL3085–KL3088); form destination routing (`DESTINATION`/`SEND`,
  KL3089–KL3092). Strict colour (KL3093) and length (KL3026)
  validation — malformed values like `#0B6E4` or `17pixels` are
  compile errors with fixes, never passed through. Local-link
  checking (KL3094 project error / KL3095 single-file warning).
  The benchmark seeded-error trial now catches 10/10 (was 7/10).
- **Developer experience** (spec 3.10, §13.11): `kelik lsp` /
  `kelik-lsp` language server (diagnostics with quick fixes,
  hover, completion, formatting; zero runtime deps); `kelik fmt`
  canonical formatter (`--check`, `--json`, stdin; idempotent,
  comment-preserving); fixable diagnostics print a
  yours → fixed snippet in CLI and MCP explain; VS Code
  extension rebuilt as an LSP client with 29 snippets
  (kelik-2.1.0.vsix packaged, Marketplace publish pending).
- **Ecosystem** (spec 3.10, §13.12): component registry —
  `kelik add` installs tested COMPONENTs (built-in: navbar,
  hero, pricing, reviews, gallery, faq, contact-form, footer)
  into `components/`, recorded in kelik.json; remote https
  registries supported (KL4080–KL4082). `kelik new` scaffolds
  business/restaurant/portfolio/landing projects that build and
  verify out of the box (KL4083). Playground share links:
  `Copy share link` encodes source into the URL hash.

### Changed

- `DataNode.records` is now a required AST field.
- package.json homepage points at kelik.zee-developers.co.uk;
  package-lock.json regenerated (version test now asserts
  package.json == package-lock.json == COMPILER_VERSION).

## [3.9.0] - 2026-12-11

### Added

- **Kelik MCP server** (spec 3.9, §13.10): `kelik mcp` and the
  standalone `kelik-mcp` bin serve the Model Context Protocol
  over stdio (JSON-RPC 2.0, hand-rolled — zero new runtime
  dependencies; protocol revisions 2024-11-05 / 2025-03-26 /
  2025-06-18 negotiated). Tools: `kelik_grammar` (language card
  generated from the compiler's grammar tables), `kelik_compile`
  (source or project file map → proof summary + structured
  diagnostics with machine-applicable fixes; never partial
  success), `kelik_verify`, `kelik_explain`, `kelik_generate`
  (brief → generate → repair → QA), `kelik_repair`, `kelik_qa`.
  Resources: `kelik://card`, `kelik://grammar`. The server is
  fully local — no network calls, no file access beyond given
  inputs; QA browser checks only on explicit request. Guide:
  `docs/MCP.md`. No language changes; grammar.json changes only
  in `specVersion`/`compilerVersion`.

## [3.8.1] - 2026-12-11

### Fixed

- **CLI bin invocation**: `npx kelik` and globally installed bins
  were silent because the entry-point guard compared
  `import.meta.url` with the unresolved symlink path in
  `process.argv[1]`. The guard now resolves the real path first.

### Added

- **CODE style overrides**: block-form `CODE` accepts `CLASS` /
  `SIZE` / `PADDING` / `COLOR` / `BACKGROUND` / `RADIUS` /
  `LINEHEIGHT` / `FONT` / `MARGINTOP` / `MARGINBOTTOM` lines, so a
  code window can shrink on small screens (class `MOBILE` variants
  included). HTML emits the class on the `<pre>`/code window;
  canvas carries `sz`/`szS`; unknown class is KL3043; the printer
  round-trips the lines.

### Fixed

- **Spacing system** (site spacing audit): SPACING flow margins no
  longer add trailing space after a container's last block
  (`:last-child` margin zeroed), so padded cards and sections stay
  symmetric; table header cells follow the CELL rule's padding;
  sidebar defaults to inset panel padding (24px/12px, SIDEBAR
  PADDING honoured) with 44px-tall links and a 32px content gap;
  playground chrome aligned to the 8-point spacing scale.
- **Device matrix** (320–1920px + landscape): tables scroll inside
  their own box on phones instead of overflowing the page; the
  mobile header fits one row at 320px; playground controls meet
  the 44px tap-target minimum; the canvas fixed-header brand and
  tagline are measured at their rendered size and shrunk to one
  line (burger space reserved, SZ override cleared) instead of
  wrapping and clipping inside the header band.

## [3.8.0] - 2026-12-10

Website Builder ecosystem + full-stack data release (language
spec 3.8). Kelik grows from a language + engine into a website
builder: visual editing, reusable components, four database
backends and a generated admin dashboard over the same
`.kelik` source. Architecture: docs/BUILDER.md.

### Added

- **Components**: `COMPONENT "Name"` with `PROP` declarations
  (`REQUIRED`, defaults), `{{prop}}` substitution and one
  `SLOT`; `USE "Name"` with prop lines + slot children.
  Compile-time expansion (KL3070–KL3072, did-you-mean fixes),
  printer round-trip, both targets.
- **DATASTATS**: `COUNT`/`SUM`/`RECENT` aggregate panels on
  every backend (KL3075); mirror/proof-safe labels.
- **MySQL/PostgreSQL connectors**: `DATA … MYSQL|POSTGRES`,
  `ACCOUNT LOGIN "api"`, dialect DDL generation, a generated
  serverless API (Vercel/Worker) with parameterized queries,
  HMAC token auth, PBKDF2 password verification, PERMIT
  enforcement, PRIVATE-field stripping, queue moderation and
  `/stats` aggregates; `kelik db create|migrate|status
  --backend mysql|postgres`, `kelik db user add`. Credentials
  only in the API environment (KL3073–KL3074).
- **Admin generator**: `kelik admin` emits a role-gated
  dashboard as Kelik source (stats, editable searchable
  tables, pending queue, add forms) for GitHub, Supabase and
  SQL backends; E2E-tested (login → approve → stats).
- **Kelik Studio**: visual editor in `studio/` (multi-page
  projects, palette + drag-reorder, breakpoint preview,
  property panel, brief → generate, repair/QA/deploy, data
  panel + API docs, role simulator) over deterministic AST
  round-trips; `studio/dist` is the deployable build.
- **Full-stack data depth** (SPEC §13.8): relations and joins
  (`FIELD … RELATION "customers"` with `ONDELETE
  RESTRICT|CASCADE|SETNULL` → real foreign keys on Supabase,
  stored ids resolved client-side on GitHub; relation pickers
  in forms; `JOIN "customers.name"` via PostgREST embedding);
  per-user permissions (`ROLES`, `PERMIT "READ
  owner-row,owner,staff"` matrices compiled to RLS policies,
  `FIELD … OWNER` defaulting to `auth.uid()`, `ENCRYPTED
  PERUSER` per-user keys vs the shared-password model);
  backend logic (`FUNCTION` Edge Function scaffolds with typed
  rows, auth checks and FIELD-derived validation, `ON INSERT
  … CALL` pg_net triggers, `SCHEDULE` pg_cron jobs); public
  API surface (`API "menu" PUBLIC` column-restricted views +
  generated `API.md`); server-side `PAGE`/`SEARCH`/`SORT`/
  `FILTER` queries with generated indexes and honest
  GitHub-vs-Supabase scale guidance. Diagnostics KL3063–KL3066;
  the restaurant demo now exercises all of it (customers
  relation, owner-row isolation, joined boards, pagination,
  confirmation function, daily-report schedule, public menu
  API) with a mock E2E proving join display + ownership
  isolation + pagination (`tests/fullstack.test.ts`).
- **Robustness pass**: `docs/ROBUSTNESS.md` feature audit.

### Fixed

- `applyFix` public export restored (documented but missing).
- A `DATAFORM` with a `CHOICE` field failed `kelik verify`
  (visible-hash): select options are visible text but were
  missing from the proof's label list. Fixed for `CHOICE`
  options and relation-picker placeholders.
- Grammar artefacts (`grammar.json`, TextMate) regenerated —
  they had drifted behind the grammar source.
- Block links (`a.k-link`) get a 44px minimum height so
  generated sites pass the engine QA tap-target check again.
- **Polish pass (live-site feedback)**: focus indicators are
  keyboard-only by default in both targets — pointer/mouse/
  touch activation paints no outline or border (HTML
  `:focus:not(:focus-visible)` reset + tap-highlight removal;
  canvas input-modality tracking), while Tab keeps the ring
  (WCAG 2.4.7). New `FOCUSRING "always"` opt-in forces the ring
  for pointer users. Wrap-mode carousels now animate next/
  previous with the same 450ms ease-out transform as nowrap
  ones (previously an instant jump); drag release and
  auto-advance animate too. The canvas Reader toggle is no
  longer a floating button — visually hidden until keyboard
  focus or while Reader view is active. Fixed a style-field
  collision where `STICKY` leaked into the text-stroke channel
  and rendered sticky-header text hollow (brand names invisible
  on dark headers). Canvas runtime guards `performance.now` for
  older engines. Backdrop blur (glass header/cards) now renders
  through a quarter-resolution offscreen instead of a full-res
  filter pass per scroll frame, and the sticky overlay refreshes
  after scrolling settles — WH home scroll at DSF2 in headless
  Chromium improved from p95 200ms to p95 50ms (DSF1: 60fps).
  Fixed HTML proof tokens for structured slide captions
  (NAME/RESULT/DATE/TAG were missing, failing `kelik verify` on
  structured carousels).

## [3.7.0] - 2026-12-10

AI Website Generation Engine + safe interactions + Supabase backend release
(language spec 3.7; the engine landed as spec 3.6 in the same
cycle). Kelik is
now an engine, not just a language: an agent writes a business
brief and the engine generates, repairs, QA-checks and deploys a
complete website — deterministically, with the compiler unchanged
in spirit. Spec 3.4 (STYLES/CLASS styling system) and 3.5
(multi-page projects, working forms, integrations) shipped in the
same cycle and are documented in SPEC §12.

### Added

- **Supabase backend + payments (spec 3.7, SPEC §13.7):** Kelik
  Data gains a second backend behind the same language —
  `DATA "orders" SUPABASE "https://ref.supabase.co"` with
  `ACCOUNT LOGIN "supabase"`. `kelik db create --backend
  supabase` generates a deterministic Postgres migration (typed
  tables incl. new `MONEY`/`BOOL`/`CHOICE` field types,
  row-level-security policies, owner/staff/kitchen roles,
  realtime publication, atomic `ACTION` RPCs), a Stripe webhook
  Edge Function snippet and a 3-minute setup guide, and records
  the connection in `kelik.json` (`supabase` field; anon key
  only). `SUBMIT "queue"` is the moderation queue
  (pending/approved/rejected/paid); `DATATABLE … LIVE TRUE`
  updates without refresh (Phoenix websocket + polling
  fallback); `ACTION`/`CALL`/`ROWCALL` run one atomic
  transaction (stock decrement that cannot oversell + order
  insert); `PAYMENT "stripe"` + `PAYBUTTON` check out through
  Stripe Payment Links with per-amount resolution and
  `client_reference_id` order binding — card data never touches
  Kelik. `PRIVATE` is server-enforced by RLS; `ENCRYPTED` adds
  client-side AES-GCM, and public submissions seal to the
  owner's `SEALKEY` (required for queue + ENCRYPTED, KL3058).
  Service-role keys are hard errors everywhere (KL3030).
  Diagnostics KL3057–KL3061; proof gains a `data-payments`
  claim. New example `examples/restaurant/` (menu, order queue,
  live kitchen board, sell-item RPC, Stripe button) with
  screenshots; 27 new tests incl. a mock-PostgREST browser E2E
  (order → approve → kitchen → sell → oversell refused → pay).
  The GitHub backend is unchanged.

- **Safe interactions (spec 3.7):** declarative interactivity with
  no arbitrary scripting, compiled to a small feature-gated
  runtime. `ID`/`HIDDEN`/`OPEN` element state; `BUTTON ONCLICK`
  verbs TOGGLE/SHOW/HIDE/OPEN/CLOSE/COPY/SHARE (also spelled
  `ON CLICK TOGGLE "id"`); widgets `TABS`/`TAB`, `ACCORDION`/
  `ITEM`, `MODAL`, `COUNTDOWN`, `OPENHOURS` (live open/closed
  badge, overnight ranges), `REVEAL` scroll-in animations
  (reduced-motion safe) and form-field `SHOWIF` conditional
  visibility (hidden fields never submit). HTML renders real
  ARIA wiring (WAI-ARIA tabs, `aria-expanded`, native
  `<dialog>`); canvas renders focusable hit regions with
  arrow-key tabs/accordion, a focus-trapped modal, and Reader
  parity for all widget content. Diagnostics KL3047 (unknown
  target/duplicate ID, did-you-mean fixes), KL3048 (invalid
  interaction spec), KL3049 (unreachable modal/ID). The proof
  record gains an `interactions` claim (kinds + count) that
  `kelik verify` re-derives from the document.
- **Accessibility hardening (spec 3.7):** missing `ALT` is now
  an error (KL3014; `ALT ""` = decorative, machine fix included).
  New compile-time checks: heading order (KL3050; block-form
  headings accept SIZE/WEIGHT/COLOR/ALIGN/margin/FONT/CLASS
  overrides so the accessible level keeps its visual size),
  WCAG contrast
  with computed ratios and suggested passing colours (KL3051),
  44px tap targets (KL3052), landmarks (KL3053), accessible
  names (KL3054). Skip-to-content link and `:focus-visible`
  styles on every page, both targets. New `kelik a11y` report
  command (`--json`, `--strict`); EXPLAIN gains Interactions and
  Accessibility sections plus KL3047–KL3055/KL3062 guidance.
- **Asset pipeline + fonts (spec 3.7):** `kelik assets` scans
  referenced images and writes responsive variants (webp + jpg
  at 480/960/1440, quality 80, never upscaled; optional `sharp`
  dependency) plus `kelik-assets.json`. Compiles auto-load the
  manifest (`--assets` to override): HTML emits
  srcset/sizes/width/height (first image eager, rest lazy),
  canvas picks the nearest variant by viewport×DPR. Typical-
  variant bytes count toward the BUDGET contract and the proof
  `assets` claim; a referenced image missing from the manifest
  warns KL3062. `FONT` declarations: self-hosted woff2/woff/ttf/
  otf with `font-display: swap` + preload, or opt-in
  `google:Family:400,700` (KL3055 when invalid); canvas gates
  first paint on declared fonts (800ms cap).
- **Engine (`src/engine/`):** brief format + validation (`KB####`
  diagnostics by JSON path), deterministic generation from five
  industry packs (driving-school, trades, restaurant, salon,
  generic-business) producing a full project (layout, tokens,
  classes, 5 pages, working form, LocalBusiness schema,
  sitemap/robots, `TODO.md`), the repair loop over compiler
  machine fixes, deterministic visual QA (static checks +
  headless-browser screenshots at 1300px/390px with fixed
  overflow/tap-target/contrast thresholds), deploy helpers
  (Vercel CLI / GitHub Pages workflow, tokens never handled), and
  an MCP-style agent tool manifest.
- **CLI:** `kelik brief validate`, `kelik generate`, `kelik
  repair`, `kelik qa`, `kelik deploy`, `kelik tools`.
- **API:** `generateSite`, `repairProject`, `qaProject`,
  `validateBrief`, `deployProject`, `buildToolManifest` — the
  Kelik Studio groundwork (docs/ENGINE.md).
- **Honesty rule:** prices and facts come only from the brief;
  missing data becomes TODOs and honest placeholder copy, never
  invented claims. Low-contrast brand colours are darkened
  deterministically and reported.
- **Renderer tap targets:** nav/brand links carry padding to the
  44px target height, form fields are at least 48px, mobile
  header pills 44px — so generated sites pass the QA thresholds.
- **Docs/demo:** SPEC §13.6, docs/ENGINE.md, docs/engine-tools.json,
  tutorial chapter "AI Generation Engine", worked example in
  examples/engine-demo/ (brief → site → repair log → QA report).
- **Multi-page projects (spec 3.5):** `INCLUDE "partials/x.kelik"`
  partials (nesting, cycle detection KL3038, diagnostics that name
  the partial's file and line), layout files (`LAYOUT "main"` +
  `SLOT "content"`, page settings win per property, KL3039),
  `PAGES` navigation generated from the kelik.json page list with
  active-state marking (`nav: false` pages are built but
  unlisted), design tokens (`TOKEN "name"` resolved from
  kelik.json `tokens`, unknown token = KL3040), and
  `kelik build --target/--out` for a second target copy. Worked
  project: `examples/multi-page/`; the WH showcase site migrated
  to one shared layout with byte-identical scenes. Tutorial
  chapter "Kelik Multi-Page Sites".
- **Working forms (spec 3.5):** `FORM ACTION "web3forms"` (or any
  https endpoint; http localhost for tests) with
  `KEY`/`SUBJECT`/`SUCCESS`/`ERROR` props, a `botcheck` honeypot
  that silently drops bots, and loading/success/error states —
  success only on a confirmed 2xx, never faked. No ACTION or a
  placeholder key = KL3041 warning and an honest "not connected"
  message on both targets (the canvas draws the status line and
  announces it through the mirror's aria-live region). The
  Web3Forms key may live in kelik.json `forms.web3formsKey`
  (public by design). Proof claims endpoint hosts; `kelik verify`
  checks `form-endpoint`. Tutorial chapter "Kelik Forms" covers
  delivery.
- **Integrations (spec 3.5):** `ANALYTICS "G-…"` (GA4 gtag,
  KL3042 on malformed ids) and a `BUSINESS` block → schema.org
  LocalBusiness JSON-LD (allowlisted types, sorted keys,
  undeclared facts never invented), both covered by the
  `integrations` proof claim.
- **Kelik Data sealing (spec 3.5):** PR submissions encrypt
  PRIVATE fields to the owner's X25519 `sealKey` (ephemeral
  X25519 → HKDF → AES-GCM) before any branch exists — no
  plaintext window on branches; `kelik db sealkey|unseal`;
  `SECURITY.md` threat model; security tests prove no plaintext
  in branch payloads, tamper rejection and fail-closed wrong
  passwords.
- **Cross-browser smoke suite:** `npm run test:browsers`
  (Chromium/Firefox/WebKit, desktop + mobile) over the WH and
  Kelik sites — console errors, hero visibility, navigation, and
  form submission against a local mock endpoint. It caught (and
  now guards) a canvas bug where form status messages were set
  but never drawn.
- **Version consistency:** package.json, COMPILER_VERSION,
  grammar.json (now carrying `compilerVersion`), README, SPEC
  header, llms.txt, docs/AGENTS.md, CHANGELOG and bundled
  example headers must agree or the suite fails
  (`tests/version.test.ts`).

### Security

- **Kelik Data audit + hardening:** adversarial audit of the 3.3.0
  data layer (token handling, authentication, encryption,
  concurrent writes, GitHub API robustness) — full report in
  `docs/SECURITY-AUDIT-3.3.md`. Format v2 encryption (PBKDF2
  600 000, HKDF field/token key separation, AAD context binding,
  32-byte padding, strict fail-closed parsing; v1 stays readable
  and upgrades on owner sign-in); transactional verifier-checked
  sign-in with password policy, exponential backoff, read-only
  token mode and 15-minute auto-lock; monotonic record `rev`
  with deterministic conflict reporting, deletion tombstones
  (`kelik db compact`) and a browser offline write queue;
  repository visibility re-checked before every write;
  repository JSON sanitized (prototype-pollution and
  type-coercion defences, size caps); `SEALKEY` pin (KL3056);
  `kelik db rotate-password`. Every fix carries an adversarial
  test (`tests/data-security.test.ts`); `kelik verify` now
  requires the v2 runtime markers and rejects `innerHTML` sinks
  in the data runtime.

## [3.3.0] - 2026-12-10

Kelik Data release (language spec 3.3): GitHub-as-Database. A page
can carry a real database with no server — records live as JSON in
a GitHub repository and the compiled page is the client. Additive:
pages without `DATA` compile byte-identically apart from proof
version fields.

### Added

- **Language:** `ACCOUNT` (`LOGIN "github"`), `DATA "table"
  GITHUB "owner/repo"` with `FIELD "name" TYPE [PRIVATE]
  [REQUIRED]` lines, `DATATABLE` (TITLE, EDITABLE) and `DATAFORM`
  (TITLE, SUBMIT, BUTTON) views. Storage: `schema.json` +
  `data/<table>.json` in the repo, Contents API with SHA
  optimistic concurrency and bounded merge-retry.
- **Compiler-enforced encryption:** `PRIVATE` fields are AES-GCM
  encrypted in the browser (PBKDF2, 210k iterations, key from the
  sign-in password). PRIVATE + public repository fails the build
  (KL3033; `kelik.json` visibility wins over the source `REPO`
  prop, runtime re-checks). A token in source is KL3030; writes
  require `ACCOUNT` (KL3034). New diagnostics KL3030–KL3037, all
  with machine fixes where a source edit can repair them.
- **Moderation:** `SUBMIT "pr"` opens a branch + Pull Request per
  submission; PRIVATE values seal automatically on the owner's
  next sign-in. Offline reads use a local cache with an honest
  banner. All record text renders via `textContent`.
- **CLI:** `kelik db create|migrate|status` (token from
  `KELIK_GITHUB_TOKEN` or a masked prompt; never written to disk).
  `kelik.json` gains a `data` connection field (no secrets).
- **Proof:** `data` claims (per-table schema SHA-256, PRIVATE
  count, submit mode); `kelik verify` recomputes them as
  `data-schema` / `data-encryption`. Canvas renders data panels
  as DOM overlays over reserved layout space; Reader view hides
  them and the mirror carries the static text. `window.KelikData`
  exposes the runtime API. EXPLAIN gains a Data section + check.
- 31 new tests (442 total): parsing, enforcement + fix repair,
  both-target compile/verify, determinism, encryption round-trip,
  SHA-conflict merge, PR construction, CLI db against a mock
  GitHub API.

## [3.2.0] - 2026-12-10

Native-scroll canvas release (language spec 3.2). Fixes the phone
scroll and icon problems reported on the live canvas sites: the
canvas no longer fakes scrolling. No new commands or diagnostics;
every 3.1 program compiles unchanged.

### Changed

- **Native document scroll.** The canvas is fixed to the viewport;
  the engine publishes the content height as the page scroll height
  (`body::after` spacer via `--kh`), so wheel, touch with momentum,
  scrollbar and keyboard scroll are the browser's own. Scroll redraws
  draw only the visible slice (off-viewport items culled), coalesced
  with `requestAnimationFrame`. `overflow-anchor:none` prevents
  scroll jumps when images load.
- **Overlay canvas for sticky chrome.** Sticky headers and the
  CALLBAR render on a separate fixed overlay canvas (`#zo`) that
  redraws only on its own state changes; scrolling costs the browser
  compositing plus one culled slice redraw. The overlay fills the
  header/callbar strips with the page background first, so scrolled
  content no longer bleeds through translucent header bands.
- **Touch:** `touch-action: pan-y` (native vertical scroll, no
  `touchmove` hijack). Carousel drags use Pointer Events with an
  8px direction lock — horizontal captures and drags the slides
  (neighbours pre-drawn under a clip, 40px release threshold,
  auto-advance pauses 9s after a manual swipe); vertical releases
  to scroll. Taps are suppressed when the pointer moved >10px or
  the page scrolled since pointer-down.
- **Sharpness:** backing-store DPR capped at 3 and re-read on
  resize; SVG images supersampled through a 512px blob rewrite
  (layout keeps natural size) so WebKit phones render icons sharp.
- **Fixed-height boxes** centre content that fits their `HEIGHT`
  instead of growing past it (icon chips were rendering 52×66 with
  dead space; they are 52×52 with the icon centred).
- Reader view preserves the canvas scroll position across toggles
  and its button shrinks on small screens.
- `window.__kelik.stats()` reports draw counts (draws, scrollDraws,
  mainItems, overlayItems, contentH, hdrH) for scroll verification.
- Plain canvas page: 17,889 bytes (3.1: 17,070) — new runtime code
  is feature-gated so the 20KB budget contract still holds.

## [3.1.0] - 2026-12-10

Mobile parity + renderer quality release (language spec 3.1).
Phones are first-class: the same blocks rearrange under 760px on
both targets. No 3.0 program becomes an error; new constructs are
opt-in (ACCENT, CALLBAR, CODE chrome, INLINE).

### Added

- **Mobile navigation.** A `HEADER` holding a `NAV` collapses to a
  hamburger button under 760px (canvas tap-toggle panel; HTML
  checkbox pattern, no JavaScript). Header pill CTAs stay reachable
  inside the open panel; the brand shrinks/wraps instead of
  clipping; Escape closes open menus; the mirror and Reader view
  expose the same links.
- **`ACCENT` heading segments.** Block-form headings
  (`H1` / `TEXT "..."` / `ACCENT "DRIVE." "#0b4fc0"` / `END`)
  colour part of a heading on both targets. The plain `TEXT`
  remains the mirror/proof/accessibility string. Invalid segments
  report **KL3028** with a machine-applicable fix.
- **`CALLBAR`.** A mobile-only bottom-fixed Call/WhatsApp bar
  (2–4 LINK/BUTTON children, direct BODY child) on both targets;
  misuse warns **KL3029**. The mirror renders it as a
  "Quick contact" nav landmark.
- **Collapsible SIDEBAR.** Under 760px the sidebar becomes a
  "Chapters" toggle bar, collapsed by default, instead of a link
  dump pushing the article down. Standalone NAV bands flow as
  wrapping chips on mobile.
- **CODE window chrome.** Block-form `CODE` with `TITLE` and
  `HIGHLIGHT TRUE` renders a title bar and syntax-colours Kelik
  keywords, strings, comments and numbers (theme-aware on dark
  code backgrounds). Plain `CODE` is unchanged.
- **`INLINE` links/buttons + chip flow.** Runs of pill links or
  `INLINE TRUE` links/buttons flow into wrapping rows instead of
  stacking one per line. `COLUMNS` with fixed-width children flows
  like badges (shrinking pairs to fit two per row); four plain
  children become a 2×2 grid on mobile.
- **Equal-height columns.** Card bands that start at a column top
  stretch to the row height on canvas (HTML grid already did).
  Nested columns get tighter band padding (16px) for a consistent
  spacing rhythm; band padding is uniform (24px), cards 20px.
- **CODE wrapping.** Canvas CODE wraps long lines (continuation
  indented); HTML already scrolled. No clipped code text at 390px.
- **Hero overlay anchoring.** A negative-MARGINTOP card over a
  cover image is anchored so its bottom sits 16px above the
  image's visual bottom at any width (no empty gap below the
  card); cover images cap at 1.2× their width on mobile.
- **Reader-view button** now lives bottom-right with a shadow on
  all widths (above the CALLBAR on mobile) instead of overlapping
  the header brand.
- **Tap targets** for pills/buttons are at least 48px tall;
  table headers get button-colour contrast and zebra rows work
  on dark themes; heading scale retuned (H1 2.35×, H2 1.75×,
  H3 1.3× base).
- New tutorial chapter "Kelik Mobile" and `examples/mobile.kelik`.

### Changed

- More canvas runtime chunks are feature-gated (box layout, chip
  flow, video, quote, code highlighting): the plain canvas page
  shrank from 18,647 B to 17,070 B despite the new features.
- `examples/budget.kelik` budget raised 20 KB → 26 KB (the 3.1
  runtime carries the mobile menu and Reader chrome).

## [3.0.0] - 2026-12-10

Layout parity release (language spec 3.0, **breaking** per §12):
Kelik pages can now match real-world designs — full-bleed bands, a
configurable content column, multi-column card grids, carousels,
sticky headers, photo heroes and per-component styling — on both
targets. The breaking change is a rendering default (bands bleed;
the HTML column defaults to 860px); no 2.x program becomes an
error, and KL3016/`kelik migrate` name the remedies.

### Added

- **Full-bleed bands.** A page-flow `HEADER`/`SECTION`/`FOOTER`
  with `BACKGROUND` or `BACKGROUNDIMAGE` spans the full viewport
  width with content in the centred column (canvas band rect
  `x=0, w=viewport`; HTML band element + inner `.wrap`). `MAIN` is
  transparent for band flow; bands nested in a `DIV`, a `COLUMNS`
  column or the sidebar main column render as inset boxes — the
  documented way to keep the pre-3.0 look.
- **`COLUMNS`.** 2–4 `DIV`/`SECTION` children in equal widths with
  a `GAP` gutter (default 24px) at ≥760px, stacked below; row
  height is the tallest column. Mirror, focus and edit order follow
  column order. Wrong counts/children warn KL3025 and still render.
- **`CAROUSEL` + `SLIDE`.** Slides (`SOURCE`/`ALT`/`CAPTION`, with
  `"Name — rest"` caption titles), prev/next arrows, dots,
  five-second auto-advance pausing on hover/focus, keyboard arrows
  when focused, uniform cover `HEIGHT`, `VISIBLE "1"`–`"4"` slides
  per view. HTML uses a scroll-snap track + a small runtime counted
  in parts/budget; the mirror lists slide alts/captions in order.
- **Container instance props.** Leading style lines inside a
  container style that one instance, overriding its element rule —
  distinct hero/card/CTA sections without classes.
- **Content width.** Page-level `STYLE WIDTH` (px, 480–1600,
  default 860) drives the canvas column, HTML `.wrap` and the
  sidebar main column. Out-of-range values are KL3026 with a fix.
- **Component styling.** `PADDING` (1–4 lengths), `MARGIN`/
  `MARGINTOP`/`MARGINBOTTOM`, `RADIUS`, `BORDER`, `SHADOW` presets
  (`"none"`/`"card"`/`"soft"`), `ALIGN`/`SIZE`/`LETTERSPACING`/
  `TRANSFORM` text contexts, heading margins, responsive heading
  scaling below 760px, `linear-gradient(...)` backgrounds, and
  `HEADER STICKY "true"` (canvas pins band + hit regions; HTML
  `position:sticky`).
- **Hero pattern.** `BACKGROUNDIMAGE` + `OVERLAY` (colour with
  alpha, or `"dark"`/`"light"`) + `BGALT`; children render over the
  cover image. Missing `BGALT` warns KL3027.
- **Image sizing.** `IMAGE RADIUS` (rounded corners both targets),
  `HEIGHT` cover semantics with `POSITION "top"|"center"|"bottom"`,
  aspect-preserving default within the column; invalid sizes are
  KL3026. The caption pattern (IMAGE then TEXT) is documented.
- **Buttons and pill links.** `BUTTON VARIANT "outline"|"pill"`,
  `BACKGROUND`/`COLOR`/`WIDTH` props (`WIDTH "full"` stretches);
  `LINK` with `BACKGROUND` renders as a pill call to action for
  `tel:`/`https:` actions.
- **Diagnostics KL3025–KL3027** (layout placement, invalid sizes
  with fixes, hero without `BGALT`), plus `kelik migrate` layout
  notes and KL3016 2.x→3.0 guidance. Proof verification counts
  carousel slides and hero backgrounds as images, and proof text
  tokens ignore `aria-hidden` control glyphs.
- **`examples/layout.kelik`** — sticky header, photo hero,
  three-column cards, carousel, rounded cover image, `WIDTH
  "1100px"`; screenshots in `docs/screenshots/layout-*.png`.

### Changed

- **Visual breaking change:** background bands bleed (see above);
  the HTML content column defaults to 860px (was 1100px). Golden
  hashes were recaptured at 3.0 for this documented reason.
  Example `// kelik:` headers moved to 3.0 so the examples compile
  warning-free (content unchanged).
- Canvas runtime chunks (columns, carousel, sticky, hero
  backgrounds, pill links, gradients, box styling) are
  feature-gated: plain canvas is 18,913 B (was 16,655 B), plain
  HTML 1,484 B (was 1,409 B); tutorial canvas 32,711 B (was
  27,576 B), tutorial HTML 6,086 B (was 5,743 B).
- `grammar.json` + TextMate grammar regenerated (spec 3.0, 32
  commands, 46 properties).

### Fixed

- WH acceptance-parity fixes found by rebuilding a real site:
  canvas letter-spacing no longer leaks between text runs (nav
  measurement was corrupted by a letterspaced tagline); canvas nav
  links are no longer underlined; a leading header logo no longer
  pushes the brand heading below it; carousel slides centre-crop
  like the HTML target; canvas form fields follow the page theme,
  clip their text and widen to 560px; HTML cover images and
  first-view carousel slides load eagerly with synchronous decode
  (lazy heuristics left hero photos unpainted) and render as
  blocks; a negative `MARGINTOP` overlap is positioned in HTML so
  its background paints above the overlapped photo.

### Notes

- 387 tests passing (was 360): `tests/layout.test.ts` (26 tests —
  grammar/semantic KL3025–KL3027, HTML grid/band/carousel/sticky/
  cover assertions, canvas scene + vm runtime geometry at 1300px
  and 420px, focus/edit order, proof verification and determinism).
  Version-assertion tests updated 2.3 → 3.0; the 2.x KL3016
  full-bleed warning is covered.
- Known limits: columns are equal-width only; no hamburger/mobile
  call-bar construct (nav wraps); headings are single-colour (no
  inline accent spans); canvas text uses system font metrics
  (Arial Narrow falls back to Arial/system-ui); backdrop blur and
  text-stroke outlines are not expressible. The WH Driving School
  acceptance rebuild (`~/workspace/wh-driving-kelik`) records the
  remaining visual differences honestly.

## [2.3.0] - 2026-12-10

Voice authoring release (language spec 2.3, **additive** per §12):
Kelik can now be authored by speaking commands. A deterministic,
rule-based transcript parser turns spoken-style commands into
Kelik source — no LLM, no network, works offline. No commands,
properties or `KL####` diagnostic codes are added (`grammar.json`
changes only in `specVersion`); no existing program changes
meaning and compiled output is unchanged apart from proof version
fields.

### Added

- **`kelik voice`.** `kelik voice --transcript <file|->` (or a
  positional transcript file) reads a spoken-style command
  transcript — one command per line or sentence-separated,
  case-insensitive, punctuation-tolerant — and writes Kelik
  source (`<title-slug>.kelik`, `-o` to choose, `--stdout` to
  print). The generated source is checked internally and the
  result reported. Exit codes: 0 = every command understood and
  the source checks clean; 1 = partial success (skipped lines
  reported with reasons and the closest understood command,
  source still written) or the generated source failed check;
  2 = usage error. `kelik voice --help` lists every command.
- **Spoken grammar.** Page creation + description; headings (H1
  first, then H2; "big" = H1, "small" = H3); paragraphs; buttons
  ("dark button" → `VARIANT "dark"`); links in both word orders
  with spoken URLs ("example dot com slash menu") under the URL
  allowlist; lists (consecutive items group; "items a, b and c"
  adds a whole list); images with **required** alt text (missing
  alt is a helpful skip, never a silent `KL3014` page); contact
  forms (name/email/message + submit) and inferred-type form
  fields with unique `INPUT NAME`s; sections; tables with rows;
  style commands (heading/button/link/paragraph/text colours and
  background — colour names map to documented CSS hex values,
  literal hex accepted, button text colour chosen for contrast);
  `use the canvas` → `TARGET`; `set a budget of 20 KB` → `BUDGET`
  (digits, English words, Zarvik numbers).
- **Zarvik aliases.** `keli page …` (create verb), `zena`
  (name), `bera` (book), `miri` (speak — command introducer),
  `lumi` (go — links), `vidi` (see — images) and Zarvik number
  words in budgets. Every alias is a real Guide v1.0 word with
  its guide meaning cited in docs/VOICE.md (including the honest
  note that the guide lists *keli* = "to learn" while Kelik's
  name/voice verb uses the project's "create/build" sense —
  reconciliation is a Guide v1.1 decision). English stays
  primary; no words were invented.
- **`voiceToKelik(transcript, options?)` API** returning
  `{ source, diagnostics, skipped: [{ line, text, reason,
  suggestion? }], ok, partial, commands, title }`. Voice
  diagnostics use `KV####` codes (`KV1001` unknown command,
  `KV1002` missing/invalid detail, `KV1003` default-title note)
  with transcript spans; `KL####` diagnostics from checking the
  generated source follow. Deterministic; never throws.
- **docs/VOICE.md** — the three authoring paths, documented
  honestly: (1) command transcripts (this release), (2) real
  microphone listening in Kelik Studio via the Web Speech API
  (integration contract: final-results-only transcripts,
  `voiceToKelik()` / `kelik voice --transcript - --json` entry
  points, error JSON shape, browser availability + typing
  fallback — Studio itself is not built yet), (3) free-form
  intent ("make a website for my bakery…") as the AI-agent path
  with a worked intent → Kelik → check example. The parser does
  not understand descriptions; agents do.
- **Example:** `examples/voice-demo.txt` (16-command transcript)
  and the exact `examples/voice-demo.kelik` it generates
  (checks clean; compiles to 3,748 bytes inside its 20KB
  budget).

### Notes

- 360 tests passing (was 323): `tests/voice.test.ts` (37 tests —
  transcript fixtures for title/headings/list grouping/form
  shape/style colours/TARGET/BUDGET, generated source passes
  check for every fixture, unknown-command suggestion quality,
  partial success, Zarvik alias fixture, stdin mode, `--json`
  shape, API shape). Version-assertion tests updated 2.2 → 2.3.

## [2.2.0] - 2026-12-10

EXPLAIN + i18n release (language spec 2.2, **additive** per §12):
the compiler can now describe a page in plain English and speak
diagnostics in more than one language. No commands, properties or
diagnostic codes are added (`grammar.json` changes only in
`specVersion`); no existing program changes meaning and compiled
output is unchanged apart from proof version fields.

### Added

- **EXPLAIN mode.** `kelik explain page.kelik` prints a
  plain-English walkthrough: page summary (title, description or
  "no description — add one for Google", target + why, budget
  status or both targets' sizes, reading time), one sentence per
  top-level block, the H1→H2→H3 outline, forms inventory (fields
  with type/required, submit label), links inventory (internal vs
  external, duplicates and empty-text links flagged), style
  summary with WCAG contrast ratios (the proof record's pairs),
  accessibility/SEO checks, and diagnostics with "what to do"
  guidance. Suggestions (≤5) come only from checks that actually
  failed — missing DESCRIPTION, heading skip, a measured
  low-contrast pair, thin budget headroom, missing ALT/WIDTH,
  empty link text, an unrequired email field, canvas on an
  SEO-critical-looking page — each with the Kelik snippet that
  fixes it; a clean page gets "No suggestions — this page passes
  all checks". Explain is best-effort: a file with compile errors
  still gets a walkthrough of the recovered AST (exit 0 when a
  PAGE could be read). Try it:
  `kelik explain examples/zee-developers.kelik`.
- **`kelik explain --json`** — the same report as structured JSON
  (schema in SPEC §13.2: `file, title, description, target,
  targetSource, sizes, budget, outline, blocks, stats, forms,
  links, images, style, checks, suggestions, diagnostics, lang`),
  deterministically ordered. API: `explain()` +
  `renderExplainText()`.
- **i18n mechanism.** Message catalogs in `src/i18n/` keyed by
  stable IDs (diagnostic codes KL#### + `explain.*` strings).
  English is complete; Urdu (`ur`) is a stub locale (explain
  headings + KL1001/KL2002/KL3002/KL3009/KL3014/KL3022) proving
  the mechanism — Kelik is a world project, English first.
  `--lang <code>` on `check`/`compile`/`explain` (API:
  `compile(source, { lang })`); unknown codes are usage errors
  listing the available languages. Untranslated keys fall back to
  English, marked additively in JSON (`lang` + `fallback`);
  English JSON is unchanged in shape. Diagnostic templates keep
  the instance detail via `{message}`, and codes/spans/fixes are
  never localised.

### Notes

- The budget fixed-point test now searches on the canvas target:
  under 2.2.0 this page's html output has no exact
  bytes-equals-budget fixed point (at exactly 1,414 B the gzip
  fixed point needs convergence padding → 1,436 B; at 1,436 B it
  needs none → 1,414 B). Boundary semantics (bytes ≤ limit
  passes, over fails KL3022) are asserted on both targets.
- 323 tests passing (was 284): `tests/explain.test.ts` (walkthrough
  facts, suggestion triggers incl. heading skip / low contrast /
  budget headroom, clean-page silence, JSON schema + determinism,
  broken-file walkthroughs, CLI) and `tests/i18n.test.ts`
  (catalog completeness, Urdu localisation with detail preserved,
  fallback marking, `--lang` on all three commands, unknown-lang
  usage errors).

## [2.1.0] - 2026-12-10

Click-to-Edit release (language spec 2.1, **additive** per §12):
compiled canvas pages can be edited in the browser and saved back
as `.kelik` source through an exact source-span round-trip. No
existing program changes meaning; non-edit output is byte-identical
to 2.0 apart from proof version fields (golden-tested).

### Added

- **Click-to-Edit mode.** `kelik compile page.kelik --edit` (or
  `HEAD EDIT TRUE`, or `compile(source, { edit: true })`) emits an
  editable canvas page — default name `page.edit.html`. The page
  embeds its original source and a span map (box id → string-
  literal span + text) for every text-bearing element (H1–H3, P,
  TEXT, ITEM, CODE, CELL, LINK/BUTTON text, sidebar links).
  Clicking text opens an inline editor over the canvas region
  (Enter/blur commits, Esc cancels); a commit replaces exactly
  one string literal in the embedded source (proper `\"`/`\\`/`\n`
  escaping), shifts later spans, re-runs layout and redraws. A
  fixed toolbar offers **Save .kelik** (download updated source),
  **Copy source**, **Reset**, and a dirty indicator. Editing is
  text-only in v1 (no adding/removing blocks — stated in the
  toolbar tooltip and SPEC §7.1.9). Tab traverses interactive
  regions and editable text interleaved in reading order (the
  Milestone 0 focus order is preserved); Enter/Space on focused
  text opens its editor. `#edit=<boxid>` opens a box's editor on
  load. Try it: `kelik compile examples/edit-demo.kelik --edit`.
- **Edit mode selects the canvas target** (editing is a canvas
  feature): it overrides `TARGET "html"` / `--target html`, with
  a printed note (API: `editNote`). `kelik check --edit` measures
  budgets against the edit output; `kelik build` writes
  `<name>.edit.html` for EDIT TRUE pages.
- **`HEAD EDIT`** (boolean, spec 2.1) in the grammar tables,
  `grammar.json`, and the VS Code TextMate grammar. A string value
  is KL3010. AST nodes gain `textSpan` (leaf/inline-button
  literals) and props gain `valueSpan`.
- **API:** `CompileResult.edit` / `editNote` / `editSpans`;
  `applySpanEdit`, `escapeKelikString`, `unescapeKelikLiteral`,
  `shiftSpansAfterEdit`, `pageEditEnabled`, `buildSceneWithEdit`
  (the emitted runtime's span helpers are the same module's
  `EDIT_JS_HELPERS`, test-asserted identical in behaviour).
- **Example + screenshot:** `examples/edit-demo.kelik` (a bakery
  page built for editing) and `docs/screenshots/edit-mode.png`.

### Notes

- Edit pages carry a valid proof: `kelik verify` passes on the
  unedited edit page. After in-browser edits the proof no longer
  matches (by design) — recompile the saved `.kelik` source. The
  mirror/Reader view likewise show pre-edit text until then.
- Budgets apply to edit output with the edit runtime counted as
  the `edit-runtime` part: 9,237 B on the plain page (edit JS +
  toolbar + embedded source/span map; grows with source size),
  13,985 B on `edit-demo` (35,593 B total). KL3022 names it.
- 284 tests passing (was 264): `tests/edit-mode.test.ts` covers
  span mapping for every element kind, simulated round-trip edits
  (check-clean, recompiles with new text), escaping, sequential
  span shifting, EDIT TRUE / `--edit` target selection, proof
  verification, budget accounting, CLI naming/notes, and 2.0
  golden hashes proving non-edit output is unchanged. The edit
  runtime was also driven end-to-end in headless Chromium (open,
  edit with quotes, cell edit after span shift, Esc, Reset,
  Tab+Enter, save → recompile → verify).

## [2.0.0] - 2026-12-10

External-review release (language spec 2.0, **breaking**): the
default output target is now `html`, canvas accessibility is
upgraded, positioning is honest about SEO, and the editor/npm/
showcase groundwork lands. 1.x programs still compile; see
"Changed" for the one behavioural break and its remedy.

### Changed (breaking)

- **Default target: `canvas` → `html`.** A compile with no
  `--target` flag and no page target now emits semantic HTML/CSS.
  Target selection order: `--target` flag / `kelik.json` `"target"`
  > `HEAD TARGET` > `html`. Remedy for 1.x canvas pages: add
  `TARGET "canvas"` to `HEAD`. Compiling a 1.x file warns KL3016
  naming the change; `kelik migrate` reports it per file.
  `generate(ast)` and `runBench` defaults follow the same rule;
  `kelik.json` `"target"` is now optional (unset = page TARGET,
  then html) instead of defaulting to canvas.
- **SEO positioning.** Docs now claim *indexability* for canvas
  pages (mirror text identical to visible content, machine-
  verifiable via the proof record — explicitly not a Google
  guarantee) and no longer imply ranking equivalence with HTML.
  The HTML target is recommended for SEO-critical pages; ranking
  equivalence is under measurement via `examples/seo-test/`.
- Canvas element role `img` → `application` (it is interactive).

### Added

- **`HEAD TARGET`** (`"html"` | `"canvas"`, case-insensitive) pins a
  page's output target in source. Invalid values are **KL3024**
  with a machine-applicable fix; boolean values are KL3010.
  `grammar.json` gains the TARGET prop, `defaultTarget`, and the
  KL3024 code entry. API: `pageTarget()`, `resolveTarget()`.
- **Canvas Reader view:** a built-in toggle button swaps the canvas
  for the semantic mirror rendered visibly (text selection,
  find-in-page, screen-reader parity) and back — single content
  source, canvas target only (2,332 B, reported as the `reader`
  byte part). `#reader` opens in Reader view; `#focus=N`
  pre-focuses a focus region.
- **Canvas keyboard focus order:** interactive scene nodes carry a
  compile-time focus-order index in reading order; the runtime
  sorts hit regions by it. Tab/Shift+Tab traverse links, buttons,
  inputs and videos in reading order with a multi-ring drawn
  outline; Enter/Space activate; Tab past either end reaches the
  Reader view button. API: `buildScene()`, `focusOrder()`.
- **Mirror landmarks:** header/nav/main/footer/aside structure
  (loose content wrapped in `<main>`), `aria-current` on the active
  link, real `<button>`s and labelled `<input>`s in a `<form>`.
- **VS Code extension** (`editors/vscode/`): TextMate grammar
  generated from `grammar.json` (`scripts/gen-textmate.mjs`),
  snippets, and diagnostics via `kelik check --json`
  (`kelik.cliPath` setting).
- **Showcase:** `examples/showcase-driving-school/` — a four-page
  driving-school site in Kelik plus the same site hand-written in
  HTML/CSS/JS, with measured comparison in `docs/SHOWCASE.md`
  (474 vs 480 source lines; Kelik first page 4,096 B single-file
  vs 7,258 B three-file first visit; 3 KL3004 diagnostics caught
  and fixed during authoring).
- **SEO test assets:** `examples/seo-test/` — identical-content
  canvas/HTML pages with a Search Console indexability protocol.
- **npm release prep:** package metadata, `files` whitelist,
  LICENSE, `RELEASE.md` checklist. `npm pack` verified (175.8 kB
  tarball, 73 files); packed CLI smoke-tested. Not yet published.

### Notes

- Plain-page sizes: HTML 1,409 B (unchanged apart from proof
  version fields); canvas 13,599 B → 16,675 B (Reader view 2,332 B
  + landmark mirror + focus handling, all reported in `parts`).
- 264 tests passing (was 228): target selection, focus order,
  Reader view, showcase, SEO-pair equivalence, VS Code grammar
  coverage.
- **Site recompile note:** existing canvas sites (e.g. the Kelik
  tutorial site sources) must declare `TARGET "canvas"` in each
  page's `HEAD` to keep their canvas rendering under 2.0.

## [1.2.0] - 2026-12-10

Budget-contract release (language spec 1.2, additive over 1.1):
pages can promise a maximum weight, every output carries a
machine-verifiable proof record, and `kelik verify` checks it.
1.1 programs compile unchanged; their output gains the proof
record (~1.1 KB, measured and reported).

### Added

- **`HEAD BUDGET`** (string, e.g. `"20KB"`): a page-weight
  contract enforced per target. Decimal units (1KB = 1000 bytes;
  `KiB`/`MiB` binary, bare numbers are bytes). Over budget fails
  compilation with **KL3022** (actual bytes, budget, overage and
  the largest contributors — runtime/scene/mirror/CSS/body/proof/
  shell); within 10% warns **KL3023**. Malformed budgets are
  **KL3021** with a fix. `"budget"` in `kelik.json` sets a project
  default that a page `BUDGET` overrides; `kelik check --target`
  measures either target; `kelik bench` gains a Budget column.
- **Proof records.** Every emitted document embeds the same compact
  JSON in an HTML comment and `<meta name="kelik-proof">`: byte and
  gzip sizes, a deterministic build hash (SHA-256 of the document
  with the proof's volatile fields zeroed — tampering with any
  content byte or proof field breaks it), SHA-256 hashes of the
  normalised visible text and mirror text (equal = anti-cloaking,
  machine-checked), external-request count (distinct http(s)
  image/video URLs), accessibility checks (image ALT coverage,
  heading order, WCAG contrast ratios for the theme's colour
  pairs), budget compliance and badge presence. No timestamps:
  same input, byte-identical proof. `stats.proofBytes` reports the
  cost (1,053 B on the plain page).
- **`kelik verify <file.html> [--json]`**: recomputes every proof
  claim from the file itself — PASS/FAIL per claim, exit 0/1.
  Flipping a content byte fails the build hash; tampering with the
  proof fails its claims. `verifyDocument()` is exported for
  programmatic use.
- **`HEAD BADGE`** (boolean): `TRUE` renders a footer badge
  "Built with Kelik · {size} · verified" linking to the Kelik
  commands page, on both targets (drawn footer link + mirror entry
  on canvas). The badge's size text is a verified claim. Absent or
  `FALSE`, it costs zero bytes.
- `examples/budget.kelik`: budget + badge demo (14,957 B canvas,
  within its 20KB budget; 2,389 B html).
- Compile JSON/stats now include `budget`, `proofBytes`, the full
  `proof` record and per-part byte costs (`parts`).

### Changed

- Language spec version is now 1.2 (`grammar.json` regenerated;
  the printer emits `// kelik: 1.2`). Output sizes grow by the
  proof record: plain page 356 → 1,409 B (html), 12,506 →
  13,599 B (canvas); zee-developers 1,868 → 3,103 B (html),
  13,808 → 15,043 B (canvas). Test-suite byte budgets updated to
  include the proof cost.
- `kelik check` accepts `--target` (it codegens internally to
  measure budgets).

## [1.1.0] - 2026-12-10

Tutorial-layout release (language spec 1.1, additive over 1.0):
everything a W3Schools-style documentation page needs, on both
targets. 1.0 programs compile unchanged; `kelik migrate` reports
them compatible.

### Added

- **`SIDEBAR` container.** Chapter navigation: `H3` group headings
  and `LINK` items as a direct child of `BODY`. Canvas: left column
  (default 250px, `SIDEBAR` style `WIDTH`/`BACKGROUND`) with the
  remaining content flowing right of it at ≥760px viewport width;
  below that it collapses to a wrapping link row on a band. HTML:
  `<aside>` with matching CSS and a 760px media query.
- **`LINK ACTIVE` property** (boolean): marks the current page's
  link — filled highlight in a sidebar, bold elsewhere;
  `class="active"` + `aria-current="page"` on the HTML target and
  in the canvas mirror.
- **`CODE` leaf.** Monospace code box with a left accent border;
  `\n` separates lines; long lines clip on canvas and scroll on
  HTML (`<pre><code>`, fully escaped). Code text is included in
  the canvas mirror as `<pre>`.
- **Real tables.** `TABLE` now takes `ROW` containers of `CELL`
  leaves; the first `ROW` is the header (button-background header
  row, zebra body rows, proportional column widths on canvas;
  `<th>`/`<td>` on HTML). A `TABLE` without `ROW`s keeps the 1.0
  stacked rendering.
- **Header bands.** A `HEADER` with a style `BACKGROUND` renders
  as a full-width band on both targets: logo-scale headings,
  header `COLOR` text, and a following `NAV` right-aligned on the
  heading row when widths fit.
- **Section bands.** A `SECTION` with a style `BACKGROUND` draws a
  padded, rounded background band — note and example boxes.
- **`BUTTON VARIANT`** property: `"primary"` (default) or `"dark"`
  (`#282A35` background, white text) on both targets.
- **KL3020** (warning): misplaced structural command (`CELL`
  outside `ROW`, `ROW` outside `TABLE`, non-`ROW` child of
  `TABLE`, non-`H3`/`LINK` child of `SIDEBAR`, `SIDEBAR` not a
  direct child of `BODY`). Rendering falls back gracefully.
- `examples/tutorial.kelik`: a complete tutorial page exercising
  the new layout (canvas 22.7 KB, HTML 4.1 KB).

### Changed

- Language spec version is now 1.1 (`grammar.json` regenerated;
  the printer emits `// kelik: 1.1`). KL3016 now warns only across
  major versions or when a file targets a newer minor, since minor
  versions are additive.
- The canvas runtime now emits its sidebar/table/code/band layout
  code only when a page uses those features, so pages that do not
  stay near their 1.0 size (plain page 11,666 → 12,507 bytes; the
  tutorial page, which uses everything, is 22,683 bytes). The HTML
  target is byte-identical for pages using none of the new
  features (plain page still 356 bytes).

## [1.0.0] - 2026-12-10

First release of the Kelik language and compiler: a line-oriented
language for building lightweight websites, with AI agents as
first-class users.

Naming note: Kelik takes its name from "keli" — to create, to
build — in Zarvik, Zain's spoken-language project. Zarvik remains
the spoken language; Kelik is the programming language. The legacy
`// zarvik: X.Y` version header is accepted as an alias of
`// kelik: X.Y`.

### Added

- **Language (spec 1.0).** One command per line; `PAGE` with `HEAD`,
  `STYLE`, `BODY` and reserved `SCRIPT` blocks; leaves
  `H1`/`H2`/`H3`/`P`/`TEXT`/`ITEM`; containers
  `HEADER`/`NAV`/`MAIN`/`SECTION`/`FOOTER`/`DIV`/`LIST`/`TABLE`;
  prop blocks `IMAGE`/`LINK`/`BUTTON`/`INPUT`/`VIDEO`; `FORM` with
  `SUBMIT_FORM`/`OPEN_CONTACT` button actions; per-element style
  rules; `//` comments and a `// kelik: X.Y` version header.
- **Compiler pipeline.** Lexer → recursive-descent parser → typed AST
  (spans on every node) → semantic analyzer → code generation. No
  phase throws: every problem is a structured diagnostic with a
  stable KL code (KL1xxx lexer, KL2xxx parser, KL3xxx semantic,
  KL4xxx project), and output is null when any error occurred.
- **Canvas hybrid target (default).** A minimal HTML shell hosting a
  `<canvas>`; all layout and text are drawn by generated JavaScript
  with no HTML/CSS content elements. A visually-hidden semantic
  mirror (title/meta/JSON-LD plus text identical to the canvas
  content, clip technique rather than `display:none`, `<noscript>`
  fallback) keeps pages indexable and accessible without cloaking.
- **HTML target (`--target html`).** Lightweight semantic HTML/CSS:
  only-needed CSS rules, minified output, system fonts, lazy images,
  and JavaScript only when a button carries an action.
- **Deterministic output.** Same source + same options →
  byte-identical documents (no timestamps or randomness), with
  compile stats (bytes, gzip bytes, request count) for page-weight
  budgeting.
- **Agent-first layer.**
  - `grammar.json`: machine-readable language definition generated
    from `src/grammar.ts`, the single source of truth the semantic
    analyzer also imports — commands, props, required flags, value
    allowlists, children, examples, and the error-code table.
  - Structured diagnostics with machine-applicable fixes
    (`fix: { description, edits }`) for unclosed blocks, missing
    leaf strings, END mismatches, missing required props,
    `javascript:` URLs, and mistyped ACTION/TYPE values;
    `applyFix`/`applyEdits` apply them in reverse document order.
  - AST-as-JSON plus a canonical source printer with a stable
    round-trip (`parse(print(ast))` ≡ `ast` after `canonicalize()`).
  - Spec version plumbing: `ast.specVersion`, `ast.declaredVersion`
    from the `// kelik: X.Y` header, KL3016 on mismatch.
  - Agent CLI modes: `check --json`, `compile --json`, `ast`,
    `grammar`, `bench --json`, `migrate`; `docs/AGENTS.md` with a
    one-screen language card; `llms.txt`.
- **Plugins.** `plugin:NAME` commands registered without forking the
  compiler: generic parsing, prop-spec enforcement (KL3002/KL3006/
  KL3010), custom `check()` diagnostics, HTML + canvas renderers,
  grammar.json merging, KL3015 for unknown commands and KL3017 for
  malformed plugin definitions. Plugins load from `kelik.json` or
  via `compile(source, { plugins })`.
- **Projects.** `kelik.json` project files (`name`, `entry`,
  `outDir`, `target`, `plugins`) with `kelik build`.
- **Examples and tests.** Three example pages (plain, contact form,
  full site) and a Vitest suite covering every phase, both targets,
  plugins, the CLI, and the agent layer.

[1.0.0]: https://github.com/GitZayn/kelik/releases/tag/v1.0.0
