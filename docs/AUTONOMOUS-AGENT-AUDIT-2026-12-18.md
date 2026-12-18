# Autonomous Windows Agent — Technical Audit (2026-12-18)

Batch: **3.20.80** (2026-12-18).
Method: code read in this repo only — `desktop/*.cjs`, `src/agent/*.ts`,
`tests/`, `docs/`. Nothing here is claimed from a live Windows PC.
Every "exists" below names its file; every gap names the file/line
shape that proves it. Sandbox/unit proof is not Zain-PC proof.

## 1. Architecture map

```
voice / typed / pill            desktop/voice-interface.js (4,772 lines)
                                src/agent/voice-interface.ts (4,772, mirror)
  understanding                 src/agent/intent-understanding.ts
                                src/agent/conversation-understanding.ts
                                src/agent/kelik-mini.ts (+ weights 1–6)
                                src/agent/decision-router.ts   (where it runs)
  planning                      desktop/outcome-planner.cjs  (next-step loop)
                                desktop/planner.cjs          (52 lines, validate)
                                src/agent/goal-planner.ts    (sub-tasks/hypotheses)
                                desktop/workflow.cjs         (states, gates, limits)
                                src/agent/orchestrate.ts     (website task graph)
  brain (optional, online/local) src/agent/brain.ts          (screenshot→1 action)
  execution                     desktop/execute.cjs (3,101)  guarded dispatcher
                                desktop/server.cjs  (2,574)  routes + recovery wiring
                                desktop/main.cjs    (2,734)  Electron host
  PC hands                      desktop/pc-mouse.cjs (906)   real mouse/keyboard, UIA gate
                                desktop/pc-terminal.cjs (2,114) allow-listed ops
                                desktop/agent-host.cjs       screenshot + glide/click/type
                                desktop/pc-session.cjs       session stays READY
  browser hands                 desktop/step-browser.cjs (2,245) visible step-by-step
                                desktop/click-finder.cjs (1,377) DOM click/type/snapshot
                                desktop/extension-bridge.cjs (1,487) Chrome, 127.0.0.1 only
                                desktop/browser-control.cjs  user/Kelik one-owner pause
                                desktop/form-filler.cjs, desktop/captcha.cjs
  coding / files                src/engine/* (brief→generate→repair→QA→deploy)
                                src/agent/design-edit*.ts, src/mcp/*, src/agent/verify.ts
  memory / learning             src/agent/long-memory.ts, work-memory.ts, learning.ts
                                desktop/learned-solutions.cjs, skills.cjs
                                desktop/recovery-checkpoint.cjs (83 lines)
  verification                  src/agent/action-verify.ts, desktop/verify-interface.cjs
                                desktop/agent-contract.cjs, desktop/task-record.cjs
  self-repair                   desktop/error-recovery.cjs (652)
                                desktop/self-heal.cjs (204), desktop/guardrails.cjs (405)
```

## 2. What exists (with file evidence)

### Understanding
- Concept/intent layer, Roman Urdu + English, complaint→outcome
  inference: `src/agent/intent-understanding.ts`; example-vs-command,
  correction, joke handling: `src/agent/conversation-understanding.ts`.
- Kelik Mini: own small intent model, 35 intents, offline, confidence +
  unknown instead of silent guess (`docs/KELIK-MINI.md`,
  `src/agent/kelik-mini.ts`). Shipped v6 measured 79.49% on real
  external held-out, 96.83% mixed held-out (`docs/KELIK-MODEL-TIERS.md`).
- Router decides Chrome vs Kelik Browser vs PC terminal vs mouse vs
  chat with reason/confidence: `src/agent/decision-router.ts`.

### Planning
- Outcome loop: goal → completion criteria → execute one step →
  observe → choose next → verify, bounded (default 10, wiring uses 6),
  deduped steps, irreversible-repeat guard, login/captcha/permission
  stop-for-user: `desktop/outcome-planner.cjs`
  (`analyzeGoal`/`chooseNextStep`/`runOutcomeLoop`), wired in
  `desktop/execute.cjs` `executeWithOutcome` (multi-step goals only;
  self-contained kinds bypass).
- Workflow state machine + hard limits (max 3 tries/step, task time
  budget, element/command/key gates): `desktop/workflow.cjs`.
- Goal decomposition with per-step verify check + hypothesis:
  `src/agent/goal-planner.ts`. Agent contract (capabilities, request
  validation, model-supplied approval worthless, duplicate guard):
  `desktop/agent-contract.cjs`. `desktop/planner.cjs` is only
  decomposition/validation, additive — it does not drive execution.

### PC control
- Real visible mouse/keyboard with Windows UI Automation element gate
  (name/type read in code; dangerous, generic-confirm, icon-only or
  unrecognized element = permission first; user takeover aborts glide;
  Stop kills script): `desktop/pc-mouse.cjs`.
- Terminal: allow-listed read-only ops run without approval
  (disk/wifi/gpu/battery/hardware/startup-apps/duplicate-files/…),
  everything else gated; dangerous ops never mapped from search text:
  `desktop/pc-terminal.cjs`, `desktop/error-recovery.cjs`
  (`learnedHintOp`, batch 3.20.80).
- Windows capability map is honest by construction: 60 operations =
  32 implemented, 5 gated, 17 planned, 6 refused
  (`desktop/windows-capabilities.cjs`, counted this audit).

### Browser
- Visible one-step-at-a-time browsing, direct URL only to open the
  named site: `desktop/step-browser.cjs`; DOM click/type/snapshot incl.
  custom-element controls: `desktop/click-finder.cjs`.
- Chrome via extension bridge bound to 127.0.0.1, pairing code single
  use, token hash only: `desktop/extension-bridge.cjs` + `extension/`.
- One-owner control handover (user owns ⇒ Kelik pauses, resume
  re-reads): `desktop/browser-control.cjs`. Form filling with
  sensitive-field refusal: `desktop/form-filler.cjs`; captcha checkbox
  attempt only, image puzzles always user: `desktop/captcha.cjs`.
- Browser-action vocabulary is closed (goto/click/type/scroll/
  ask_user/done/fail) and validated before the host acts:
  `src/agent/browser-actions.ts`.

### Coding / files
- Deterministic website engine brief→generate→repair→QA→deploy with
  machine-applicable diagnostics: `src/engine/*`, `docs/AGENT-LOOP.md`.
- Chat design edits write back only changed files:
  `src/agent/design-edit-fs.ts`. MCP server/tools for other agents:
  `src/mcp/*`. Static security/perf/review/visual audits with stable
  codes: `src/agent/verify.ts` (1,425 lines).
- General file work on the PC is narrow: list/find files, delete-file
  (gated) in `desktop/pc-terminal.cjs`; create/rename/copy/move/ZIP
  are **planned, not implemented** (capability map above).

### Memory
- Long-term memory consent OFF by default, per-item approval,
  view/edit/delete, episodic expiry: `src/agent/long-memory.ts`.
  Reminders/projects PC-only JSON: `src/agent/work-memory.ts`.
  Corrections learned locally: `src/agent/learning.ts`; central
  learning signals only with explicit consent + login:
  `src/agent/learning-loop.ts`.
- Verified-only learned solutions + named skills (failed skill marked
  and relearned): `desktop/learned-solutions.cjs`, `desktop/skills.cjs`.
- Recovery checkpoints: local JSON, 0600, atomic tmp+rename, 7-day TTL,
  50-entry cap, tried/findings/queries/failures/completedSteps kept so
  resume skips tried strategies: `desktop/recovery-checkpoint.cjs`,
  consumed by `desktop/error-recovery.cjs` `recover`/`learnUnknown`.

### Verification
- "Never say done from intention": snapshot-after-action checks,
  unverified = honest "couldn't confirm" + one varied retry:
  `src/agent/action-verify.ts`.
- Typed criteria checkers (url/file/uiText/playback/sentList/
  confirmation/terminalOutput/deployment/release/websiteQa/
  researchSource/skillSaved); generic page text cannot satisfy a
  specific criterion: `desktop/verify-interface.cjs`.
- Executor enforces verification downgrade for observable kinds
  (open/search/play/publish/write/read/delete-file/open-app…):
  `desktop/execute.cjs` `enforce` list. Task records + audit trail:
  `desktop/task-record.cjs`, `desktop/task-log.cjs` (redacted).

### Self-repair
- Every failed task: diagnose → hidden sanitised backend search →
  varied strategies (searched-fix, alternate, observe-replan,
  keyboard-find, official-route, subtask; cap
  `MAX_RECOVERY_STRATEGIES = 8`) → verify → learn verified only →
  checkpoint + ask only after exhaustion:
  `desktop/error-recovery.cjs`, wired in `desktop/server.cjs`.
- Self-heal: allow-listed safe fixes only (clear stale checkpoint,
  forget failed learned method, reconnect extension, restart whisper,
  clear temp cache, retry varied, reroute known op), snapshot/probe/
  rollback, circuit breaker 3 heals/issue + 30-min cooldown:
  `desktop/self-heal.cjs`.
- Guardrails in code, not prompt: pay/delete/send/post/submit/upload/
  download/install blocked until exact one-time user approval
  (fingerprint-bound token), sensitive fields never typed, page text
  is data never instruction, budgets + immediate Stop:
  `desktop/guardrails.cjs`, enforced for every outcome-loop step
  because each step re-enters `executePlanGuarded`.

## 3. Gaps by phase

### Phase 1 — Reliability (no dead ends, self-debug, checkpoint, verification, honest, permission)
1. **[FIXED in this audit]** `runOutcomeLoop` had no try/catch: one
   throwing step killed the loop, lost the step trail, surfaced a raw
   error (paths/secrets possible) and left recovery free to repeat
   finished steps. Reproduced before fixing.
2. Outcome-loop history is **in-memory only**. A crash/restart mid-goal
   loses it; checkpoints exist only inside error-recovery, and the
   loop never writes one. `completedSteps` reaches a checkpoint only
   if a recovery attempt result carries it
   (`desktop/error-recovery.cjs` save path).
3. Checkpoint redaction is partial: `request`/`target`/`findings`/
   `failures` are redacted, but `tried`, `queries`, `completedSteps`
   and `lastStrategy` are stored **raw** (reproduced: email + password
   persisted verbatim). Fixing needs care — `tried` strings are the
   dedupe keys compared against fresh unredacted strings in
   error-recovery, so redacting on save alone would break resume
   dedupe and repeat tried strategies.
4. Checkpoint store fragility: corrupt JSON loads as `{}` and the next
   save overwrites **all** checkpoints; write errors are swallowed
   (`catch {}` in `saveAll`) so a lost checkpoint is silent; one shared
   `.tmp` name means concurrent saves can clobber; the key is built
   from the redacted request, so requests differing only in a number/
   email/path collide onto one checkpoint (wrong resume, wrong
   completedSteps). No attempt count / exhausted flag in the store.
5. Verification can false-pass: `criterionMet`
   (`desktop/outcome-planner.cjs`) regex-matches the result's own
   message/evidence text ("opened", "playing", any `obs.url` counts
   as opened regardless of which page); `playing` passes on
   `obs.playing` even when unverified (operator precedence). This is
   weaker than `verify-interface.cjs` typed checkers, which the
   outcome loop does not use.
6. Physical mouse/keyboard/close actions are **not** verification-
   enforced in the executor (no dependable snapshot — recorded, not
   faked; honest, but a real blind spot on the PC surface).
7. `chooseNextStep` still has `blocked` exits with no next action and
   no ask (e.g. step ok but criteria remain and no safe step inferred)
   — a dead end by design until a human rephrases.
8. Dead code that overclaims: `GUARDED` regex in
   `desktop/outcome-planner.cjs:20` is defined and never used; the
   planner itself will happily propose clicking a "Send email" button.
   This is **not** an open hole today — `guardrails.cjs`
   `GUARDED_LABEL_RE` + `pc-mouse.cjs` element gate block it downstream
   with exact approval — but the planner header ("guarded steps stop
   for approval") is not true of the planner alone.
9. Five overlapping planners (outcome, planner, goal-planner,
   workflow, orchestrate) with no single owner of "the plan"; behaviour
   depends on which entry path a request takes. Voice interface exists
   twice at 4,772 lines each (desktop JS + src TS mirror) — drift risk
   on every fix. `execute/server/main` are 2.5–3.1k-line monoliths.

### Phase 2 — Intelligence
1. Mini is an intent classifier, not a reasoning model: 35 intents,
   ~79.5% real external held-out. Out-of-vocabulary goals fall to
   rules/search, not understanding. Plus/Max tiers did not earn their
   download on measured data; a generative local brain (~1 GB) does
   not exist (`docs/KELIK-MODEL-TIERS.md`).
2. Real reasoning needs a user-chosen online model (Gemini/Groq/
   OpenAI/Claude/OpenRouter) or local Ollama/Loyal
   (`src/agent/brain.ts`): screenshot→one action, max 25 steps (cap
   40). No key configured ⇒ Kelik says so; intelligence is rented,
   rate-limited and provider-dependent.
3. Next-step inference is regex/keyword scoring over goal + observed
   text, not state modelling: clause splitting decides multi-step;
   button choice is word-overlap scoring. Ambiguous or renamed UI
   will misroute or block (Phase 1 gap 7).
4. Learning is method memorisation (verified solutions/skills/
   corrections), not weight training on the PC; central training is
   consent-gated and candidate ships only if it beats the shipped
   model. "Learns from every task" would be a false claim.

### Phase 3 — Windows
1. 17 of 60 mapped operations are planned-only (file create/rename/
   copy/move, ZIP, wallpaper/theme, virtual desktops, Defender scan,
   restore point, event logs/services, update check, display/access-
   ibility settings, Game Bar, WSL/Hyper-V…); 6 refused by design
   (registry, partition/format, user/password creation, Wi-Fi password
   reveal, firewall/BitLocker policy, reset/reinstall).
2. Unknown desktop-app workflows cannot actually learn the UI in
   production wiring: `chooseNextStep`'s button-learning branch needs
   `obs.buttons`, but `executeWithOutcome`'s `observe()` in
   `desktop/execute.cjs` never supplies buttons (browser snapshot
   text/url/title only). The CapCut-style path is test-only today.
3. No general file manager, no multi-monitor/window arrangement, no
   clipboard (gated/planned), single real mouse/keyboard — parallel
   tasks (`desktop/task-manager.cjs`) share one focus/cursor, so true
   parallel PC work is not possible; parallelism is browser-tab level.
4. Everything Windows-specific (UIA, PowerShell ops, installer,
   auto-update) is only provable on a real Windows PC; this sandbox
   cannot verify any of it.

### Phase 4 — Browser
1. Two browser surfaces (Kelik Browser step-browser + Chrome
   extension) with different capabilities; Google/login work depends
   on the user's Chrome + extension pairing. Connectors
   (Gmail/Drive/YouTube/Facebook OAuth) are env-gated and not
   one-tap: without a registered OAuth client they honestly fall back
   to browser help (`src/agent/connectors.ts`).
2. Click-finding is DOM/label based; canvas/WebGL apps, shadow-DOM
   extremes and icon-only controls fall back to ask/permission.
   Captcha = checkbox attempt only; puzzles, login walls, OTP and
   payment are user steps by design (correct, but bounds autonomy).
3. Page observation for planning is text/title/url — no structured
   element list reaches the outcome planner (Phase 3 gap 2 applies
   to web buttons too).

### Phase 5 — Autonomous
1. No autopilot: no scheduler/daemon that initiates work, no
   long-horizon goal pursuit across restarts (checkpoint resume is
   "say continue", human-triggered), no background self-tasking.
   `docs/ROADMAP-IDEAS.md` is the only autopilot mention in code/docs.
2. Autonomy is bounded by design at every guarded boundary
   (send/pay/delete/install/publish/login/captcha) — correct for
   safety, but "fully autonomous Windows agent" is not a true claim.
3. Recovery autonomy depends on backend search providers being
   configured/reachable; with no search, strategies shrink to
   alternate/observe/keyboard/official-route guesses.
4. Self-heal can only apply 7 allow-listed safe fixes; anything novel
   is report-and-ask. It cannot repair its own code.

### Phase 6 — QA
1. 356 vitest files, but they are overwhelmingly unit/sandbox with
   mocked search/executors. Browser smoke tests exist
   (`tests/browsers/`, `npm run test:browsers`) but are **not** part
   of `npm test` and skip when site builds are missing.
2. The 30-task ×3 record (`docs/kelik-30-task-record-3.20.72.json`)
   is explicitly "sandbox simulation, NOT real PC execution" — the
   real-PC 30-task run is still owed. Release gate checks version
   surfaces/packaging/smoke and leaves Windows validation as a
   documented Zain-PC checklist (`desktop/release-gate.cjs`).
3. No end-to-end harness drives the real Electron app on Windows in
   CI; installer/auto-update/forced-update paths are PC-proof-pending
   per release. Regression risk concentrates in the voice-interface
   mirror pair and the execute/server monoliths.

## 4. Prioritized fix list

**P0 — reliability/safety, small**
1. ✅ Done here: outcome loop survives throwing steps (below).
2. Redact checkpoint `tried`/`queries`/`completedSteps`/
   `lastStrategy` **and** compare dedupe on the redacted form in
   error-recovery (both files together, with resume test).
3. Checkpoint store: quarantine corrupt file instead of overwriting
   all entries; surface save failure in the result
   (`checkpointSaved:false`); unique tmp name per save; key from
   unredacted-but-hashed request so distinct requests don't collide.
4. Feed `obs.buttons` (browser snapshot elements + UIA window
   controls) into `executeWithOutcome` observe() so unknown-app UI
   learning works outside tests; add a wiring test that fails if
   buttons stop flowing.

**P1 — verification honesty**
5. Outcome loop criteria via `verify-interface.cjs` typed checkers
   instead of message regex; `opened` must match intended host/app;
   fix `playing` precedence so unverified never counts.
6. Persist outcome-loop trail to the checkpoint store as steps
   complete (crash-safe resume, no repeated finished steps).
7. `blocked` exits become `ask` with checkpoint saved + one concrete
   question, never a silent dead end.
8. Delete or wire the dead `GUARDED` regex in outcome-planner; make
   the header claim match the code.

**P2 — capability**
9. Implement planned Windows ops in value order: file
   create/rename/copy/move + ZIP (gated), Defender status, update
   status, restore point before risky work.
10. One planner owner: outcome loop consumes goal-planner sub-tasks
    and workflow limits explicitly; retire/merge `planner.cjs`.
11. Real-PC QA: 30-task ×3 on Zain's PC per release + Electron
    end-to-end smoke on Windows; browser tests into the release gate.
12. Connectors: registered OAuth clients or keep the honest browser
    fallback labelled as such everywhere.

## 5. Fix made in this audit (Phase 1, one gap)

`desktop/outcome-planner.cjs` — `runOutcomeLoop` now catches a
throwing `execute`/`observe`/`chooseNextStep` and returns the same
honest structured failure as every other exit: `ok:false`,
`partial` true iff an earlier step succeeded, `outcomeComplete:false`,
`verification.verified:false`, full `outcomeSteps` trail (throwing
step marked `threw:true`), `completedSteps` naming finished steps so
recovery never repeats them, and a plain message with **no raw error
text** (paths/secrets cannot leak). Upstream recovery still runs its
varied strategies on this `ok:false` result — no behaviour is removed,
only the dead end. Test: new case in
`tests/outcome-planner-2026-12-18.test.ts` (throw on step 2, throw on
step 1, observe throws; secret/path absent from message).

## 6. Honest limits

- **Kelik Mini is small**: a 35-intent classifier (~1.2 MB fp16,
  ~0.6M params), 79.49% on real external held-out data. It routes
  commands offline; it does not reason, write, or plan like an LLM.
- **The brain is online or Loyal-local**: heavy reasoning comes from a
  user-chosen provider (screenshots leave the PC to that provider,
  stated in `src/agent/brain.ts`) or a local model. Loyal 6GB is a
  user-downloaded 6.16 GB text-only model needing ~8 GB free RAM and
  a patched llama.cpp; it cannot see the screen, so precise clicking
  with it is weaker (`docs/LOYAL-6GB.md`). No key/no local model ⇒
  rules + Mini + search only.
- **Sandbox ≠ Zain's PC**: this audit and its tests ran in a Linux
  sandbox. UIA gates, PowerShell ops, real mouse glide, Chrome
  extension, installer and auto-update are unproven here; several
  shipped claims remain Zain-PC-proof-pending. Unit-green is not
  "works on Windows".
- Guarded actions (send/pay/delete/install/publish/login/OTP/
  captcha-puzzle/payment) always stop for the user. That is the
  design, and it caps autonomy — say so plainly, never sell around it.
