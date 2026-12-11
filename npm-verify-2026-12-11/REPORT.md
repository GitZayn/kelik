# Kelik npm verification — 2026-12-11 02:00 PKT

## Registry result
- Source: https://registry.npmjs.org/kelik (crawled 2026-12-10 20:59 UTC)
- `dist-tags.latest`: **3.8.0**
- Versions present: `0.0.0-stage`, `3.8.0`
- `3.8.0` time: 2026-12-10T20:28:31.329Z
- Tarball: https://registry.npmjs.org/kelik/-/kelik-3.8.0.tgz
- Package page: https://www.npmjs.com/package/kelik

The staged release has cleared validation. No browser approval was needed, and none was performed. Nothing new was published; no tokens or settings were changed.

## Install test (fresh temp directory)
- `npm install kelik` — succeeded (`added 10 packages`)
- Installed `node_modules/kelik/package.json` version: **3.8.0**
- Direct CLI run works:
  - `node node_modules/kelik/dist/cli.js --version` → `kelik 3.8.0`
  - `node node_modules/kelik/dist/cli.js --help` → usage text, exit 0
  - `node node_modules/kelik/dist/cli.js tools` → JSON manifest, version 3.8.0
  - Compile smoke test: `smoke.kelik` → `smoke.html` (2,311 bytes, html target)
  - `verify smoke.html` → all proof claims PASS (16 checks)

Smoke files kept beside this report: `smoke.kelik`, `smoke.html`.

## Critical bug found: `npx kelik` is silent
- `./node_modules/.bin/kelik --version` → no output, exit 0
- `npx kelik --version` → no output, exit 0
- Same silence for `--help`, `help`, `tools`, `grammar` via the bin path.

Root cause in `dist/cli.js` (tail):
```js
const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) { ... main(...) }
```
npm installs the bin as a symlink (`node_modules/.bin/kelik -> ../kelik/dist/cli.js`). Node resolves `import.meta.url` to the real path, while `process.argv[1]` is the symlink path, so the comparison fails and `main()` never runs.

Fix for the next patch release (not done here — this run was instructed not to publish anything new):
- Resolve the real path before comparing, e.g. `realpathSync(process.argv[1])` from `node:fs`, or use a dedicated `bin` entry file that unconditionally imports and runs `main`.
- Add a regression test that invokes the CLI through a symlinked bin path (as npm does), not only via `node dist/cli.js`.
- Then publish a patch (e.g. 3.8.1) via the existing GitHub Actions workflow (`.github/workflows/publish.yml`, tag `v*` or manual dispatch). Token `kelik-publish-2` expires 2027-03-11.

Until the patch ships, the working invocation for npm users is:
```sh
node node_modules/kelik/dist/cli.js --version
```
(or the library API via `import ... from "kelik"`).

## Suggested message for Zain (Roman Urdu, as requested in the task body)
> Kelik npm par live hai — `npm install kelik`, version 3.8.0, https://www.npmjs.com/package/kelik. Install aur compile test PASS hai. Lekin ek bug mila hai: `npx kelik` abhi silent hai (bin symlink par main() nahi chalta) — direct `node node_modules/kelik/dist/cli.js` se sab chalta hai. Fix ready-to-apply hai (realpath check), lekin patch publish (3.8.1) ke liye tumhari go-ahead chahiye, is run mein kuch publish nahi kiya.
