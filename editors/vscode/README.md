# Kelik for VS Code

Language support for [Kelik](https://github.com/GitZayn/kelik/blob/main/README.md) (`.kelik` files),
powered by the Kelik compiler's language server (`kelik lsp`):

- **Live diagnostics** — the compiler's structured diagnostics
  (stable `KL####` codes, source spans) as you type, compiled
  with your `kelik.json` project context (INCLUDE/LAYOUT
  resolution, tokens, project styles, plugins) so the editor
  matches `kelik check`. Diagnostics inside partials and
  layouts are reported in those files.
- **Quick fixes** — fixable diagnostics offer a one-click fix
  that applies the compiler's machine edits (the same repairs
  `kelik repair` performs).
- **Hover** — commands, properties, enum values, FIELD types and
  more, documented from the compiler's grammar tables.
- **Completion** — block-aware commands and properties with
  snippet skeletons, enum values after property names, and
  component/class/table names inside strings.
- **Formatting** — Format Document runs the canonical Kelik
  formatter (4-space indent, canonical property order, named
  END lines; comments preserved).
- **Syntax highlighting** — TextMate grammar generated from the
  compiler's `grammar.json` by `scripts/gen-textmate.mjs`, so
  highlighting cannot drift from the language definition.
- **Snippets** — page/layout/canvas skeletons, hero and CTA
  sections, header/nav, footer, pricing columns, carousel,
  accordion, tabs, modal, countdown, open hours, forms, data
  tables, components, style classes, and more.

## Requirements

The Kelik CLI on your PATH (highlighting and snippets work
without it):

```sh
npm install -g kelik
```

The extension starts the language server as `kelik lsp`. To use
a local build instead, set `kelik.cliPath` to the absolute path
of a `kelik` binary (for example a wrapper around
`/path/to/kelik/dist/cli.js`). `npx kelik-lsp` also works as a
standalone server for other editors — see
[`docs/LSP.md`](https://github.com/GitZayn/kelik/blob/main/docs/LSP.md).

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `kelik.cliPath` | `"kelik"` | Kelik CLI used for the language server and fallback checks |
| `kelik.useLanguageServer` | `true` | Use `kelik lsp`; when `false`, fall back to `kelik check` on open/save + `kelik fmt` formatting |
| `kelik.trace.server` | `"off"` | LSP trace level (`off` / `messages` / `verbose`) |

Command: **Kelik: Restart Language Server** restarts the server
(automatic when `kelik.cliPath` or `kelik.useLanguageServer`
changes). If the server cannot start, the extension warns once
and falls back to check-on-save diagnostics, so the editor
stays useful with only the CLI installed.

## Install

From a packaged `.vsix`:

```sh
code --install-extension kelik-2.1.0.vsix
```

Or in VS Code: Extensions view → `…` menu → *Install from
VSIX…*. (Marketplace publishing is the project owner's step;
this repo ships the build-ready extension.)

## Build and package from source

```sh
cd editors/vscode
npm install
npm run compile
```

Then press `F5` in VS Code (Run Extension) to launch an
Extension Development Host. To package a `.vsix`:

```sh
npm run package        # vsce package → kelik-<version>.vsix
```

`@vscode/vsce` is a devDependency, so `npm install` provides
it. The packaged extension bundles `vscode-languageclient`
(the only runtime dependency); the Kelik CLI itself is not
bundled and must be installed separately (above).

## Regenerating the grammar

The TextMate grammar is generated, never hand-edited. After a
language change:

```sh
npm run build && node dist/cli.js grammar > grammar.json   # repo root
node scripts/gen-textmate.mjs                              # writes syntaxes/kelik.tmLanguage.json
```
