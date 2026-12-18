# Kelik release checklist

Publishing is a manual step (Zain's). Nothing in this repo publishes
automatically.

Current status (2026-12-18): npm `latest` is **3.20.77**;
this repo is **3.20.79** (local release prep, pending Zain's publish approval). Update this line —
and the matching status lines in README.md / llms.txt — at each
publish, or they rot.

## Before publishing

- [ ] `npm test` — all tests pass
- [ ] `npm run typecheck` — clean
- [ ] Knowledge corpus fresh: `npm run knowledge:check` — fails when
      docs changed since `src/agent/knowledge-corpus.ts` was generated;
      regenerate with `npm run knowledge:build` and re-run the check
- [ ] Knowledge release gate green — **no green report = no release**:
      build first (`npm run build`), then `node scripts/knowledge-eval.mjs`
      on the full fixed set (`model/knowledge-eval.jsonl`). Every run
      writes `model/knowledge-test-report.md` + `.json` (Kelik version,
      KB/corpus version, total/pass/fail, retrieval accuracy, source
      verification %, old-vs-new doc conflict result, PASS/BLOCKED).
      Release only on a **PASS** report for the version being shipped;
      BLOCKED exits non-zero and means fix corpus/routing and re-run —
      never lower gate thresholds, edit questions, or use
      `--no-gate`/`--limit`/`--category` runs (they always report
      BLOCKED) to go green. The 4 gate checks: (1) retrieval accuracy
      @5 ≥ 90%, (2) source correctness (citation doc+section+version,
      incl. version-pinned retrieval — old docs never mix with new)
      ≥ 80%, (3) hallucination resistance (unknown questions refused,
      zero fabricated citations) ≥ 90%, (4) regression — old Zain
      questions (PAGE vs HEAD, KL3002, IMAGE SOURCE, who is Zain, PSL,
      2+2) 100%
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
      and published (3.20.24 live at last check, 2026-12-13); the new version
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
