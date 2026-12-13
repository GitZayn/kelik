# Kelik release checklist

Publishing is a manual step (Zain's). Nothing in this repo publishes
automatically.

Current status (2026-12-13): npm `latest` is **3.20.11** (live);
the repo is at **3.20.13, pending publish** (3.20.12 publish was
in flight when 3.20.13 was prepared). Update this line —
and the matching status lines in README.md / llms.txt — at each
publish, or they rot.

## Before publishing

- [ ] `npm test` — all tests pass
- [ ] `npm run typecheck` — clean
- [ ] Version bumped in `package.json`, `src/grammar.ts`
      (`SPEC_VERSION` / `COMPILER_VERSION`), `src/index.ts` (`VERSION`)
- [ ] `grammar.json` regenerated: `npm run gen-grammar`
- [ ] `CHANGELOG.md` entry written for the version
- [ ] Test count updated in README.md / llms.txt if it changed
- [ ] `docs/engine-tools.json` regenerated (`node dist/cli.js tools >
      docs/engine-tools.json`) and README measured-size table
      re-measured if output bytes changed
- [ ] `npm pack --dry-run` reviewed: tarball matches the `files`
      field in package.json (`dist/`, `editor/ui`, `editor/api`,
      `registry/`, `templates/`, `grammar.json`, `llms.txt`,
      `docs/SPEC.md`, `docs/MCP.md`, `docs/LSP.md`,
      `docs/REGISTRY.md`, `docs/EDITOR.md`,
      `docs/EDITOR-SECURITY.md`, `README.md`, `LICENSE`,
      `CHANGELOG.md`, plus `package.json`) — and nothing else
      (no scratch/verify folders)
- [ ] Packed CLI smoke-tested from the tarball (unpack to a temp
      dir, run `kelik --version` and compile an example)
- [ ] `npm view kelik version` checked: the name is registered
      and published (3.20.10 live at last check); the new version
      must be greater than `latest`
- [ ] GitHub pushed: https://github.com/GitZayn/kelik

## Publish (Zain)

```sh
cd ~/workspace/kelik
npm login
npm publish
```

`prepack` rebuilds `dist/` automatically. After publishing, verify:

```sh
npm view kelik version
npx kelik --version
```

## VS Code extension (separate, optional)

```sh
cd editors/vscode
npm install && npm run compile
npx @vscode/vsce package        # builds kelik-<version>.vsix
npx @vscode/vsce publish        # needs a Marketplace publisher token
```
