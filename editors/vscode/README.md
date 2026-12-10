# Kelik for VS Code

Language support for [Kelik](../../README.md) (`.kelik` files):

- **Syntax highlighting** — TextMate grammar generated from the
  compiler's `grammar.json` by `scripts/gen-textmate.mjs`, so the
  editor highlights exactly the commands and properties the
  language defines (commands, properties, strings with escapes and
  sizes, `//` comments, booleans, `plugin:NAME`).
- **Snippets** — page skeleton, budget head, canvas page, contact
  form, sidebar layout, table, link, image.
- **Live diagnostics** — on open/save, the extension runs
  `kelik check <file> --json` and publishes the compiler's
  structured diagnostics (stable `KL####` codes, source spans,
  fix descriptions) in the Problems panel.

## Requirements

The Kelik CLI on your PATH (diagnostics only; highlighting works
without it):

```sh
npm install -g kelik
```

Or point the extension at a local build with the `kelik.cliPath`
setting, e.g. `/path/to/kelik/dist/cli.js` via a wrapper, or the
absolute path of a `kelik` binary.

## Build from source

```sh
cd editors/vscode
npm install
npm run compile
```

Then press `F5` in VS Code (Run Extension) to launch an Extension
Development Host, or package with `npx @vscode/vsce package`.

## Regenerating the grammar

The TextMate grammar is generated, never hand-edited. After a
language change:

```sh
npm run build && node dist/cli.js grammar > grammar.json   # repo root
node scripts/gen-textmate.mjs                              # writes syntaxes/kelik.tmLanguage.json
```
