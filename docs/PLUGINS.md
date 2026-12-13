# Build a plugin for Kelik

Anyone can build a Kelik extension — a block other people install
on their sites from Studio. This guide takes you from an empty
folder to a published extension in about ten minutes.

The one idea to hold on to: **a Kelik extension is declarative.**
It ships components written in Kelik's own language, a manifest
that declares exactly what those components touch, and nothing
else. There is no code to run, no script to inject, and no way
to reach data the manifest did not name. Kelik checks all of
that before anyone can install your extension — which is why
site owners can trust it, and why your extension cannot break
their site.

> Not to be confused with the programmatic plugin API
> (`plugin:NAME` commands registered in code): those are trusted
> local code with compiler-level trust, and their `renderHtml()`
> output is inserted into the page as-is, unsanitized. Everything
> in this guide is the declarative model — no code, no raw HTML,
> permission-audited.

## 1. Scaffold

```bash
kelik create-extension my-plugin
cd my-plugin
kelik extension test .
```

The scaffold is a working testimonials block. It passes the
full test gauntlet out of the box, so you start from green.

```
my-plugin/
  kelik-extension.json          the manifest — identity, settings, permissions
  components/
    testimonials.kelik          the block itself, in Kelik
  test/
    settings.json               sample setting values for the gauntlet
  README.md
```

## 2. The component

Components are ordinary Kelik `COMPONENT` blocks. Props are the
values a site owner can change; `{{prop}}` places a prop into
the markup, and `BIND` renders rows from a typed data table.

```kelik
COMPONENT "MyPluginTestimonials"
    PROP "heading" TEXT "What customers say"
    PROP "showRatings" TEXT "TRUE"
    SECTION
        H2 "{{heading}}"
        BIND "reviews"
            TEMPLATE
                DIV
                    P "{quote}"
                    P "{author} — {rating}/5"
                END
            END TEMPLATE
            EMPTY "Reviews coming soon."
        END BIND
    END
END COMPONENT
```

`{quote}`, `{author}`, `{rating}` are fields of the `reviews`
table. The table itself — its fields and starter rows — is
declared in the manifest, and Kelik creates it when the
extension is installed.

## 3. The manifest

`kelik-extension.json` is the contract. Three parts matter most:

**Settings** turn props into a friendly form in Studio:

```json
"settings": [
  { "name": "heading", "component": "MyPluginTestimonials", "prop": "heading",
    "label": "Section heading", "type": "TEXT", "default": "What customers say" }
]
```

Types: `TEXT`, `NUMBER`, `BOOL`, `CHOICE`, `COLOR`, `URL`,
`TEL`. Values are validated against the type before they ever
reach a page — a `URL` setting cannot hold a `javascript:`
address, a `COLOR` cannot hold anything but a colour.

**Data** declares the tables your components read or write,
with typed fields and optional starter rows:

```json
"data": [
  { "table": "reviews",
    "fields": [
      { "name": "author", "type": "TEXT", "required": true },
      { "name": "quote", "type": "TEXT", "required": true },
      { "name": "rating", "type": "NUMBER" }
    ],
    "seed": [ { "author": "Priya", "quote": "Booked on Monday, seen on Wednesday.", "rating": "5" } ] }
]
```

**Permissions** declare what your plugin touches. This is the
list Studio shows the site owner, in plain words, before
install:

```json
"permissions": {
  "data": { "read": ["reviews"], "write": [] },
  "forms": { "destinations": [] },
  "liveData": false,
  "externalLinks": [],
  "externalMedia": [],
  "effects": { "particles": 0 },
  "budgets": { "maxDeltaBytes": 25000, "maxExternalRequests": 0 }
}
```

Declare what your plugin touches — nothing more. Kelik audits
your components against this declaration: a `BIND` to a table
you did not declare, a form destination you did not name, a
link to a host you did not list, or a particle count over your
budget all fail the gauntlet with a coded diagnostic and a fix.
Declaring things you never use earns a warning, because owners
should only approve what you actually touch.

Form destinations are declared by name and kind
(`web3forms` or an `https` endpoint). Your components route
fields with `SEND "name"`; sending to a name you did not
declare is refused.

Budgets are promises: `maxDeltaBytes` caps how much weight
your block may add to a page that uses it, and
`maxExternalRequests` caps network requests on load. Kelik
measures both on a compiled test page.

## 4. Test

```bash
kelik extension test .
```

The gauntlet runs seven checks:

1. **manifest** — identity, settings, data schemas (KL3150–KL3154)
2. **permission-audit** — components touch only what you declared (KL3157)
3. **compile** — a test page using every component compiles
4. **proof-verify** — the compiled page passes `kelik verify`
5. **accessibility** — alt text, contrast, headings, tap targets
6. **budgets** — measured weight and requests within your declaration
7. **xss-fuzz** — hostile values are pushed through every
   setting (`<script>`, `javascript:` URLs, quote breakouts,
   template probes); each must be refused by type validation or
   render inert

A failure looks like this — a component binding a table the
manifest never declared:

```
FAIL permission-audit — 1 permission problem(s) — see diagnostics.
Error KL3157: MyPluginTestimonials binds "customers", but permissions.data does not declare it.
    Fix: Declare "customers" under permissions.data.read (and its schema under data), or remove the binding.
```

Every diagnostic names the problem and the fix. Fix, re-run,
and the gauntlet goes green.

## 5. Pack and install

```bash
kelik extension pack .
```

This re-runs the gauntlet and writes `my-plugin-1.0.0.zip`
plus a content hash. Install it from Kelik Studio:
**Extensions → Community plugins → Install from a file**.
Studio shows the permissions screen — the plain-language list
from your manifest — and the safety-check results. The owner
approves, Kelik installs behind the same build gate as every
Studio change, and the hash is pinned in the site's
`kelik.json`. A later package with the same version number but
different bytes is refused: versions never change silently.

From the command line, `kelik extension install my-plugin-1.0.0.zip --yes`
does the same after printing the permissions.

Updates work the same way: the new package is gauntleted
again, any newly-granted permissions are shown for fresh
approval, and downgrades are refused. Uninstalling removes
your components; the data tables you created stay on the site
unless the owner chooses to delete them.

## 6. Publish to the registry

Status, plainly: the public registry is **prepared but not yet
published as a live hosted registry**. What exists today is a
publish-ready copy inside the Kelik repo at
`docs/kelik-extensions-repo/` — index, sources and hash-pinned
zips for two verified extensions (`whatsapp-chat`,
`opening-hours`, both by Zee Developers). Publishing that
folder as the `kelik-extensions` repository is the remaining
step; until then there is no live marketplace to browse, and
installing from a local folder/zip (above) is the working path.
The built-in component registry (`kelik add`, docs/REGISTRY.md)
is separate and ships in the package today.

Once the repository is published, publishing an extension
works like this:

1. Fork the repository and add your extension under
   `extensions/<your-name>/` (the same folder `kelik extension
   pack` zips).
2. Add an entry to `index.json`: name, version, description,
   the zip's URL, its sha256 hash (`kelik extension pack`
   prints it), and your declared permissions.
3. Open a pull request. CI runs `kelik extension test` on
   your extension. Passing earns the **Verified** badge;
   entries merged without a passing run carry the
   **Community** badge and ask owners for an extra
   confirmation at install — the local gauntlet still runs
   either way.
4. Owners see your extension in Studio's Community plugins
   gallery. Installs verify the downloaded bytes against your
   pinned hash before anything is written.

## What an extension cannot do

These are structural, not policy — the gauntlet refuses them
and there is no switch to allow them:

- run code of any kind (packages ship `.kelik`, `.json`, `.md`
  and `.txt` files only)
- inject raw HTML or script, or place a setting anywhere it
  could become markup
- read or write a data table it did not declare, or reference
  fields outside its declared schemas
- send form data anywhere it did not declare
- load media or link to hosts it did not declare
- exceed its declared byte, request or particle budgets
- relax budgets (`RELAXED`), include files, or use
  components it does not ship

That is the whole security model: declare what your plugin
touches, and Kelik proves the declaration true before install.

## Reference

- Manifest validation: KL3150–KL3154 · package safety: KL3155
  · forbidden constructs: KL3156 · permission audit: KL3157 ·
  registry: KL3158 · install refusals: KL3159 (see
  `kelik grammar` for the full table)
- Worked examples in this repository:
  `examples/extensions/whatsapp-chat` (a chat button with a
  declared link host), `examples/extensions/opening-hours`
  (a data-backed block with starter rows) and
  `examples/extensions/google-reviews` (a data-backed reviews
  carousel: EXCELLENT header with the Google "G" inline SVG,
  configurable based-on count, initials-avatar cards — one
  carousel slide per table row)
- Programmatic use: `testExtension`, `scaffoldExtension`,
  `loadPackage`, `installPlugin` and friends are exported from
  the `kelik` package root.
