# Kelik Component Registry (spec 3.10)

The registry distributes reusable `COMPONENT`s (spec 3.8) the
local-first way: `kelik add <name>` copies a component's
`.kelik` source into your project's `components/` directory
and records it in `kelik.json`. From then on it is *your*
file — read it, edit it, ship it. Pages instantiate it with
`USE "<Component>"` exactly like a page-local component, and
the compiler expands it at build time. No runtime dependency,
no network at build time, deterministic output as always.

## Commands

```
kelik registry list                      # what can I install?
kelik registry search <term>             # search name/description/tags
kelik add <name>                         # install into ./components/
kelik add <name> --dir <project>         # install into another project
kelik add <name> --registry <url>        # install from a remote registry
kelik add <name> --json                  # machine-readable result
kelik registry list --registry <url>     # list a remote registry
```

`kelik add` on an already-installed component reports the
version change (`Updated pricing 1.0.0 -> 1.1.0`, or
`already at this version`). There is no lockfile magic: the
installed source in `components/` *is* the lock, and
`kelik.json` records what was installed:

```json
"components": {
  "pricing": {
    "version": "1.0.0",
    "component": "Pricing",
    "file": "components/pricing.kelik",
    "registry": "builtin"
  }
}
```

A page-level `COMPONENT` with the same name overrides the
installed one for that page (with a KL3070 warning), so local
experimentation never requires uninstalling. A recorded file
that goes missing is a KL3070 error naming the reinstall
command.

## The built-in registry

The kelik package ships twelve components in `registry/`:

| Name | Component | What it does |
| --- | --- | --- |
| `navbar` | `Navbar` | Header: brand link, nav links (slot), CTA pill; hamburger on phones |
| `hero` | `Hero` | Full-bleed opening band: H1, subtext, CTA pill, slot |
| `pricing` | `Pricing` | Three price cards; prices are props ("Your price" until set) |
| `reviews` | `Reviews` | Three review cards with honest placeholder text |
| `gallery` | `Gallery` | Three-photo gallery, stacked on phones |
| `faq` | `Faq` | Three questions in an accessible accordion |
| `contact-form` | `ContactForm` | Enquiry form delivered via Web3Forms once a key is set |
| `footer` | `Footer` | Brand, tagline, links (slot), copyright |
| `process-steps` | `ProcessSteps` | Numbered process steps (1..n) with titles and text |
| `mosaic-gallery` | `MosaicGallery` | Asymmetric photo grid: first photo spans 2x2, captions overlaid |
| `stat-counters` | `StatCounters` | Three animated stat counters; final values are the real numbers you set |
| `consent-banner` | `ConsentBanner` | Cookie consent banner: analytics stays off until the visitor accepts |

Every component compiles standalone, is responsive (columns
stack, the header collapses to the built-in hamburger), and
never invents facts: prices, reviews and photos are props
with obviously-placeholder defaults.

## Registry format

A registry is an index JSON plus one `.kelik` file per
component:

```
my-registry/
  index.json
  components/
    banner.kelik
```

### Index schema

```json
{
  "registryVersion": 1,
  "name": "My registry",
  "description": "Components for my projects.",
  "components": [
    {
      "name": "banner",
      "component": "Banner",
      "version": "1.0.0",
      "description": "A full-width announcement banner.",
      "file": "components/banner.kelik",
      "tags": ["announcement"],
      "props": [
        { "name": "text", "type": "TEXT", "default": "Hello" },
        { "name": "url", "type": "TEXT", "required": true }
      ]
    }
  ]
}
```

| Field | Rules |
| --- | --- |
| `registryVersion` | Must be `1`. |
| `components[].name` | Install slug: lowercase letters, digits, hyphens (`kelik add banner`). Unique. |
| `components[].component` | The `COMPONENT` name pages pass to `USE`. Must match the file. |
| `components[].version` | `MAJOR.MINOR.PATCH` (optional `-prerelease`/`+build`). |
| `components[].description` | Non-empty; shown by `registry list/search`. |
| `components[].file` | Path relative to the index URL, or an absolute https URL. |
| `components[].tags` | Optional strings, searched by `registry search`. |
| `components[].props` | Optional metadata: `name`, `type` (default `TEXT`), `required`, `default`. Documentation for humans and agents; the compiler reads the real `PROP` lines from the source. |
| `components[].extension` | Optional (3.13): the Studio Extensions manifest — `category`, `minKelik` (`major.minor`), and `settings` (each `{prop, label, kind, choices?}`; `prop` must name a real prop above, `kind` is TEXT/NUMBER/BOOLEAN/CHOICE, CHOICE requires `choices`). Validated with the index; see docs/STUDIO-POWER.md. |

### Component files

A component file contains one or more bare `COMPONENT`
blocks — no `PAGE` wrapper:

```
// banner.kelik
COMPONENT "Banner"
    PROP "text" TEXT "Hello"
    PROP "url" TEXT REQUIRED
    SECTION
        H2 "{{text}}"
        LINK
            TEXT "Find out more"
            URL "{{url}}"
        END
    END
END COMPONENT
```

Prop-naming rules (enforced as KL3071): names are
identifiers — start lowercase, then letters, digits or `_`
(`plan1Price`, `ctaText`). Hyphens cannot be written in a
`USE` line, and a prop named after a body command (`button`,
`text`, `form`…) could never be set, so both are rejected at
compile time with a rename suggestion.

## Publishing your own registry

Any static https host works — a GitHub repository served via
raw URLs or GitHub Pages is the usual choice:

1. Create a repo with `index.json` and `components/*.kelik`.
2. Push it; note the raw index URL, e.g.
   `https://raw.githubusercontent.com/you/kelik-components/main/index.json`.
3. Users install with
   `kelik add banner --registry <that-url>`, or pin the
   registry in their `kelik.json`:

   ```json
   "registry": "https://raw.githubusercontent.com/you/kelik-components/main/index.json"
   ```

Component `file` paths resolve relative to the index URL.
Bump `version` when a component changes; users see the change
reported on their next `kelik add`.

## Security rules

- **https only.** Registry indexes and component files must
  be served over https. Plain http is refused (KL4080)
  except for `localhost`/`127.0.0.1`/`::1` (local testing).
- **The index is validated before anything installs**
  (KL4081): schema, slug and version formats, unique names.
- **Component source is validated before install**: it must
  parse as `COMPONENT` blocks, and the declared component
  name must match the index entry — a mismatched or
  unparsable file is refused, never written.
- **Kelik source cannot execute arbitrary code.** Components
  are closed-vocabulary templates expanded at compile time;
  there is no script execution, no eval, no network access in
  a component. The worst a hostile component can do is
  render ugly or misleading *content* — which is why installs
  are plain files in your project that you can read before
  you build. Review third-party components like you would
  review any code you ship.
- **No secrets in registries.** A registry is public static
  files; component sources must never contain keys or tokens.
  (Form keys belong in the *project's* `kelik.json`, and the
  Web3Forms key is public by design.)

## Errors

| Code | Meaning |
| --- | --- |
| KL4080 | Registry transport problem: invalid URL, non-https URL, fetch failure |
| KL4081 | Invalid registry index or component source; nothing installed |
| KL4082 | Unknown component name in the chosen registry |
| KL4083 | Template problem (`kelik new`): unknown template or non-empty target |
| KL3070 | Installed component file missing/unparsable at compile time |

## Templates

`kelik new <template> [dir]` scaffolds a complete project
from `templates/` in the package: `business`, `restaurant`,
`portfolio`, `landing`. Each scaffold compiles and passes
`kelik verify` out of the box, uses registry components for
its sections, and ships a README with the make-it-yours
steps. `kelik new --list` shows them all.
