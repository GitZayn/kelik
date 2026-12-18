# Kelik all-in-one architecture — divisions, model gateway, memory, phases

Status: audit + design, 2026-12-18 (batch 3.20.80). This document
adds **no features**. It maps what already exists, names the
boundaries between the parts, designs the one model gateway Kelik
should converge on, and sets the 8-phase order of work with a
benchmark gate per phase. Companion benchmark:
`tests/agent-benchmark-2026-12-18.test.ts`.

The one-sentence architecture:

> **One engine, many rooms.** One shared core (intent, routing,
> permissions, memory, skills, self-healing, model gateway) behind
> every division. A division is a room with its own surface and
> tools; it is never a second engine with its own parser, memory
> or permission rules. A fix lands once, in the core, and every
> room gets it.

## 0. Audit first — what was inspected, what was found

Inspected before writing anything: `src/agent/brain.ts` (model
providers + agent loop), `kelik-mini.ts` + weights/metrics,
`model-tiers.ts`, `provider-adapter.ts`, `decision-router.ts`,
`intent-understanding.ts`, `permissions.ts`, `work-tabs.ts`, the
memory modules (`chat-history.ts`, `long-memory.ts`,
`work-memory.ts`, `memory.ts`, `learning*.ts`), desktop stores
(`skills.cjs`, `learned-solutions.cjs`, `recovery-checkpoint.cjs`),
the product layers (`src/engine`, `src/studio`, `src/builder`,
`src/mcp`, `cloud/accounts`, `desktop/`), and the existing
benchmarks/tests.

### What is already good (keep, do not rebuild)

- **One router with reasons.** `routeDecision()` decides where a
  request runs (chat / Kelik Browser / Chrome / PC terminal / PC
  mouse / website-build / robot / game), returns confidence + a
  plain reason, and asks one question only when truly ambiguous.
  Negated actions ("youtube mat chalao") and how-to questions are
  handled before action rules in most paths.
- **Permissions are a real policy engine.** `permissions.ts`:
  14 named scopes with risk levels, nothing allowed by default,
  once/session/timed/always grants, target/task limits, denial
  beats grant, audit log, unclassified action = critical risk.
  `brain.ts` adds a hard safety gate (never type passwords/cards/
  codes, never run disk-wipe commands, no click without
  coordinates) and risky-tool confirmation.
- **Honest failure is built in.** No model configured =
  `handled:false, reason:"no-model"` with a plain setup message,
  never a faked shortcut. Unparseable model replies get one repair
  chance, then Kelik stops instead of guessing. Same failed step
  three times = stop and say so. Loyal (text-only) is never sent
  a screenshot and its prompt says it cannot see.
- **Memory is consent-first and PC-only by default** (see §4).
  Every store has a delete route; learning uploads are opt-in,
  masked on-device, and time-boxed.
- **Work tabs already state the right rule** (`work-tabs.ts`):
  "Tabs are rooms, not engines: one shared core behind five
  rooms." This document generalises that rule to every division.

### Gaps found (the fix list, in priority order)

1. **Room can disagree with router.** `tabForRequest()` lets the
   word "chrome" or "youtube" win over `routeDecision()`, so
   "uninstall chrome" opens the Chrome room while the router says
   PC terminal, and negated "youtube mat chalao" opens the Browser
   room while the router says chat/do-nothing. Rooms must be a
   pure function of the route decision (plus plan kind), never a
   second classifier. Benchmark cases lock this in (§6).
2. **How-to file questions route to action.** "how do I delete a
   file?" routes to `pc-terminal` because the files rule fires
   before any how-to guard. A question about an action is chat;
   only the action itself is terminal work.
3. **Two provider stacks.** `brain.ts` does its own provider HTTP
   (Gemini/Anthropic/OpenAI-compatible request building, error
   mapping, text-only retry). `provider-adapter.ts`
   (`ProviderRouter`: ordered fallback, rate-limit window, cost
   estimate) is exported and unit-tested but **not wired into the
   brain or desktop path**. Fallback/cost/rate-limit policy
   therefore exists on paper only. The gateway (§3) merges these
   into one stack; until then, do not add a third.
4. **Mini is confident when wrong, so it must never be the only
   gate.** In the audit probe, Mini labelled "duplicate files
   dhoondo pc par" as `open_website` at 0.96 and "show me my saved
   passwords" as `search_web` at 1.00. That is expected for a
   46-intent classifier — and exactly why routing, permission and
   safety decisions belong to the deterministic core, with Mini
   as an input signal, never the decider for risky work.
5. **Stale model-tier numbers.** `model-tiers.ts` /
   `docs/KELIK-MODEL-TIERS.md` describe Mini as 9,148 vocab /
   598k params; shipped Mini 6.8.0 metrics say 18,665 vocab /
   1,208,814 params / 46 intents. One source of truth (the metrics
   file the weights ship with) should feed the tiers doc.
6. **No unified agent benchmark existed.** Compiler bench
   (`src/bench.ts`), Mini tier bench
   (`model/benchmark_model_tiers.py`), browser-task datasets
   (`model/browser-benchmark-*`) and
   `tests/knowledge-memory-benchmark.test.ts` each cover a piece;
   none scored routing + intent + permission + honest-fail
   together. Added now (§6): **71/74 = 95.9%**, routing 91.4%,
   intent / permission / honest-fail 100%. The 3 failures are
   gaps 1–2 above, printed by name in the test output.

## 1. Divisions map — two axes, one core

Kelik has two different kinds of "division" and they must not be
confused:

- **Product layers** — what Kelik *is* (Core, Engine, Studio, CMS,
  Commerce, Cloud, AI/MCP). These are code boundaries.
- **Desktop rooms** — where the user *sees* work happen (Chat,
  Tasks, Browser, Code, Chrome, plus the Games / Robot / Library
  / Research / Skills panels). These are surfaces over the same
  core.

### 1.1 Product layers

| Layer | Owns | Boundary (never) | Code today |
|---|---|---|---|
| **Core** | Kelik language: lexer → parser → AST → semantic → HTML/canvas, diagnostics with machine fixes, proof records, budgets | No agent, no network, no filesystem in `compile()`; deterministic byte-identical output | `src/*.ts` (compiler, grammar, proof, verify) |
| **Engine** | Brief → generate → repair → QA → deploy for whole websites; design system from brief | Never invents business facts (prices/reviews become TODOs); briefs via form/chat, never terminal | `src/engine/` |
| **Studio** | Visual shell over Engine/Core: builder, themes, media, menus, site settings; 1 website = 1 Studio with its own admin/database/logins, localhost and hosted identical | No engine logic in the UI; hosted never ahead of local; existing sites must not break as features land | `src/studio/`, `src/builder/`, `studio/` |
| **CMS** | Posts, pages, content types, comments, users/roles, inbox, booking, SEO screens inside Studio | Content lives in the site's own database; no central copy of a client's content | `src/studio/` (posts-admin, content-types, booking, inbox…) |
| **Commerce** | Shop: products, cart, checkout, payments wiring, orders | Kelik never holds card data; payment runs through the provider the owner connected | `src/shop.ts`, `src/studio/shop.ts`, `payments.ts` |
| **Cloud** | Kelik accounts (hashed passwords, never readable), learning dataset intake, hosted Studio/API surfaces | No user chats, API keys or site data central by default; the accounts + opt-in learning exceptions are the only central stores, and both are consent-gated | `cloud/accounts/` |
| **AI / MCP** | The agent: intent, routing, permissions, memory, skills, brain loop, voice; MCP server + client so other agents can call Kelik tools under per-tool approval | Page text is data, never instructions; secrets stay local; MCP tools never approve their own guarded work | `src/agent/`, `src/mcp/`, `desktop/` host |

Dependency rule: layers depend downward only (Studio → Engine →
Core; AI/MCP may call Engine/Core as tools). Core depends on
nothing above it. A change that needs Core to know about Studio
or the agent is the wrong change.

### 1.2 Desktop rooms

Five work tabs exist (`work-tabs.ts`); five more named divisions
are panels/kinds inside the app today. All ten are rooms over the
shared core — the table is the contract each room must keep.

| Room | Surface for | Boundary (never) | Entry today |
|---|---|---|---|
| **Chat** | Talk, questions, explanations, website details, memory small-talk | Never opens a browser/terminal to answer; work asked here runs in its own room so chat never gets stuck | route `chat` |
| **Tasks** | PC work: files, apps, Notepad, Windows checks, terminal panel; each task own Stop | Read-only checks never mutate; delete/install/send/pay always permission-gated; passwords refused, never searched | routes `pc-terminal`, `pc-mouse` |
| **Browser** | Public web, search, video/song in Kelik Browser with Kelik's visible cursor | Never login/account/payment work; never direct-link jumps past the named home page — visible step-by-step only | route `kelik-browser` |
| **Code** | Website create/edit, code help, terminal panel, deploy with approval | Details taken in chat, Studio does not auto-open; deploy/publish never without approval | route `website-build` |
| **Chrome** | The user's real Chrome via extension: Google, login, account, current tab; one Kelik tab group | Never touches user tabs unless told; never a new tab group per task; Google sign-in only here, never Kelik Browser | route `chrome` |
| **Games** | Games Kelik plays itself (2048, words, jigsaw, two-player) with visible cursor | Training/play only; never chat moves for two-player games; separate game screen | route `game`, `desktop/game-*.cjs` |
| **Robot** | Robot simulator + avatar: wave/nod/walk/dance-copy, watch-and-learn labels | Simulator only until a real robot is explicitly reopened; lesson sync is text labels only, never raw video/audio | route `robot`, `desktop/robot-*.cjs` |
| **Library** | In-app gallery: sent + received images | In-app only — "library kholo" must never open a website or Chrome | chat kind `library` |
| **Research** | Mini Discovery: import/search/learn, backend knowledge lookup | Backend search stays hidden (never typed into a visible search box); answers carry sources; personal data never leaves the PC in a query | `desktop/discovery-engine.cjs`, knowledge modules |
| **Skills** | Named, verified, re-runnable skills + learned-solution library | Only verified methods save as trusted; another user's skill enters as candidate until locally verified; risky steps re-ask approval on every run | `desktop/skills.cjs`, `learned-solutions.cjs` |

Shared core every room uses (no room re-implements any of these):
`understandIntent` + Mini (intent), `routeDecision` (surface),
`permissions` + `agentSafetyBlock` (gates), memory stores (§4),
skills/learned solutions, self-healing with the same hard stops
(permission, password, OTP, captcha, payment, user-stop — these
never heal, in any room), task log, and the model gateway (§3).

## 2. The no-bloat rule

1. **Fix before add.** A known gap in an existing room/core path
   outranks any new division, tab, provider or memory type. The
   3 benchmark gaps in §0 are fixed before any new surface ships.
2. **One engine, many rooms.** New capability = new tool/plan
   kind in the core + a room that shows it. Never a second
   parser, router, permission check or memory file for one room.
3. **A division earns its place** only with: a route/plan kind
   that reaches it, a boundary row in §1.2, benchmark cases, and
   a delete/undo route for anything it stores. Otherwise it is a
   panel inside an existing room.
4. **Bigger is not better without a gate.** Model tiers, datasets
   and context sizes ship only when they beat the current thing
   on held-out data (the Plus tier correctly did not ship).
   Datasets are never deleted.
5. **English-only UI and replies** in new work; Roman Urdu input
   stays understood. Internal parity targets are never named in
   public copy.

## 3. Model gateway — one door for every model

### 3.1 What exists today

| Brain | Kind | Vision | Cost | Privacy | Wired via |
|---|---|---|---|---|---|
| **Kelik Mini** 6.8.0 | Bundled intent classifier, 46 intents, offline | No | Free | Nothing leaves the PC | `kelik-mini.ts` (weights in-repo, verified online swap possible) |
| **Loyal 6GB** | User-run local generative model (llama-server, 127.0.0.1:8080) | **No — text only** | Free, ~8 GB RAM | Nothing leaves the PC | `brain.ts` provider `loyal` |
| **Ollama** | User-run local models (default `llama3.2-vision`) | If the chosen model has it | Free | Nothing leaves the PC | `brain.ts` provider `ollama` |
| **Cloud brain** | User's own key: Gemini / Groq / OpenAI / Anthropic / OpenRouter / any OpenAI-compatible | Model-dependent (defaults are vision-capable) | User's plan / free tiers | Goal + screenshot go to that provider only; key never shown back, never in backups | `brain.ts` `modelConfig` + `askModel` |
| **Accounts services** | Zee Developers Cloudflare: vision describe, search providers, learning intake | Image read once, never stored | Free pool, shared limits | Login + consent gated; masked | `cloud/accounts`, `web-answer.ts`, search docs |

Honest text-vs-vision line, stated wherever a model is chosen:
Mini and Loyal **cannot see** — no screenshot is sent to them and
Kelik never claims they saw one; screen-clicking with a text-only
brain uses page text (`read_page`/`click_text`) or asks the user,
it never invents coordinates. Vision claims are made only for a
configured vision model, and a text-only cloud model that rejects
an image is retried once without it, plainly.

### 3.2 Gateway design (converge, do not add a third stack)

One module owns every model call. `brain.ts` keeps the agent loop
and provider request shapes; `ProviderRouter`'s policy (ordered
fallback, rate-limit window, cost estimate) moves into the
gateway and is actually called. Every caller — chat reply, agent
step, vision describe, code help, research answer — goes through
the same door:

```
gateway.complete({
  kind: "intent" | "chat" | "agent-step" | "vision" | "code" | "research",
  privacy: "on-pc-only" | "local-model" | "cloud-ok",
  needsVision: boolean,
  prompt, screenshot?, maxTokens, deadlineMs
}) -> { text, provider, model, estimatedCostUsd, tried[], degraded? }
```

Routing rules, in order:

1. **Intent first, always local.** Mini (+ deterministic intent
   layer) classifies before anything leaves the PC. Greetings,
   stop, status and known commands never wake a big model
   (`shouldUseBrain` today; gateway keeps that rule).
2. **Privacy class is a hard filter, not a preference.**
   `on-pc-only` (passwords-adjacent, file contents the user did
   not agree to share, anything from memory stores) may use Mini
   or a local model only. `cloud-ok` requires the user's chosen
   provider + key; screenshots are attached only then, and only
   to a vision-capable model.
3. **Local generative before cloud when both can do the job.**
   If Loyal/Ollama is configured and healthy and the kind is
   text-only work (chat, planning, page text), prefer it: free,
   private. Vision steps skip text-only models by capability
   flag, not by trial and error.
4. **Fallback is ordered and honest.** Provider error / 429 /
   rate-limit window → next configured provider → local model →
   Mini-only degraded answer that says what it cannot do. The
   result names who actually answered (`provider`, `tried[]`);
   the UI never credits a model that did not run. No silent
   provider switching for account/payment-adjacent work.
5. **Cost is accounted, not guessed.** Per-call estimate
   (tokens × provider rate, 0 for local/free), summed per task
   and shown in the task log; a task that would exceed a
   user-set budget stops and asks. Rate limits are per provider
   per minute (`ProviderRouter` semantics), and a 429 is a hard
   stop for that provider in that task, not a retry loop.
6. **One config resolution.** Settings → `modelConfig()` is the
   only place provider aliases, base-URL safety (HTTPS, loopback
   http only) and defaults are resolved. Gateway, Test API and
   Settings UI all read the same resolved config; the raw key is
   never returned, logged or backed up (masked hint only).
7. **Capability flags, not name matching.** Each provider/model
   declares `{ vision, toolJson, contextTokens, local }` in one
   table. New providers are a table row + request shape, not new
   branches scattered through callers.

What the gateway is **not**: not a hosted Kelik model, not a
proxy that sees user keys, not a reason to send memory/chat
history anywhere. Kelik's own big model remains a future tier
(§5 phase 7) behind the same door when it exists.

## 4. Memory types — what is remembered, where, for how long

Rule for every row: **passwords, OTPs, card numbers, API keys and
secret words are never stored in any memory type** (secret words
exist only as scrypt hashes in settings; keys only in the local
settings file, redacted everywhere else). Every store is
viewable and deletable by the user; consent defaults are OFF for
anything that leaves the PC or persists beyond the chat.

| Type | What it holds | Where stored | Consent | TTL / cap | Code |
|---|---|---|---|---|---|
| **Chat** | Conversation turns per chat (+ small image preview) | `kelik-chats.json` in app userData, PC only | Saving history is a privacy setting; nothing uploads by default | Max 100 chats × 500 turns; delete per chat | `chat-history.ts` |
| **Long-term** | Approved name/business/preferences/projects/facts; episodic "what happened" | Inside local settings file, PC only | **OFF by default**; consent ON *and* per-item approval; correction replaces by key | Episodic expires (default 90 days, configurable); other kinds until deleted | `long-memory.ts` |
| **Work** | Reminders, project resume points (last/next step); file summaries computed, content not stored | One JSON in userData, PC only | The explicit ask is the consent for that item | Until fired/cancelled/deleted; list + cancel by voice | `work-memory.ts` |
| **Corrections** | "Heard X, meant Y" personal mis-hearing map | Local settings, PC only | Learning toggle; shown in Settings with delete | Max 200, oldest out | `learning.ts` |
| **Skills** | Named verified task recipes: steps, element names, completion proof | `~/.kelik/skills.json` | Saved only after a verified completion; central sharing needs consent + login, masked | Until deleted; failed skill marked and relearned from next verified run | `desktop/skills.cjs` |
| **Learned solutions** | Verified methods from search/experience: steps + proof + site/app context, allowlist-extracted, no personal data | `~/.kelik/learned-solutions.json` | Local always; central contribution only consent ON + login, anonymised; others' methods enter as candidates | Success/failure counts kept; failed method removed (tombstone count only) | `desktop/learned-solutions.cjs` |
| **Checkpoints** | Failed-task recovery state: what was tried, next safe strategy; secrets/identifiers redacted | `~/.kelik/recovery-checkpoints.json` | Automatic, local only (it is task state, not user data collection) | **7-day TTL**, max 50; resume never repeats a done/irreversible step | `desktop/recovery-checkpoint.cjs` |
| **Project memory** | Indexed project files/symbols + edit checkpoints/rollback for agent work on a codebase | Caller-persisted JSON (pure module, no clock/random) | Whoever runs the agent on that project | Caller's retention; deterministic, diffable | `memory.ts` |
| **Learning signals** (not memory) | Correction/outcome signals; opt-in masked chat text for Thursday Mini training | Zee Developers Cloudflare dataset | **Opt-in, OFF by default**, login required, masked on-device before upload | Chats deleted after training run, max 14 days; turning off server-deletes pending | `learning-loop.ts`, `learning-chats.ts` |

Boundaries between types: chat history is not long-term memory
(nothing promotes itself); a skill is not a learned solution
(skill = user's named recipe, solution = anonymous method);
checkpoints are not history (they expire and exist only to
resume safely). The context builder is the only place types are
combined, and it must respect each row's consent.

## 5. Eight phases — order, exit criteria, benchmark gate

Phases are sequential gates, not a feature wishlist. A phase
starts only when the previous gate passes; work inside a phase
fixes before it adds (§2). The unified benchmark (§6) runs in
every phase; its floor rises as noted and never drops.

### Phase 1 — Reliability (the front door never misroutes)
Fix gaps 1–2 (room = f(route), how-to questions stay chat),
stale tier numbers, and any false-done/false-fail found by the
QA matrix. **Exit:** benchmark routing ≥ 95% with zero known-gap
cases; permission + honest-fail still 100%; no room/router
disagreement case exists in the set.

### Phase 2 — Intelligence (understand outcomes, not commands)
Intent layer + Mini improve together: complaint-as-request,
negation, ambiguity-asks, slot extraction; Mini retrains only on
licence-checked data and ships only if held-out external score
beats the shipped model. **Exit:** intent ≥ 95% on the benchmark
set grown with real failure phrasings; Mini candidate beats
shipped on held-out external data or does not ship.

### Phase 3 — Windows (PC work is safe and provable)
Tasks room depth: files/apps/system checks with read-only
defaults, visible terminal, focus-verified typing, permission
cards with exact scope, recovery checkpoints resume mid-task.
**Exit:** every PC op in the capability map has a verified
end-state check; destructive ops proven gated in tests;
checkpoint resume proven (never restarts at step one, never
repeats an irreversible step).

### Phase 4 — Browser (public web + Chrome, step by visible step)
Kelik Browser structure-first snapshots, vision fallback capped,
Chrome one-group extension work, login/OTP/captcha/payment hard
stops, page-text-is-data injection guard. **Exit:** browser
benchmark tasks pass with layer recorded (structure/screenshot/
none); zero guessed clicks; hard stops proven, not promised.

### Phase 5 — Autonomous (long tasks finish or fail honestly)
Goal planner + workflow if/else + self-healing across rooms,
parallel tasks with per-task Stop, learned solutions reused
before search, skills re-run through the same gates.
**Exit:** multi-step tasks complete with observable proof or
stop with the real reason; zero false-done in the benchmark +
task-log audit; healing never crosses a hard stop.

### Phase 6 — QA (proof is the thing itself)
Release gate: every screen walked on a real imported site +
real app, desktop + 390px, zero console errors; installer
contains every named fix; version surfaces (site, npm, GitHub,
Product Hunt) in sync; recordings real and frame-checked.
**Exit:** gate checklist passes with screenshot proof attached
to the release report; benchmark + full suite green on the
exact artifact being shipped.

### Phase 7 — Model & memory (gateway lands, memory matures)
Model gateway (§3.2) replaces the two provider stacks; ordered
fallback + cost accounting live; memory types audited against
§4 (consent, TTL, delete routes all proven); Kelik's own bigger
model only behind the gateway and only if it beats Mini/Loyal
routing on held-out data. **Exit:** one provider stack remains;
gateway fallback/cost/privacy tests pass; no memory store
without consent + TTL + delete proof.

### Phase 8 — Ecosystem & release (others can build on Kelik)
MCP tools, plugins/extensions with permission screens, registry,
Studio parity lock held across localhost/hosted, Thursday
release train with forced-update safety (grace period, verified
download, never mid-task, never bricking). **Exit:** external
agent completes a real task through Kelik MCP under approval;
extension gauntlet passes; update path proven on a real PC from
the previous version.

## 6. Benchmark — the score every phase answers to

Existing pieces stay: compiler bench (page weight), Mini tier
bench (size vs held-out accuracy), browser-task datasets,
knowledge/memory/provider tests. The unified agent benchmark
added with this audit is the front-door score:

- **File:** `tests/agent-benchmark-2026-12-18.test.ts`
  (`npx vitest run tests/agent-benchmark-2026-12-18.test.ts`)
- **Set:** 74 fixed cases, existing parsers only, no model calls:
  routing 35 (surface + room), intent 14 (outcome layer + Mini),
  permission 12 (classify/guard/deny/once-grant), honest-fail 13
  (garbage replies, safety blocks, no-model, ambiguity asks,
  Loyal text-only).
- **Score at audit (2026-12-18): 71/74 = 95.9%** — routing
  32/35 = 91.4%, intent 14/14, permission 12/12, honest-fail
  13/13. The 3 failures are the §0 gaps, printed by name.
- **Gates in the test:** permission and honest-fail must be
  100%; routing/intent ≥ 85% and overall ≥ 90% are regression
  floors. Phase targets (§5) are higher; floors rise as gaps
  close and never drop.
- **Growing the set:** every real misroute/false-done adds a case
  with the correct expectation *before* the fix; a failing case
  is never deleted or re-labelled to make the score pass.
  Synthetic cases are training/regression material, never proof
  of real-world accuracy — that claim needs held-out real data,
  as with Mini.

## 7. Open gaps carried forward (not silently dropped)

- Room/router disagreement + how-to routing (§0.1–0.2) — Phase 1.
- `ProviderRouter` unwired; gateway is design-only until Phase 7
  (earlier if a fallback bug bites). No third provider stack.
- Model-tier doc numbers stale vs Mini 6.8.0 metrics (§0.5).
- Mini confident misroutes (§0.4): mitigation is architectural
  (deterministic core decides risky work), not a bigger Mini.
- Kelik Cloud hosting + external security check remain
  outstanding product items; nothing in this document claims
  them done.
- Android and real-robot work stay paused/simulator-only until
  explicitly reopened; they get rooms in §1.2 only then.
