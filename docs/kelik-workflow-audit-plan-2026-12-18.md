# Kelik Complete Workflow — Repository Audit, Gap Report & Implementation Plan

Date: 2026-12-18 · Baseline: Kelik 3.20.72 (package.json + desktop/package.json), extension 1.6.8 (next bundle), Mini 6.8.0
Status: Phases 1-5 IMPLEMENTED 2026-12-18 (additive, next bundle, no version bump). Phase 6 skipped — central backend does not exist, no simulated sync. Zain PC proof pending.
Method: code inspected (module sizes, state machine, tests count), not docs alone. 321 test files.

## 1. What exists today (implemented, in code)

| Area | Modules | State |
|---|---|---|
| UI / input | src/agent/voice-interface.ts (4278 lines) + desktop copy, desktop/server.cjs (2306), main.cjs (2577), overlay.cjs pill | Implemented. Duplication: voice-interface exists twice (src + desktop copy, synced by hand) — drift risk, already caused bugs. |
| Kelik Mini | model/ (Mini 6.8.0 metrics), intent routing in voice-interface/decision-router | Implemented, small intent model, not an LLM. |
| Online Brain | src/agent/brain.ts (546), knowledge-routing, web-answer | Implemented, free-tier limits; router prepared not deployed. |
| Intent / routing | decision-router.ts, workflow.cjs routeTask (1332) | Implemented, rule-heavy; new phrasings still miss (Zain PC failures 17 Dec). |
| State machine | desktop/workflow.cjs createStateMachine: RECEIVED→READ_SCREEN→REUSE_CHECK→PLAN_STEPS→APPROVAL→ACT→VERIFY→DONE, PAUSED_USER/ASK_USER/STOPPED/PARTIAL/RECOVER; illegal transitions rejected in code; DONE only via VERIFY | Implemented (Phase 1 thin path, sandbox-proven; Zain PC proof pending). |
| Safety | desktop/guardrails.cjs (397): one-time action-bound approval token, payment never by Kelik, password/OTP/card typing refused, step/time caps, redacted log; secret-words voice approval; read-only terminal allow-list | Implemented in code. Element-name gate (UIA/page structure before every click) implemented in pc-mouse/workflow, PC proof pending. |
| Browser agents | desktop/step-browser.cjs (2231) Kelik Browser, extension-bridge.cjs (1352) Chrome, click-finder.cjs (1324) | Implemented. Two parallel browser stacks = duplicated logic (ad-skip, click finding fixed twice). |
| PC agent | desktop/pc-mouse.cjs (787) real mouse/UIA/takeover abort, pc-terminal.cjs (977) | Implemented, sandbox-proven; Windows layer proof only on Zain PC. |
| Website agent | src/engine/*, src/agent/website-brief.ts, design.ts | Implemented; design variety fix in next bundle. |
| Research agent | desktop/discovery-engine.cjs, standalone mini-discovery-engine | Implemented (TXT/CSV/JSON in Kelik; PDF only standalone). |
| Voice agent | whisper.ts (605), speak.ts (397), realtime STT partials (next bundle) | Implemented; call voice-reply bug fixed in next bundle, PC mic/audio proof pending. |
| MCP agent | src/agent/mcp-client.ts (781), Settings approve UX | Implemented; one-tap OAuth NOT implemented (honest). |
| Games / Robot | two-player-games.cjs, robot-sim.cjs, scene3d.cjs | Implemented, click-only games; robot simulator only. |
| Memory | src/agent/memory.ts (1079), work-memory.ts (582) | Implemented, local PC only. |
| Learned solutions | desktop/learned-solutions.cjs (570), error-recovery.cjs (518) lookup-before-task (next bundle) | Implemented locally. Central sharing endpoint does NOT exist — payload prepared, nothing uploads. |
| Skills | desktop/skills.cjs, Skills tab | Implemented; skill = saved verified plan, executor re-plans steps (not exact click replay). |
| Verification | src/agent/verify.ts (1425), workflow VERIFY state, per-task proof checks | Partial: strong for terminal/file/website; browser proof still text-based in places (homepage text once accepted as answer — fixed for Vercel/GitHub tails, not general). |
| Error recovery | error-recovery.cjs: hidden backend search, varied retry, max 3/step, checkpoint | Implemented; search quality weak on some queries (DDG), Exa when approved. |
| Logging | desktop/task-log.cjs, error-log.cjs, task-manager.cjs | Partial: logs exist, no single structured audit record per task with state transitions. |
| Tests | 321 test files, full suite 4023 passed at 3.20.72 | Strong unit/integration; adversarial coverage partial (trap tests exist); real Windows E2E only via Zain PC manual tests. |

## 2. Gaps vs the ChatGPT spec (honest)

1. **No unified task record.** Task ID, subtasks, dependencies, checkpoints, evidence, retry count exist scattered (task-manager, workflow history, skills) — no single Task object every agent reads/writes. Parent/child task tracking: NOT implemented (parallel tasks exist, dependency graph does not).
2. **State names differ** from spec (RECEIVED/READ_SCREEN/... vs CREATED/UNDERSTANDING/...) — equivalent coverage except BLOCKED/NEEDS_USER_ACTION/CANCELLED are folded into ASK_USER/STOPPED. Renaming is cosmetic; missing explicit BLOCKED state is real.
3. **No standardized agent contract.** Each agent (browser/Chrome/PC/terminal/website/research/MCP) has its own request/response shape; execute.cjs (2770 lines) is the glue. This is the biggest duplication source.
4. **Verification interface not common.** Each executor verifies its own way; no shared `verify(criteria, evidence)` interface; model-adjacent text answers can still slip through on unhandled tails.
5. **Planning shallow.** Decomposition = clause splitting + combined plans; no dependency detection, no capability validation before plan, parallel only for browser tabs.
6. **Audit log not structured/unified.** No per-task redacted record of transitions/permissions/recovery/verification in one place.
7. **Central learning backend absent** (known, honest): skills/learned stay local; consent payload ready, no endpoint, no candidate fetch.
8. **Release gate incomplete:** build+tests+installer integrity yes; fresh-install test and actual Windows validation are manual (Zain PC), not automated; DMG/site/Product Hunt lag behind version.
9. **Duplication:** voice-interface ×2, browser stacks ×2, click-finding ×2, ad-skip ×2. Every fix lands twice or drifts.
10. **Planned/not real:** one-tap Google OAuth, Kelik Cloud hosting, external security audit, own big model, PDF/DOCX in Research tab, exact click-replay skills.

## 3. Implementation plan (phases, Zain approval each)

**Reuse:** workflow.cjs state machine, guardrails.cjs, error-recovery, learned-solutions, skills, pc-mouse, pc-terminal, step-browser, extension-bridge, verify.ts, memory, discovery-engine, mcp-client. No rewrites.

**New modules (only these):**
- `desktop/task-record.cjs` — unified Task object + parent/child + checkpoints + evidence + audit entries (redacted), persisted per task.
- `desktop/agent-contract.cjs` — standard request/response + capability declaration; adapters wrap existing executors, no executor rewrite.
- `desktop/verify-interface.cjs` — common completion-criteria checkers (URL, file, UI text, playback time, sent-list, terminal output, website QA) used by all agents.

**Files to modify:** execute.cjs (route through contract), server.cjs (task record lifecycle), workflow.cjs (add BLOCKED/NEEDS_USER_ACTION/CANCELLED states), task-manager.cjs (parent/child), CHANGELOG, docs.

**Order:**
1. Phase 1 — Task record + audit log (no behaviour change; record what already happens). Tests: record completeness, redaction, transition legality.
2. Phase 2 — Agent contract adapters for terminal + PC mouse first (thin path), then browser/Chrome, then website/research/MCP/games/robot. Tests per adapter + duplicate-execution + permission-bypass adversarial.
3. Phase 3 — Common verification interface; migrate Vercel/GitHub/YouTube/file tails onto it; homepage-text-as-answer becomes impossible by construction. Tests: false-success traps.
4. Phase 4 — Planner: dependency detection, capability validation, parent-complete only when children complete. Tests: multi-step decomposition, cancellation, parallel safety.
5. Phase 5 — Release gate automation: fresh-install smoke in CI, installer integrity check, version-surface sync check; Windows validation remains Zain PC checklist (documented, 30-task ×3 record).
6. Phase 6 (only if Zain approves + backend exists) — central learned-solutions endpoint with consent; until then no simulated sync.

**Risks:** execute.cjs is 2770 lines of glue — adapter migration can regress working paths (mitigate: one agent at a time, full suite each phase, Zain PC test prompt per phase); voice-interface duplication (mitigate: single-source build step in Phase 2); Windows-only behaviours unprovable in sandbox (mitigate: honest labelling + Zain PC proof, recording rule); scope creep into Cloud/OAuth/big-model (out of scope here).

**Test requirements per phase:** unit + integration + adversarial (prompt injection in page/email/PDF text, permission bypass via Enter/shortcut/terminal, duplicate submit, takeover mid-action, memory consent off, learning from unverified task refused) + regression full suite + real-app proof recording.

## 4. Recommendation

Approve Phase 1 only first (task record + audit). It makes every later phase measurable and changes no user-visible behaviour. Do not start Phase 2 until Phase 1 records prove complete on Zain PC tasks.
