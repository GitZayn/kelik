# Kelik language server (`kelik lsp`)

Kelik ships a Language Server Protocol server so editors can offer
compiler-grade help while you type: the same diagnostics as
`kelik check` (with one-click quick fixes), hover documentation
from the grammar tables, block-aware completion, and formatting
with `kelik fmt`. It is hand-rolled JSON-RPC 2.0 with
Content-Length framing and zero runtime dependencies, like the
MCP server (`kelik mcp`).

## Starting the server

```sh
kelik lsp          # or the standalone bin:
kelik-lsp
npx kelik-lsp      # without a global install
```

The server speaks LSP over stdin/stdout. Nothing but protocol
frames is written to stdout. `kelik-lsp --version` and
`kelik-lsp --help` print and exit.

## VS Code

Install the Kelik extension (`editors/vscode` in this repo;
Marketplace publishing is a separate owner step — see the
extension README for packaging a `.vsix`). With the Kelik CLI on
your PATH (`npm install -g kelik`), the extension starts
`kelik lsp` automatically for `.kelik` files. Settings:

| Setting | Default | Meaning |
| --- | --- | --- |
| `kelik.cliPath` | `"kelik"` | CLI used for the language server (`<cliPath> lsp`) and fallback checks |
| `kelik.useLanguageServer` | `true` | When `false`, use check-on-save diagnostics + `kelik fmt` formatting instead of the server |
| `kelik.trace.server` | `"off"` | LSP trace level (`off` / `messages` / `verbose`) |

The **Kelik: Restart Language Server** command restarts the
server (also automatic when `kelik.cliPath` or
`kelik.useLanguageServer` changes). If the server cannot start,
the extension falls back to running `kelik check --json` on
open/save and `kelik fmt -` for formatting, and says so once.

## Other editors (generic LSP clients)

Point any LSP client at `kelik lsp` (or `npx kelik-lsp`) with
stdio transport and associate it with `*.kelik` files. Examples:

**Neovim** (built-in LSP, `vim.lsp.config`):

```lua
vim.lsp.config.kelik = {
  cmd = { "kelik", "lsp" },
  filetypes = { "kelik" },
  root_markers = { "kelik.json" },
}
vim.filetype.add({ extension = { kelik = "kelik" } })
vim.lsp.enable("kelik")
```

**Emacs** (Eglot):

```elisp
(add-to-list 'eglot-server-programs '(kelik-mode "kelik" "lsp"))
```

**Helix** (`languages.toml`):

```toml
[language-server.kelik]
command = "kelik"
args = ["lsp"]

[[language]]
name = "kelik"
scope = "source.kelik"
file-types = ["kelik"]
language-servers = ["kelik"]
```

## Features

- **Diagnostics** — full compiler diagnostics on open and on
  every change (full-document sync), mapped to LSP ranges with
  their stable `KL####` codes. The document is compiled with its
  nearest `kelik.json` project context (plugins, INCLUDE/LAYOUT
  resolvers, tokens, project styles, budget, data repos), so
  editor results match `kelik check`. Diagnostics that point
  into an INCLUDE partial or LAYOUT file are published against
  that file. Fixable diagnostics name their fix in the message.
- **Quick fixes** — `textDocument/codeAction` returns a
  `quickfix` action for every fixable diagnostic overlapping the
  requested range; applying it performs the same machine edits
  as `kelik repair`.
- **Hover** — commands show their description, properties and
  example; properties show their description, type, required
  flag and allowed values; enum values, FIELD types, `END`
  lines, `EXTENDS`, `TOKEN` and booleans are documented too.
  Everything comes from the grammar tables, so hover cannot
  drift from the language.
- **Completion** — block-aware: at line start, the commands and
  properties valid in the enclosing block (properties already
  used in the block are omitted), with snippet skeletons for
  block commands; after a property name, its enum values or
  `TRUE`/`FALSE`; inside a string, enum values, component names
  for `USE`, class names for `CLASS`, and table names for
  `DATATABLE`/`DATAFORM`/`DATASTATS`. `END <BLOCK>` is always
  offered inside a block.
- **Formatting** — `textDocument/formatting` runs the canonical
  formatter (`kelik fmt`): 4-space indentation (or the client's
  `tabSize` when `insertSpaces` is set), canonical property
  order, named END lines, comments preserved. See SPEC §13.11
  for the canonical form.

## Project context

For each document the server walks up from the document's
directory to the nearest `kelik.json` and loads it like the CLI
does (the CLI's `kelik check` looks in the file's directory and
the working directory; walking up additionally covers pages in
subfolders such as `src/`). Contexts are cached per document
path and refreshed when a `kelik.json` is saved or when the
client reports watched-file changes
(`workspace/didChangeWatchedFiles`). A broken `kelik.json` or a
plugin that fails to load falls back to a context-free compile
instead of failing the editor session; `kelik check` remains
the place that reports the project error.

## Protocol notes and limits

- Full-document sync only (`textDocumentSync.change = 1`); no
  incremental sync, rename, references, or document symbols in
  this release.
- One client per process (stdio). Requests before `initialize`
  answer `-32002`; unknown methods answer `-32601`; `exit`
  terminates with code 0 after `shutdown`, 1 without.
- The server reads project files from disk (kelik.json,
  partials, layouts, styles, plugins) and makes no network
  calls. Plugins are local code loaded with compiler-level
  trust, exactly as in the CLI — only open projects whose
  plugins you trust.
- Hover/completion context comes from a tolerant line scanner,
  so it keeps working while code is mid-edit and does not
  parse; plugin commands complete generically (their props are
  known to diagnostics, not to completion).
