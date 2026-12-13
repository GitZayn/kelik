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
# or, without installing:
npx -y kelik-mcp
```

## Connect your agent

### Claude Code

```bash
claude mcp add kelik -- npx -y kelik-mcp
```

or add to `.mcp.json` in your project:

```json
{
  "mcpServers": {
    "kelik": { "command": "npx", "args": ["-y", "kelik-mcp"] }
  }
}
```

### Cursor

Settings → MCP → Add new MCP server, or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "kelik": { "command": "npx", "args": ["-y", "kelik-mcp"] }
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
| `kelik_generate` | Full Generation Engine from a business `brief`: validate → generate → repair → QA → compiled summary. Missing data becomes owner TODOs — prices are never invented. |
| `kelik_repair` | Apply compiler-issued fixes until clean; returns repaired source and what changed. |
| `kelik_qa` | Structured QA report: compile cleanliness, budgets, SEO/meta, accessibility, form wiring, honesty checks. `browser: true` adds headless viewport checks (overflow, tap targets). |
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
- **Deterministic.** Same inputs → byte-identical outputs, proof
  records included, so an agent's work is reproducible and auditable.

## Troubleshooting

- **`kelik-mcp: command not found`** — use `npx -y kelik-mcp`, or
  install globally: `npm install -g kelik`.
- **Client shows no tools** — check the server starts standalone:
  `echo '{"jsonrpc":"2.0","id":1,"method":"ping"}' | kelik-mcp`
  should print a JSON-RPC response.
- **Node version** — Kelik requires Node ≥ 18.

See also: `docs/SPEC.md` §13.10 (normative), `docs/AGENTS.md`
(the agent workflow + language card), `docs/ENGINE.md`.
