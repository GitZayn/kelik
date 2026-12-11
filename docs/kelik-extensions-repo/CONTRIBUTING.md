# Contributing an extension

## 1. Build it

```bash
npm install -g kelik
kelik create-extension my-plugin
cd my-plugin
kelik extension test .
```

The scaffold passes the gauntlet out of the box. Make it
yours: edit the component, add settings, declare the data
tables and permissions your plugin actually touches. The
full guide is in the Kelik docs: **Build a plugin**
(docs/PLUGINS.md in the kelik repository).

Rules the gauntlet enforces (they are structural — there is
no override):

- Components are Kelik only. Packages ship `.kelik`, `.json`,
  `.md` and `.txt` files — no code of any kind.
- Declare what your plugin touches: data tables read/written,
  form destinations, external link/media hosts, live refresh,
  particle and byte/request budgets. Touching anything
  undeclared fails with a coded diagnostic and a fix.
- Budgets are measured on a compiled test page. Declare
  honest numbers.
- Every setting is fuzzed with hostile values; each must be
  refused by type validation or render inert.

## 2. Pack it

```bash
kelik extension pack .
# Packed my-plugin 1.0.0 -> my-plugin-1.0.0.zip (hash abc123…)
```

Pack re-runs the gauntlet and prints the sha256 hash your
index entry must pin.

## 3. Open a pull request

1. Add your sources under `extensions/my-plugin/`.
2. Add the zip under `packages/my-plugin-1.0.0.zip`.
3. Add an entry to `index.json`:

```json
{
  "name": "my-plugin",
  "version": "1.0.0",
  "author": "Your name",
  "description": "One or two plain sentences about what it adds.",
  "category": "Sections",
  "minKelik": "3.15",
  "packageUrl": "https://raw.githubusercontent.com/GitZayn/kelik-extensions/main/packages/my-plugin-1.0.0.zip",
  "hash": "<the hash kelik extension pack printed>",
  "badge": "community",
  "permissions": { "…": "copy from your kelik-extension.json" }
}
```

4. CI runs `kelik extension test` on every changed extension
   and checks the zip hash against your entry. A passing run
   earns the **Verified** badge (maintainers flip `badge` to
   `"verified"` on merge). Entries merged without a passing
   run stay **Community**.

## 4. Updates

Publish updates as new versions: bump `version` in your
manifest, re-pack, add the new zip and a new index entry.
Never replace a zip in place — Studio pins hashes and
refuses same-version byte changes, so a replaced zip would
simply stop installing. If your update asks for new
permissions, owners see the additions and approve them
fresh; keep permission changes small and explain them in
the pull request.

## Review expectations

- Real content only: no invented prices, reviews or claims
  in starter rows or examples.
- Permissions minimal: declare only what the components use.
- A README in your folder explaining what it adds, its
  settings, and its permissions in plain words.
