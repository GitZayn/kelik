# Kelik Extensions

The public registry of community extensions for
[Kelik](https://kelik.zee-developers.co.uk). Site owners browse
this registry from Kelik Studio (**Extensions → Community
plugins**), read each extension's permissions in plain words,
and install behind Kelik's build gate.

Every extension here is declarative: Kelik components, a
manifest declaring exactly what they touch, and no code.
Kelik verifies that declaration before install, so an
extension cannot break a site or reach data it did not name.

## Badges

- **Verified** — the extension passed `kelik extension test`
  in this repository's CI (manifest, permission audit, proof,
  budgets, hostile-input fuzz).
- **Community** — merged without a passing CI run. Studio
  asks owners for an extra confirmation, and the same
  gauntlet still runs locally at install time.

## Layout

```
index.json                 the registry index Studio reads
extensions/<name>/         extension sources (what authors edit)
packages/<name>-<v>.zip    the exact bytes owners install
```

Each index entry pins the package's sha256 hash. Studio
refuses downloads whose bytes do not match, and refuses a
same-version package whose bytes differ from an installed
one — versions never change silently.

## Publish your extension

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version:
`kelik create-extension my-plugin`, make it yours,
`kelik extension test .`, then open a pull request adding
your folder, your zip, and your index entry.
