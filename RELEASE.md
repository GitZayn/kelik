# Kelik release checklist

Publishing is a manual step (Zain's). Nothing in this repo publishes
automatically.

## Before publishing

- [ ] `npm test` — all tests pass
- [ ] `npm run typecheck` — clean
- [ ] Version bumped in `package.json`, `src/grammar.ts`
      (`SPEC_VERSION` / `COMPILER_VERSION`), `src/index.ts` (`VERSION`)
- [ ] `grammar.json` regenerated: `npm run gen-grammar`
- [ ] `CHANGELOG.md` entry written for the version
- [ ] Test count updated in README.md / llms.txt if it changed
- [ ] `npm pack --dry-run` reviewed: tarball contains only `dist/`,
      `grammar.json`, `llms.txt`, `docs/SPEC.md`, `README.md`,
      `LICENSE`, `CHANGELOG.md`, `package.json`
- [ ] Packed CLI smoke-tested from the tarball (unpack to a temp
      dir, run `kelik --version` and compile an example)
- [ ] Package name checked: `npm view kelik` — at 2.0.0 prep time
      the registry returned 404 (name unregistered, apparently
      available; npm can still reject names it considers too
      similar to existing packages, so the publish itself is the
      final check)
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
npx @vscode/vsce package        # builds kelik-2.0.0.vsix
npx @vscode/vsce publish        # needs a Marketplace publisher token
```
