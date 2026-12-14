# Kelik AI — agent development framework

Kelik is two products in one package:

1. **Kelik** — the programming language, compiler, Studio and CMS.
2. **Kelik AI** — a deterministic agent framework any AI model or
   coding agent (its own, or an existing one) drives through the
   library API or MCP (`kelik_agent`, `kelik_permission`). The
   framework never calls a model itself: the model reasons, Kelik
   remembers, verifies and guards. That split is the point —
   hallucinated code, context loss and "done" that isn't done are
   caught by checks, not by hoping the model behaves.

## What it solves

| Agent problem | Kelik AI answer |
|---|---|
| Context loss on big projects | `indexProject` + `createProjectMemory` (symbols, dependencies, architecture, decisions, JSON-persistent) and `contextPack` (ranked, budget-capped relevant files per task) |
| Hallucinated files/functions/APIs | Index is ground truth; `codeReview` flags dead local links; compiler diagnostics carry machine fixes |
| Repeated bugs / regression | `regressionBaseline` + `regressionGuard` (accept/reject/rollback verdict), `safeEdit` (guard or automatic rollback), checkpoints |
| Incomplete implementation | `verifyRequirement` decomposes a requirement (booking, shop, auth, forms…) into evidence checks — honest pass/fail/unknown, complete only when every check passes |
| Poor debugging | `selfDebug`: reproduce → root-cause grouping → machine fixes → re-verify → regression, with a step log |
| Architecture drift | `defineContract` / `checkContract` / `scaffoldPage`: structured generation inside declared contracts; `generateDocs` keeps documentation generated from the index |
| Security holes | `securityAudit` (secrets, eval/innerHTML, SQL concatenation, unescaped input, http resources…), plus PC-use permissions below |
| Tool/environment failure | `dependencyAudit`, `performanceAudit`, `visualTestPlan` (viewport/overflow/alt/tap-target risks) |
| Unreliable completion | Requirement verification + regression guard + QA proof records; failed changes roll back |

## Database intelligence

`parseSchema` / `schemaFromProject` read SQL (and project files)
into tables, columns and foreign keys. `planMigration(from, to)`
emits statements **and** a rollback plan, flagging destructive
changes instead of hiding them. `validateQuery` checks tables and
columns exist, warns on `SELECT *`, and errors on unguarded
`DELETE`/`UPDATE` and concatenation-shaped injection risk.

## Multi-agent orchestration

`AGENT_ROLES` (planner, developer, debugger, database, security,
testing), `planTask` builds a deterministic task graph that always
ends in verification, `createRun` / `completeTask` / `failTask` /
`retryTask` run it as a state machine (dependents block on failure,
retry recovers), and `handoff` passes a structured context packet
between roles — decisions, changed files, evidence, open risks.

## PC-use permissions

The agent never touches the user's computer silently. Every PC
capability is a named scope with a risk level: `pc.screen.view`,
`pc.mouse`, `pc.keyboard`, `pc.apps.open`, `files.read`,
`files.write`, `files.delete`, `terminal.run`, `browser.use`,
`network.access`, `install.software`, `publish.deploy`,
`credentials.use`, `payments.make`.

- Deny by default. A request must state its reason in plain
  English; `permissionPrompt` renders the approval card.
- Grants: once / session / timed / always, optionally limited to
  one target (folder, app, command) and one task. Revocable.
- Denial beats grants until the user grants again.
- `classifyAction` + `guardAction`: describe the action, get
  allowed / denied / needs-approval. Unclassified actions are
  treated as critical. Run nothing unless allowed.
- Every request, grant, denial, use and revocation is audit-logged.
  Policies serialize to JSON for storage (e.g. `~/.kelik/permissions.json`).

## Surfaces

- Library: everything above is exported from `kelik` (`src/agent/`).
- MCP: `kelik_agent` (index/context/debug/requirement/audit/plan/
  schema/migration/docs) and `kelik_permission`
  (classify/guard/grant/deny/revoke/list, stateless policy JSON).
- Works on Kelik projects and on HTML/CSS/JS/PHP/SQL projects —
  the index, audits and memory are language-agnostic.

## Kelik Voice interface (3.20.28)

Voice needs an interface, not a terminal:

```sh
kelik voice-app
```

That opens the Kelik Voice page in your browser (localhost only).
Tap the microphone, speak full English sentences — "Kelik, could
you please open Chrome?", "Create a website for my bakery",
"Publish my website" — and Kelik answers out loud in English
(browser speech recognition + synthesis, en-US; typed fallback on
the same page). Before any PC action it shows a permission card
(Allow once / This session / Always / Deny); the same answer works
by voice. Nothing touches the PC without a grant, denial beats
grants, and "revoke all permissions" clears everything. The
interface hands an approved action plan to the host/agent; it
never pretends an action ran. Library API:
`parseVoiceIntent` / `handleVoiceUtterance` /
`answerVoicePermission` / `voiceInterfaceHtml`; MCP tool
`kelik_voice` (parse/utterance/answer, stateless policy JSON).

## Kelik desktop app (3.20.30)

The same Kelik Voice interface in its own desktop window:

```sh
kelik desktop
```

Or install it: Windows `Kelik-Setup-<version>.exe`, macOS dmg,
Linux AppImage (built per operating system by the `desktop`
GitHub Actions workflow; unsigned until a signing certificate is
configured). The window serves the voice page on 127.0.0.1 only,
grants the microphone only to that local page, denies every other
permission request, and keeps your voice session and permissions
on your computer. Approved actions are handed to the host as a
plan, exactly like `kelik voice-app`. If the desktop app is not
installed, `kelik desktop` says so and points to the installer
and to `kelik voice-app`.

## Tutorial

[docs/TUTORIAL.md](TUTORIAL.md) walks through connecting your AI
coding agent to Kelik (MCP config, `kelik_agent` /
`kelik_permission` / `kelik_voice`, library API) and every feature
above step by step, with exact commands.

## Desktop features + Settings (3.20.31)

New in 3.20.31: desktop shortcut (CmdOrCtrl+Shift+K), notifications, auto-update check (notify + download, never silent install), screen capture only after permission, mouse plan, play a song on YouTube after permission, network devices list (name/IP/online), and Settings — voice, permissions, language, theme, model, shortcut, privacy, backup, history, account (local only, no raw API keys stored). See docs/TUTORIAL.md.

## Kelik Mini (3.20.32)

New in 3.20.32: Kelik Mini, Kelik's own small model trained from scratch for free (19,952 parameters, 4,563 English + Roman Urdu examples, offline intent understanding via `kelik model "..."` / `predictKelikIntent`; a small intent model, not a large language model). Training code and dataset live in
`model/train_kelik_mini.py`; metrics in `model/kelik-mini-metrics.json`;
full guide in [KELIK-MINI.md](KELIK-MINI.md).
