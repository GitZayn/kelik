# Import from Figma

Design in Figma, build with Kelik. `kelik figma` reads your
Figma file through Figma's API and turns it into a complete
Kelik project — pages, layout, theme tokens, classes and
images — that builds, verifies and passes QA like any other
Kelik site. Anything Kelik cannot represent exactly is listed
in an import report with the Figma node named. Nothing is
silently dropped.

## Your own token (every user, free)

Kelik never ships a shared token. **Every user creates their
own free personal access token in their own Figma account**
and Kelik uses only that token, only to talk to
`api.figma.com` on your behalf.

1. Open Figma and go to **Settings → Security → Personal
   access tokens**.
2. Create a token. Read access to files is enough — Kelik
   only reads your design and exports its images.
3. Save it once:

   ```bash
   kelik figma --save-token
   ```

   Paste the token when asked. It is stored in
   `~/.kelik/figma-token` with permissions `0600` (readable
   only by you), outside every project. Kelik never writes
   the token into project files, generated output or logs.

Prefer not to save it? Pass it per run, or use an
environment variable:

```bash
kelik figma <file-url> --token <your-token>
FIGMA_TOKEN=<your-token> kelik figma <file-url>
```

Resolution order: `--token` flag, then `FIGMA_TOKEN`, then
the saved `~/.kelik/figma-token` file. If no token is found,
`kelik figma` prints these same steps and stops.

## Import a design

```bash
kelik figma https://www.figma.com/design/<key>/My-Site --out my-site
cd my-site
kelik build
kelik editor
```

A bare file key works too (`kelik figma <key>`). The import
writes:

- `src/*.kelik` — one page per top-level frame on the first
  Figma page (a frame named Home/Landing becomes the home
  page; a single frame becomes `index`).
- `layouts/main.kelik` — shared header and footer, taken
  from your nav/footer frames when they are recognisable.
- `styles.kelik` — generated classes (section rhythm, cards)
  so the source reads like hand-written Kelik.
- `kelik.json` — theme tokens collected from your design's
  colours (`brand`, `accent`, `paper`, `ink`).
- `images/` — image fills exported from Figma at 2x PNG.
- `FIGMA-IMPORT.md` — the import report: pages, tokens,
  images, fonts, and every approximation as a checklist.
- Nothing the design does not contain: the importer never
  invents sections or forms. A form appears only when the
  design itself has form elements.

The command runs a build check before it finishes and tells
you the result. `// TODO(figma):` comments in the page
sources mark the exact spots that need your eye.

## What maps well

- **Auto-layout frames** → sections and `COLUMNS` with your
  gaps, padding and alignment. Designs built with
  auto-layout import closest to the design — never
  pixel-perfect: Kelik pages are responsive, so spacing and
  heights are approximated and every approximation is listed
  in the report.
- **Overlap cards** → a card overlapping the bottom of an
  image band (stats over a photo, for example) imports as a
  section pulled over the band with a negative top margin
  equal to the design overlap.
- **Footer pattern/watermark** → a full-bleed pattern image
  behind the footer columns imports as the footer background
  image under a wash of the footer colour, matching the
  design's pattern opacity.
- **Hero/footer height** → padding is taken from the design
  geometry (how far the text sits inside the frame), so tall
  banners and footers keep close to their design height.
- **Text** → `H1`/`H2`/`H3`/`P` by size (≥40 H1, ≥28 H2,
  ≥20 H3), keeping size, weight, colour, alignment and line
  height. One H1 per page is enforced for accessibility;
  extra H1-sized headings keep their size as H2 and are
  listed in the report.
- **Colours** → solid fills become backgrounds and text
  colours; the most-used colours become theme tokens by
  frequency and luminance, so re-theming stays one edit.
  Text colours that fail WCAG contrast on their background
  are adjusted to pass — and reported.
- **Buttons** → a small filled frame with one centred label
  becomes a pill `LINK` with your fill, radius and label
  colour. Buttons link to a matching page when the label
  names one; otherwise they point home and the report asks
  you to set the real URL.
- **Cards and boxes** → fills, borders, corner radii and
  drop shadows become classes (`card`, …) in `styles.kelik`.
- **Images** → image fills are exported and placed with
  `IMAGE`, alt text from the layer name, and the design's
  aspect ratio. Rename layers meaningfully in Figma and the
  alt text comes free.
- **Linear gradients** → CSS linear gradients (angle
  approximated from the Figma handles, noted in the report).

## What is approximated (always reported)

- **Free-positioned frames** (no auto-layout) are rebuilt
  in reading order — rows and columns by visual position.
  Exact absolute coordinates are not preserved; Kelik pages
  are responsive, not fixed canvases.
- **Vectors, boolean operations, stars, polygons** cannot
  be represented. They become `TODO(figma)` comments:
  export the artwork as an image in Figma and place it.
- **Radial/angular gradients** use their first colour.
  Switch the fill to linear in Figma for an exact match.
- **Blur, inner shadows, blend modes, element opacity**
  render flat/normal and are listed per node.
- **Fonts** map to the closest stack Kelik can name.
  Kelik does not bundle web fonts: a design in Inter keeps
  Inter first in the stack with system fallbacks, and the
  report says so. Substitutions are listed.
- **Mixed styles inside one text box** use the dominant
  style; split the text in Figma for exact parts.
- **Image exports that fail** become a labelled SVG
  placeholder plus a report entry — never a broken image.

## Honest limits

- Kelik imports the **first page** of the file. Move the
  frames you want onto page one.
- Import is a starting point with proof, not a photocopy:
  the output is a responsive Kelik site that passes
  accessibility and spacing QA, which sometimes means a
  colour or spacing differs from the design on purpose.
  Every such change is in `FIGMA-IMPORT.md`.
- Very large files (hundreds of frames) import the frames
  on page one; split huge design systems into per-site
  files for the cleanest result.
- The token needs access to the file: if your Figma
  account cannot open it, the API returns 403 and Kelik
  says so plainly.

## Commands

```bash
kelik figma --save-token                      # save your token (prompted)
kelik figma <file-url-or-key>                 # import into ./<name>-site
kelik figma <file-url> --out my-site          # choose the folder
kelik figma <file-url> --token <t> --force    # per-run token; overwrite
kelik figma <file-url> --json                 # machine-readable result
```

After importing: `kelik build`, `kelik verify`, and
`kelik editor` for visual polish. Full specification:
SPEC §13.20.
