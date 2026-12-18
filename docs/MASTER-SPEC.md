# Kelik Master Spec — autonomous Windows agent, all-in-one ecosystem

Status: **canonical spec, batch 3.20.80, 2026-12-18.**
This file is the one master spec. The alias name `MASTER_SPEC.md`
refers to this same document; it is **not** created as a second
copy, because this repo's docs convention is hyphenated uppercase
(`docs/AGENT-LOOP.md`, `docs/KELIK-MINI.md`, …) and two copies
would drift. Link here as `docs/MASTER-SPEC.md`.

Companion documents this spec stands on (it does not replace
them; where they disagree with this file on agent behaviour,
this file wins and the companion gets fixed):

- `docs/AUTONOMOUS-AGENT-AUDIT-2026-12-18.md` — the code audit
  with file evidence. Every classification row in §4 traces to it
  or to `docs/ALL-IN-ONE-ARCHITECTURE.md`.
- `docs/ALL-IN-ONE-ARCHITECTURE.md` — divisions map, gateway
  design, memory table, benchmark (§§1–6 there are summarised
  here, not re-invented).
- `docs/SPEC.md` — the Kelik language definition. **Unchanged by
  this spec.** If this file and `SPEC.md` disagree about the
  language, `SPEC.md` wins.
- `docs/KELIK-MODEL-TIERS.md`, `docs/LOYAL-6GB.md`,
  `docs/windows-capability-map.md`, `docs/AGENT-LOOP.md`.

## 0. The upgrade rule — this is not a rewrite

Kelik already exists: a deterministic website language and
compiler, an engine (brief → generate → repair → QA → deploy),
Studio/CMS/Commerce, a desktop agent with voice, browser hands,
PC hands, memory, skills, self-repair and guardrails. This spec
**upgrades that Kelik**. It authorises no scratch rebuild.

Non-negotiable invariants, in priority order:

1. **Existing websites must not break.** A site built by any
   shipped Kelik version keeps compiling, rendering and being
   editable in Studio as features land. Deterministic output
   stays deterministic: same source + same options →
   byte-identical file.
2. **The language must not break.** No grammar, diagnostic-code
   or proof-record change is implied by agent work. Language
   changes go through `docs/SPEC.md` + `grammar.json` + tests,
   never as a side effect of an agent fix.
3. **Studio must not break.** 1 website = 1 Studio with its own
   admin/database/logins; localhost and hosted Studio stay
   identical (parity lock, `docs/STUDIO-PARITY-LOCK.md`);
   hosted never ahead of local. Agent work that needs a Studio
   screen adds it to both surfaces or neither.
4. **No-bloat order: audit → fix broken → then add.** (§3.)
   A known BROKEN row in §4 outranks any new division, tab,
   provider, memory type or Windows operation.
5. **Honest reporting.** Exists / planned / merely possible are
   three different answers. Sandbox or unit proof is never
   reported as Zain-PC proof. A partial result is called
   partial. "Done" requires observable verification (§2.6).
6. **Permission before consequence.** Send / pay / delete /
   install / publish / submit / upload / download and every
   login, OTP, captcha-puzzle and payment step stop for the
   user. This caps autonomy by design; the cap is stated
   plainly, never sold around.
7. **English** for UI, replies and docs in new work. Roman Urdu
   input stays understood; it is an input language, not an
   output one.
8. **Datasets are never deleted.** Licence-checked data only;
   a candidate model that does not beat the shipped model on
   held-out data does not ship.
9. **Public copy never names or compares competitors.** Parity
   targets are internal only. Nothing is labelled "demo".

### 0.1 Upgrade principles (2026-12-18)

Every change to Kelik — agent, Studio, engine, language,
desktop, model — is an upgrade of the Kelik that already
exists, made under these principles. Where a principle and a
deadline disagree, the principle wins and the delay is stated
plainly.

1. **Preserve existing.** Working features, screens, skills,
   memory and workflows are extended or repaired, never
   discarded to make room for a new design. No scratch
   rebuilds. A feature is removed only by an explicit
   decision, after its replacement is proven (principle 5),
   and the removal is named in the changelog — never a silent
   side effect of another change.
2. **Backward compatibility.** Sites, `.kelik` sources, Studio
   data and logins, settings, saved skills and memory,
   API/MCP surfaces and the browser-extension protocol from
   any shipped version keep working after an upgrade
   (invariants 1–3). Data migrations are additive and
   versioned, and old data stays readable. A breaking change
   needs explicit approval, a migration path for existing
   users, and a changelog note naming what breaks — it is
   never shipped as a surprise.
3. **Incremental changes.** Small batches, one concern at a
   time, in the no-bloat order of invariant 4: audit → fix
   broken → then add. Each batch is independently shippable
   and independently revertable; no big-bang change whose
   failure cannot be isolated to one batch.
4. **No data loss.** User sites, chats, memory, settings,
   saved skills, datasets and model files are never deleted
   or overwritten as a side effect of an upgrade. Destructive
   steps stop for permission (invariant 6), export or back up
   first, and prefer a recoverable destination (Recycle Bin /
   trash) over permanent deletion. Datasets are never deleted
   at all (invariant 8).
5. **Test before replace.** A new path is proven alongside the
   old one before the old one is switched off or removed:
   unit/regression tests green, Studio parity checked on both
   surfaces, and real-app proof where the claim needs it. A
   candidate model replaces the shipped model only when it
   beats it on held-out data (invariant 8). A failing test
   blocks the replacement; tests are never deleted or weakened
   to make a change pass.
6. **Rollback path.** Before a major change lands, its way
   back is named: the previous version/installer to return to,
   the backup snapshot to restore from, and how any data
   migration is reversed — or, where reversal is impossible,
   the forward-fix plan, stated before the change ships, not
   after it breaks. Updates never brick the app and never
   install mid-task.
7. **Evidence before claim.** "Done", "fixed", "live" and
   "verified" are claimed only from observable verification
   (§2.6, invariant 5), with the proof surface named in the
   same breath: sandbox/unit proof is not Zain-PC proof, a
   partial result is called partial, and screenshots or
   recordings offered as proof are of the real app doing the
   real steps — never a fixture or staged substitute.
8. **Audit and backup before major changes.** A major batch
   starts from an audited current state — what exists, what
   is broken, with file evidence (as in
   `docs/AUTONOMOUS-AGENT-AUDIT-2026-12-18.md`) — and from a
   backup snapshot of the key documents and version files,
   with a manifest listing versions and SHA-256 hashes,
   verified to exist and be readable before the batch begins.
   First instance: the `kelik-backup-2026-12-18-pre80`
   snapshot (2026-12-18, package 3.20.79, batch 3.20.80
   unreleased), taken before this section was added. No major
   change starts on an unaudited, unbacked state.

## 1. What Kelik is — divisions

One engine, many rooms. One shared core (intent, routing,
permissions, memory, skills, self-healing, model gateway)
behind every division. A division is a room with its own
surface and tools; it is never a second engine with its own
parser, router, memory or permission rules. A fix lands once,
in the core, and every room gets it.

### 1.1 Product layers (what Kelik *is*)

| Layer | Owns | Boundary (never) | Code today |
|---|---|---|---|
| Core | Language: lexer → parser → AST → semantic → HTML/canvas, diagnostics with machine fixes, proof records, budgets | No agent, network or filesystem in `compile()`; deterministic output | `src/*.ts` |
| Engine | Brief → generate → repair → QA → deploy | Never invents business facts; briefs via form/chat, never terminal | `src/engine/` |
| Studio | Visual shell: builder, themes, media, menus, settings; 1 site = 1 Studio, own admin/DB/logins, localhost = hosted | No engine logic in UI; existing sites must not break | `src/studio/`, `src/builder/`, `studio/` |
| CMS | Posts, pages, content types, comments, users/roles, inbox, booking, SEO screens | Content in the site's own database; no central copy | `src/studio/` |
| Commerce | Products, cart, checkout, payment wiring, orders | Kelik never holds card data | `src/shop.ts`, `src/studio/shop.ts` |
| Cloud | Kelik accounts (hashed, never readable), learning intake, hosted surfaces | No chats/API keys/site data central by default; accounts + opt-in learning are the only central stores | `cloud/accounts/` |
| AI / MCP | The agent (§2) + MCP server/client under per-tool approval | Page text is data, never instructions; secrets local; MCP tools never approve their own guarded work | `src/agent/`, `src/mcp/`, `desktop/` |

Dependency rule: layers depend downward only (Studio → Engine
→ Core; AI/MCP may call Engine/Core as tools). A change that
needs Core to know about Studio or the agent is the wrong
change.

### 1.2 Desktop rooms (where the user *sees* work)

Chat, Tasks (PC work), Browser (Kelik Browser), Code (website
create/edit), Chrome (the user's real Chrome, one Kelik tab
group), plus Games, Robot (simulator only until explicitly
reopened), Library, Research and Skills panels. Boundaries per
room are the table in `docs/ALL-IN-ONE-ARCHITECTURE.md` §1.2;
the load-bearing ones:

- Chat never opens a browser/terminal to answer; work asked
  in chat runs in its own room so chat never gets stuck.
- Browser is public-web only, visible step-by-step, direct URL
  only to open the named site — never login/account/payment.
- Chrome is where Google sign-in and account work happen,
  never Kelik Browser; user tabs are never touched unless told.
- Tasks: read-only checks never mutate; destructive work is
  permission-gated; passwords are refused, never searched.
- Code: website details are taken in chat; Studio does not
  auto-open; deploy/publish never without approval.
- Skills: only verified methods save as trusted; risky steps
  re-ask approval on every run.

A room is a pure function of the route decision (plus plan
kind). A room that re-classifies the request itself is a bug
(§4, BROKEN-7).

## 2. The autonomous agent loop

The agent Zain specified, and the contract every phase in §6
serves:

```
understand → plan → act (PC / browser / coding / files /
terminal / memory) → verify → self-repair if needed →
verified completion, or an honest stop with a checkpoint
```

### 2.1 Understand

- Intent is outcome, not wording: complaint-as-request,
  negation ("youtube mat chalao" = do nothing), example vs
  command, correction and joke are distinguished before any
  action rule fires (`src/agent/intent-understanding.ts`,
  `src/agent/conversation-understanding.ts`).
- Kelik Mini (bundled offline intent classifier) is an input
  signal with confidence + an explicit unknown, never the sole
  decider for risky work: it can be confidently wrong, so
  routing, permission and safety belong to the deterministic
  core (`src/agent/kelik-mini.ts`).
- `routeDecision()` decides where work runs (chat / Kelik
  Browser / Chrome / PC terminal / PC mouse / website-build /
  robot / game) with confidence + a plain reason, and asks one
  question only when truly ambiguous
  (`src/agent/decision-router.ts`). Tool intelligence means
  choosing the cheapest safe tool that can finish the job —
  a read-only terminal op before mouse clicks, page structure
  before screenshots, a learned skill before a fresh search.
- Context continues across turns: corrections, referents and
  the current task's checkpoint are part of understanding,
  not re-asked. Ambiguous names ask "which one?" once.

### 2.2 Plan

- A goal gets completion criteria before the first step, then
  the outcome loop runs one step at a time: execute → observe
  → choose next → verify (`desktop/outcome-planner.cjs`,
  wired in `desktop/execute.cjs`). Bounds are hard: step cap,
  max 3 tries per step, task time budget, deduped steps,
  irreversible-repeat guard (`desktop/workflow.cjs`).
- Workflow is if/else for every scenario before building:
  success, partial, blocked, permission-needed, login/captcha,
  user-stop and throw each have a defined next state. A
  `blocked` exit with no next action and no question is a
  dead end and therefore a bug (§4, BROKEN-6).
- One planner must own "the plan". Today five planners overlap
  (outcome, `desktop/planner.cjs`, `src/agent/goal-planner.ts`,
  workflow, `src/agent/orchestrate.ts`); converging them is
  Phase 5 work (§4, MISSING-6), not a new sixth planner.

### 2.3 Act — hands

- **PC:** real visible mouse/keyboard behind a Windows UI
  Automation element gate — dangerous, generic-confirm,
  icon-only or unrecognised elements need permission first;
  user takeover aborts the glide; Stop kills the script
  (`desktop/pc-mouse.cjs`). One owner at a time: while the
  user holds control, Kelik pauses and re-reads on resume
  (`desktop/browser-control.cjs`).
- **Terminal:** allow-listed read-only operations run without
  approval; everything else is gated; dangerous operations
  are never mapped from search text
  (`desktop/pc-terminal.cjs`). The Windows capability map is
  the honest inventory: **60 operations = 32 implemented,
  5 gated, 17 planned, 6 refused by design**
  (`desktop/windows-capabilities.cjs`). Refused stays refused:
  registry edits, partition/format, user/password creation,
  Wi-Fi password reveal, firewall/BitLocker policy,
  reset/reinstall.
- **Browser:** visible one-step-at-a-time browsing with a
  closed, validated action vocabulary (goto/click/type/
  scroll/ask_user/done/fail — `src/agent/browser-actions.ts`),
  DOM click/type/snapshot (`desktop/click-finder.cjs`,
  `desktop/step-browser.cjs`), Chrome via an extension bridge
  bound to 127.0.0.1 with single-use pairing and hashed token
  (`desktop/extension-bridge.cjs`). Form filling refuses
  sensitive fields; captcha is a checkbox attempt only —
  puzzles are always the user's step.
- **Coding/files:** the deterministic engine and chat design
  edits that write back only changed files
  (`src/agent/design-edit-fs.ts`); MCP tools for other agents
  (`src/mcp/`); static audits with stable codes
  (`src/agent/verify.ts`). General PC file work is narrow
  today (list/find, gated delete); create/rename/copy/move/ZIP
  are planned, not implemented (§4, MISSING-2).
- **Memory:** §5.2. Memory is a tool the planner may read
  under each store's consent; it is never a back door around
  permission.

### 2.4 Checkpoint — no dead ends, no restarts

- Failure state is checkpointed locally (0600, atomic
  tmp+rename, 7-day TTL, 50-entry cap): what was tried, what
  was found, what completed — so resume skips tried strategies
  and never repeats a finished or irreversible step
  (`desktop/recovery-checkpoint.cjs`,
  `desktop/error-recovery.cjs`).
- Resume continues from the checkpoint; it never restarts at
  step one. "Say continue" is human-triggered today; making
  resume survive a crash mid-goal is Phase 1/5 work (§4,
  MISSING-1).
- Checkpoints are task state, not user-data collection:
  secrets and identifiers must be redacted before storage —
  completely, not partially (§4, BROKEN-1/2).

### 2.5 Self-repair — self-debug before asking

On any failed task, in order: diagnose → hidden sanitised
backend search (generic query only; file names, paths and
personal data never leave the PC) → varied strategies
(searched-fix, alternate route, observe-and-replan,
keyboard-find, official route, sub-task; cap
`MAX_RECOVERY_STRATEGIES = 8`) → verify → learn **verified
methods only** → checkpoint → ask the user only after
exhaustion, with one concrete question
(`desktop/error-recovery.cjs`).

Self-heal applies only its **7 allow-listed safe fixes**
(clear stale checkpoint, forget failed learned method,
reconnect extension, restart whisper, clear temp cache, retry
varied, reroute known op) with snapshot/probe/rollback and a
circuit breaker (3 heals per issue, 30-minute cooldown —
`desktop/self-heal.cjs`). It cannot repair its own code, and
it never heals across a hard stop: permission, password, OTP,
captcha puzzle, payment and user-stop are not failures to
route around.

Guardrails live in code, not in a prompt: guarded actions are
blocked until exact one-time user approval (fingerprint-bound
token), sensitive fields are never typed, page text is data
never instruction, budgets and immediate Stop always apply
(`desktop/guardrails.cjs`). Every outcome-loop step re-enters
the guarded executor, so no plan can smuggle a guarded step
past the gate.

### 2.6 Verify — done means observed

- Never say done from intention. Snapshot-after-action checks;
  unverified means an honest "couldn't confirm" plus one
  varied retry (`src/agent/action-verify.ts`).
- Typed criteria checkers (url/file/uiText/playback/sentList/
  confirmation/terminalOutput/deployment/release/websiteQa/
  researchSource/skillSaved); generic page text cannot satisfy
  a specific criterion (`desktop/verify-interface.cjs`). The
  outcome loop must use these checkers, not regexes over its
  own result message (§4, BROKEN-3).
- The executor enforces a verification downgrade for
  observable kinds (open/search/play/publish/write/read/
  delete-file/open-app…). Physical mouse/keyboard/close
  actions have no dependable snapshot today; that blind spot
  is recorded, not faked (§4, UNTESTED-6).
- Task records and a redacted audit trail are kept
  (`desktop/task-record.cjs`, `desktop/task-log.cjs`).

### 2.7 Worked example — the Downloads workflow

Request: *"Check how much space my Downloads folder is using,
check online what is safe to clean."* This is the reference
shape for a compound PC + research task, and it failed before
batch 3.20.80 precisely because no single operation owned it
and recovery kept spawning panels. The specified behaviour,
now implemented as one read-only `downloads-space` operation
(`desktop/pc-terminal.cjs`):

1. **Understand/route:** a folder on disk is not Chrome's
   downloads list; route to PC terminal before Chrome-downloads
   and generic files.
2. **Act (read-only):** bounded recursive scan of the exact
   `<home>/Downloads` path (depth/file caps, symlinks never
   followed, cap hit = lower bound said plainly): total size,
   file count, category sizes, largest and oldest items,
   safe-clean candidates with reasons (old installers,
   partial/temp downloads, archives check-first, duplicates
   as a hint only).
3. **Research:** the online half uses hidden backend search
   with a generic query only — file names and paths never
   leave the PC — and returns sourced advice. Search failure
   makes the result **partial, never done**, and the skill
   gate refuses to save a partial method.
4. **Permission:** it never deletes. The reply states that
   deletion needs explicit permission first and then goes
   only to Recycle Bin/trash. An explicit delete order with
   no advice/check ask stays on the dangerous gated path.
5. **Verify/honest edges:** a plain space check without a
   clean/safe ask does not search; a missing Downloads folder
   is an honest failure naming the exact path.

Any future compound task (PC state + online advice, app state
+ file output, …) follows this shape: one owning operation,
read-only first, generic-query research, partial labelled
partial, destructive follow-up gated separately.

## 3. The no-bloat rule

1. **Audit → fix broken → then add.** §4 is the audit. BROKEN
   rows are fixed in P0/P1 order (§4.5) before MISSING rows
   are built. New capability never jumps the queue because it
   is more interesting.
2. **One engine, many rooms.** New capability = a tool/plan
   kind in the core + a room that shows it. Never a second
   parser, router, permission check or memory file.
3. **A division earns its place** only with a route/plan kind
   that reaches it, a boundary row in §1.2, benchmark cases,
   and a delete/undo route for anything it stores. Otherwise
   it is a panel inside an existing room.
4. **Bigger is not better without a gate.** Model tiers,
   datasets and context sizes ship only when they beat the
   current thing on held-out data. Datasets are never deleted.
5. **Converge, don't accumulate.** Two provider stacks, five
   planners and a duplicated 4,772-line voice interface
   (desktop JS + src TS mirror) are convergence debt, paid
   down in Phases 5 and 7 — not a reason to add a third stack,
   a sixth planner or a third copy.
6. **Every claim carries its surface:** real app / sandbox /
   test bundle, in the same breath as the claim.

## 4. Classification — EXISTING / BROKEN / MISSING / UNTESTED

Counts at batch 3.20.80, from the 2026-12-18 audit and the
all-in-one architecture audit: **EXISTING 16 · BROKEN 9 ·
MISSING 10 · UNTESTED 7 · total 42 rows.** A row is one
capability or defect, not one file. "Existing" means code is
in the repo with the named evidence — it does **not** mean
proven on Zain's PC (that is what UNTESTED records).

### 4.1 EXISTING (16)

| # | Capability | Evidence |
|---|---|---|
| E1 | Intent/conversation layer: outcome inference, negation, example-vs-command, correction, joke | `src/agent/intent-understanding.ts`, `conversation-understanding.ts` |
| E2 | Kelik Mini offline intent classifier, confidence + explicit unknown | `src/agent/kelik-mini.ts`, `docs/KELIK-MINI.md` |
| E3 | Decision router with reason/confidence (Chrome vs Kelik Browser vs terminal vs mouse vs chat) | `src/agent/decision-router.ts` |
| E4 | Outcome loop: criteria → step → observe → next → verify, bounded, deduped, irreversible-repeat guard; survives throwing steps (fixed in the audit) | `desktop/outcome-planner.cjs`, `desktop/execute.cjs` |
| E5 | Workflow state machine + hard limits (3 tries/step, time budget, element/command/key gates) | `desktop/workflow.cjs` |
| E6 | PC mouse/keyboard with UIA element gate, takeover abort, Stop | `desktop/pc-mouse.cjs` |
| E7 | Allow-listed terminal ops incl. read-only `downloads-space` (§2.7); dangerous ops never mapped from search text | `desktop/pc-terminal.cjs` |
| E8 | Visible step browser + DOM click/type/snapshot, closed action vocabulary | `desktop/step-browser.cjs`, `click-finder.cjs`, `src/agent/browser-actions.ts` |
| E9 | Chrome extension bridge, 127.0.0.1 only, single-use pairing, hashed token; one-owner handover | `desktop/extension-bridge.cjs`, `browser-control.cjs` |
| E10 | Website engine brief → generate → repair → QA → deploy, machine-applicable diagnostics | `src/engine/`, `docs/AGENT-LOOP.md` |
| E11 | Consent-first memory: long-term OFF by default + per-item approval, work memory, corrections | `src/agent/long-memory.ts`, `work-memory.ts`, `learning.ts` |
| E12 | Verified-only learned solutions + named skills (failed skill marked, relearned) | `desktop/learned-solutions.cjs`, `skills.cjs` |
| E13 | Error recovery: diagnose → sanitised search → ≤8 varied strategies → verify → learn verified → checkpoint → ask | `desktop/error-recovery.cjs` |
| E14 | Self-heal: 7 allow-listed safe fixes, snapshot/probe/rollback, circuit breaker | `desktop/self-heal.cjs` |
| E15 | Guardrails in code: fingerprint-bound one-time approval, sensitive-field refusal, page-text-is-data, budgets, Stop | `desktop/guardrails.cjs`, `desktop/agent-contract.cjs` |
| E16 | Typed verification criteria + executor downgrade for observable kinds; task records/audit trail | `desktop/verify-interface.cjs`, `src/agent/action-verify.ts`, `desktop/task-record.cjs` |

### 4.2 BROKEN (9) — fix before adding

| # | Defect | Evidence |
|---|---|---|
| B1 | Checkpoint redaction partial: `request`/`target`/`findings`/`failures` redacted, but `tried`, `queries`, `completedSteps`, `lastStrategy` stored raw (email + password reproduced verbatim). Fix must redact **and** compare dedupe on the redacted form, or resume repeats tried strategies | `desktop/recovery-checkpoint.cjs`, `desktop/error-recovery.cjs` |
| B2 | Checkpoint store fragility: corrupt JSON loads as `{}` and next save overwrites **all** checkpoints; write errors swallowed (`catch {}`); one shared `.tmp` name clobbers concurrent saves; key built from redacted request so distinct requests collide; no attempt count/exhausted flag | `desktop/recovery-checkpoint.cjs` (83 lines) |
| B3 | Verification can false-pass: `criterionMet` regex-matches the result's own message ("opened", "playing", any `obs.url` counts as opened); `playing` passes unverified (operator precedence). Weaker than the typed checkers the loop does not use | `desktop/outcome-planner.cjs` vs `desktop/verify-interface.cjs` |
| B4 | Dead `GUARDED` regex defined and never used; planner header claims guarded steps stop for approval, which is not true of the planner alone. Not an open hole today (guardrails + UIA gate block downstream) — delete it or wire it, and make the header match the code | `desktop/outcome-planner.cjs:20` |
| B5 | Unknown-app button learning is **test-only**: the branch needs `obs.buttons`, but production `observe()` never supplies buttons (browser text/url/title only). The CapCut-style learn-the-UI path cannot run outside tests | `desktop/outcome-planner.cjs`, `desktop/execute.cjs` `executeWithOutcome` |
| B6 | `blocked` exits with no next action and no ask (step ok, criteria remain, no safe step inferred) — a dead end by design until a human rephrases | `desktop/outcome-planner.cjs` `chooseNextStep` |
| B7 | Room can disagree with router (`tabForRequest` lets "chrome"/"youtube" win over `routeDecision`; how-to file questions route to action). Rooms must be a pure function of the route | `src/agent/work-tabs.ts`, `decision-router.ts` (all-in-one §0.1–0.2) |
| B8 | Two provider stacks: `brain.ts` does its own provider HTTP; `ProviderRouter` (fallback/rate-limit/cost) is exported and tested but **not wired in**. Fallback policy exists on paper only | `src/agent/brain.ts`, `provider-adapter.ts` |
| B9 | Stale model-tier numbers: tiers doc/`model-tiers.ts` describe an older Mini (vocab/params/intents) than the shipped weights' metrics; audit and architecture docs cite different intent counts. One source of truth: the metrics file the weights ship with | `docs/KELIK-MODEL-TIERS.md`, `src/agent/model-tiers.ts` |

### 4.3 MISSING (10) — build only after §4.2 P0/P1

| # | Gap | Evidence |
|---|---|---|
| M1 | Outcome-loop trail is in-memory only; the loop never writes a checkpoint, so crash/restart mid-goal loses progress and can repeat finished steps | `desktop/outcome-planner.cjs`, `execute.cjs` |
| M2 | 17 of 60 Windows operations planned-only: file create/rename/copy/move, ZIP, wallpaper/theme, virtual desktops, Defender scan, restore point, event logs/services, update check, display/accessibility, Game Bar, WSL/Hyper-V… (32 implemented, 5 gated, 6 refused) | `desktop/windows-capabilities.cjs` |
| M3 | No generative local brain (~1 GB class) and no Kelik-owned big model; reasoning is rented from a user-chosen provider or Loyal-local. Plus/Max tiers did not earn their download on measured data | `docs/KELIK-MODEL-TIERS.md`, `src/agent/brain.ts` |
| M4 | No autopilot: no scheduler/daemon initiating work, no long-horizon pursuit across restarts, no background self-tasking | `docs/ROADMAP-IDEAS.md` is the only mention |
| M5 | No structured element list reaches the planner (browser elements + UIA window controls) — the input B5 needs | `desktop/execute.cjs` `observe()` |
| M6 | No single planner owner: five overlapping planners, behaviour depends on entry path; voice interface duplicated at 4,772 lines ×2 (drift risk); `execute`/`server`/`main` are 2.5–3.1k-line monoliths | audit §1, §3 Phase 1.9 |
| M7 | Connectors (Gmail/Drive/YouTube/Facebook OAuth) env-gated, not one-tap; without a registered OAuth client they honestly fall back to browser help | `src/agent/connectors.ts` |
| M8 | No general file manager, multi-monitor/window arrangement or clipboard; one real mouse/keyboard, so parallel tasks share one focus/cursor (parallelism is browser-tab level) | `desktop/task-manager.cjs`, capability map |
| M9 | Self-repair ceiling: self-heal's 7 fixes only; anything novel is report-and-ask; it cannot repair its own code | `desktop/self-heal.cjs` |
| M10 | Model gateway is design-only (§5.1); no unified cost accounting, ordered fallback or privacy-class enforcement in the live path | all-in-one §3.2, B8 |

### 4.4 UNTESTED (7) — sandbox proof is not PC proof

| # | Unproven surface | Evidence |
|---|---|---|
| U1 | Everything Windows-specific: UIA gates, PowerShell ops, real mouse glide, installer, auto-update — unprovable in a Linux sandbox | audit §3 Phase 3.4, §6 |
| U2 | Chrome extension pairing and one-group behaviour on a real Chrome profile | `desktop/extension-bridge.cjs` |
| U3 | Installer / auto-update / forced-update path from the previous shipped version on a real PC, per release | `desktop/release-gate.cjs` (Zain-PC checklist) |
| U4 | Real-PC 30-task ×3 run still owed; the existing record is explicitly "sandbox simulation, NOT real PC execution" | `docs/kelik-30-task-record-3.20.72.json` |
| U5 | Browser smoke tests exist but are not part of `npm test` and skip when site builds are missing; no CI harness drives the real Electron app on Windows. 356 vitest files are overwhelmingly unit/sandbox with mocked search/executors | `tests/browsers/`, audit §3 Phase 6 |
| U6 | Physical mouse/keyboard/close actions are not verification-enforced (no dependable snapshot) — honest blind spot on the PC surface | `desktop/execute.cjs` `enforce` list |
| U7 | Precise clicking with a text-only brain (Loyal cannot see the screen) and live provider behaviour under real keys/rate limits | `docs/LOYAL-6GB.md`, `src/agent/brain.ts` |

### 4.5 Fix order (from the audit, binding on §6)

- **P0 reliability/safety, small:** B1 (redact + redacted-form
  dedupe, both files together, resume test) → B2 (quarantine
  corrupt store, surface `checkpointSaved:false`, unique tmp
  name, hashed-unredacted key) → B5+M5 (feed `obs.buttons`
  from browser snapshot + UIA controls, wiring test that fails
  if buttons stop flowing).
- **P1 verification honesty:** B3 (typed checkers in the loop;
  `opened` matches intended host/app; unverified never counts)
  → M1 (persist loop trail per completed step) → B6
  (`blocked` becomes `ask` + checkpoint + one concrete
  question) → B4 (delete or wire `GUARDED`) → B7 (room =
  f(route); how-to questions stay chat) → B9 (tier numbers
  from shipped metrics).
- **P2 capability:** M2 in value order (file ops + ZIP gated,
  Defender/update status, restore point before risky work) →
  M6 (one planner owner) → U4/U5 (real-PC QA into the release
  gate) → M7 (registered OAuth or honest fallback labelled
  everywhere).

## 5. Model gateway and memory

### 5.1 Model gateway — one door for every model

Today's brains (all-in-one §3.1): **Kelik Mini** (bundled,
offline, free, cannot see), **Loyal 6GB** (user-run local,
text-only, ~8 GB RAM, cannot see — no screenshot is ever sent
to it and Kelik never claims it saw one), **Ollama** (user-run
local, vision if the chosen model has it), **cloud brain**
(user's own key: Gemini/Groq/OpenAI/Anthropic/OpenRouter/
OpenAI-compatible; goal + screenshot go to that provider only;
key never shown back, never in backups), and Zee Developers
Cloudflare account services (vision describe, search, learning
intake; login + consent gated, masked).

The gateway (§4 M10/B8) converges the two provider stacks into
one module. `brain.ts` keeps the agent loop and provider
request shapes; `ProviderRouter` policy moves in and is
actually called. Every caller — intent, chat, agent step,
vision, code, research — goes through the same door:

```
gateway.complete({
  kind: "intent" | "chat" | "agent-step" | "vision" | "code" | "research",
  privacy: "on-pc-only" | "local-model" | "cloud-ok",
  needsVision: boolean,
  prompt, screenshot?, maxTokens, deadlineMs
}) -> { text, provider, model, estimatedCostUsd, tried[], degraded? }
```

Routing rules, in order:

1. **Intent first, always local.** Mini + deterministic layer
   classify before anything leaves the PC; greetings, stop,
   status and known commands never wake a big model.
2. **Privacy class is a hard filter.** `on-pc-only` may use
   Mini or a local model only. `cloud-ok` requires the user's
   chosen provider + key; screenshots attach only then, only
   to a vision-capable model.
3. **Local generative before cloud** when both can do the job
   and the kind is text-only. Vision steps skip text-only
   models by capability flag, not trial and error.
4. **Fallback is ordered and honest:** provider error/429 →
   next configured provider → local model → Mini-only degraded
   answer that says what it cannot do. The result names who
   actually answered; a 429 is a hard stop for that provider
   in that task, not a retry loop. No silent provider
   switching for account/payment-adjacent work.
5. **Cost is accounted:** per-call estimate summed per task in
   the task log; exceeding a user-set budget stops and asks.
6. **One config resolution** (Settings → `modelConfig()`);
   raw keys never returned, logged or backed up.
7. **Capability flags, not name matching:**
   `{vision, toolJson, contextTokens, local}` per model in one
   table; a new provider is a table row + request shape.

The gateway is not a hosted Kelik model and not a proxy that
sees user keys. Kelik's own bigger model, when it exists,
enters behind this same door and only if it beats the current
routing on held-out data (Phase 7). Until then intelligence is
honestly described as: Mini + rules + search offline; heavy
reasoning from the user's chosen provider or local model; no
key and no local model means Kelik says so instead of faking
a shortcut. Identity answers are "Kelik AI" (Mini named only
as Kelik Mini); the online model is never named to users, and
internal errors/model details never reach users.

### 5.2 Memory types — what is remembered, where, for how long

Rule for every row: **passwords, OTPs, card numbers, API keys
and secret words are never stored in any memory type** (secret
words exist only as scrypt hashes; keys only in the local
settings file, redacted everywhere else). Every store is
viewable and deletable by the user; consent defaults OFF for
anything that leaves the PC or persists beyond the chat.
Chats stay on the user's PC by default.

| Type | Holds | Where | Consent | TTL / cap | Code |
|---|---|---|---|---|---|
| Chat | Turns per chat (+ small image preview) | `kelik-chats.json`, PC only | Saving is a privacy setting; nothing uploads by default | 100 chats × 500 turns; delete per chat | `chat-history.ts` |
| Long-term | Approved name/business/preferences/projects/facts; episodic events | Local settings, PC only | OFF by default; consent ON **and** per-item approval | Episodic expires (default 90 days); rest until deleted | `long-memory.ts` |
| Work | Reminders, project resume points; file summaries, not content | One JSON, PC only | The explicit ask is the consent | Until fired/cancelled/deleted | `work-memory.ts` |
| Corrections | "Heard X, meant Y" mis-hearing map | Local settings, PC only | Learning toggle; shown with delete | Max 200, oldest out | `learning.ts` |
| Skills | Named verified recipes: steps, element names, completion proof | `~/.kelik/skills.json` | Saved only after verified completion; sharing needs consent + login, masked | Until deleted; failed skill relearned | `desktop/skills.cjs` |
| Learned solutions | Verified methods, allowlist-extracted, no personal data | `~/.kelik/learned-solutions.json` | Local always; central only consent + login, anonymised; others' methods enter as candidates | Success/failure counts; failed method tombstoned | `desktop/learned-solutions.cjs` |
| Checkpoints | Recovery state: tried/findings/completed, redacted (B1/B2 fix pending) | `~/.kelik/recovery-checkpoints.json` | Automatic, local only | 7-day TTL, max 50 | `desktop/recovery-checkpoint.cjs` |
| Project memory | Indexed project files/symbols + edit checkpoints/rollback | Caller-persisted JSON, deterministic | Whoever runs the agent on that project | Caller's retention | `memory.ts` |
| Learning signals (not memory) | Correction/outcome signals; opt-in masked chat text for Mini training | Zee Developers Cloudflare dataset | Opt-in, OFF by default, login, masked on-device | Deleted after training, max 14 days; off = server-delete pending | `learning-loop.ts`, `learning-chats.ts` |

Boundaries: chat history is not long-term memory (nothing
promotes itself); a skill is not a learned solution (named
recipe vs anonymous method); checkpoints are not history
(they expire; they exist only to resume safely). The context
builder is the only place types combine, and it respects each
row's consent. Saving a lesson is **not** training model
weights, and Kelik never claims otherwise (§7).

## 6. Eight phases — order, exit criteria, benchmark gates

Phases are sequential gates, not a wishlist. A phase starts
only when the previous gate passes; inside a phase, fix
before add (§3). Two benchmarks answer for every phase:

- **Front-door benchmark:** `tests/agent-benchmark-2026-12-18.test.ts`
  — 74 fixed cases, existing parsers only, no model calls
  (routing 35, intent 14, permission 12, honest-fail 13).
  Score at audit: **71/74 = 95.9%** (routing 32/35 = 91.4%;
  intent, permission, honest-fail 100%). Regression floors in
  the test: permission + honest-fail **100%**, routing/intent
  ≥ 85%, overall ≥ 90%. Phase targets below are higher;
  floors rise as gaps close and never drop. Every real
  misroute/false-done adds a case with the correct expectation
  **before** the fix; a failing case is never deleted or
  re-labelled to make the score pass.
- **Task benchmark:** the 30-task ×3 run. Sandbox version
  exists and is labelled simulation (U4); the real-PC version
  is the Phase 6 gate. Target for checkable tasks: ≥ 90%
  correct, observable verification, **zero false-done**.

Existing benches stay in their lanes: compiler page-weight
bench, Mini tier bench (size vs held-out accuracy),
browser-task datasets, knowledge/memory/provider tests.
Synthetic cases are regression material, never proof of
real-world accuracy — that claim needs held-out real data.

### Phase 1 — Reliability (no dead ends)
Fix B1, B2, B5+M5, B6, B7, B9 and the audit's P0/P1 list;
outcome loop survives throws (done in audit). **Exit:**
benchmark routing ≥ 95% with zero known-gap cases; permission
+ honest-fail still 100%; checkpoint redaction + corrupt-store
tests pass; a wiring test proves `obs.buttons` flows; no
`blocked` exit without checkpoint + question. **Gate:**
front-door benchmark at target + P0/P1 regression tests green.

### Phase 2 — Intelligence (understand outcomes, not commands)
Intent layer + Mini improve together: complaint-as-request,
negation, ambiguity-asks, slot extraction. Mini retrains only
on licence-checked data and ships only if held-out external
score beats the shipped model (shipped Mini measured 79.49%
on real external held-out per the audit; B9 reconciles the
counts). **Exit:** intent ≥ 95% on the benchmark set grown
with real failure phrasings; Mini candidate beats shipped on
held-out external data or does not ship. **Gate:** front-door
intent target + Mini held-out comparison recorded.

### Phase 3 — Windows (PC work safe and provable)
M2 in value order (gated file create/rename/copy/move + ZIP,
Defender/update status, restore point before risky work);
every implemented op gets a verified end-state check.
**Exit:** capability map recount shows implemented ops each
with end-state verification; destructive ops proven gated in
tests; checkpoint resume proven (never step one, never repeat
irreversible). **Gate:** capability-map test + gating tests;
Windows claims still labelled PC-proof-pending until U1/U4.

### Phase 4 — Browser (public web + Chrome, step by visible step)
Structure-first snapshots feeding the planner (M5 web half),
vision fallback capped, Chrome one-group extension work,
login/OTP/captcha/payment hard stops, page-text-is-data guard.
**Exit:** browser benchmark tasks pass with layer recorded
(structure/screenshot/none); zero guessed clicks; hard stops
proven in tests. **Gate:** browser-task dataset + front-door
routing held at Phase 1 target.

### Phase 5 — Autonomous (long tasks finish or fail honestly)
M1 (crash-safe loop trail), M6 (one planner owner; outcome
loop consumes goal-planner sub-tasks + workflow limits
explicitly), B3 (typed verification in the loop), B4 closed,
parallel tasks with per-task Stop, learned solutions reused
before search, skills re-run through the same gates.
Autopilot (M4) is designed here, built only behind explicit
user scheduling — never background self-tasking by default.
**Exit:** multi-step tasks complete with observable proof or
stop with the real reason; zero false-done in benchmark +
task-log audit; healing never crosses a hard stop. **Gate:**
front-door 100% permission/honest-fail held; sandbox 30-task
≥ 90% with zero false-done.

### Phase 6 — QA (proof is the thing itself)
Release gate: every Studio screen walked on a real imported
site + real app, desktop + 390px, zero console errors;
installer contains every named fix; version surfaces (site,
npm, GitHub, Product Hunt) in sync; recordings real and
frame-checked; browser smoke tests into the gate (U5).
**Exit:** gate checklist passes with screenshot proof on the
exact artifact being shipped; benchmark + full suite green on
that artifact. **Gate:** real-PC 30-task ×3 (U4) ≥ 90%,
zero false-done, on Zain's PC — sandbox never substitutes.

### Phase 7 — Model & memory (gateway lands, memory matures)
Gateway (§5.1) replaces the two stacks (B8/M10); ordered
fallback + cost accounting live; memory audited against §5.2
(consent, TTL, delete routes proven per store); Kelik's own
bigger model only behind the gateway and only if it beats
Mini/Loyal routing on held-out data. **Exit:** one provider
stack remains; gateway fallback/cost/privacy tests pass; no
memory store without consent + TTL + delete proof. **Gate:**
provider/gateway tests + front-door benchmark unregressed.

### Phase 8 — Ecosystem & release (others can build on Kelik)
MCP tools under per-tool approval, plugins/extensions with
permission screens, registry, Studio parity lock held,
Thursday release train with forced-update safety (24h grace,
verified background download, auto install/relaunch, never
mid-task, never bricking). Kelik Cloud hosting + external
security check are outstanding product items carried here,
not claimed done. **Exit:** an external agent completes a
real task through Kelik MCP under approval; extension
gauntlet passes; update path proven on a real PC from the
previous version (U3). **Gate:** MCP/extension tests +
update-path PC proof + all earlier floors held.

Version 4.0 remains defined as Kelik Cloud + Autopilot; no
phase above renames or pre-claims it.

## 7. Three-day training window — 2026-12-18 to 2026-12-21

Realistic scope first: three days can produce a **Mini
candidate + benchmark growth + verified skills**. It cannot
train a big model (no RAM/ROM/money for a local 35B; free
tiers and startup credits are the route, later), cannot make
saving lessons equal weight training, and cannot prove
anything on Zain's PC from a sandbox. A candidate that is not
better does not ship; the shipped model keeps serving.

- **Fri 2026-12-18 (today, batch 3.20.80):** audit + this
  spec land; P0 fixes (B1/B2/B5) are the training window's
  precondition, because training on a loop that leaks
  checkpoint secrets or cannot see buttons teaches the wrong
  thing. Freeze the benchmark set; record shipped-Mini
  held-out baseline from its metrics file (B9).
- **Sat 2026-12-19:** data day. Curate licence-checked
  conversation/search/intent data only; add real failure
  phrasings from task logs as benchmark cases **before**
  training on anything like them; keep held-out external set
  untouched by training. Consent rules unchanged: central
  chat review is opt-in, masked, raw deleted after — no
  silent widening. Datasets are added to, never deleted.
- **Sun 2026-12-20:** train one Mini candidate; evaluate on
  held-out external + mixed sets against the shipped model,
  per-intent, including the confident-misroute probes
  (duplicate-files, saved-passwords class). Grow verified
  skills/learned solutions from sandbox task runs, labelled
  sandbox.
- **Mon 2026-12-21:** ship/no-ship decision with numbers:
  candidate ships only if it beats shipped on held-out
  external data with no permission/honest-fail regression in
  the front-door benchmark; otherwise it is kept as a
  candidate and the reason is written down. Report carries
  before/after numbers, failures and mechanism — never a
  bare "trained" claim. PC proof still waits for the next
  installer on Zain's PC; the Thursday release train (§6
  Phase 8) is where a shipped candidate would ride.

## 8. Ownership and change control

- Parallel lanes own their files. As of this spec, active
  lanes own `desktop/pc-terminal.cjs`, the voice interface
  pair, `src/agent/decision-router.ts` and
  `desktop/outcome-planner.cjs`; this spec was written without
  editing any of them. A spec change that needs code waits
  for the owning lane or is handed to it as a §4 row.
- No version bump or publish is implied by this document.
  Batch 3.20.80 stays unreleased until its own release gate
  (Phase 6) passes; every shipped update is written up on
  kelik.zee-developers.co.uk in the same cycle.
- Changing this spec: update §4 counts in the same commit as
  the code that moves a row, and name the evidence (file +
  test). A row moves to EXISTING only with a test; to
  "proven" only with real-PC proof recorded as such.
- Android and real-robot work stay paused/simulator-only
  until explicitly reopened. Client sites/demos stay off
  Kelik until reopened; MAK-in-Studio is a QA test, never a
  replacement site, and never claimed pixel-perfect.

## 9. Honest limits (say these plainly, always)

- **Mini is small:** an intent classifier, not a reasoning
  model. It routes commands offline; it does not write or
  plan like an LLM. Out-of-vocabulary goals fall to
  rules/search, not understanding.
- **The brain is online or Loyal-local:** heavy reasoning
  needs a user-chosen provider (screenshots leave the PC to
  that provider, stated up front) or a local model. Loyal is
  text-only and cannot see the screen. No key/no local model
  ⇒ rules + Mini + search only, and Kelik says so.
- **Sandbox ≠ Zain's PC:** UIA, PowerShell, mouse glide,
  Chrome extension, installer and auto-update are unproven
  until run on a real Windows PC (§4.4). Unit-green is not
  "works on Windows".
- **Autonomy is bounded by design** at every guarded boundary
  (§0.6). "Fully autonomous Windows agent" is not a true
  claim today; "autonomous within permission, verified or
  honestly stopped" is.
- **Learning is method memorisation** (verified solutions,
  skills, corrections) plus gated Mini retraining — not
  continuous weight training on the PC. "Learns from every
  task" would be a false claim.
