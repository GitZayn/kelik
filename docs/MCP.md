# Kelik MCP Server

Kelik 3.9 ships a [Model Context Protocol](https://modelcontextprotocol.io)
server, so any MCP-capable AI agent — Claude Code, Cursor, or another
MCP host — can call Kelik as a tool **with guarantees**: structured
diagnostics with machine-applicable fixes, byte budgets, verifiable
proof records, and a full brief → generate → repair → QA engine loop.

The server is hand-rolled JSON-RPC 2.0 over stdio with **zero runtime
dependencies**. It is fully local: it makes no network calls and reads
or writes no files — tools operate only on the inputs they are given.

## Install

```bash
npm install -g kelik        # provides `kelik` and `kelik-mcp`
# or, without installing (the -p kelik matters — see below):
npx -y -p kelik kelik-mcp
```

> **Package-name warning.** `kelik-mcp` is a *bin inside the
> `kelik` package*, not a separate npm package — as of this
> writing no package named `kelik-mcp` exists on npm. Never run
> `npx kelik-mcp` without `-p kelik`: npx would fetch whatever
> package registers that name, which would not be Kelik. The
> only official package is **`kelik`**
> (repository `github.com/GitZayn/kelik`).
>
> **Provenance, honestly.** Kelik is published to npm from a
> maintainer account; releases do **not** currently carry npm
> provenance attestations (no Sigstore build attestation), and
> whether the publishing account has two-factor authentication
> enabled is not publicly verifiable from the registry — Kelik
> does not claim either. What you can check: the package name
> is exactly `kelik`, the repository field points at
> `github.com/GitZayn/kelik`, and npm's registry signatures /
> `dist.integrity` hash pin the tarball you downloaded. For a
> reproducible install, pin an exact version
> (`npx -y -p kelik@<version> kelik-mcp`) and review the diff
> before upgrading, as with any tool that runs as your agent's
> child process.

## Connect your agent

### Claude Code

```bash
claude mcp add kelik -- npx -y -p kelik kelik-mcp
```

or add to `.mcp.json` in your project:

```json
{
  "mcpServers": {
    "kelik": { "command": "npx", "args": ["-y", "-p", "kelik", "kelik-mcp"] }
  }
}
```

### Cursor

Settings → MCP → Add new MCP server, or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "kelik": { "command": "npx", "args": ["-y", "-p", "kelik", "kelik-mcp"] }
  }
}
```

### Any MCP client

Launch `kelik-mcp` (or `kelik mcp`) as a stdio server. The server
negotiates protocol revisions 2024-11-05, 2025-03-26 and 2025-06-18.

## Tools

| Tool | What it does |
| --- | --- |
| `kelik_grammar` | The Kelik language card — every command, style property, rule and error code, generated from the compiler's own grammar tables. `format: "json"` returns the full grammar.json. **Call this first.** |
| `kelik_compile` | Compile `source` (one page) or `files` (project map incl. `kelik.json`) → ok, byte/gzip/request stats, proof summary, structured diagnostics with fixes. Any error ⇒ `ok: false`, no output — never partial success. `output: "full"` adds the HTML. |
| `kelik_verify` | Recompute a document's embedded proof record: PASS/FAIL per claim (bytes, budget, mirror parity, a11y, security scans). |
| `kelik_explain` | Explain a diagnostic `code` (e.g. `KL3022`), a `construct` (e.g. `CAROUSEL`), or walk through `source`. |
| `kelik_generate` | Full Generation Engine from a business `brief`: validate → generate → repair → QA → compiled summary, plus a downloadable ZIP attachment (compiled site + editable sources + attached images/files) as an embedded resource. Missing data becomes owner TODOs — prices are never invented. |
| `kelik_repair` | Apply compiler-issued fixes until clean; returns repaired source and what changed. |
| `kelik_agent` | Kelik AI framework: project index/memory context, self-debug, requirement verification, security/performance/dependency/review/visual audits, multi-agent plan, schema, migration with rollback, generated docs. See KELIK-AI.md. |
| `kelik_permission` | PC-use permissions: classify/guard/grant/deny/revoke/list. Deny by default; the agent never uses the user's PC without a grant. |
| `kelik_qa` | Structured QA report: compile cleanliness, budgets, SEO/meta, accessibility, form wiring, honesty checks. `browser: true` adds headless viewport checks (overflow, tap targets). |
| `kelik_review` | Review a website built in ANY stack (React/Next, Vue, Angular, Svelte, HTML/CSS/JS, PHP/WordPress, Django/Flask templates, Rails ERB, static): mobile overflow/viewport, tap targets, contrast, forms, SEO, links, performance, XSS sinks, honesty flags on prices/reviews. Findings carry code/severity/file/line/exact fix. See docs/REVIEW.md. |
| `kelik_fix` | Apply Kelik's safe mechanical fixes to that site (viewport, alt, 44px targets, contrast, fluid widths, labels, JSX className/htmlFor, Django csrf…) — returns fixed files + diff. Never invents prices/reviews/content. |
| `kelik_proof` | Score before/after safe fixes, per-category pass/warn/fail, honest verdict (PASS / READY WITH WARNINGS / NOT READY). |
| `kelik_proof_report` | Shareable proof report (3.20, the 8th tool): pass emitted documents (`pages: [{path, html}]`) and get one self-contained HTML page summarising every guarantee `kelik_verify` recomputes per page — failures shown as failures, total page weight included. Same report as `kelik build --proof-report` / `kelik verify <dir> --report`. |

Resources: `kelik://card` (language card, markdown) and
`kelik://grammar` (grammar.json).

Every result is deterministic: same inputs, byte-identical outputs.
Invalid arguments return MCP `isError` results; the server never
crashes on a bad call.

## The agent loop

1. `kelik_grammar` — learn the language (one call).
2. Write Kelik source (or hand `kelik_generate` a brief).
3. `kelik_compile` — read diagnostics; apply their fixes, or let
   `kelik_repair` apply them all.
4. `kelik_qa` — quality gate.
5. `kelik_compile` with `output: "full"`, then `kelik_verify` —
   proof the output is what the compiler claims.
6. `kelik_proof_report` — the shareable page of every recomputed
   guarantee, for the site owner or client.

**Other-stack loop:** build in React/Vue/HTML/PHP/… → `kelik_review`
→ `kelik_fix` → resolve remaining human-decision items → `kelik_proof`
→ ship only on PASS / READY WITH WARNINGS. CLI twins:
`kelik review|fix|proof <dir>`.

Deploy stays a human-approved CLI step (`kelik deploy`) and is
deliberately not an MCP tool.

## Example session

A real session against `kelik-mcp` 3.9.0 (abridged; historical
transcript — the current server reports its own version and
serves 8 tools including `kelik_proof_report`):

```jsonc
// → initialize
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"claude-code","version":"1.0"}}}
// ← {"protocolVersion":"2025-06-18","serverInfo":{"name":"kelik","version":"3.9.0"}, …}

// → compile a page the agent just wrote
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"kelik_compile","arguments":{"source":"// kelik: 3.9\nPAGE \"Brightpath\"\n…"}}}
// ← structuredContent:
// {
//   "ok": true, "target": "html", "bytes": 2413, "gzipBytes": 1092,
//   "requests": 1, "errorCount": 0, "warningCount": 0,
//   "proof": { "buildHash": "ee4f7166…", "mirrorOk": true,
//              "parts": {"css":828,"js":0,"body":196,"proof":1131,"shell":258} },
//   "diagnostics": []
// }

// → verify the full output
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"kelik_verify","arguments":{"html":"<!DOCTYPE html>…"}}}
// ← { "ok": true, "verdict": "PASS", "claims": [16 claims, all ok] }
```

When a compile fails, the agent gets actionable diagnostics instead
of a broken page — for example an unclosed `PAGE` block returns
`KL2002` with a fix that appends `END PAGE`, which `kelik_repair`
applies automatically.

## Security notes

- **Local only.** The server runs as a child process of your MCP
  client. It makes no network calls.
- **No file access.** Tools take source strings and in-memory file
  maps; nothing is read from or written to disk. (The CLI's
  `kelik generate --out` remains the way to write a project to disk.)
- **Browser QA is opt-in.** `kelik_qa` / `kelik_generate` run
  headless-browser checks only when `browser: true` is passed, and
  only against the pages compiled from the given inputs.
- **No secrets.** The server needs no tokens or keys. Generated
  sites follow Kelik's honesty rules: no invented prices, no fake
  form success, no service-role keys in output (the verifier scans
  for them).
- **`kelik.json` is untrusted input.** A project map handed to
  `kelik_compile` / `kelik_repair` / `kelik_qa` is preflighted:
  plugin declarations are refused (MCP never loads or executes
  plugin code named by project config), secret-shaped values
  anywhere in `kelik.json` are refused by key path without being
  echoed, data-endpoint URLs must be https without embedded
  credentials, and file/path fields must stay inside the
  project. Compile plugin projects with the CLI in a checkout
  you trust.
- **Deterministic.** Same inputs → byte-identical outputs, proof
  records included, so an agent's work is reproducible and auditable.

## Troubleshooting

- **`kelik-mcp: command not found`** — use `npx -y -p kelik kelik-mcp`, or
  install globally: `npm install -g kelik`.
- **Client shows no tools** — check the server starts standalone:
  `echo '{"jsonrpc":"2.0","id":1,"method":"ping"}' | kelik-mcp`
  should print a JSON-RPC response.
- **Node version** — Kelik requires Node ≥ 18.

See also: `docs/SPEC.md` §13.10 (normative), `docs/AGENTS.md`
(the agent workflow + language card), `docs/ENGINE.md`.

## Attachments, images and the ZIP download

`kelik_generate` returns a ZIP attachment (`<business>-website.zip`)
as an MCP embedded resource (`kelik://download/<filename>`,
`application/zip`): the compiled site at the root, the editable
Kelik project under `project/`, and every accepted attachment at
its site path. Offer it to the user as the download. Pass
`zip: false` only when no download is wanted.

Kelik does not generate photos. When the user wants images in the
website, the connected agent generates them and passes them in:

```json
{
  "brief": { "name": "Example Driving School", "type": "driving-school" },
  "agentCanGenerateImages": true,
  "attachments": [
    { "name": "hero.png", "mimeType": "image/png", "dataBase64": "<base64>", "alt": "Learner car on a Leeds street" }
  ]
}
```

Image attachments become the site photos (`images/hero.png`) and
ship in the ZIP — no placeholder replacement. Safe non-image files
(pdf/txt/md/json/csv/fonts) ship under `attachments/`. Limits: 12
files, 5 MB each, 15 MB total; image bytes are checked against the
claimed type, and executables/scripts are refused.

Declare `agentCanGenerateImages` honestly. If your agent cannot
generate images, pass `false`: the result's `images.userMessage`
tells the user plainly that the site has no photos because the
connected agent cannot make them, and asks for real photo uploads
(which you then pass as attachments). Never present placeholder
art as real imagery.
