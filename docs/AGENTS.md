# Kelik for AI agents

Kelik is an AI Website Generation Engine built on a small,
line-oriented language for building lightweight websites. As an
agent you have two paths: the **engine loop** (write a business
brief, let the engine generate/repair/QA/deploy the site — §13.6,
docs/ENGINE.md) and the **language loop** below (write Kelik source
yourself). Prefer the engine loop for whole business websites;
drop to the language loop for custom pages and edits.

> Naming note: Kelik takes its name from "keli" — to create, to
> build — in Zarvik, Zain's spoken-language project. Zarvik remains
> the spoken language; Kelik is the programming language. Files
> written before the rename may carry a legacy `// zarvik: 1.0`
> header; the parser accepts it as an alias of `// kelik: 1.0`. It is designed to be written and maintained by AI agents as
well as people: the language definition is machine-readable
(`grammar.json`), every diagnostic is structured JSON with a stable
code, most mechanical mistakes carry a machine-applicable fix, the
AST round-trips through a source printer, and compilation is
deterministic (same input → byte-identical output).

This guide covers the agent workflow end to end. The normative
language definition is [SPEC.md](SPEC.md); if this guide and the spec
disagree, the spec wins.

## The engine loop (3.6) — whole websites from a brief

1. **Write `brief.json`** with business facts only: name, industry
   `type` (driving-school, trades, restaurant, salon,
   generic-business), location/areas, contact details, services
   with real prices, hours, photos (src + alt), real reviews,
   brand colours, form endpoint, domain. **Never invent prices,
   reviews or facts** — missing data becomes a TODO for the owner.
   Briefs are never collected in a terminal (images cannot be
   submitted there): owners use the Create Website wizard
   (`kelik brief`, Studio onboarding steps 2–5) and agents map
   chat answers + attachments onto the same fields — both
   produce the identical `brief.json` (docs/BRIEF.md).
2. **Validate:** `kelik brief validate brief.json --json` →
   structured `KB####` diagnostics by JSON path. Fix every error.
3. **Generate:** `kelik generate --brief brief.json --out site
   --json` → a complete project (layout, tokens, classes, pages,
   working form, LocalBusiness schema, sitemap/robots, TODO.md).
   Deterministic: same brief → byte-identical project.
4. **Repair:** `kelik repair site --json` applies compiler machine
   fixes until clean. Read `remaining` for anything unfixable.
5. **QA:** `kelik qa site --json` — compile, proof, SEO, contrast,
   links, form deliverability, plus headless-browser overflow /
   tap-target / broken-image / console checks with screenshots at
   1300px and 390px. Fix failures; surface TODO.md to the owner.
6. **Deploy:** `kelik deploy --target vercel site` (Vercel CLI
   when installed; Kelik never handles tokens) or
   `--target github-pages` (writes the Actions workflow).
7. **Verify:** `kelik verify` each deployed page's proof.

Programmatically: `generateSite(brief)`, `repairProject(dir)`,
`qaProject(dir)`, `validateBrief(brief)`, `deployProject(...)`,
and `buildToolManifest()` (the MCP-style manifest `kelik tools`
prints). Architecture + Studio contract: docs/ENGINE.md.

## The agent loop (language level)

1. **Read the language definition.** Run `kelik grammar` (or read
   `grammar.json` in the repo root; regenerate it with
   `kelik grammar > grammar.json`). It lists every command with its
   kind, props (name, type, required, allowed values), allowed
   children, a minimal example, plus the style/head prop tables,
   actions, input types, targets, and the full error-code table.
   When a project loads plugins, `kelik grammar` merges their
   commands in too (namespaced `plugin:NAME`, with a `plugin` field).
   For a one-screen summary, load just the
   [language card](#language-card) at the end of this file.
2. **Write source.** One command per line, blocks closed with `END`
   (named closers like `END BODY` are preferred — the printer emits
   them). Start the file with `// kelik: 3.20`. Keywords are
   case-insensitive on input; write them UPPERCASE.
3. **Check with JSON diagnostics.**
   `kelik check page.kelik --json` prints a JSON array (empty when
   clean) and exits 1 when any diagnostic is an error.
4. **Apply fixes, then recheck.** Diagnostics with a `fix` field can
   be repaired mechanically (see [Applying fixes](#applying-fixes)).
   Apply one fix, recompile, repeat until no errors remain. Fixes
   are conservative: an ambiguous mistake (e.g. an ACTION far from
   both valid values) gets no fix — decide it yourself.
5. **Compile.** `kelik compile page.kelik --json` writes the output
   document and prints `{ ok, target, bytes, gzipBytes, requests,
   budget, proofBytes, proof, parts, diagnostics }`. Target
   selection: `--target` flag, then the page's `HEAD TARGET`, then
   `html` (the spec-2.0 default; see below). A page may cap its own weight with `HEAD BUDGET "20KB"`
   (decimal units): since 3.20 the budget caps **total page
   weight** — document + measured local subresources (images,
   fonts, CSS) + asset-variant bytes. Over budget is KL3022 (the
   message names the largest contributors — shrink those), within
   10% warns KL3023, and a local file the build cannot measure
   fails KL3022 rather than counting as zero. `kelik check` measures the resolved target;
   `--target canvas` measures the canvas output.
   **Click-to-Edit (2.1):** `kelik compile page.kelik --edit`
   writes `page.edit.html`, an editable canvas page (click text to
   edit, Save downloads the updated `.kelik`); `HEAD EDIT TRUE`
   does the same for every compile. Edit mode selects canvas and
   overrides `TARGET "html"` (note printed; JSON carries `edit`,
   `editNote`, `output`). The API returns `editSpans` plus
   `applySpanEdit`/`escapeKelikString` so you can perform the
   same lossless text edits programmatically, then recompile.
6. **Verify the proof.** Every output embeds a proof record (sizes,
   build hash, mirror-equivalence hashes, contrast pairs, budget,
   badge). `kelik verify page.html --json` recomputes every claim
   from the file itself — run it after compiling, and treat any
   FAIL as a build problem, not a warning. `HEAD BADGE TRUE` adds
   a visible "Built with Kelik · {size} · verified" footer badge.
7. **Bench page weight.** `kelik bench --json` compiles the example
   pages (or files you pass) and reports bytes/gzip/requests plus
   budget compliance per file. Kelik output is meant to be light —
   if a page grows, check what grew (`parts` in compile JSON).
8. **Explain the page (2.2).** `kelik explain page.kelik --json`
   returns a measured review: title/description, target + why,
   both targets' sizes and budget status, heading outline, one
   summary per top-level block, forms/links inventories, contrast
   pairs, pass/fail accessibility/SEO checks, and up to five
   suggestions — each with the Kelik snippet that fixes it. Run it
   after compiling: a suggestion means a real check failed (missing
   DESCRIPTION, heading skip, a 4.1:1 colour pair, thin budget
   headroom). `kelik explain page.kelik` prints the same as a
   plain-English walkthrough. Explain works on broken files too
   (best-effort AST + per-diagnostic "what to do" guidance), so it
   is the right first command for a page someone hands you.
   `--lang ur` localises diagnostics and explain headings (Urdu is
   a stub locale; untranslated messages fall back to English,
   marked `fallback: true` in JSON). `--lang` also works on
   `check`/`compile`; unknown codes are usage errors.

**Free-form intent ("make a website like this").** When a user
describes a page instead of dictating commands — "make a website
for my bakery with a menu and contact form" — that is *your* path,
not the voice parser's: you read the grammar, write the Kelik, and
run the check/explain/verify loop above. `kelik voice` (2.3) is
the complementary path for spoken *commands* ("add a heading…",
"make the buttons blue"): a deterministic transcript parser
(`voiceToKelik()` in the API) that needs no AI and works offline.
docs/VOICE.md documents all three paths (command transcripts,
microphone listening in Kelik Studio, free-form agent intent) and
the Studio integration contract. Never tell a user the voice
parser understands free-form descriptions — it does not; agents
do.

Programmatically, the same loop is one import:

```ts
import { compile, buildGrammarJson, applyFix, print, parse } from "kelik";

const grammar = buildGrammarJson();          // the language definition
let result = compile(source);                // { output, diagnostics, ast, stats, proof, parts, ... }
for (const d of result.diagnostics) {
  if (d.fix) source = applyFix(source, d);   // repair, then recompile
}
result = compile(source);
```

`compile()` never throws and touches no filesystem: problems are
`Diagnostic` values, `output` is null when any error occurred.

## JSON modes

| Command | Output |
| --- | --- |
| `kelik check <file> --json` | JSON array of diagnostics (`[]` when clean) |
| `kelik compile <file> --json` | `{ ok, target, edit, editNote, output, bytes, gzipBytes, requests, diagnostics }`; the document is still written to the `-o` path (edit mode defaults to `<name>.edit.html`) |
| `kelik ast <file>` | The AST as JSON (`kind: "Program"`, `specVersion`, `declaredVersion`, spans on every node) |
| `kelik grammar` | `grammar.json`: the machine-readable language definition |
| `kelik bench [files...] --json` | Per-file compile stats as JSON (incl. budget compliance) |
| `kelik verify <file.html> --json` | `{ ok, target, bytes, claims, proof }` — every proof claim recomputed from the file |
| `kelik explain <file> --json` | `{ file, title, description, target, targetSource, sizes, budget, outline, blocks, stats, forms, links, images, style, checks, suggestions, diagnostics, lang }` — measured walkthrough (SPEC §13.2); suggestions carry fix snippets; works on broken files |
| `kelik migrate <file>` | Reports the spec version the file targets; 1.x/2.x files are compatible under 3.0 and get the applicable notes (1.x: default-target change — add `TARGET "canvas"` to keep canvas output; 1.x/2.x: 3.0 full-bleed bands + 860px column — nest a band in a `DIV` or set `STYLE WIDTH`); unsupported majors exit 1 |
| `kelik voice --transcript <file\|-> --json` | Spoken-style command transcript → Kelik source: `{ ok, partial, output, title, commands, source, diagnostics, skipped, check }` (SPEC §13.3, docs/VOICE.md). Deterministic parser, no LLM; `KV####` diagnostics point at transcript lines, `skipped[]` names each ununderstood line with a suggestion |
| `kelik db create [name] --json` | Kelik Data (SPEC §13.5): create the private GitHub database repo for the page's DATA tables, write schema + table files, record the connection in kelik.json (no secrets). Token from `KELIK_GITHUB_TOKEN` or a masked prompt |
| `kelik db create --backend supabase --json` | Kelik Data on Supabase (SPEC §13.7/§13.8): generate `supabase/migrations/<ts>_kelik_data.sql` (tables, FK relations, PERMIT-matrix RLS incl. owner-row, indexes, realtime, ACTION RPCs, pg_net triggers, pg_cron schedules, public API views), Edge Function scaffolds per `FUNCTION` (`supabase/functions/kelik-<name>/`), `supabase/API.md` when `API` is declared, the Stripe webhook Edge Function and `supabase/KELIK-SETUP.md`; record `{url, anonKey}` in kelik.json. Flags: `--url`, `--anon-key`, `--out`. The Supabase project + SQL paste are the owner's 3-minute step; service-role keys are refused (KL3030) — trigger/cron SQL carries a `<SERVICE_ROLE_KEY>` placeholder the owner fills in the SQL editor only |
| `kelik db create --backend mysql\|postgres --json` | Kelik Data on MySQL/PostgreSQL (SPEC §13.9): generate `kelik-sql/schema.sql` (dialect DDL incl. `kelik_users`, FKs, indexes) + a deployable serverless API (`--target vercel\|worker`; parameterized queries, HMAC tokens, PERMIT enforcement, `/stats`) + `SETUP.md`; record `{sql:{apiUrl}}` in kelik.json. DB credentials + `KELIK_API_SECRET` live only in the API env. `kelik db user add <email> [--role owner]` writes a hashed insert; `db status --backend mysql\|postgres` checks `<api>/health` |
| `kelik admin --from page.kelik --json` | Admin generator (SPEC §13.9): emit a role-gated dashboard as Kelik source from the page's DATA schemas (DATASTATS, editable searchable tables, pending queue, add forms); `--out`, `--compile` flags. Works for GitHub/Supabase/MySQL/Postgres; mixed-backend tables on other backends render read-only |
| `kelik db migrate --json` | Apply DATA schema changes to the database repo (removed fields kept + marked, records preserved) |
| `kelik db status --json` | Database repo visibility, per-table record counts, unsealed-PRIVATE counts, schema drift; refreshes kelik.json visibility |
| `kelik db compact [--days N] [--force] --json` | Remove deletion tombstones older than N days (default 30; `--days 0` needs `--force`) |
| `kelik db rotate-password --json` | Re-encrypt every PRIVATE value under a new password (old verified first; new from `KELIK_DATA_NEW_PASSWORD` or a masked prompt) |
| `kelik brief validate <brief.json> --json` | Engine (3.6): `{ ok, diagnostics, brief }` — KB diagnostics by JSON path |
| `kelik generate --brief <f> --out <dir> --json` | Engine: `{ ok, pack, pages, files, todos, diagnostics }` — deterministic project generation |
| `kelik repair [dir] --json` | Engine: `{ ok, fixesApplied, changedFiles, iterations, remaining }` — machine-fix loop log |
| `kelik qa [dir] --json` | Engine: `{ ok, checks, screenshots, summary }` — static + visual QA (writes qa/qa-report.html) |
| `kelik deploy --target <t> [dir] --json` | Engine: `{ ok, steps, writtenFiles, output }` — build + publish |
| `kelik tools` | MCP-style tool manifest JSON for the engine loop |
| `kelik mcp` / `kelik-mcp` | Kelik MCP server over stdio (v3.9): 8 tools kelik_grammar / kelik_compile / kelik_verify / kelik_explain / kelik_generate / kelik_repair / kelik_qa / kelik_proof_report; resources kelik://card, kelik://grammar. See docs/MCP.md |
| `kelik fmt <files...> [--check] [--json]` | Canonical formatter (3.10): 4-space indent, uppercase keywords, named ENDs, grammar-table property order; comments preserved, idempotent. `--check` exits 1 with a diff summary; `-` formats stdin→stdout. API: `formatSource()`, `checkFormatted()` |
| `kelik lsp` / `kelik-lsp` | Language Server Protocol over stdio (3.10): diagnostics (project-context aware), hover, completion, formatting, quick fixes. See docs/LSP.md |
| `kelik a11y <file> --json` | Accessibility report (3.7): `{ ok, file, checks, errors, warnings, issues }` — alt text, heading order, contrast, tap targets, landmarks, names; exit 1 on errors (warnings too with `--strict`) |
| `kelik assets [dir\|files...] --json` | Asset pipeline (3.7): responsive webp+jpg variants + `kelik-assets.json` manifest; compile auto-loads it (or `--assets <path>`) for srcset/canvas variant picking; typical-variant bytes count toward BUDGET |
| `kelik registry list\|search <term> --json` | Component registry (3.10): `{ ok, source, components }` — built-in registry (12 components: navbar, hero, pricing, reviews, gallery, faq, contact-form, footer, process-steps, mosaic-gallery, stat-counters, consent-banner) or a remote https index (`--registry <url>` / kelik.json `"registry"`). See docs/REGISTRY.md |
| `kelik add <name> [--registry <url>] [--dir <project>] --json` | Install a component into `components/` and record `{version, component, file, registry}` in kelik.json; result reports `previousVersion`/`changed`. Pages then `USE "<Component>"`. Index + source are validated before install (KL4080–4082); http registries are refused except localhost |
| `kelik new <template> [dir] [--force] --json` | Scaffold a complete project (business, restaurant, portfolio, landing) that builds + verifies out of the box; `kelik new --list --json` lists templates. Placeholders are honest ("Your price") — fill real facts, never leave invented ones |
| `kelik create-extension <name> [--dir <parent>] [--json]` | Plugin SDK (3.15): scaffold a community extension (manifest + testimonials component + test settings + README) that passes the gauntlet out of the box. See docs/PLUGINS.md |
| `kelik extension test [dir\|zip] [--json]` | Plugin SDK (3.15): the gauntlet — manifest (KL3150–3154), permission audit (KL3157), forbidden constructs (KL3156), compiled test page, proof, a11y, measured budgets, XSS fuzz per setting; exit 1 on failure. JSON: `{ ok, name, version, hash, checks, diagnostics, metrics }` |
| `kelik extension pack [dir] [--out <zip>] [--json]` | Plugin SDK (3.15): gauntlet, then a deterministic .zip + sha256 content hash for registry submission |
| `kelik extension install <dir\|zip> [--dir <project>] [--yes] [--json]` | Plugin SDK (3.15): print the plain-language permissions, then (with `--yes`) install behind the build gate with the hash pinned in kelik.json (KL3159 on refusal) |
| `kelik live serve [dir] [--port 4319]` | Live-Data demo (3.12): build the project against the local live endpoint, seed the store from RECORD snapshots, serve dist + `/api/live/:table` (public reads with ETag; token-gated, schema-validated writes) so an admin edit goes live with no rebuild. See docs/LIVE-DATA.md |
| `kelik editor [dir] [--port 4317]` | Kelik Studio on localhost (create/edit/publish sites, Builder, Shop); a server, not a JSON mode |
| `kelik brief [--port 4318] [--out <dir>]` | Create Website wizard on localhost (web form + photo upload); a server, not a JSON mode |
| `kelik figma <file-url-or-key> [--token <t>] [--out <dir>] [--json]` | Figma import (3.16): read a Figma design via the REST API and generate a Kelik project (pages from top-level frames, auto-layout → COLUMNS/sections, text by size, colours → tokens, buttons → pill links, image fills exported to images/). Every user uses their OWN Figma token (--token > FIGMA_TOKEN > ~/.kelik/figma-token saved by `kelik figma --save-token`, mode 0600); the token never enters project files. Unsupported nodes (vectors, blur, non-linear gradients) become TODO(figma) comments + FIGMA-IMPORT.md entries, never silent drops. JSON: `{ ok, outDir, fileKey, pages, files, images, tokens, todos, buildErrors }`. See docs/FIGMA.md |

A diagnostic in JSON:

```json
{
  "severity": "error",
  "code": "KL3002",
  "message": "Missing required property SOURCE in IMAGE",
  "line": 6, "column": 5, "endLine": 8, "endColumn": 8,
  "fix": {
    "description": "Add SOURCE \"image.jpg\" to IMAGE",
    "edits": [
      { "line": 7, "column": 1, "endLine": 7, "endColumn": 1,
        "newText": "    SOURCE \"image.jpg\"\n" }
    ]
  }
}
```

Positions are 1-based; `endColumn` is exclusive (just past the last
character). Codes are stable within a major version — key your
repair logic on `code`, never on the message text. With
`--lang ur` (2.2) each diagnostic additionally carries `"lang":
"ur"` and `"fallback": true|false` (true = untranslated, English
message kept); English JSON has neither field.

## Error codes

Errors block code generation; warnings do not. The authoritative
table (with meanings) is `errorCodes` in `grammar.json` and SPEC §8.

| Range | Phase | Examples |
| --- | --- | --- |
| KL1001–1003 | lexer | unterminated string, unexpected character, bad escape |
| KL2001–2007 | parser | expected token, unclosed block, unexpected END, missing string, END name mismatch, content outside PAGE, duplicate PAGE |
| KL3001–3062 | semantic | unknown command, missing required prop, invalid URL/ACTION/TYPE, duplicate block/prop/ID, unknown prop, missing TITLE, ITEM/INPUT placement, missing BODY, missing ALT (KL3014, error since 3.7), unknown plugin command, spec version mismatch, invalid plugin, invalid style value, misplaced structural command, invalid BUDGET format (KL3021), budget exceeded (KL3022), near budget (KL3023), invalid TARGET (KL3024), misplaced layout structure (KL3025), invalid layout size (KL3026), hero background without BGALT (KL3027), invalid ACCENT (KL3028), misplaced CALLBAR (KL3029), Kelik Data: secret in source (KL3030), invalid DATA schema (KL3031), invalid repo reference (KL3032), PRIVATE fields in a public repo (KL3033), data binding / writes without ACCOUNT (KL3034), invalid ACCOUNT (KL3035), invalid SUBMIT (KL3036), invalid/reserved FIELD name (KL3037); multi-page + integrations: INCLUDE cycle/missing (KL3038), LAYOUT/SLOT/PAGES misuse (KL3039), unknown design token (KL3040), form delivery — no ACTION, placeholder key, non-https endpoint (KL3041), ANALYTICS/BUSINESS validation (KL3042); STYLES/CLASS system (KL3043–3046); safe interactions + a11y + assets (3.7): interaction target/duplicate ID (KL3047), invalid interaction spec (KL3048), unreachable modal/ID (KL3049), heading order (KL3050), contrast (KL3051), tap targets (KL3052), landmarks (KL3053), accessible names (KL3054), invalid FONT (KL3055), image missing from asset manifest (KL3062); Supabase backend (3.7): connection/LOGIN mismatch (KL3057), PUBLIC+PRIVATE or queue+ENCRYPTED without SEALKEY (KL3058), ACTION/CALL binding (KL3059), LIVE/ROWCALL on GitHub backend (KL3060), Stripe payment problems (KL3061); full-stack (3.8): relation/JOIN problems (KL3063), OWNER/PERUSER/PERMIT/ROLES problems (KL3064), FUNCTION/ON/SCHEDULE problems (KL3065), API/PAGE/SEARCH/SORT problems (KL3066) |
| KL4001–4002 | project | unreadable/invalid `kelik.json`, invalid project field |
| KB1001–1018 | engine brief | brief shape, unknown type, bad contact/colour/analytics values (JSON-path addressed; see docs/ENGINE.md) |

## Applying fixes

A `fix` is `{ description, edits }`. Each edit replaces the source
range `[line:column, endLine:endColumn)` with `newText` (equal start
and end = pure insertion). Apply edits in **reverse document order**
so positions never shift under you; ignore edits that fall outside
the source. The library does this for you:

```ts
import { applyFix, applyEdits } from "kelik";
source = applyFix(source, diagnostic);   // no-op when the diagnostic has no fix
source = applyEdits(source, edits);      // raw edit list
```

Fixes the compiler currently generates:

| Code | Fix |
| --- | --- |
| KL2002 unclosed block | Append the missing END lines at end of file (the whole open stack, so one application closes every unclosed block) |
| KL2004 missing leaf string | Insert ` ""` after the command |
| KL2005 END name mismatch | Replace the END name with the expected one |
| KL3002 missing required prop | Insert the prop as the block's first line with a placeholder (`SOURCE "image.jpg"`, `URL "/"`, `NAME "Field"`, `TYPE "TEXT"`) — replace the placeholder with a real value |
| KL3003 `javascript:` URL | Replace the URL with `"#"` |
| KL3004 invalid ACTION | Replace with the closest valid action when within edit distance 3 |
| KL3008 invalid INPUT TYPE | Replace with the closest valid type when within edit distance 3 |
| KL3021 invalid BUDGET | Replace with `BUDGET "20KB"` |
| KL3024 invalid TARGET | Replace with the closest of `"html"`/`"canvas"` (default `"html"`) |
| KL3026 invalid layout size | Replace with a valid size (page `WIDTH` fixes to `"1100px"`; image `RADIUS`/`WIDTH`/`HEIGHT` to a px size; `POSITION`/`SHADOW`/`TRANSFORM`/`OVERLAY`/`VISIBLE` to the closest allowed value) |
| KL3030 secret in source | Replace the token literal with `"YOUR_TOKEN"` (then revoke the real token on GitHub), or remove the `TOKEN` property |
| KL3031 invalid DATA schema | Rename the table to a slug; insert a starter `FIELD`; replace the field type with the closest valid type |
| KL3032 invalid repo reference | Add `GITHUB "owner/repo"` to the DATA line; replace a malformed repo/REPO with the closest valid value |
| KL3033 PRIVATE in public repo | Change `REPO` to `"private"` (source-declared case; when kelik.json records the repo as public, make the GitHub repo private and run `kelik db status`) |
| KL3034 data binding | Rebind the view to the closest declared table; insert an `ACCOUNT` block with `LOGIN "github"` for write views |
| KL3035 invalid ACCOUNT | Insert `LOGIN "github"`, or replace the LOGIN value with `"github"` |
| KL3036 invalid SUBMIT | Replace with the closest of `"direct"`/`"pr"` |
| KL3037 invalid FIELD name | Rename to a valid JSON key (`id` → `id_value`, etc.) |

After applying a fix, always recompile: positions in later
diagnostics refer to the pre-fix source. Human `check`/`compile`
output and `kelik explain` show a compact "yours → fixed" diff
for every fixable diagnostic (3.10), so you can see what a fix
does before applying it; programmatically, `fixDiff()` /
`renderFixDiff()` from the API render the same snippet.

## AST manipulation and the printer

`parse(source)` returns the AST; every node carries a `span`.
`print(ast)` renders canonical source (version header, 2-space
indent, named ENDs, escaped strings). The round-trip is stable:
`parse(print(ast))` equals `ast` after both pass through
`canonicalize()` (exported from `src/printer.ts`), which strips
spans and normalizes the two spellings that parse to different
shapes:

- `BUTTON "Label"` vs the block form with a `TEXT "Label"` prop
  (canonical form folds TEXT into `text`);
- the `// kelik: 3.7` header the printer always emits
  (`declaredVersion` normalizes to the spec version).

So the safe editing pattern is: parse → mutate the AST → `print()` →
recompile and check diagnostics. Mutations that produce invalid
pages (a missing required prop, an unsafe URL) are caught by the
semantic phase on recompile, exactly as if you had typed them.

## Plugins

Plugins register extra `plugin:NAME` commands without forking the
compiler. A plugin is a JS/TS module exporting
`{ name, version, commands: [...] }`; each command declares `kind`
(`leaf`, `block`, or `container`), `props` (same PropSpec shape as
core commands), and `renderHtml` / `renderCanvas` renderers, plus an
optional `check()`. Declare plugin files in `kelik.json`
(`"plugins": ["./plugins/testimonial.js"]`) and the CLI loads them;
programmatically, pass them as `compile(source, { plugins })`.

Plugin commands appear in `grammar.json` with their namespaced name
and a `plugin` field, so discover them the same way as core
commands. Using an unregistered `plugin:NAME` is KL3015; a
malformed plugin definition is KL3017. Plugin props cannot be named
after body commands (`TEXT`, `BUTTON`, ...): inside a plugin block,
a line starting with a body command parses as a child node.

Trust model: plugins are local code with compiler-level trust.
`renderHtml` output is inserted into the page as-is, so plugin
authors must escape user text with the provided helpers. Only load
plugins from sources you trust.

## Targets and determinism

- **`html` (default since 2.0).** Lightweight semantic HTML/CSS:
  only-needed CSS rules, system fonts, lazy images, and JavaScript
  only when a button carries an action or the page has a carousel.
  Full DOM, zero hidden-text
  risk — the recommended target for SEO-critical pages.
- **`canvas` (opt-in: `HEAD TARGET "canvas"` or `--target canvas`).**
  A minimal HTML shell hosting a `<canvas>`; all layout and text are
  drawn by generated JavaScript — no HTML/CSS content elements. A
  visually-hidden semantic mirror (title/meta/JSON-LD plus text
  identical to the canvas content, with native landmarks and real
  form controls) keeps the page indexable, a built-in Reader view
  renders that same mirror visibly, keyboard focus follows reading
  order with a drawn outline, and a `<noscript>` fallback un-hides
  the mirror. The mirror always matches the visible content exactly
  (proof-checked). Indexable is the claim; ranking equivalence with
  HTML is not claimed and is under measurement (examples/seo-test).

Target selection order: `--target` flag / `kelik.json` `"target"` >
`HEAD TARGET` > `html`. An invalid `TARGET` is KL3024 with a fix.
1.x files without `TARGET` still compile — to html now; add
`TARGET "canvas"` to keep their 1.x target. 2.x files still
compile, but background bands now bleed edge-to-edge and the
content column defaults to 860px (3.0): nest a band in a `DIV` for
the old inset look, or set `STYLE WIDTH` (`kelik migrate` reports
this; compiling an older-major file warns KL3016).

Compiling the same source with the same options produces
byte-identical output — no timestamps, no randomness, no
environment-dependent ordering (the embedded proof record included).
Compiled output is therefore diffable and cacheable, and `stats`
(`bytes`, `gzipBytes`, `requests`, `budgetLimit`, `budgetOk`,
`proofBytes`) is a reliable page-weight signal for `kelik bench`.

**Budgets and proofs (1.2; total weight 3.20).** `HEAD BUDGET
"20KB"` (decimal units; `KiB`/`MiB` binary) makes total page
weight a contract — document plus measured local subresources
and asset-variant bytes; external files count toward `REQUESTS`,
not bytes. KL3022 fails the compile over budget with the largest
contributors named (and fails on a local file the build cannot
measure), KL3023 warns within 10%, KL3085 names the request URLs
over the request budget. The proof record carries the weight
claim; `kelik verify` recomputes it, and `kelik build
--proof-report` / `kelik verify <dir> --report` / MCP
`kelik_proof_report` render the shareable proof report. A `kelik.json` `"budget"` sets the project
default. Every output embeds a proof record (comment + meta):
sizes, a deterministic build hash, visible/mirror text hashes
(equal = no cloaking), external-request count, ALT/heading/WCAG
contrast checks, budget and badge claims. `kelik verify` (or
`verifyDocument()` in the API) recomputes all of it from the file —
flipping any byte fails. `HEAD BADGE TRUE` renders the visible
badge; absent, it costs zero bytes.

**Click-to-Edit (2.1).** `--edit` / `HEAD EDIT TRUE` emits an
editable canvas page (`<name>.edit.html`) embedding the source
and a span map (box id → string-literal span + text). Clicking
text edits it in place; commits replace one literal and shift
later spans, so Save always downloads valid Kelik. Text-only:
no adding/removing blocks. Edit mode selects canvas (overrides
`TARGET "html"`, with a note), budgets count the `edit-runtime`
part, and `kelik verify` passes on the unedited edit page —
recompile saved sources for a fresh proof. `#edit=<boxid>` opens
a box's editor on load.

**Kelik Data (3.3).** `DATA` tables store records as JSON in a
GitHub repository; the compiled page is the database client.
Authoring loop: write `ACCOUNT` + `DATA` + `DATATABLE`/
`DATAFORM`, run `kelik db create` once (private repo + schema +
kelik.json connection), compile, verify (proof carries `data`
claims). `PRIVATE` fields are AES-GCM encrypted in the browser;
PRIVATE + public repo is KL3033 (kelik.json visibility wins over
the source `REPO` prop — refresh it with `kelik db status`);
tokens never appear in source (KL3030), kelik.json or output.
Schema changes go through `kelik db migrate` (records preserved,
removed fields marked). `compile()` accepts `dataRepos` for the
KL3033 check; the CLI feeds it from kelik.json automatically.
Runtime API: `window.KelikData` (`ready`, `unlock`, `addRecord`,
`submitForm`, `getRecords`). Limits are documented honestly in
SPEC §13.5 — commit-per-write throughput, shared-key encryption,
anonymous PR submissions need a public repo.

## Versioning

Files may declare their target spec with a `// kelik: X.Y` comment
in the first five lines (the legacy `// zarvik: X.Y` spelling is
accepted as an alias). The parser stamps `ast.specVersion` (what
the compiler implements, `"3.7"`) and `ast.declaredVersion` (what
the file declared, or null). A mismatch warns KL3016 (older minors
of the same major are compatible — minors are additive; a 2.x file
under 3.0 gets the full-bleed/860px-column note in its warning, a
1.x file also the default-target note).
`kelik migrate <file>` reports the declared version and the
applicable migration notes.

## Working on the compiler

- `src/grammar.ts` is the single source of truth for the language
  tables; the semantic analyzer imports from it and
  `buildGrammarJson()` serializes it. Change the language there,
  then regenerate `grammar.json` (`npm run build && node
  dist/cli.js grammar > grammar.json`) and update SPEC.md.
- `npm run typecheck` and `npm test` (Vitest) gate every change.
  `tests/agent.test.ts` covers this agent layer: grammar/analyzer
  consistency, fix application, printer round-trips on all
  examples, and version plumbing.
- Diagnostics never throw; every phase reports `Diagnostic` values
  and builds a best-effort AST.

---

<!-- LANGUAGE CARD START — load just this section for the whole language on one screen -->

## Language card

Kelik 3.20 — line-oriented; one command per line; blocks close with
`END` (named: `END BODY`); strings are double-quoted (`\"`, `\\`,
`\n` escapes); `//` starts a comment; keywords case-insensitive
(write UPPERCASE); numbers must be quoted (`"16px"`). Start files
with `// kelik: 3.20`. Exactly one `PAGE` per file.

**Structure** (inside PAGE, each at most once, any order):
`HEAD` (props: TITLE, DESCRIPTION, LANGUAGE, AUTHOR, BUDGET, BADGE,
TARGET `"html"`|`"canvas"` — default html, EDIT boolean, ANALYTICS
`"G-…"` GA4 id, CANONICAL, OGIMAGE, PUBLISHED article date 3.13) · `STYLE`
(global style props + element rules: element keyword line opens a
rule, `END` closes it) · `BODY` (required) · `SCRIPT` (reserved
raw lines, never executed) · `LAYOUT "name"` (multi-page, below) ·
`BUSINESS` (schema.org block, below) · `STYLES` (class library).

**Style props** (STYLE, rules, and container instance props — all
optional strings): BACKGROUND (colour or `linear-gradient(...)`),
COLOR, FONT, SIZE, RADIUS, PADDING, MARGIN, MARGINTOP, MARGINBOTTOM,
WIDTH, HEIGHT, ALIGN, WEIGHT, BORDER, DISPLAY, GAP, LINEHEIGHT,
LETTERSPACING, TRANSFORM, SHADOW (`"none"`|`"card"`|`"soft"`),
STICKY (HEADER only), BACKGROUNDIMAGE, OVERLAY, BGALT, VISIBLE
(carousel). Page-level `WIDTH` sets the content column (px,
480–1600, default 860; else KL3026). Containers accept leading
instance props before their first child, overriding the element
rule for that instance.

**Leaves** (take one quoted string): `H1`, `H2`, `H3`, `P`, `TEXT`,
`ITEM` (ITEM only renders inside LIST), `CODE` (monospace code box;
`\n` separates lines; block form takes `TITLE`/`HIGHLIGHT` plus
style overrides `CLASS`/`SIZE`/`PADDING`/… so a code window can
shrink on mobile), `CELL` (table cell, inside `ROW`).

**Containers** (children until END): `HEADER`, `NAV`, `MAIN`,
`SECTION`, `FOOTER`, `DIV`, `LIST`, `TABLE`, `SIDEBAR`, `ROW`,
`COLUMNS`, `CAROUSEL`. `FORM` is a container with an optional
quoted title: `FORM "Contact"`.

**Layout (3.0):** a page-flow `HEADER`/`SECTION`/`FOOTER` with a
`BACKGROUND`/`BACKGROUNDIMAGE` bleeds edge-to-edge, content in the
`WIDTH` column (nest in a `DIV` for an inset box); `MAIN` is
transparent for band flow. `COLUMNS` = 2–4 `DIV`/`SECTION` children,
equal widths + `GAP` at ≥760px, stacked below (else KL3025).
`CAROUSEL` = `SLIDE` blocks; arrows/dots + 5s auto-advance pausing
on hover/focus; `HEIGHT` = uniform cover height, `VISIBLE "1"`–`"4"`
slides per view. `HEADER` + `STICKY "true"` pins on scroll.
`BACKGROUNDIMAGE` + `OVERLAY` + `BGALT` (missing BGALT = KL3027)
makes a photo hero. Headings over 40px scale down below 760px.

**Tutorial layout (1.1):** `SIDEBAR` (direct child of `BODY`, before
`MAIN`) holds `H3` group headings + `LINK` chapter items and becomes
a left column ≥760px wide, a link row below that. `TABLE` holds
`ROW`s of `CELL`s; the first `ROW` is the header. A `HEADER` with a
style `BACKGROUND` is a full-bleed band (logo + right-aligned nav);
a `SECTION` with a `BACKGROUND` is a full-bleed band too (nest it
in a `DIV` for a note/example box). Misplaced
`CELL`/`ROW`/`SIDEBAR` content warns KL3020 and still renders.

**Prop blocks** (`KEY "value"` lines until END; `KEY TRUE` for
booleans):

| Command | Props (required in bold) |
| --- | --- |
| `IMAGE` | **SOURCE**, **ALT**, WIDTH, HEIGHT (non-`auto` = cover), RADIUS, POSITION (`"top"`|`"center"`|`"bottom"`) — caption = IMAGE then TEXT |
| `LINK` | TEXT, **URL**, ACTIVE (boolean), BACKGROUND/COLOR/RADIUS/BORDER/WIDTH (pill CTA; `WIDTH "full"` stretches) |
| `BUTTON` | TEXT, ACTION, VARIANT (`"primary"`|`"dark"`|`"outline"`|`"pill"`), BACKGROUND, COLOR, WIDTH — or inline `BUTTON "Label"` |
| `INPUT` | **TYPE**, **NAME**, PLACEHOLDER, REQUIRED (boolean) |
| `VIDEO` | **SOURCE**, WIDTH, HEIGHT |
| `SLIDE` | **SOURCE**, **ALT**, CAPTION (`"Name — rest"` splits title/rest) — inside CAROUSEL only |

**Values:** ACTION ∈ {OPEN_CONTACT, SUBMIT_FORM} · INPUT TYPE ∈
{TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE, SELECT, TEXTAREA} · URLs: http:, https:,
mailto:, tel: or relative only (`javascript:` is rejected) · INPUT
belongs inside FORM; INPUT NAMEs must be unique per page.

**Multi-page projects (3.5):** `INCLUDE "partials/x.kelik"` splices
a partial's body nodes (nesting + cycle detection, KL3038; spans
name the partial file). A layout file (`LAYOUT "main"` + HEAD/STYLE/
BODY with one `SLOT "content"`) is the website's one header/footer:
in a project build the shared layout (`main`, else first declared,
else on-disk `layouts/main.kelik`) wraps EVERY page automatically
(pages, posts, archive, single, 404, search, shop) — do not repeat
the header/footer per page. Edit the layout once, all pages update.
`LAYOUT "none"` on a page is the explicit hide; a page's duplicate
top-level HEADER/FOOTER is dropped with a KL3039 warning. Page
HEAD/STYLE win per property, the page BODY fills the slot
(KL3039/KL3012 on misuse). `PAGES` inside a layout
NAV expands to links from `kelik.json` `pages` (entries with
`"nav": false` are built but unlisted), marking the current page
ACTIVE. Any prop value may be `TOKEN "name"`, resolved from
`kelik.json` `tokens` (unknown token = KL3040). `kelik build`
compiles every `pages` entry (`--target`/`--out` for a second
target copy). Full rules: SPEC §10.3.

**Working forms (3.5):** FORM leading props `ACTION "web3forms"`
(or an https endpoint; http localhost allowed), `KEY`, `SUBJECT`,
`SUCCESS`, `ERROR`. Real fetch POST; success only on confirmed
2xx; `botcheck` honeypot silently drops bots. No ACTION or a
placeholder key = unconfigured: KL3041 warning and the form
honestly says "not connected" — never fake success. Web3Forms key
may live in `kelik.json` `forms.web3formsKey` (public by design).
Proof claims endpoint hosts; verify checks `form-endpoint`.

**Integrations (3.5):** `ANALYTICS "G-…"` in HEAD emits the GA4
gtag snippet (KL3042 on a malformed id). Page-level `BUSINESS`
(TYPE allowlist, NAME required, PHONE/EMAIL/URL/AREA/HOURS/PRICE)
emits schema.org LocalBusiness JSON-LD, sorted keys, both targets.
Never invent business facts — undeclared fields are not emitted.

**Budget & proof (1.2; total weight 3.20):** `BUDGET "20KB"` in
HEAD caps total page weight per target — document + measured
local subresources + asset-variant bytes (decimal units, KiB/MiB
binary; over = KL3022 error naming largest contributors, an
unmeasurable local file also fails KL3022, within 10% = KL3023
warning, request overruns = KL3085 naming URLs; `kelik.json`
`"budget"` = project default). `BADGE TRUE` renders a footer badge
"Built with Kelik · {size} · verified". Every output embeds a
deterministic proof record (sizes, build hash, mirror-equivalence
hashes, request count, ALT/heading/contrast checks) — verify any
file with `kelik verify <file.html>`.

**Click-to-Edit (2.1):** `kelik compile page.kelik --edit` (or
`EDIT TRUE` in HEAD) → `page.edit.html`: an editable canvas page —
click any text to edit it, Save downloads the updated `.kelik`
source (span-exact literal replacement, text-only: no
adding/removing blocks). Edit mode selects canvas, overriding
`TARGET "html"` with a printed note; budgets count the
`edit-runtime` part; verify passes unedited — recompile saved
sources. `#edit=<boxid>` opens a box's editor.

**Plugins:** `plugin:NAME` commands (inline `plugin:NAME "text"`
or block form until END), discovered via `grammar.json`.

**Ecosystem (3.10):** `kelik add <name>` installs a registry
COMPONENT into `components/` (recorded in kelik.json
`"components"`); pages `USE "<Component>"` it like a local
component, page declarations win on name clashes. Built-in:
navbar, hero, pricing, reviews, gallery, faq, contact-form,
footer. Remote registries are https index URLs
(`--registry`/kelik.json `"registry"`), validated before install.
`kelik new <template>` scaffolds business/restaurant/portfolio/
landing projects that build + verify out of the box. PLAYGROUND
share links: the Copy share link button encodes the editor
source into the URL hash (`#k1.…` deflate+base64url); opening
such a link loads that source. See docs/REGISTRY.md.

**Minimal example:**

```kelik
// kelik: 3.7
PAGE "Home"
HEAD
    TITLE "Home"
    BUDGET "20KB"
    BADGE TRUE
END HEAD
BODY
    H1 "Hello"
    P "Welcome to my site."
    BUTTON "Contact us"
END BODY
END PAGE
```

**EXPLAIN + i18n (2.2):** `kelik explain <file> [--json]` — measured
plain-English walkthrough (summary, structure, outline, forms/links,
contrast, checks, ≤5 suggestions with fix snippets; works on broken
files). `--lang en|ur` on check/compile/explain localises diagnostics
(en complete; ur stub, English fallback marked `fallback` in JSON).

**Layout example (3.0):** `examples/layout.kelik` exercises bands,
columns, carousel, sticky header, hero image and `WIDTH "1100px"`;
screenshots in `docs/screenshots/layout-*.png`.

**Voice (2.3):** `kelik voice --transcript <file|->` turns
spoken-style commands into Kelik source deterministically (no AI);
`--json` returns `{ ok, partial, source, diagnostics, skipped,
check }`. Free-form intent is the agent path (this guide), not the
voice parser — see docs/VOICE.md.

**Kelik Data (3.3):** GitHub-as-Database. Page-level `ACCOUNT`
(`LOGIN "github"`) + `DATA "table" GITHUB "owner/repo"` with
`FIELD "name" TYPE [PRIVATE] [REQUIRED]` lines (TYPE ∈ input
types; `REPO "private"|"public"` default private; `SUBMIT
"direct"|"pr"` default direct). Body views: `DATATABLE "table"`
(props TITLE, EDITABLE) and `DATAFORM "table"` (TITLE, SUBMIT,
BUTTON). PRIVATE fields are AES-GCM encrypted in the browser
(PBKDF2 from the sign-in password); PRIVATE + public repo fails
the build (KL3033, kelik.json visibility wins); a token in source
is KL3030; writes need ACCOUNT (KL3034). Records live in
`data/<table>.json` + `schema.json` in the repo; PR-mode
submissions open Pull Requests. `kelik db create|migrate|status|compact|rotate-password`
manages the repo (token via `KELIK_GITHUB_TOKEN`). PR submissions
seal PRIVATE fields to the owner's X25519 `sealKey` (published in
`schema.json`; private key only in gitignored
`.kelik-secrets.json`) before any branch is created — no plaintext
window; the owner unseals on sign-in (`kelik db sealkey|unseal`).
Proof gains
`data` claims; verify checks `data-schema` + `data-encryption`.
Never put a token in source, kelik.json or compiled output.
Threat model: SECURITY.md.

**Live-Data (3.12):** `DATA "prices" GITHUB "owner/repo" LIVE` (or
`BIND "prices" LIVE`) marks a typed collection live-bound. `BIND
"prices"` renders one `TEMPLATE` row per record with `{field}`
placeholders (`{{` = literal brace; template nodes: leaves,
containers, IMAGE/LINK/BUTTON, USE, EFFECT — no forms or nested
BIND). The build bakes a snapshot (RECORD seeds, refreshed by
`kelik build` when kelik.json has `"live": {backend, repo/url,
readUrl?}`) so SEO/no-JS/first paint show real content; the live
runtime (shipped only when a live binding exists) fetches the
collection JSON, validates it whole against the FIELD schema, and
swaps rows in place with no layout shift — any failure keeps the
last good snapshot, no error UI. Backend values render as inert
text (never HTML); PRIVATE/ENCRYPTED/OWNER/PASSWORD fields cannot
be bound (KL3124); live tables must be publicly readable (KL3125:
public GitHub repo or Supabase PUBLIC TRUE) with a resolvable read
URL (KL3123). Writes go through server-side `liveWrite()` (schema
validation, then Supabase upsert / GitHub rev-checked commit /
local store; secrets from env only) behind the REST shape
`GET|PUT /api/live/:table`, `POST /api/live/:table/rows`,
`DELETE /api/live/:table/rows/:id`. Proof carries `live` claims
(snapshot hash per binding); verify recomputes them; QA adds
live-freshness/fallback/cls/xss/schema checks. Not DATATABLE LIVE
(3.7 realtime panels) — this is content freshness. Demo:
`kelik live serve examples/live-gym`. Full rules: SPEC §13.16,
docs/LIVE-DATA.md.

**Database Choice (3.14):** Studio's Database section picks the
site's backend — GitHub, Supabase, MySQL, Postgres or Local.
`kelik.json` `"database"` records identifiers only (host,
database, username, tablePrefix, port, ssl); a secret key
there is KL3140, a bad prefix KL3141. MySQL/Postgres installs
are additive only (CREATE IF NOT EXISTS + ADD COLUMN; KL3143)
with prefixed tables (`kelik_prices`, `kelik_users`) and every
value bound as a parameter. Credentials live server-side
(`.kelik-editor/database.json` 0600, or `KELIK_DB_*` env).
`liveWrite` accepts `{kind:"mysql"|"postgres", connection}`
targets; publishing with a Studio-chosen backend pushes rows
and records `lastSync`; SQL live reads use the generated
API's `GET /live/<table>` (PUBLIC tables only). Backend
switches copy rows with count+hash verification (KL3144).
A live binding whose read route is not recorded yet is
snapshot-only with a KL3145 warning. Full guide:
docs/DATABASES.md; SPEC §13.18.

**Studio Power Pack (3.13):** `HEAD PUBLISHED "2026-12-11"` (ISO date;
malformed = KL3131) marks an article: both targets emit `og:type
article`, `article:published_time` and schema.org BlogPosting JSON-LD
(from TITLE/DESCRIPTION/AUTHOR/CANONICAL/OGIMAGE + BUSINESS name);
verify requires all three. `DATA "posts" LOCAL` is a build-time-only
table (FIELDs + RECORDs, no backend/runtime; LIVE, PRIVATE/ENCRYPTED
fields and DATATABLE/DATAFORM over it are KL3137; BIND is its view).
Studio gains Themes (8 presets + customise; apply rewrites tokens,
remaps layout colour roles, merges themed classes, span-edits FONT;
six contrast pairs auto-adjusted to ≥4.5:1 with notes, KL3135 when
unsatisfiable), a Blog CMS (`kelik.json` `"blog"`, posts in
`blog/posts.json` validated KL3132; compiler generates index + post
pages + RSS `blog.xml`; scheduled posts are structurally absent from
every output — KL3136 guard fails the build on any leak; visible rows
sync via liveWrite at publish when a live backend exists), a Media
Library (hardened upload KL3133, variants+srcset automatic, alt in
`assets/media.json`, usage-guarded delete, in-browser crop),
Extensions (registry components with an `extension` manifest —
category/minKelik/settings naming real props; install/settings/insert
run the build gate and roll back on failure, KL3134) and a Menus
editor (kelik.json `pages` order/label/nav, build-gated). Every
mutation: snapshot → apply → full build → restore on failure.
Full guide: docs/STUDIO-POWER.md; SPEC §13.17 (KL3130–KL3137).

**Plugin SDK (3.15):** third-party extensions are declarative
packages — `kelik-extension.json` (identity, components,
settings with types TEXT/NUMBER/BOOL/CHOICE/COLOR/URL/TEL,
typed data schemas with seed rows, and a permissions
declaration: data read/write, form destinations, liveData,
external link/media hosts, particle + byte/request budgets) plus
`.kelik` component files only. `kelik create-extension <name>`
scaffolds a passing extension; `kelik extension test` runs the
gauntlet (manifest KL3150–3154, permission audit KL3157,
forbidden constructs KL3156, compiled test page + proof +
a11y + measured budgets, XSS fuzz of every setting);
`kelik extension pack` zips it with a sha256 content hash;
`kelik extension install <zip> --yes` installs behind the
build gate. Studio's Community plugins section shows the
plain-language permissions screen before install (approval
required; Community-badge packages need a second
acknowledgement), pins the hash in kelik.json (same-version
byte changes and downgrades refused, KL3159), diffs
permissions on update, scaffolds declared tables as LOCAL
data pages, and uninstalls keeping data unless told to
delete. The marketplace index (registryVersion 1) pins
package hashes (KL3158); offline gallery serves the cached
index labelled. Extensions cannot run code, inject markup,
or touch undeclared data/destinations/hosts. Full guide:
docs/PLUGINS.md; SPEC §13.19 (KL3150–KL3159).

**Figma import (3.16):** `kelik figma <file-url-or-key>` turns a
Figma design into a Kelik project via the Figma REST API —
top-level frames on page one become pages, auto-layout becomes
`COLUMNS`/sections with gaps and padding, text maps to
H1/H2/H3/P by size, colours collect into `brand`/`accent`/
`paper`/`ink` tokens (contrast-adjusted with a report entry),
button-shaped frames become pill links, image fills export to
`images/` at 2x, and nav/footer frames become the shared
layout. Each user supplies their OWN free Figma token
(`--token`, `FIGMA_TOKEN`, or `~/.kelik/figma-token` via
`kelik figma --save-token`); tokens are header-only and never
written into projects. Vectors, blur, blend modes and
non-linear gradients are never silently dropped: they become
`// TODO(figma):` comments plus `FIGMA-IMPORT.md` entries
naming the node. The importer never invents sections or
forms: a form appears only when the design itself contains
form elements. It does add a `BUSINESS` block from contact
text it can see (phone/email found in the design). A card
overlapping an image band imports with a negative top margin,
a footer pattern/watermark imports as a background image
under a footer-colour wash, and hero/footer padding comes
from the design geometry — closer, never pixel-perfect.
API: `importFigma()`, `mapFigmaFile()`,
`parseFigmaFileKey()`. Full guide: docs/FIGMA.md; SPEC §13.20.

**Safe interactions (3.7):** no author JavaScript ever runs.
Elements take `ID "name"` (+ `HIDDEN "true"`, `OPEN "true"`,
`REVEAL "fade|slide|zoom"`, `ARIA "label"`). `BUTTON` prop
`ONCLICK "TOGGLE <id>"` (also `ON CLICK TOGGLE "id"`; verbs
TOGGLE/SHOW/HIDE/OPEN/CLOSE/COPY/SHARE) — unknown ids KL3047,
bad verbs KL3048, unopened modals KL3049. Widgets: `TABS`/`TAB
"Label"` (ACTIVE), `ACCORDION`/`ITEM "Title"` (MULTI, OPEN),
`MODAL "id"` (TITLE, CLOSE; opened via `ONCLICK "OPEN id"`),
`COUNTDOWN "2027-01-01T09:00"` (LABEL/DONE), `OPENHOURS` (HOURS
`"Mo-Fr 09:00-17:00; Su closed"`, OPEN/CLOSED templates with
{closes}/{next}/{hours}), form-field `SHOWIF "field EQUALS x"`
(EQUALS/NOTEQUALS/EMPTY/NOTEMPTY; hidden fields never submit).
Both targets: real ARIA wiring in HTML, focusable hit regions +
focus trap on canvas, all content in the mirror; proof carries an
`interactions` claim verify re-derives. Runtime is feature-gated —
plain pages ship none of it. Full rules: SPEC §7.7.

**Accessibility (3.7):** compile-time checks — missing ALT is an
error (KL3014; `ALT ""` = decorative), heading order KL3050
(brand `H2` before the page `H1` is fine; block-form headings
accept `SIZE`/`WEIGHT`/`COLOR`/`ALIGN`/`MARGINTOP`/
`MARGINBOTTOM`/`FONT`/`CLASS` overrides so the right level can
keep its visual size), contrast KL3051 (ratio + suggested
colour; translucent backgrounds composite over the page
background), tap targets <44px KL3052, landmarks KL3053,
accessible names KL3054. Skip-to-content
link + `:focus-visible` always emitted. Focus rings are
keyboard-only by default (pointer/touch activation paints no
outline; `FOCUSRING "always"` next to `FOCUSCOLOR` forces the
ring for pointer users too). Carousels animate 450ms ease-out,
page entry 250ms, pressed 120ms — all instant under
`prefers-reduced-motion`. The canvas Reader toggle is visually
hidden until keyboard focus (no floating button). `kelik a11y <file>
[--json] [--strict]` prints the report; EXPLAIN carries it too.
SPEC §7.8.

**Assets & fonts (3.7):** `kelik assets` writes webp+jpg variants
(480/960/1440, never upscaled) + `kelik-assets.json`; compile
auto-loads it (or `--assets`): HTML gets srcset/sizes/width/height
(first image eager, rest lazy), canvas picks by viewport×DPR;
typical-variant bytes count toward BUDGET + proof `assets` claim;
missing manifest entry = KL3062. `FONT "Inter"` + `SOURCE
"fonts/inter.woff2"` (self-hosted, swap + preload) or `SOURCE
"google:Inter:400,700"` (opt-in; Google sees visitor IPs);
WEIGHT/STYLE/DISPLAY; invalid = KL3055. Canvas gates first paint
on fonts (800ms cap). SPEC §7.9.

**Engine (3.6):** brief → generate → repair → QA → deploy.
`kelik brief validate brief.json` (KB diagnostics) ·
`kelik generate --brief brief.json --out site` (deterministic
multi-page project from an industry pack; missing facts become
TODO.md entries, never invented prices) · `kelik repair site`
(machine-fix loop) · `kelik qa site` (static + visual QA,
screenshots 1300/390) · `kelik deploy --target vercel|github-pages
site` · `kelik tools` (MCP-style manifest). API:
`generateSite`, `repairProject`, `qaProject`, `validateBrief`.
See docs/ENGINE.md.

**Agent commands:** `kelik grammar` (language definition) ·
`kelik check <file> --json` (diagnostics; budgets measured against
the resolved target) · `kelik fmt <file>` (canonical formatting;
`--check` for CI) · `kelik compile <file> --json`
(build + stats + proof + parts) · `kelik explain <file> --json`
(measured page review + fix snippets) · `kelik verify <file.html>
--json` (recompute proof claims) · `kelik ast <file>` ·
`kelik bench --json` · `kelik db create|migrate|status` (Kelik
Data database repos). Diagnostics carry stable `KL####` codes;
apply a diagnostic's `fix.edits` in reverse order, then recompile.
Targets: `html` (default) and `canvas` — selection: `--target` >
`HEAD TARGET` > `html`. Full spec: docs/SPEC.md.

<!-- LANGUAGE CARD END -->


**Shop (spec 3.19):**
language layer — `SHOP "id"` with `PRODUCT` (simple/variable via
`ATTRIBUTE`+`VARIATION`, grouped, external, virtual, downloadable),
`DISCOUNT`, `SHIPPING` (zones/methods/classes), `TAX` (classes/rates,
incl/excl display), `CHECKOUTFIELD` and `FXRATE` (display currency)
blocks builds a guaranteed shop (KL3160–KL3172; shown price =
charged price per variation, integer-exact totals incl. shipping
and tax). Configure the merchant's own Stripe Payment Link / PayPal
link / WhatsApp / COD and merchant-backend endpoints (ORDERS/AUTH/
REVIEWS/DOWNLOADS/REFUNDS/MAIL/ABANDONED) — never a secret key,
never invented prices, no customer data with Kelik. CMS/Studio
layer — visual management (products, orders, refunds, customers,
reports, reviews, team owner/editor/viewer) edits language source
through the build gate; customer accounts optional, guest checkout
always. SPEC §13.21–13.23; internal audit docs/SHOP-GAP-AUDIT.md.

**Layers (3.20):** the Kelik language (agent-safe programming
language/compiler/engine: grammar, guarantees, MCP, CLI) and
Kelik CMS/Studio (visual admin app built on the language) are
distinct layers — present them separately, never blurred.
Kelik Builder (block palette, drag-and-drop, property panel,
undo/redo, verify-gated publish), the Studio Shop screens
(customers, reports, refunds, review moderation, abandoned
carts), the form inbox (new/replied/done, `manage-enquiries`
role gate, honest local/backend labelling) and version history
with verify-gated rollback belong to the CMS/Studio layer
(§13.24–13.25, docs/BUILDER.md); blocks and shop edits save as
ordinary `.kelik` language source underneath. The speed budget
(total page weight) and proof report belong to the language
layer (§6.7, §13.25).
