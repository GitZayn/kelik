# Briefs: the Create Website wizard, chat, and brief.json

Kelik websites start from a **brief** — structured facts about a
business (name, services, real prices, real photos, real reviews,
brand colours). Briefs are **never given in a terminal**: images
cannot be submitted there, and business owners should not need
one. There are two front doors, and they produce the **identical
`brief.json`**:

1. **The Create Website wizard** (this document's main subject) —
   a friendly web form with photo upload. In Kelik Studio it is
   the Create Website section (first-run onboarding steps 2–5);
   standalone it runs with one command:

   ```bash
   kelik brief            # opens http://localhost:4318
   kelik brief --port 4319 --out ~/my-sites
   ```

   Open the address in any browser (phone included), answer the
   questions, add photos, press **Create my website**. No other
   terminal use is needed.

2. **Chat / agent (MCP)** — an AI agent collects the same answers
   in conversation, saves attached images into the project's
   `assets/`, writes `brief.json`, and calls `kelik_generate`.
   The mapping is the table below; the wizard and the agent
   converge on the same file, so a brief started in chat can be
   finished in the wizard and vice versa.

## The wizard, step by step

First-run copy assumes zero technical knowledge: one action per
screen, plain words, a concrete example on every field
(e.g. “Boiler repair — £85”).

### Step 2 · Your business

Business name, kind of business (chooses the industry pack),
one-line description, town and areas covered, phone, WhatsApp,
email, opening hours.

![Step 2 on mobile](../brief-builder/screenshots/mobile-390-step2-business.png)

### Step 3 · Services & prices

Repeatable service rows (name, price, one-line description) with
a **“No prices yet”** choice. Empty prices stay empty: the site
says “Ask for a quote”. Prices are never invented.

![Step 3 on mobile](../brief-builder/screenshots/mobile-390-step3-services.png)

### Step 4 · Photos & reviews

Drag-and-drop or tap-to-choose photo upload with previews,
reorder controls, a “main photo” marker (the first/hero photo),
per-photo descriptions (alt text, auto-suggested from the
filename and editable), per-photo sizes, a total-weight warning
past 4 MB, and a logo upload. Reviews are repeatable
(name, stars, text) and skippable — real reviews only.

![Step 4 on mobile](../brief-builder/screenshots/mobile-390-step4-photos-reviews.png)

### Step 5 · Look & create

Brand colour pickers (main, accent, background, text) with a
live preview and a plain-language readability warning driven by
the engine's own palette logic (`resolvePalette`): if white text
would fail on the main colour, the wizard says so and shows the
adjusted shade the generator will use. Tone picker
(friendly / professional / premium / playful) and effects
toggles (floating dots, reveal on scroll, soft gradient,
parallax). Then a summary and **Create my website**, which runs
generate → build → verify → QA and shows the site in a preview
with the checks in plain words and a “still to add” list.

![Step 5 created on mobile](../brief-builder/screenshots/mobile-390-step5-created.png)

## What generation does with photos

The engine's `generateSite` is a pure function and placeholders
local photos it cannot see. The Brief Builder pipeline owns the
real bytes, so after generation it:

- validates every photo by **magic bytes** (JPG/PNG/WebP/GIF;
  a renamed text file is rejected; SVG is rejected because it
  can carry script),
- writes photos under safe generated filenames in `assets/`
  (extension from the sniffed bytes, never the supplied name),
- swaps each placeholder reference for the real asset and drops
  the placeholder TODOs,
- runs the existing asset pipeline for responsive variants +
  `kelik-assets.json` (re-encoding also strips embedded
  payloads/metadata when sharp is present),
- places the logo in the site header, sized from its real
  aspect ratio,
- injects chosen effects as `EFFECT` lines on the home page
  (particles/gradient/parallax on the hero, reveal on sections;
  the gradient is skipped when text would drop below AA), and
- records the choice as `effects` in `brief.json`.

## Studio integration (shared progress model)

Kelik Studio is one app. Its shell owns first-run onboarding
(step 1: welcome) and embeds this wizard as steps 2–5. The
interface is `src/brief-builder/sections.ts`:

- `BRIEF_SECTIONS` — section metadata (id, onboarding step,
  title, intro, fields with examples). The shell renders
  navigation from this; the wizard renders the same sections, so
  they cannot drift.
- `computeBriefProgress(draft)` — the shared progress model:
  per-section state (`done` / `started` / `todo`), overall
  percent, `readyToCreate`, and a plain-language `nextAction`
  the shell's checklist can show verbatim. Also available over
  HTTP: `POST /api/progress`.
- `GET /api/meta` — packs, tones, and the sections manifest.
- postMessage protocol (`WIZARD_MESSAGES`): the embedded wizard
  posts `kelik-brief:ready`, `kelik-brief:progress`
  (`{progress, draft}`) on every change, and
  `kelik-brief:generated` (`{ok, slug, projectDir}`) after
  creation; the shell may send `kelik-brief:goto`
  (`{sectionId}`) to jump to a section.

Standalone `kelik brief` renders the same sections with its own
progress header — same components, same model.

## Brief from chat (agent mapping)

An agent collecting a brief in chat maps answers onto the same
fields the wizard writes. Attached images are saved into the
project's `assets/` (magic-byte checked, safe filenames, hero
first) and referenced from `photos[]`.

| Chat answer | brief.json |
| --- | --- |
| Business name | `name` |
| Kind of business | `type` (a pack id: driving-school, trades, restaurant, salon, generic-business) |
| One-line description | `tagline` |
| Town / areas covered | `location.city`, `location.areas[]` |
| Phone / WhatsApp / email | `contact.phone`, `contact.whatsapp`, `contact.email` |
| Opening hours (words) | `hoursText` |
| Services with prices | `services[]` (`name`, `price`, `description`) — omit `price` when unknown, never invent |
| Photos (attachments) | `photos[]` (`src: "assets/…"`, `alt` — ask or describe honestly) |
| Reviews | `reviews[]` (`author`, `text`, `rating`) — real reviews only |
| Brand colours | `brand.primary/accent/background/ink` (hex) |
| Logo (attachment) | `brand.logo: "assets/logo.png"` |
| Tone | `tone` |
| Effects | `effects: {particles, reveal, parallax, gradient}` |

Then: `kelik brief validate brief.json` →
`kelik generate --brief brief.json --out <dir>` → `kelik qa`.
The wizard's pipeline additionally swaps photo placeholders for
the real files and injects effects; an agent doing it manually
should replace each generated `assets/*.svg` placeholder
reference with the real photo path (or point `photos[].src` at
the real file and re-run generate after placing files — the
placeholder swap is a text replace of the `.svg` path).

## Server API (localhost)

`kelik brief` binds **127.0.0.1 only**.

| Route | Purpose |
| --- | --- |
| `GET /` | The wizard |
| `GET /api/meta` | Packs, tones, sections manifest |
| `POST /api/progress` | Shared progress model for a draft |
| `POST /api/contrast` | Brand contrast assessment (live, engine palette logic) |
| `POST /api/validate` | Plain-language brief validation (KB codes translated) |
| `POST /api/generate` | Full pipeline → project + preview + plain summary |
| `GET /preview/<slug>/<file>` | Generated site preview from `dist/` (path-traversal safe) |

A static-hostable copy of the wizard markup is generated at
`brief-builder/static/index.html` (it still needs this API
behind it; localhost is the v1 target).

## Honesty rules

- Prices and reviews come only from the owner. Missing data
  becomes a plain-language “still to add” item, never a
  fabricated claim.
- Validation messages are the engine's KB diagnostics translated
  into owner language (the technical text is kept alongside for
  agents).
- A site is only reported ready when every page builds and
  passes `kelik verify`.
