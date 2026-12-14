# Kelik Language Specification

**Version:** 3.20
**Status:** Stable for the v3.20 compiler (spec 3.20). 3.20.11 adds QUERY loop, motion/position style props and Studio depth (Appearance, Dashboard, Posts admin, content types, site editor, media edit, theme library, booking reminders); 3.20.10 (patch, spec stays 3.20) is the combined parity release: Builder nested element selection/styling, per-side spacing, background image and flex/grid controls and per-device visibility (new props PADDINGTOP/RIGHT/BOTTOM/LEFT, DIRECTION, ALIGNITEMS; JUSTIFY/WRAP/BGSIZE widened); Studio sections/patterns library, synced blocks, global styles, menus, widget areas, site settings and permalinks/redirects; users/roles/capabilities, comments moderation, posts/media depth and whole-site export/import; and SEO, booking, form builder, content REST API and site health screens — in both Studios on the Kelik backend, with honest limits in docs/BUILDER-GAP.md and docs/WP-PARITY-MAP.md; 3.20.9 adds the Builder CSS panel per element in both Studios (desktop/tablet/mobile/hover values, grouped visual controls, per-element custom CSS) plus OPACITY/MAXWIDTH/ZINDEX style props, with the honest gap roadmap in docs/BUILDER-GAP.md; 3.20.8 makes the MySQL/Postgres database password optional in Studio setup (blank accepted for local databases with no password, e.g. XAMPP/WAMP root); 3.20.7 makes the verified footer badge an owner toggle in both Studios (Settings, per website, default OFF for new websites, existing sites keep their setting; QA passes with badge off); 3.20.6 fixes the 3.20.5 feature test: QA/repair load installed components, assets process direct/component images, editor first setup is database-first with locked-database copy, and Form Inbox is in editor Studio navigation; 3.20.5 adds Studio logins in the website's own selected database (§13.28: one Studio one website, database setup first one-time, hashed owner login + one-time recovery code, local-only labelled mode); 3.20.4 adds custom head links/meta + footer extras in HEAD (LINK/META/FOOTERLINK/FOOTERTEXT, KL3176) with a Head & Footer screen in both Studios; 3.20.3 adds `ANALYTICS "vercel"` (Vercel Web Analytics + Speed Insights, §10.5); 3.20.2 adds the `CUSTOM` custom-code construct (§13.26: sandboxed, marked unverified in the proof, KL3173–KL3175) and hosted/editor Studio parity — full Builder elements, per-element class/id and scoped custom CSS in both Studios. Kelik is two distinct layers: the Kelik language (agent-safe programming language/compiler/engine — grammar, guarantees, MCP, CLI) and Kelik CMS/Studio (the visual admin/Builder/Shop app built on the language); this spec defines the language and the contracts the CMS layer manages. 3.20 adds the total-page-weight speed budget (§6.7: BUDGET counts document + measured local subresources + asset-variant bytes; KL3022 names contributors and fails on an unmeasurable local file, KL3023 near-limit, KL3085 names request URLs; proof weight claim) and the shareable proof report (CLI + MCP `kelik_proof_report`, the 8th MCP tool) in the language layer, and the form inbox plus verify-gated version history/rollback in the CMS/Studio layer (§13.25). 3.19 adds shop parity constructs (§13.23: variable products, categories, shipping, tax, coupon limits, checkout fields, display currencies, downloadable products, verified-buyer reviews, related products, abandoned-cart snapshots; KL3167–KL3172) in the language, and Kelik Builder plus Studio Shop screens (customers, reports, refunds, review moderation, abandoned carts) in the CMS/Studio layer (§13.24). 3.18 adds Studio Shop editing, the customer accounts UI with merchant-backend AUTH (§13.22), SMTP settings, the update banner and the domain wizard. 3.17 adds Kelik Shop (§13.21): SHOP/PRODUCT/DISCOUNT e-commerce with price/stock/checkout guarantees, hosted-payment handoff, Cash on Delivery, WhatsApp order, team roles and optional customer accounts. 3.14 adds Studio Database Choice (§13.18): the owner picks GitHub, Supabase, MySQL, Postgres or Local in Kelik's 5-minute database setup (database name, username, password, host, table prefix), tables are created additively from the typed DATA schemas, credentials stay server-side, and backend switches copy rows with count+hash verification. 3.13 adds the Studio Power Pack (§13.17): themes with a contrast guarantee, a blog CMS whose scheduled posts cannot leak before their date, a media library with automatic responsive sizes, one-click extensions behind the build gate, and a menus editor — plus HEAD PUBLISHED article SEO and build-time `DATA … LOCAL` tables. 3.12 adds Live-Data Mode (§13.16): typed collections marked LIVE render with a baked snapshot plus a runtime that refreshes the same fields from the backend with no rebuild. 3.11 adds Effects (particles, reveal, parallax, gradient — §13.14) and the FitLab interaction pack (video hero, counters, wizards, mega menus, consent — §13.15). 3.10 adds guarantees (typed DATA, accessibility proof, budget enforcement, form destination routing, strict colour/length validation, local-link checking), developer experience (LSP server, `kelik fmt`, fix diffs), and ecosystem (component registry, project templates, playground share links). 3.9 added the
MCP server (§13.10): any Model Context Protocol client can call
Kelik as a tool — grammar, compile, verify, explain, generate,
repair, QA — over stdio with structured, deterministic results.
3.8 added the
Website Builder ecosystem (§13.9): `COMPONENT`/`USE` reusable
templates, `DATASTATS`, MySQL/PostgreSQL backends behind a
generated API, the `kelik admin` dashboard generator and Kelik
Studio — plus full-stack data depth (relations, roles, permits,
functions). 3.7 adds safe
interactions (TABS, ACCORDION, MODAL, COUNTDOWN, OPENHOURS);
3.6 added the AI Website Generation Engine (§13.6) on top of the
language: brief →
generate → repair → QA → deploy, with the compiler unchanged in
spirit — deterministic, closed-vocabulary, verifiable. 3.5 added
multi-page projects (INCLUDE/LAYOUT/PAGES, design tokens), working
form delivery and integrations (ANALYTICS, BUSINESS); 3.4 added the
STYLES/CLASS styling system. 3.0 is a breaking
layout-parity release (§12): `HEADER`/`SECTION`/`FOOTER` bands with a
`BACKGROUND` or `BACKGROUNDIMAGE` now bleed edge-to-edge with their
content in a centred column (default 860px, set by page-level
`STYLE WIDTH`), and the language gains `COLUMNS`, `CAROUSEL`/`SLIDE`,
container instance style props, sticky headers, hero background
images, richer component styling, image radius/cover sizing, and
diagnostics KL3025–KL3027. 2.x programs still compile, but pages
using background bands render differently; KL3016 and `kelik migrate`
name the change and its remedies (nest a band in a `DIV` for the old
inset look, or set `STYLE WIDTH`). 2.3 was an additive minor
release (§12): voice authoring (§13.3) — `kelik voice` converts
spoken-style command transcripts into Kelik source with a
deterministic rule-based parser (no LLM), plus the `voiceToKelik()`
API and the Kelik Studio microphone contract (docs/VOICE.md). No
commands, properties or diagnostic codes are added (`grammar.json`
changes only in `specVersion`); no existing program changes meaning
and compiled output is unchanged apart from proof version fields.
2.2 was an additive minor
release (§12): EXPLAIN mode (§13.2) — `kelik explain` prints a
plain-English walkthrough of a page with measured checks and
concrete fixes — and an i18n mechanism (§13.1) localising
diagnostics and explain headings (`--lang en|ur`). 2.1 was an
additive minor release: Click-to-Edit mode (§7.1.9) — `HEAD EDIT
TRUE` or `kelik compile --edit` emits an editable canvas page whose
text can be edited in the browser and saved back as `.kelik`
source. 2.0 was
a breaking release (§12): the default output target changed from
`canvas` to `html`, and pages may pin their target with the `HEAD
TARGET` property. It also upgraded the canvas target's
accessibility (reading-order keyboard focus, landmark mirror,
Reader view — §7.1.5). 1.2 added the budget contract `BUDGET`, the
proof badge `BADGE`, embedded proof records and `kelik verify`; 1.1
added the tutorial-layout commands `SIDEBAR`, `CODE`, `ROW`,
`CELL`, `LINK ACTIVE`, `BUTTON VARIANT`.
**File extension:** `.kelik`

Kelik is a programming language for building lightweight websites,
designed so that AI agents and people cannot produce broken or unsafe
pages with it: the vocabulary is closed, output is deterministic,
errors are structured and fixable, and results are verifiable. A Kelik
program describes one web page — its metadata, its styling, and its content —
in a line-oriented block language, and the Kelik compiler turns it into a
single self-contained web page. The default output target emits
conventional semantic HTML/CSS (§7.2); an opt-in canvas target draws
the entire page on an HTML `<canvas>` element with a semantic mirror
and Reader view (§7.1). Target selection is specified in §7.3.

This document is the normative specification of Kelik (current
spec version in the header above): its alphabet,
lexical structure, grammar, meaning, output targets, diagnostics, project
format, and security rules. The compiler implements it as
Lexer → Parser → AST → Semantic Analysis → Code Generation.

---

## 1. Overview

A Kelik source file contains exactly one `PAGE`. A page contains up to four
blocks:

| Block    | Purpose                                                        |
| -------- | -------------------------------------------------------------- |
| `HEAD`   | Page metadata: title, description, language, author, budget, badge. |
| `STYLE`  | Page-wide style properties and per-element style rules.        |
| `BODY`   | The visible content: headings, text, images, links, forms…     |
| `SCRIPT` | Reserved for future use; parsed but never executed.     |

Example:

```kelik
PAGE "Zee Developers"

HEAD
    TITLE "Zee Developers | Web Design"
    DESCRIPTION "Professional website development services"
    LANGUAGE "English"
END HEAD

STYLE
    BACKGROUND "#F5F8FC"
    COLOR "#172B4D"
    FONT "Arial"

    BUTTON
        BACKGROUND "#1677FF"
        COLOR "#FFFFFF"
        RADIUS "8px"
    END
END STYLE

BODY
    HEADER
        H1 "Zee Developers"
        NAV
            LINK
                TEXT "Home"
                URL "/"
            END
        END
    END

    MAIN
        SECTION
            H1 "We Build Modern Websites"
            P "Professional websites for businesses."
            BUTTON "Get Started"
        END
    END

    FOOTER
        P "Copyright 2026 Zee Developers"
    END
END BODY

END PAGE
```

Design goals, in priority order:

1. **Safe by construction.** The vocabulary is closed (every command,
   property, action and input type is enumerated in `grammar.json`), so
   a program — human- or agent-written — cannot express broken markup,
   unsafe URLs, or script injection. Author text can never inject
   markup or script into the output (§11).
2. **Helpful, machine-applicable errors.** Every problem is a diagnostic
   with a stable code, a source span, a message that says what to fix,
   and for many errors a concrete fix (§8). A program either compiles
   or fails fixably.
3. **Deterministic, verifiable output.** Same input and options produce
   byte-identical output, and every output embeds a proof record any
   third party can recompute with `kelik verify` (§7.5, §7.6).
4. **Lightweight output.** The compiled page is a single file with no
   frameworks and no external requests (except images the author referenced).
   See §7.4.
5. **Readable by non-programmers.** One command per line, plain English
   keywords, no punctuation soup.

---

## 2. Alphabet and case rules

### 2.1 The 26-letter alphabet

Kelik words are built from the 26 Latin letters:

```
A B C D E F G H I J K L M N O P Q R S T U V W X Y Z
```

Digits `0`–`9` may appear inside a word after its first letter (so `H1`,
`H2`, `H3` are single words). A word must start with a letter; a word that
starts with a digit is a lexical error (KL1002). Formally:

```
word = letter, { letter | digit } ;
```

No other characters may appear in a word. In particular, `_`, `-`, and `.`
are not word characters in v1.0. Non-ASCII letters (e.g. `é`) are not part
of the alphabet and are an error outside strings; inside strings, any
Unicode text is allowed (§3.3).

### 2.2 Case rules

- Keywords and booleans are **case-insensitive on input**: `page`, `Page`,
  and `PAGE` are the same command.
- The **canonical form is UPPERCASE**. The lexer normalizes keyword and
  boolean tokens to uppercase, formatters and documentation use uppercase,
  and authors are encouraged to write uppercase.
- **String contents are case-sensitive** and preserved exactly.
- Unknown words (identifiers) preserve their original case in the token
  stream; command matching compares case-insensitively, so a mistyped
  command can be reported with its original spelling (KL3001).

---

## 3. Lexical structure

The lexer (`src/lexer.ts`) converts source text into a token stream. It
never throws: lexical problems become diagnostics (§8) and scanning
continues.

### 3.1 Tokens

| Token kind   | Form                                                                 |
| ------------ | -------------------------------------------------------------------- |
| `Keyword`    | A word whose uppercase form is in the keyword table (§3.2). Value is the uppercase keyword. |
| `Boolean`    | `TRUE` or `FALSE` (any case). Value is `"TRUE"` or `"FALSE"`.        |
| `String`     | A double-quoted string (§3.3). Value is the unescaped content.       |
| `Identifier` | Any other word. Value is the original source text.                   |
| `Newline`    | One per line end. Value is `"\n"`.                                   |
| `EOF`        | End of input. Value is `""`. Always the final token.                 |

Every token carries a source span (1-based line and column; the end column
is just past the last character).

Kelik is **line-oriented**: line ends are significant tokens, not
whitespace. One `Newline` token is emitted per line end, so a blank line
produces a lone `Newline`. If the source does not end with a newline, the
lexer emits a synthetic zero-width `Newline` before `EOF`, so the final line
is terminated exactly like every other line.

### 3.2 Keywords

The reserved words of Kelik v3.0 are:

- Structure: `PAGE HEAD BODY STYLE SCRIPT END`
- HEAD properties: `TITLE DESCRIPTION LANGUAGE AUTHOR BUDGET BADGE TARGET EDIT`
- Leaf commands: `H1 H2 H3 P TEXT ITEM CODE CELL`
- Containers: `HEADER NAV MAIN SECTION FOOTER DIV LIST TABLE SIDEBAR ROW COLUMNS CAROUSEL`
- Property blocks and forms: `IMAGE LINK BUTTON INPUT VIDEO FORM SLIDE`
- Property names: `SOURCE ALT WIDTH HEIGHT URL ACTION TYPE NAME PLACEHOLDER REQUIRED ACTIVE VARIANT CAPTION POSITION`
- STYLE properties: `BACKGROUND COLOR FONT SIZE RADIUS PADDING MARGIN ALIGN WEIGHT BORDER DISPLAY GAP LINEHEIGHT STICKY SHADOW LETTERSPACING TRANSFORM BACKGROUNDIMAGE OVERLAY BGALT MARGINTOP MARGINBOTTOM VISIBLE`
- Booleans: `TRUE FALSE` (lexed as `Boolean` tokens)

Keywords are reserved and cannot be used as identifiers. The same keyword
may play different roles in different contexts — `TEXT` is a leaf command in
a body and a property name inside `LINK`/`BUTTON`; `WIDTH` is an `IMAGE`
property and a `STYLE` property. The parser and semantic analysis decide
the role from context; the lexer only classifies the word.

### 3.3 Strings

A string is delimited by double quotes and cannot span lines:

```kelik
H1 "We Build Modern Websites"
```

Three escape sequences are supported:

| Escape | Meaning        |
| ------ | -------------- |
| `\"`   | Double quote   |
| `\\`   | Backslash      |
| `\n`   | Line feed (U+000A) |

Any other escape sequence (e.g. `\t`) is a warning (KL1003) and the escaped
character is treated literally. A string that reaches the end of its line
without a closing quote is an error (KL1001); the lexer still emits a
`String` token with the content gathered so far so parsing can continue.

All sizes, colours, URLs, and other values are strings in v1.0 — there are
no numeric literals. Write `SIZE "16px"`, not `SIZE 16px` (the latter is
KL1002).

### 3.4 Comments

`//` starts a line comment that runs to the end of the line. Comments may
occupy a whole line or follow code on the same line, and are stripped by the
lexer (the line's `Newline` token is still emitted):

```kelik
// Services section
H2 "Our Services"   // shown under the hero
```

`//` inside a string is literal text, not a comment. There are no block
comments in v1.0.

### 3.5 Whitespace and line ends

- Spaces and tabs separate tokens and are otherwise insignificant.
  Indentation is a readability convention only; it has no meaning.
- A tab counts as one column for span purposes.
- `\n`, `\r\n`, and a lone `\r` are all accepted as line ends.
- A leading UTF-8 byte-order mark (BOM) is skipped.
- Any other character outside a string — `@`, `#`, `;`, `=`, a lone `/`, a
  digit-led run such as `16px`, control characters — is an error (KL1002)
  and is skipped so scanning can continue.

---

## 4. Grammar

The grammar below is EBNF. Quoted text is a keyword; lowercase names are
token kinds (`string`, `boolean`, `identifier`, `newline`, `eof`) or
non-terminals. `{ x }` means zero or more, `[ x ]` means optional, `|` is
alternation. Because the language is line-oriented, every statement is
terminated by `newline`; blank lines and comment-only lines reduce to bare
`newline` tokens and may appear anywhere a `newline` is listed in a
repetition.

```ebnf
program        = { newline }, page, { newline }, eof ;

page           = "PAGE", [ string ], newline,
                 { page-item },
                 "END", "PAGE", newline ;
page-item      = head-block | style-block | body-block | script-block
               | newline ;

head-block     = "HEAD", newline, { prop-line | newline },
                 "END", "HEAD", newline ;

style-block    = "STYLE", newline, { style-item },
                 "END", "STYLE", newline ;
style-item     = prop-line | style-rule | newline ;
style-rule     = element-name, newline, { prop-line | newline },
                 end-line ;

body-block     = "BODY", newline, { body-item },
                 "END", "BODY", newline ;
body-item      = leaf | container | prop-block | form-block
               | plugin-block | newline ;

leaf           = leaf-tag, string, newline ;
leaf-tag       = "H1" | "H2" | "H3" | "P" | "TEXT" | "ITEM" | "CODE"
               | "CELL" ;

container      = container-tag, newline,
                 { instance-prop | body-item }, end-line ;
container-tag  = "HEADER" | "NAV" | "MAIN" | "SECTION" | "FOOTER"
               | "DIV" | "LIST" | "TABLE" | "SIDEBAR" | "ROW"
               | "COLUMNS" | "CAROUSEL" ;
instance-prop  = style-prop-name, prop-value, newline ;
style-prop-name = keyword | identifier ;

prop-block     = image-block | link-block | button-block
               | input-block | video-block | slide-block ;
image-block    = "IMAGE", newline, { prop-line | newline }, end-line ;
link-block     = "LINK",  newline, { prop-line | newline }, end-line ;
input-block    = "INPUT", newline, { prop-line | newline }, end-line ;
video-block    = "VIDEO", newline, { prop-line | newline }, end-line ;
slide-block    = "SLIDE", newline, { prop-line | newline }, end-line ;
button-block   = "BUTTON", string, newline                          (* inline form *)
               | "BUTTON", newline, { prop-line | newline }, end-line ;

form-block     = "FORM", [ string ], newline, { body-item }, end-line ;

plugin-block   = plugin-name, string, newline              (* inline form *)
               | plugin-name, newline,
                 { prop-line | body-item }, end-line ;    (* block form *)
plugin-name    = "plugin:", identifier ;   (* one token, case-insensitive *)

script-block   = "SCRIPT", newline, { script-line },
                 "END", "SCRIPT", newline ;
script-line    = { token }, newline ;

prop-line      = prop-name, prop-value, newline ;
prop-name      = keyword | identifier ;
prop-value     = string | boolean ;

end-line       = "END", [ block-name ], newline ;
block-name     = keyword ;
element-name   = keyword ;
token          = keyword | string | boolean | identifier ;
```

### 4.1 Context-sensitive constraints

The EBNF above is intentionally permissive in a few places; the following
constraints complete the syntax. Violations are parser (KL2xxx) or semantic
(KL3xxx) diagnostics as noted.

1. **Named closers.** `PAGE`, `HEAD`, `STYLE`, `BODY`, and `SCRIPT` must be
   closed by their named form (`END PAGE`, `END HEAD`, …). Other blocks
   accept bare `END` or `END` followed by the block's own name
   (`END SECTION`). A name that does not match the innermost open block is
   an error (KL2005). `END` with no open block is KL2003; end of input
   inside an open block is KL2002.
2. **One page per file.** A file contains exactly one `PAGE`. Content
   outside the page is an error (KL2001).
3. **Block cardinality.** A page contains at most one each of `HEAD`,
   `STYLE`, `BODY`, and `SCRIPT`, in any order. A duplicate is KL3005.
   All four are optional; a page with no `BODY` compiles to an empty page.
4. **Property names.** `prop-name` accepts any keyword or identifier so the
   parser stays simple; semantic analysis checks each name against the
   properties valid in that block (§6). An unknown property is a warning
   (KL3006), not a syntax error.
5. **Style selectors.** `element-name` in a style rule must be a known
   element name (§6.4); anything else is KL3001.
6. **SCRIPT content.** `script-line` accepts any tokens that lex cleanly.
   `SCRIPT` is reserved syntax in v1.0: its lines are stored in the AST and
   never executed or emitted (§6.5, §11). Arbitrary JavaScript punctuation
   inside `SCRIPT` will therefore produce lexer errors in v1.0; a raw-text
   script mode is future work.
7. **Version declaration.** A file may declare the spec version it targets
   with a `// kelik: X.Y` comment within its first five lines (the legacy
   `// kelik: X.Y` spelling, from before the language was renamed Kelik,
   is accepted as an alias). The declaration is a comment, so it does not
   appear in the token stream; the parser records it as the program's
   `declaredVersion` (§5). Minor versions are additive (§12), so a file
   declaring an older minor of the same major compiles without comment;
   KL3016 warns only when the declared major differs from the compiler's,
   or the declared minor is newer than the compiler implements. A 2.x
   file under a 3.x compiler still compiles (§12); its KL3016 warning
   names the 3.0 full-bleed/860px-column change and the remedies
   (nest a band in a `DIV`, or set `STYLE WIDTH`). A 1.x file
   additionally names the 2.0 default-target change and the
   `TARGET "canvas"` remedy.
9. **Tutorial-layout placement (v1.1).** The EBNF lets `SIDEBAR`, `ROW`,
   and `CELL` appear anywhere a container or leaf may appear; semantic
   analysis checks their placement and warns (KL3020) when it is wrong:
   `SIDEBAR` must be a direct child of `BODY` and may contain only `H3`
   group headings and `LINK` items; `ROW` belongs inside `TABLE`; `CELL`
   belongs inside `ROW`; a `TABLE`'s children should be `ROW`s (the first
   `ROW` is the header row). Misplaced commands still render with a
   documented fallback (§7.1.4, §7.2), so a KL3020 page is never blank.
8. **Plugin commands.** A `plugin:NAME` command (§13, plugins) parses
   generically — the parser needs no plugin knowledge to build the tree.
   In block form, a line starting with a known body command or another
   `plugin:` command is a child node; any other `KEY value` line is a
   property line. A consequence: plugin properties cannot be named after
   body commands (`TEXT`, `BUTTON`, …). A registered `leaf` plugin
   command written bare (no string) expects no `END`. Whether the
   command exists, and whether its properties are valid, is semantic
   analysis (KL3015/KL3002/KL3006/KL3010). `END plugin:NAME` and
   `END NAME` both close a plugin block.
10. **Layout placement and instance props (v3.0).** A container may
   begin with leading *instance style props* (`BACKGROUND`, `PADDING`,
   `RADIUS`, …) before its first child; they style that one container
   instance and override its element rule (§6.4). Instance props are
   recognised only in that leading position. `COLUMNS` is a row of
   2–4 `DIV`/`SECTION` column children; `CAROUSEL` contains `SLIDE`
   blocks; `SLIDE` belongs inside `CAROUSEL`; `STICKY` is valid only
   for `HEADER`. Violations warn KL3025 and render with a documented
   fallback (§7.1.4, §7.2), so a KL3025 page is never blank.

---

## 5. AST overview

The parser produces a typed abstract syntax tree (`src/ast.ts`). Every node
carries a `SourceSpan` so later phases can point back at the original
source.

| Node          | Produced by | Contents |
| ------------- | ----------- | -------- |
| `ProgramNode` | whole file  | The single `PageNode` (or `null` if parsing failed before it), plus `specVersion` (the spec version the compiler implements, `"3.0"`) and `declaredVersion` (the version from the file's `// kelik: X.Y` header, §4.1 item 7, or `null`). |
| `PageNode`    | `PAGE`      | Optional name; `head`, `style`, `body`, `script` slots (each nullable). |
| `HeadNode`    | `HEAD`      | `props: Prop[]`. |
| `StyleNode`   | `STYLE`     | Global `props` plus `rules: StyleRuleNode[]`. |
| `StyleRuleNode` | element block inside `STYLE` | `selector` (element name) and `props`. |
| `BodyNode_`   | `BODY`      | `children: BodyNode[]`. |
| `LeafNode`    | `H1`…`ITEM` | `tag` and `text`. |
| `ContainerNode` | `HEADER`…`CAROUSEL` | `tag`, leading instance style `props` (v3.0, possibly empty), and nested `children`. |
| `PropBlockNode` | `IMAGE`/`LINK`/`BUTTON`/`INPUT`/`VIDEO`/`SLIDE` | `kind` (`Image`, `Link`, `Button`, `Input`, `Video`, `Slide`), `props`, and `text` (non-null only for the inline `BUTTON "…"` form). |
| `FormNode`    | `FORM`      | Optional `title` and `children`. |
| `PluginNode`  | `plugin:NAME` | Namespaced `name` (e.g. `"plugin:TESTIMONIAL"`), `text` (non-null only for the inline form), `props`, and `children`. Parsed generically; validated and rendered through the plugin registry. |
| `ScriptNode`  | `SCRIPT`    | Raw `lines` (reserved; not executed in v1.0). |
| `Prop`        | property line | `name`, `value` (`string \| boolean`), `span`, and `valueSpan` (the value token's own span — for a string, the literal including quotes; used by Click-to-Edit, §7.1.9). Text-bearing nodes also carry `textSpan`: a `LeafNode`'s string literal, and a `PropBlockNode`'s inline `BUTTON "…"` literal. |

`BodyNode` is the union `LeafNode | ContainerNode | PropBlockNode |
FormNode | PluginNode`. Property lookup (`getProp`) returns the **first** occurrence of a
name; later duplicates are ignored and warned about (KL3007).

Both code-generation targets (§7) consume the same AST after semantic
analysis, so a program means the same thing on either target.

---

## 6. Semantic rules

Semantic analysis checks the AST for meaning-level errors that the grammar
cannot express. All rules below produce diagnostics from §8; analysis never
throws and reports every problem it finds in one pass.

### 6.1 Commands in context

- A word in command position that is not a known command for that context —
  an unknown identifier (`HEDER`), or a keyword that cannot appear there
  (`TITLE` inside `BODY`) — is an error (KL3001). The message names the
  offending word and, where a close match exists, suggests it.
- `ITEM` is intended for `LIST` but is permitted anywhere a leaf is allowed
  in v1.0; no diagnostic is issued.
- `TABLE` (v1.1) is a container of `ROW` containers; each `ROW` contains
  `CELL` leaves. The first `ROW` is the header row. A `TABLE` with no
  `ROW` children keeps the v1.0 behaviour (children stacked vertically),
  so v1.0 programs render unchanged.
- `SIDEBAR` (v1.1) is a container for chapter navigation: `H3` group
  headings and `LINK` items, placed as a direct child of `BODY`
  (typically before `MAIN`). Placement violations are KL3020 warnings
  (§4.1 item 9).
- `CODE` (v1.1) is a leaf whose string is source code; `\n` separates
  lines. Code is data, never executed (§11).
- `COLUMNS` (v3.0) is a layout container whose children are 2–4
  columns, each a `DIV` or `SECTION` with its own content. Columns
  are equal width in v3.0; `GAP` (style rule or instance prop) sets
  the gutter. Reading order, mirror order, focus order and edit
  spans all follow column order: column 1 fully, then column 2, and
  so on. Wrong child counts or non-container children warn KL3025;
  non-container children render as stacked content in their column
  position.
- `CAROUSEL` (v3.0) is a container of `SLIDE` prop blocks. A slide
  has `SOURCE` (required), `ALT` (required, may be `""`), and an
  optional `CAPTION`. In a caption, text before `" — "` is the slide
  title and the rest is supporting text. `HEIGHT` on the carousel
  (rule or instance prop) gives every slide image the same
  cover-cropped height; `VISIBLE "1"`–`"4"` sets how many slides
  show at once on wide screens (one on narrow screens). Non-`SLIDE`
  children, an empty carousel, and a stray `SLIDE` warn KL3025; a
  stray slide renders as an image with its caption.
- Containers may carry leading instance style props (§4.1 item 10):
  `SECTION` with `BACKGROUND`/`PADDING` lines before its first child
  styles that section only. Instance props override the element's
  `STYLE` rule for that instance; the same validation applies
  (KL3006/KL3007/KL3010/KL3019/KL3025–KL3027 as relevant).
- `MAIN` is transparent for band flow (v3.0): a `HEADER`, `SECTION`
  or `FOOTER` with a background inside `MAIN` still bleeds when it is
  in page flow. The same band nested in a `DIV`, a `COLUMNS` column,
  or the sidebar main column renders as an inset box instead (§6.4).

### 6.2 Properties

Each block accepts a fixed set of properties. A property outside that set is
a warning (KL3006) and is ignored. A repeated property is a warning
(KL3007); the first occurrence wins. A property given the wrong value kind
(a boolean where a string is required, or a string where a boolean is
required) is an error (KL3010). A missing required property is an error
(KL3002).

**HEAD** — all optional strings:

| Property      | Meaning                                              |
| ------------- | ---------------------------------------------------- |
| `TITLE`       | Page title. Defaults to the `PAGE` name, else `"Kelik Website"`. |
| `DESCRIPTION` | Meta description / page summary.                     |
| `LANGUAGE`    | Page language, as a name (`"English"`) or code (`"en"`). Defaults to English. |
| `AUTHOR`      | Page author.                                         |
| `BUDGET`      | Page-weight budget contract (v1.2): a size string such as `"20KB"` (§6.7). |
| `BADGE`       | Boolean (v1.2). `TRUE` renders the proof badge (§7.5). Defaults to `FALSE`. |
| `TARGET`      | Output target (v2.0): `"html"` or `"canvas"`, case-insensitive (§7.3). Any other value is an error (KL3024, with a fix); a boolean value is KL3010. Absent means no page-level pin. |
| `EDIT`        | Boolean (v2.1). `TRUE` enables Click-to-Edit mode (§7.1.9): every compile of the page emits an editable canvas page. A string value is KL3010. Defaults to `FALSE`; zero output cost when absent. |

**IMAGE**:

| Property | Required | Meaning |
| -------- | -------- | ------- |
| `SOURCE` | yes      | Image URL (§6.3). |
| `ALT`    | yes      | Alternative text. May be `""` for purely decorative images. |
| `WIDTH`  | no       | Display width, e.g. `"600px"`. A bare number (`"800"`) is accepted as px for legacy pages. |
| `HEIGHT` | no       | Display height. With a non-`auto` `HEIGHT`, the image fills the reserved box with cover cropping; absent or `"auto"` preserves aspect ratio. |
| `RADIUS` | no       | Corner radius (v3.0), e.g. `"12px"` (px/em/rem/%). Invalid values are KL3026. |
| `POSITION` | no     | Cover-crop anchor (v3.0): `"top"`, `"center"` (default) or `"bottom"`. Anything else is KL3010. |

`ALT` is required because alternative text is how screen readers and search
engines understand an image; an author who wants a decorative image writes
`ALT ""` explicitly.

An image's aspect ratio is preserved within its column by default:
the drawn width is the smaller of `WIDTH` (or natural width) and the
column width, and height scales with it. A non-`auto` `HEIGHT`
switches to cover semantics — the image fills the `WIDTH`×`HEIGHT`
box (full column width when `WIDTH` is absent) and is cropped,
anchored by `POSITION`. Invalid `WIDTH`/`HEIGHT`/`RADIUS` values
are KL3026 errors with fixes. The caption pattern is an `IMAGE`
followed by a `TEXT` leaf; no separate caption command exists.

**LINK**:

| Property | Required | Meaning |
| -------- | -------- | ------- |
| `URL`    | yes      | Destination (§6.3). |
| `TEXT`   | no       | Link text. Defaults to the URL. |
| `ACTIVE` | no       | Boolean (v1.1). Marks the current page's link — highlighted in a `SIDEBAR`, bold elsewhere. Defaults to `FALSE`. |
| `BACKGROUND` | no   | Pill-link fill (v3.0). With `BACKGROUND`, the link renders as a call-to-action pill instead of underlined text. |
| `COLOR`  | no       | Link text colour; on a pill link, the pill label colour. |
| `RADIUS` | no       | Pill corner radius (v3.0); default is fully rounded. Invalid values are KL3026. |
| `BORDER` | no       | Pill border, e.g. `"1px solid rgba(255,255,255,0.2)"`. |
| `WIDTH`  | no       | `"full"` stretches the pill to its column; a size caps its width. |

**BUTTON** (block form):

| Property | Required | Meaning |
| -------- | -------- | ------- |
| `TEXT`   | no       | Button label. Defaults to `"Button"`. |
| `ACTION` | no       | Behaviour when clicked (§6.4). |
| `VARIANT` | no      | Visual variant: `"primary"` (default; `BUTTON` style colours), `"dark"` (dark `#282A35` background, white text, v1.1), `"outline"` (transparent fill, coloured border and label, v3.0) or `"pill"` (fully rounded, v3.0). Case-insensitive; anything else is KL3010. |
| `BACKGROUND` | no   | Button fill (v3.0); on `VARIANT "outline"` it sets the border and label colour. |
| `COLOR`  | no       | Button label colour (v3.0). |
| `WIDTH`  | no       | `"full"` stretches the button to its column; a size caps its width (v3.0). |

The inline form `BUTTON "Learn More"` is shorthand for a block with
`TEXT "Learn More"` and no action.
A `LINK` with `BACKGROUND` is the pill call-to-action form: use it
for `tel:`/`https:` actions a `BUTTON` cannot navigate to. Buttons
and pill links honour `WIDTH "full"` inside columns, which is how
side-by-side hero calls to action are built.

**INPUT**:

| Property      | Required | Meaning |
| ------------- | -------- | ------- |
| `NAME`        | yes      | Field name; also used as the visible label. |
| `TYPE`        | no       | One of `TEXT`, `EMAIL`, `PASSWORD`, `NUMBER`, `TEL`, `DATE` (case-insensitive). Defaults to `TEXT`. Anything else is KL3008. |
| `PLACEHOLDER` | no       | Hint text shown while the field is empty. |
| `REQUIRED`    | no       | Boolean. Defaults to `FALSE`. |

**VIDEO**:

| Property | Required | Meaning |
| -------- | -------- | ------- |
| `SOURCE` | yes      | Video URL (§6.3). |
| `WIDTH`  | no       | Display width. |
| `HEIGHT` | no       | Display height. |

**FORM** has no properties; its optional string is the form title. A form
may contain any body items, but only `INPUT` and `BUTTON` have form
behaviour.

**SLIDE** (v3.0, inside `CAROUSEL`):

| Property | Required | Meaning |
| -------- | -------- | ------- |
| `SOURCE` | yes      | Slide image URL (§6.3). |
| `ALT`    | yes      | Alternative text (may be `""`); missing `ALT` warns KL3014. |
| `CAPTION` | no      | Caption text. Text before `" — "` renders as the slide title. |

**STYLE** properties are listed in §6.4.

### 6.7 Budget contract (v1.2)

`HEAD BUDGET` is a page-weight contract: a size string such as `"20KB"`,
`"1500B"` or `"1.5MB"`. Units are **decimal** — `1KB = 1000 bytes`,
`1MB = 1000KB` — matching how page weight is usually quoted; the binary
units `KiB` (1024) and `MiB` are also accepted, and a bare number means
bytes. Amounts may be decimal (`"2.5KB"`); zero, negative and otherwise
malformed values are an error (KL3021, with a fix).

The budget is enforced **per target**: compilation fails with KL3022
when the emitted output for the chosen target exceeds the budget. The
diagnostic reports the actual byte size, the budget, the overage, and
the largest byte contributors (runtime, scene, mirror, CSS, body,
proof, shell — measured from the code-generation parts). Output within
10% of the limit (at least 90% used, but not over) warns KL3023 and
still compiles; `kelik check` therefore warns near the limit and fails
over it, measuring against the resolved target (§7.3: `--target`, then `HEAD TARGET`, then `html`).

**Total page weight (v3.20).** The budget caps what a visitor
actually downloads, not just the document: total page weight =
document bytes + measured local subresource file sizes (images,
video/audio, stylesheets, font preloads and `@font-face` files,
scripts, CSS `url()`s, canvas scene sources) + asset-manifest
typical-variant bytes. KL3022 reports the total, the budget, the
overage and the largest contributors (document parts and local
files alike); KL3023 likewise names contributors. **Behaviour
change:** when a `BUDGET` is in force, a referenced local file
whose size the build cannot measure (missing file) fails KL3022
naming it — it is never silently counted as zero. External
(http/https) file sizes are unknowable at build time, so external
subresources count toward the request budget, not the byte
budget; `srcset` variants are not summed (a browser downloads
one variant; the manifest typical-variant bytes already count);
lazy/below-fold media still counts (conservative); runtime-built
URLs are not seen. The proof record carries the weight claim
(total/document/local/manifest bytes, contributor summary) and
`kelik verify` recomputes the page-weight claim from the emitted
document. Measurement model: `src/budget.ts`.

A project may set a default budget with `"budget": "20KB"` in
`kelik.json` (§10.2); a page `BUDGET` overrides it. The proof record
(§7.5) carries the effective budget and whether it was met, and
`kelik bench` reports compliance per file. The budget counts the whole
emitted document, proof record and badge included — the contract is
about the bytes a visitor downloads, with no exceptions. In
Click-to-Edit mode (§7.1.9) the budget is measured against the edit
output: the edit runtime, toolbar, embedded source and span map all
count, reported as the `edit-runtime` contributor, so an over-budget
edit compile fails KL3022 naming it.

**Request budgets (v3.10).** `HEAD REQUESTS "3"` caps the page's
external requests — the distinct absolute http(s) image/video URLs a
browser fetches on load (the proof's `requests` count; anchors,
relative resources and form posts do not count). Exceeding it is a
compile error (KL3085, no output, stats still measured, offending
URLs named since 3.20), exactly like KL3022. A malformed count is KL3087. A project default is
`"requestBudget": 3` in `kelik.json` (§10.2); a page `REQUESTS`
overrides it.

**Explicit relaxation (v3.10).** The only opt-out from a budget is
explicit and recorded: `BUDGET "100KB" RELAXED "reason"` (likewise
`REQUESTS "2" RELAXED "reason"`), or the standalone
`BUDGET RELAXED "reason"`, which relaxes the project default for
that page. `RELAXED` without a non-empty reason is an error (KL3088).
A relaxed over-budget compile succeeds with warning KL3086; the proof
record carries the truthful `[limit, false]` tuple plus the reason
(`budgetRelaxed` / `requestBudgetRelaxed`), and `kelik verify`
accepts the exceeded budget only when the reason is present (§7.6).
Pages without budgets are unaffected.

### 6.3 URL policy

URLs appear in `LINK URL`, `IMAGE SOURCE`, `VIDEO SOURCE`, `SLIDE SOURCE`, and `BACKGROUNDIMAGE`. A URL is
valid if, after stripping leading/trailing whitespace and ASCII control
characters (which browsers ignore, and which must not be usable to smuggle
a scheme past the check), it is one of:

- a relative reference: `/path`, `./path`, `../path`, `path`, `#fragment`,
  `?query`;
- an absolute URL with scheme `http:`, `https:`, `mailto:`, or `tel:`
  (scheme comparison is case-insensitive).

Everything else — `javascript:`, `data:`, `vbscript:`, `file:`, any other
scheme, or an empty URL — is an error (KL3003). `data:` URLs are rejected
in v1.0 even for images: they bloat the single-file output and are a common
script-injection vector. See §11.

### 6.4 STYLE properties and selectors

`STYLE` accepts these properties, globally (applied to the page) and inside
per-element rules. All values are strings.

| Property     | Applies to        |
| ------------ | ----------------- |
| `BACKGROUND` | Background colour |
| `COLOR`      | Text colour       |
| `FONT`       | Font family       |
| `SIZE`       | Font size         |
| `RADIUS`     | Corner radius     |
| `PADDING`    | Inner spacing     |
| `MARGIN`     | Outer spacing     |
| `WIDTH`      | Width. Page-level (global) `WIDTH` is the content-column width (v3.0): a px value from 480 to 1600, default 860; outside that range is KL3026. |
| `HEIGHT`     | Height            |
| `ALIGN`      | Text alignment    |
| `WEIGHT`     | Font weight       |
| `BORDER`     | Border            |
| `DISPLAY`    | Display mode      |
| `GAP`        | Spacing between children |
| `LINEHEIGHT` | Line height       |
| `MARGINTOP` / `MARGINBOTTOM` | Vertical margins (v3.0; may be negative, e.g. an overlapping hero card). Invalid values are KL3026. |
| `LETTERSPACING` | Letter spacing (v3.0). Invalid values are KL3026. |
| `TRANSFORM` | Text transform (v3.0): `"uppercase"`, `"lowercase"`, `"capitalize"` or `"none"`. |
| `SHADOW` | Shadow preset (v3.0): `"none"`, `"card"` or `"soft"`. Anything else is KL3010. |
| `STICKY` | `"true"` pins a `HEADER` band while scrolling (v3.0); on any other element it warns KL3025. |
| `BACKGROUNDIMAGE` | Hero background image URL (v3.0), drawn cover behind the element's children. |
| `OVERLAY` | Overlay over `BACKGROUNDIMAGE` (v3.0): a CSS colour (alpha allowed) or the presets `"dark"` / `"light"`. |
| `BGALT` | Accessible description of `BACKGROUNDIMAGE` (v3.0). A background image without `BGALT` warns KL3027. |
| `VISIBLE` | Carousel slides shown at once on wide screens (v3.0): `"1"`–`"4"`. |
| `PADDINGTOP` / `PADDINGRIGHT` / `PADDINGBOTTOM` / `PADDINGLEFT` | Per-side padding (Builder batch 2), CSS `padding-top` etc. Each overrides that side of `PADDING`; units `px`/`%`/`em`/`rem`/`vw`. Invalid values are KL3026. `MARGINTOP`/`MARGINRIGHT`/`MARGINBOTTOM`/`MARGINLEFT` are the margin equivalents. |
| `DIRECTION` | Flex direction (Builder batch 2): `"row"`, `"column"`, `"row-reverse"` or `"column-reverse"` (CSS `flex-direction`). Pair with `DISPLAY "flex"` or `WRAP`. Other values are KL3010. |
| `ALIGNITEMS` | Cross-axis alignment of flex/grid children (Builder batch 2): `"start"`, `"center"`, `"end"`, `"stretch"` or `"baseline"` (CSS `align-items`). |
| `JUSTIFY` | Main-axis alignment of flex/grid children (CSS `justify-content`): `"start"`, `"center"`, `"end"`, `"space-between"`, `"space-around"` or `"space-evenly"`. On `COLUMNS` with `RATIOS "auto,auto"`, `"space-between"` pushes the first/last columns to the edges. |
| `WRAP` | Flex wrapping: `"true"` lays children out as flex wrapping to the next line, `"wrap-reverse"` wraps in reverse, `"false"` keeps one line (CSS `flex-wrap`). |
| `BGSIZE` / `BGPOSITION` | Background-image fit (`"cover"` / `"contain"` / `"auto"`) and position (e.g. `"50% 30%"`, `"top"`, `"center"`, `"bottom"`) for `BACKGROUNDIMAGE`. In a `STYLES` class variant (tablet/mobile/hover) `BACKGROUNDIMAGE` + `OVERLAY` compile to a `background-image` layer stack, so a different hero image or wash can apply per device. |
| `HIDE` / `DISPLAY "none"` | Per-device visibility: `HIDE "small"` (≤760px) / `"mid"` (≤1024px), or `DISPLAY "none"` inside a class tablet/mobile variant, hides the element on that device only. Content stays in the source and mirror. |

Block-form leaf elements (`H1`/`H2`/`H3`/`P`/`TEXT`/`ITEM`/`CODE`)
accept any style prop line next to `TEXT` (e.g. `COLOR`, `PADDING`,
`CLASS`), so Builder can style a nested heading, paragraph or list
item individually — desktop values as instance props, tablet/mobile/
hover values through a generated `STYLES` class named in its `CLASS`
prop, exactly like containers.

A style rule's selector is an element name: `H1 H2 H3 P TEXT ITEM CODE
CELL HEADER NAV MAIN SECTION FOOTER DIV LIST TABLE SIDEBAR ROW COLUMNS
CAROUSEL IMAGE LINK BUTTON INPUT VIDEO FORM BODY`. Any other selector is KL3001. Global properties apply to the page
(the `body` element on the HTML target; the page background and default
text style on the canvas target). Element rules override global properties
for that element. If the same element has two rules, both apply in source
order, later properties winning. A container's leading instance props
(§4.1 item 10) override its element rule for that one instance, which
is how distinct hero, card and call-to-action sections are styled
without classes.

**Content column and full-bleed bands (v3.0).** Page-level `WIDTH`
sets the content column: `WIDTH "1100px"` centres content in an
1100px column on both targets (canvas column, HTML `.wrap`, and the
sidebar layout's main column; the sidebar itself stays anchored to
the left edge). The default is 860px. A `HEADER`, `SECTION` or
`FOOTER` in page flow (a `BODY` child, or inside a transparent
`MAIN`) whose effective style has `BACKGROUND` or
`BACKGROUNDIMAGE` is a *full-bleed band*: its background spans the
full viewport width while its children stay in the content column.
The same element nested inside a `DIV`, a `COLUMNS` column or the
sidebar main column renders as an inset box — nesting in a `DIV` is
the documented way to recover the pre-3.0 inset look. `BACKGROUND`
may be a colour or a `linear-gradient(...)` with colour stops;
`PADDING` accepts one to four lengths; `BORDER` is
`"<width> solid <colour>"`; `SHADOW` takes the presets above.
Heading `SIZE`/`WEIGHT`/`LETTERSPACING`/`TRANSFORM`/`LINEHEIGHT`/
`MARGINTOP`/`MARGINBOTTOM` and `P`/`TEXT` `SIZE` are honoured on
both targets; headings wider than 40px scale down below 760px
viewport width so large display type survives phones.

Style values are validated (KL3019): a value must not contain `<`, `>`,
`{`, `}`, or `;`. These characters would let a value break out of its CSS
declaration (or, on the canvas target, indicate a value the drawing engine
cannot interpret). Legitimate values — colours, lengths, font names,
`rgb(…)` — never need them. Layout sizes are
additionally validated: malformed `WIDTH`/`HEIGHT`/`RADIUS`/
`LETTERSPACING`/`MARGINTOP`/`MARGINBOTTOM` values and out-of-range
page `WIDTH` are KL3026 errors with fixes; invalid `SHADOW`,
`TRANSFORM`, `STICKY`, `OVERLAY` and `VISIBLE` values are KL3010;
a `BACKGROUNDIMAGE` without `BGALT` warns KL3027. Since v3.10
this validation is strict and complete: every colour-typed value
(including gradient stops and border/shadow colours) must be a
valid `#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`, `rgb()`/`rgba()`/
`hsl()`/`hsla()` with valid components, or a CSS named colour —
anything else is **KL3093** with a repair fix, and never reaches
the CSS; every length-typed value must use a supported unit
(`px`, `%`, `em`, `rem`, `vw`, `vh`, `ch`; unitless `0`;
`fr` in ratios) — `"17pixels"` is KL3026 with a `17px` fix.
Token-resolved values are validated at their use sites.

### 6.5 Actions

`ACTION` is valid only on `BUTTON`. Two actions exist in v1.0:

| Action         | Behaviour |
| -------------- | --------- |
| `OPEN_CONTACT` | Scroll to the page's first `FORM` and focus its first input. Without a `FORM` on the page it falls back to an email link (warning KL3004). |
| `SUBMIT_FORM`  | Submit the enclosing form: validate required fields, then show a thank-you message and reset the form. Valid only on a `BUTTON` inside a `FORM`; elsewhere it is KL3004. |

Any other action value is KL3004. Action names are case-insensitive and
normalized to uppercase.

### 6.6 SCRIPT

`SCRIPT` is reserved. In v1.0 its lines are stored in the AST and have no
effect: they are not executed, not emitted, and not checked beyond lexing.
This is deliberate — Kelik v1.0 has no author-scripting surface, which
keeps the security model (§11) small. A future version may give `SCRIPT`
meaning; programs must not rely on it doing anything today.

---

## 7. Code generation targets

The compiler has two output targets. Both consume the same AST after
semantic analysis, both emit **one self-contained HTML file**, and both obey
the lightweight-output rules of §7.4. They differ in how the page is
rendered:

- **`html` (default since 2.0).** The file is conventional semantic
  HTML with inline CSS and, only when needed, a small JavaScript
  runtime (§7.2).
- **`canvas` (opt-in).** The file is a minimal shell plus generated
  JavaScript that draws the entire page — layout, text, colours, and
  interaction — on a `<canvas>` element, accompanied by a
  visually-hidden semantic mirror of the page content for search engines
  and assistive technology, and a Reader view that renders that mirror
  visibly (§7.1).

Which target a compile uses is resolved by §7.3.

### 7.1 Canvas target (opt-in)

#### 7.1.1 Architecture decision record

**Decision (v1.0; default superseded in 2.0, see below).** The canvas
code-generation target renders the page on a `<canvas>` element. The emitted document contains no HTML/CSS content
elements for layout or styling: every heading, paragraph, image, link,
button, and form field is drawn by generated JavaScript. The document is a
**hybrid**: alongside the canvas it carries a visually-hidden semantic
mirror of the same content (§7.1.2), so the page remains indexable by
search engines and readable by assistive technology.

**Rationale.** The language author's direction is that compiled output
contain no HTML/CSS content elements — the page is a drawn surface, not a
document tree. Drawing gives the compiler complete, identical control over
layout and appearance in every browser, independent of HTML/CSS rendering
differences.

**Trade-offs (accepted, with mitigations).**

| Trade-off | Mitigation |
| --------- | ---------- |
| Canvas-drawn text is not indexable by search engines by itself. | The semantic mirror layer (§7.1.2) carries the identical text in real HTML, plus title/meta/JSON-LD. Google indexes the mirror; see §7.1.3 for an honest account of what that does and does not achieve. |
| Screen readers cannot read canvas-drawn text. | The mirror is a genuine text alternative: the canvas is labelled and described by it (§7.1.5), and the mirror is reachable by assistive technology. |
| Drawn text cannot be selected, copied, or found with find-in-page. | Mitigated in 2.0: the built-in Reader view (§7.1.5) renders the mirror visibly with basic styling — selectable, findable, screen-reader parity — and back. Drawn pixels themselves remain unselectable; authors who need native text behaviour by default should use the `html` target. |
| Generated JavaScript is larger than the HTML target's output: layout, text wrapping, hit-testing, and input handling are a fixed engine cost. | The engine is emitted once and driven by a compact data description of the page (§7.1.4), and everything is minified (§7.4). The compiler reports the measured byte cost of each target, including the mirror, at build time. |
| Mobile virtual keyboards and IME input have no native field to attach to. | The engine uses keyboard events on the focusable canvas (§7.1.6); desktop keyboards work fully. Mobile text entry on the canvas is a known limitation, documented in §7.1.6. Reader view exposes real form controls. |
| Form fields lack native browser behaviours (autofill, native validation UI). | The engine implements required-field validation and field types itself (§7.1.6). Authors needing native form behaviour should use the `html` target. |

**Superseding decision (2.0).** Canvas remains a fully supported
target, but it is no longer the default. The default is the target
with native semantics, the smallest output, and zero hidden-text
risk — `html`. Canvas is chosen explicitly (`HEAD TARGET "canvas"`,
`--target canvas`, or a project `"target"`) when identical,
compiler-controlled rendering is the goal. Rationale: external review
established that defaulting every page to a drawn surface imposed
canvas's costs (runtime bytes, non-native text and forms) on authors
who never asked for them, while its SEO story required more honesty
than "the mirror handles it" (§7.1.3). The 1.0 rationale above still
holds for authors who opt in.

#### 7.1.2 The hybrid document: visual layer + semantic mirror

A canvas-target document has two layers describing **the same page**:

1. **Visual layer.** One `<canvas>` element, the generated script that
   draws on it, and a small Reader-view toggle button (§7.1.5). The
   canvas is everything a sighted visitor sees and interacts with in
   canvas mode.
2. **Semantic mirror layer.** A visually-hidden `<div>` containing the
   page's content as ordinary semantic HTML with native landmarks:
   `HEADER`/`NAV`/`MAIN`/`FOOTER`/`SECTION`/`SIDEBAR` become
   `<header>`/`<nav>`/`<main>`/`<footer>`/`<section>`/`<aside>`, and
   when the page has no top-level `MAIN` the remaining content is
   wrapped in one, so the mirror always exposes header/main/footer
   landmarks. Headings are `<h1>`–`<h3>` (hierarchy preserved),
   paragraphs `<p>`, list items `<li>`, links `<a href>` (the `ACTIVE`
   link carries `aria-current="page"`), images `<img alt>`, buttons
   real `<button>`s, and form fields real `<label for>` + `<input>`
   controls inside a `<form>` — the same mapping as the HTML target
   (§7.2), minus styling. The mirror is hidden with
   the standard visually-hidden clip technique (`position:absolute;
   width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0);
   clip-path:inset(50%); white-space:nowrap`), **never** `display:none` or
   `visibility:hidden`, which would remove it from the accessibility tree
   and from search indexing.

The document head additionally carries the `<title>`, meta description and
author from `HEAD`, and a JSON-LD `WebPage` block whose `name`,
`description`, and `author` come from `HEAD` (falling back to the `PAGE`
name for `name`).

**Anti-cloaking rule (normative).** The mirror MUST contain exactly the
content visible on the canvas: the same strings, in the same order, with
the same link destinations and image alternative text. The mirror must not
contain any text that is not visible on the canvas — no extra keywords, no
bot-only content, no hidden links. The mirror is a text alternative in the
standard accessibility sense (the same pattern as `alt` text and
visually-hidden screen-reader text), and the compiler generates both layers
from the same AST walk so they cannot drift apart. A mirror that diverged
from the visible page would be cloaking and is prohibited by this
specification.

Layout constructs keep the same rule (v3.0): `COLUMNS` mirror in
column order, `CAROUSEL` mirrors as a list of slide figures (image
`alt` plus caption, in slide order), a hero `BACKGROUNDIMAGE`
mirrors as an image carrying its `BGALT` text, and sticky/full-bleed
presentation adds no text. Carousel arrows and dots are controls,
not content: their accessible names live on the canvas focus model
and the HTML buttons' `aria-label`s, while the proof's text tokens
count slide alts and captions only.

#### 7.1.3 What the mirror does for SEO — honestly

Google indexes text it can read in the document: the mirror's headings,
paragraphs, link texts and destinations, and image `alt` attributes, along
with the `<title>`, meta description, and JSON-LD structured data. The
canvas-drawn visuals themselves contribute nothing to indexing — pixels are
not text.

The mirror therefore makes the page **indexable**: its content can be
discovered and read by a crawler. That is the claim, and it is the
whole claim. This specification does **not** claim that a canvas page
ranks equivalently to the same page on the HTML target, and the
compiler's proof record (§7.5) does not either: the proof makes
mirror equivalence *machine-verifiable by third parties* (anyone can
run `kelik verify` and recompute that mirror text equals visible
text), which is a statement about the document, explicitly **not a
Google guarantee** about indexing or ranking. Ranking depends on
content quality, relevance, backlinks, site authority, and the other
usual factors. What the mirror removes is the structural barrier that
would otherwise make a canvas page invisible to search; whether
search engines extract mirror content as completely as HTML content
is an empirical question, measured by the protocol in
`examples/seo-test/` (identical-content pages per target, Search
Console URL Inspection comparison, 7/28-day repeats). Until that
measurement says otherwise, the `html` target — a full DOM with zero
hidden-text risk — is the recommendation for SEO-critical pages
(§7.3). The mirror adds bytes to the output; the compiler reports the
measured cost (mirror bytes and total bytes) at build time so authors
can see the trade.

#### 7.1.4 Rendering semantics

Code generation emits a compact **scene description** (a data tree derived
from the AST: element kinds, text, resolved style properties, geometry
hints) plus a fixed rendering engine. The engine lays the scene out and
draws it; per-page code is data, not bespoke drawing code, which keeps
output small and behaviour uniform.

**Layout model.**

- Content flows **vertically**: block elements stack top to bottom in
  document order; containers nest, adding their padding around their
  children.
- The content column is the page-level `STYLE WIDTH` (default 860px,
  480–1600px) centred in the viewport, matching the HTML target's
  `.wrap` measure; narrower viewports use the full width minus a
  24px gutter on each side.
- Text is wrapped by measuring candidate lines with `measureText` and
  breaking on word boundaries. A single word longer than the line is
  broken mid-word as a last resort. Explicit `\n` in a string forces a
  line break.
- **Type scale.** The base font size is the global `SIZE` (default `16px`).
  `H1` is 2× base, bold; `H2` is 1.5× base, bold; `H3` is 1.17× base,
  bold; `P`, `TEXT`, and `ITEM` are 1× base. Element style rules (`SIZE`,
  `WEIGHT`, `FONT`, `COLOR`, …) override these defaults.
- Line height is `LINEHEIGHT` if given, else 1.6× the font size.
- `LIST` items are drawn with a bullet marker and a hanging indent.
  `NAV` children are laid out in a horizontal row with gaps (matching the
  HTML target's nav presentation); all other containers stack vertically.
- `IMAGE` reserves a box and draws the image into it once loaded.
  Without a non-`auto` `HEIGHT`, aspect ratio is preserved: width is
  the smaller of `WIDTH` (or natural width) and the column width, and
  height scales with it. With `HEIGHT`, the box is `WIDTH` (or the
  full column width) by `HEIGHT` and the image is cover-cropped,
  anchored by `POSITION` (`top`/`center`/`bottom`). `RADIUS` clips
  the drawn image to rounded corners. Until the image loads, the box
  is drawn as a placeholder with its alt text; layout does not shift
  when the image arrives.
- `VIDEO` is drawn as a placeholder box with a play affordance and its
  alternative text (or source filename). Activating it opens the video URL
  in a new tab. In-page video playback would require a `<video>` element
  and is out of scope for the v1.0 canvas target.
- `FORM` draws its title (as an `H2`) if present, then its children.
  `INPUT` draws its label above a bordered field box showing the
  placeholder (muted) or the current value, with a text caret when
  focused. `PASSWORD` fields mask their value with `•` characters.
- `DISPLAY "none"` removes an element from layout entirely. Other
  `DISPLAY` values are treated as block in v1.1 (see §7.1.7).
- **Sidebar layout (v1.1).** When a top-level `SIDEBAR` is present and the
  viewport is at least 760px wide, the page becomes two columns: content
  before the sidebar (typically the `HEADER` band) spans the full width;
  the sidebar occupies a left column (`SIDEBAR` style `WIDTH`, default
  250px, clamped 160–420px) whose background (`SIDEBAR` style
  `BACKGROUND`, default `#E7E9EB`) extends the full content height; the
  remaining content flows in a column right of the sidebar (max the
  page `STYLE WIDTH`, default 860px).
  `H3` children are group headings; `LINK` children are full-width rows —
  the `ACTIVE` link is filled with the button background colour and white
  text. Below 760px the sidebar collapses to a wrapping horizontal link
  row on a rounded background band above the main content. Only the first
  top-level `SIDEBAR` takes the column; later ones render as link rows.
- **Full-bleed bands (v3.0).** A `HEADER`, `SECTION` or `FOOTER` in
  page flow (a `BODY` child, or inside a transparent `MAIN`) whose
  effective style has `BACKGROUND` or `BACKGROUNDIMAGE` paints its
  background across the full viewport width (`x = 0`, `w = viewport`)
  while its children lay out in the content column. In the sidebar
  layout, pre-sidebar flow content bleeds the same way. The same
  element nested in a `DIV`, a `COLUMNS` column or the sidebar main
  column is an inset box instead — nesting in a `DIV` recovers the
  pre-3.0 inset look. A banded `HEADER` keeps the v1.1 header-row
  behaviour: children draw in the `HEADER` style `COLOR` (default
  white), headings render at `H3` size (logo scale), a leading
  `IMAGE` sits as a logo, a `NAV` following the heading sits
  right-aligned on the heading's row when measured widths fit
  (reserving room for trailing pill links), and pill `LINK`s pin to
  the row's right edge; otherwise content stacks. With
  `STICKY "true"` the header band and its hit regions stay pinned to
  the top of the viewport while the page scrolls beneath. Without a
  background, `HEADER` behaves as a plain container.
- **Component boxes (v3.0).** `SECTION`/`DIV` (and other containers)
  honour instance props and element rules for `BACKGROUND` (colour
  or `linear-gradient(...)`), `COLOR`, `PADDING` (1–4 lengths),
  `MARGIN`/`MARGINTOP`/`MARGINBOTTOM`, `RADIUS`, `BORDER`, `SHADOW`
  presets, `WIDTH`, `HEIGHT`, `ALIGN`, `SIZE`, `LETTERSPACING` and
  `TRANSFORM` (inherited by descendant text). A styled box paints
  its background/border/shadow behind its children; an unstyled
  `SECTION`/`FOOTER` keeps the v1.0 divider. Text contexts (colour,
  alignment, size, spacing, transform) are saved and restored around
  each box, so a dark card inside a light band cannot leak its
  colours into following content.
- **Columns (v3.0).** `COLUMNS` lays its 2–4 `DIV`/`SECTION`
  children side by side in equal widths with a `GAP` gutter (default
  24px) at viewport widths of 760px and above; each column lays out
  independently and the row height is the tallest column. Below
  760px the columns stack in order. Focus order, mirror order and
  edit spans follow column order. Equal widths are the v3.0
  contract; unequal column ratios are not expressible.
- **Carousel (v3.0).** `CAROUSEL` draws `VISIBLE` slides at once on
  wide screens (one below 760px): each slide is a card (the
  carousel's instance/rule box styling) with a cover-cropped image
  of uniform `HEIGHT` and its caption beneath (title bold, rest
  muted). Previous/next arrows and per-slide dots are hit regions;
  activating them changes the first visible slide, arrow keys do
  the same when a carousel control is focused, and the carousel
  auto-advances every five seconds, pausing while hovered or while
  one of its controls holds keyboard focus.
- **Hero backgrounds (v3.0).** `BACKGROUNDIMAGE` fills the band or
  box with a cover-cropped image, `OVERLAY` paints a translucent
  colour (or the `dark`/`light` presets) over it, and children draw
  on top. The image's `BGALT` text is its mirror alternative.
- **Pill links and button variants (v3.0).** A `LINK` with
  `BACKGROUND` draws as a rounded pill (label centred, optional
  `BORDER`/`RADIUS`, `WIDTH "full"` stretches to the column).
  `BUTTON` variants `outline` (transparent fill, coloured border
  and label) and `pill` (fully rounded) join `primary`/`dark`;
  `BACKGROUND`/`COLOR`/`WIDTH` props style individual buttons.
- **Responsive headings (v3.0).** A heading whose `SIZE` exceeds
  40px scales to 55% (minimum 20px) below 760px viewport width, so
  display type sized for desktop remains readable on phones; the
  HTML target emits the matching media query.
- **Code boxes (v1.1).** `CODE` draws monospace text (the `CODE` style
  `FONT`/`SIZE`/`BACKGROUND`/`COLOR` when given) in a box with a light
  border and a 5px left accent bar in the link colour. Lines never wrap;
  over-long lines are clipped at the box edge.
- **Tables (v1.1).** A `TABLE` with `ROW` children draws a real table:
  column widths are proportional to measured cell content (minimum 50px,
  scaled to the column width), cell text wraps, the first row is the
  header (button background colour, white bold text), body rows zebra-
  shade alternately, and rows are separated by hairlines. A `TABLE`
  without `ROW`s keeps the v1.0 stacked rendering. A `CELL` outside a
  `ROW` renders as a paragraph (KL3020 warns).

**Style mapping to drawing state.** `STYLE` properties map to canvas
drawing state as follows. Lengths are CSS lengths (`"16px"`, `"1.5em"`,
`"50%"`); the engine resolves `px` directly, `em` against the current font
size, and `%` against the containing width where meaningful. Colours are
CSS colour values passed to `fillStyle`/`strokeStyle`.

| Property     | Canvas drawing state |
| ------------ | -------------------- |
| `BACKGROUND` | Fill colour of the page (global) or element box. |
| `COLOR`      | `fillStyle` for text. |
| `FONT`       | Font family in the `ctx.font` string. System font stack by default (§7.4). |
| `SIZE`       | Font size in the `ctx.font` string. |
| `WEIGHT`     | Font weight in the `ctx.font` string. |
| `ALIGN`      | `textAlign` (`left`/`center`/`right`; `justify` is treated as `left` in v1.0). |
| `LINEHEIGHT` | Line height for wrapped text. |
| `RADIUS`     | Corner radius for element boxes (`roundRect`). |
| `BORDER`     | Stroke of the element box. v1.0 parses the width and colour from values like `"1px solid #ccc"`; the style keyword is ignored (all borders are solid). |
| `PADDING`    | Space between an element's box edge and its content. |
| `MARGIN`     | Space around an element's box. |
| `WIDTH` / `HEIGHT` | Box dimensions (for `IMAGE`/`VIDEO`, the reserved box). Page-level `WIDTH` is the content column (§6.4). |
| `GAP`        | `COLUMNS` gutter and carousel slide gap; extra vertical space between stacked children (horizontal in `NAV`). |
| `MARGINTOP` / `MARGINBOTTOM` | Vertical margins; negative values pull a box over preceding content (the HTML target positions such a box so its background paints above the overlapped content, matching canvas paint order). |
| `LETTERSPACING` / `TRANSFORM` | Canvas `letterSpacing` and case transform applied before measuring/drawing text. |
| `SHADOW` | Preset shadow (`card`/`soft`) drawn with the box fill. |
| `STICKY` | Header band and its hit regions are drawn pinned (`drawSet` sticky pass) and hit-tested in screen coordinates. |
| `BACKGROUNDIMAGE` / `OVERLAY` / `BGALT` | Cover background image + overlay fill; `BGALT` is the mirror alternative text. |
| `VISIBLE` | Carousel slides drawn at once on wide screens. |
| `DISPLAY`    | `"none"` hides the element; any other value means block layout in v1.0. |

Global properties set the page background and the default text style;
element rules override them for that element, mirroring CSS inheritance
for the properties above.

**Viewport, scrolling, and resolution.**

- The canvas is fixed to the viewport and the **document scrolls
  natively** (3.2): the engine publishes the computed content height as
  the page's scroll height (a `body::after` spacer sized by a CSS
  variable), so wheel, touch-drag with momentum, scrollbar, and
  keyboard scrolling (arrows, PageUp/PageDown, Space when no field is
  focused) are the browser's own. On scroll the engine redraws only
  the visible slice of the scene (items outside the viewport plus a
  margin are culled), coalesced through `requestAnimationFrame`.
- **Sticky chrome** (3.2): a sticky header and the `CALLBAR` are drawn
  on a separate fixed overlay canvas (`#zo`, pointer-transparent), so
  scrolling never repaints them. The overlay first fills the header
  and callbar strips with the page background, so content cannot
  bleed through a translucent header band. The overlay redraws only
  when its own state changes (menu open/close, focus).
- **Touch** (3.2): the canvas uses `touch-action: pan-y`, so vertical
  drags scroll natively. Carousel drags use Pointer Events with a
  direction lock: after 8px, a predominantly horizontal move captures
  the pointer and drags the slides (neighbour slides are pre-drawn
  under a clip); a predominantly vertical move is released to native
  scroll. A tap is suppressed when the pointer moved more than 10px
  or the page scrolled since pointer-down, so scrolling never fires
  accidental activations.
- **Device pixel ratio:** the canvas backing store is sized
  `cssSize × devicePixelRatio` (ratio capped at 3) and the context is
  scaled by the ratio, so drawing is sharp on high-DPI displays.
  Layout is recomputed on resize (debounced) and on DPR change.
  SVG images are supersampled: the engine rewrites the SVG's width
  to 512px through a blob URL (layout keeps the natural size), so
  engines that rasterize SVG at its intrinsic size (WebKit) stay
  sharp at phone DPRs.
- Images are loaded lazily: loading starts when an image's box approaches
  the visible region, not at page load (§7.4).

#### 7.1.5 Accessibility

- The canvas carries `role="application"`, an `aria-label` summarizing
  the page (page title plus its first heading or description), and
  `aria-describedby` pointing at the mirror container, so assistive
  technology presents the mirror as the canvas's description. (2.0
  changed the role from `img`: the canvas is interactive, and `img`
  would misdescribe it.)
- The mirror is ordinary semantic HTML in reading order with native
  landmarks (§7.1.2), so screen-reader users get the full content:
  headings with hierarchy preserved, text, links with destinations
  and `aria-current` on the active link, image alternatives, and real
  labelled form controls.
- **Keyboard focus order (2.0).** Every interactive scene node (link,
  button, input, video) carries a focus-order index assigned in
  document (reading) order at compile time; the runtime sorts its hit
  regions by that index, so Tab/Shift+Tab traverse the page in
  reading order regardless of layout (sidebar columns, header bands).
  The focused region is drawn with a multi-ring outline (dark outer
  ring, light halo, blue inner ring) so it is visible on any
  background — but only for keyboard navigation: pointer
  activation focuses without painting the ring (§7.8 focus
  modality), unless the element sets `FOCUSRING "always"`.
  Enter or Space activates the focused link, button or
  video; typing edits the focused field. Tab past the last region
  (or Shift+Tab before the first) moves focus to the Reader view
  button, so the page's full focus order is: Reader view button,
  then the canvas regions in reading order.
- **Reader view (2.0).** The "Reader view" toggle
  (`aria-pressed`) swaps the canvas for the mirror rendered
  visibly with basic clean styling — text selection, find-in-page,
  and screen-reader parity — and back ("Canvas view"). The toggle
  is not a floating button: it stays visually hidden (like the
  skip link) and appears only when a keyboard user tabs to it
  (`:focus-visible`) or while Reader view is active, so it can be
  switched back. Pointer users never see it; the accessibility
  fallback itself is unchanged. Reader view
  reuses the single mirror node; it never injects a second copy of
  the content, so reader text cannot diverge from canvas text. The
  Reader-view runtime and styles exist only on the canvas target
  (reported as the `reader` byte part). A `#reader` URL fragment
  opens the page in Reader view; `#focus=N` pre-focuses focus
  region N (for keyboard testing and screenshots).
- A `<noscript>` fallback un-hides the mirror (a shell style rule
  inside `<noscript>` resets the visually-hidden clipping and hides
  the Reader view button), so the page's content is fully readable
  with JavaScript disabled.

Known limits, stated plainly: in canvas mode, form fields are drawn
controls operated through the keyboard model of §7.1.6 — they are
fully keyboard-operable, but they are not native controls (no
autofill, no IME, no mobile virtual keyboard). Reader view and the
noscript fallback expose the mirror's real form controls. Authors
whose pages must be natively operable by assistive technology should
use the `html` target.

#### 7.1.6 Interaction model

- **Hit-testing.** Layout registers a hit region for every link, button,
  input, and video placeholder. Pointer events are mapped through the
  scroll offset and DPR transform into page coordinates and tested against
  regions in reverse paint order (topmost first).
- **Hover.** Moving the pointer over an interactive region sets the
  `pointer` cursor; elsewhere the `default` cursor.
- **Activation.** Clicking a link navigates to its (validated, §6.3) URL
  in the same tab. Clicking a button runs its action (§6.5):
  `OPEN_CONTACT` scrolls the form into view and focuses its first field;
  `SUBMIT_FORM` validates required fields (empty required fields are
  outlined and the first is focused), then draws a thank-you message in
  place of the form's button area and resets the fields.
- **Keyboard.** The canvas is focusable (`tabindex="0"`). Tab/Shift+Tab
  move through interactive regions in reading order (§7.1.5),
  scrolling the focused region into view and drawing its focus
  outline; Tab past either end moves to the Reader view button.
  Enter/Space activates a focused link, button or video. When an
  input is focused: printable characters append at the caret (the
  caret is always at the end of the value in 2.0 — there is no
  mid-text caret movement), Backspace deletes the last character,
  Space types a space, and Enter submits the enclosing form
  (equivalent to `SUBMIT_FORM`); the caret blinks on a timer. When
  no input is focused, Space, arrow keys and PageUp/PageDown scroll.
- **Mobile keyboards (known limitation).** Canvas-mode fields are
  drawn, not native `<input>` elements, so there is nothing for a
  virtual keyboard or IME to attach to; drawn fields can be focused
  and submitted, but not typed into, on touch devices. Reader view
  (§7.1.5) exposes the mirror's real inputs, which do accept touch
  keyboards. Pages whose primary purpose is form entry on mobile
  should use the `html` target.
- **Touch.** Taps activate regions like clicks; vertical drags scroll.

#### 7.1.7 v1.0 rendering limitations

The canvas engine implements the layout model of §7.1.4 and no more.
Specifically, the canvas target does not implement: flex/grid layout
(`DISPLAY` values other than `none` are block), justified text, text
selection of drawn pixels (Reader view, §7.1.5, provides selectable
text), in-page video playback controls beyond play/pause, or CSS
animations/transitions. These are limitations of the target, not of
the language: the same program compiled for the `html` target gets
the browser's full CSS behaviour for the properties it uses.

#### 7.1.8 Shell contract

A canvas-target document may contain **exactly** the following, and
nothing else:

1. `<!DOCTYPE html>` and `<html lang="…">` (language from `HEAD LANGUAGE`).
2. In `<head>`: charset and viewport `<meta>` elements; `<title>`; meta
   description and author when present in `HEAD`; the proof record
   (§7.5) as one `<meta name="kelik-proof">` and one
   `<!--kelik-proof:...-->` comment; one JSON-LD
   `<script type="application/ld+json">` `WebPage` block (§7.1.2); one
   shell `<style>` element; one `<noscript>` element containing a
   `<style>` that un-hides the mirror and hides the Reader view button.
3. The shell `<style>` may contain only: a margin/padding reset for
   `html,body` (with `overflow-anchor:none`, since the document
   scrolls natively in 3.2); fixed positioning for the canvases with
   `touch-action:pan-y` on the main canvas and
   `pointer-events:none` on the overlay; the `body::after` scroll
   spacer rule (`height:var(--kh,0)`); the visually-hidden utility
   class used by the mirror; and the Reader-view chrome (the toggle
   button's own rule and rules scoped under `body.kelik-reader` that
   style the mirror while Reader view is active). It must not contain
   any rule that styles page content in canvas mode — there is no
   styled content; content is drawn.
4. In `<body>`: one Reader view toggle
   `<button id="kelik-reader" type="button" aria-pressed="false">`;
   one `<canvas id="z" tabindex="0" role="application"
   aria-label="…" aria-describedby="kelik-text">` element; when the
   page has a sticky header or a `CALLBAR`, one
   `<canvas id="zo" aria-hidden="true">` overlay element (3.2); one
   `<div class="kelik-mirror" id="kelik-text">` containing the
   semantic mirror (§7.1.2); and one `<script>` element with the
   scene description, theme, generated engine, and Reader-view
   toggle code.

No other elements, attributes, or styles are permitted in the shell.
In particular there are no content-styling CSS rules in canvas mode,
no external resources, and no hidden keyboard-capture input (§7.1.6).
The Reader view button's label ("Reader view"/"Canvas view") is
shell chrome, not page content: it is excluded from the mirror, the
scene, and the proof record's visible-text hash.

**Edit-mode exception (v2.1).** An edit-mode document (§7.1.9) may
additionally contain: one edit toolbar
`<div id="kelik-editbar">` (dirty indicator plus Save/Copy/Reset
buttons), edit-chrome rules in the shell `<style>` (toolbar and
editor positioning, hiding both in Reader view), a `<noscript>`
rule hiding the toolbar, and — inside the single `<script>` — the
edit data (`ED`: original source + span map) and the edit runtime.
The toolbar and editor are shell chrome like the Reader view
button: excluded from the mirror, the scene, and the proof's
visible-text hash. A non-edit document contains none of this and
is byte-identical to its spec-2.0 form apart from proof version
fields.

#### 7.1.9 Click-to-Edit mode (v2.1)

Click-to-Edit turns a compiled canvas page into a lightweight
visual editor for its own text: click any text, type, and save the
updated `.kelik` source — no server, no build step in the browser.

**Enabling.** Edit mode is on when the compile requests it
(`kelik compile page.kelik --edit`, or `edit: true` in the API) or
the page declares `HEAD EDIT TRUE`. An explicit API/CLI choice
wins over the page property. The default output name for an edit
compile is `page.edit.html` (unless `-o` is given), so an edit
page never silently overwrites the production page. Editing is a
canvas feature — the canvas scene's layout boxes are what make
click-to-edit regions exact — so **edit mode selects the canvas
target**: it overrides a `TARGET "html"` page pin or a
`--target html` flag, and the CLI prints a note saying so (the API
returns it as `editNote`). `kelik check --edit` measures budgets
against the edit output.

**Span model.** At compile time, every text-bearing scene element
— `H1`/`H2`/`H3`/`P`/`TEXT`/`ITEM`/`CODE` leaves, `CELL`s, `LINK`
text, `BUTTON` text (inline or `TEXT` prop), including sidebar
links — registers a **source span**: the start/end character
offsets and 1-based line/column of its string literal (quotes
included) in the original source, taken from the AST's
`textSpan`/`valueSpan` (§5). Each span gets a box id in document
(reading) order. The edit page embeds (a) the original source
text and (b) the span map (box id → span + current text), and the
scene nodes carry their box ids. Elements whose visible text has
no source literal — a `LINK` defaulting to its URL, a `BUTTON`
defaulting to `"Button"`, plugin-drawn text, the proof badge, form
titles and field labels — are not editable in v1.

**Runtime behaviour.** The edit runtime derives a clickable
region for each editable element from the laid-out scene (text
line boxes, link/button/sidebar-link boxes, code boxes, table
cells). Clicking a region opens an inline editor (a textarea
positioned over the region, prefilled with the current text, in
the element's font). Enter or blur commits; Esc cancels;
Shift+Enter inserts a newline (stored as `\n`). A commit patches
the scene text, replaces the span's string literal in the
embedded source with a correctly escaped literal for the new text
(`\"`, `\\`, `\n` — §3.3), shifts the spans after it by the
length delta, re-runs layout, and redraws. A fixed toolbar
(top-right, below the Reader view button) offers **Save .kelik**
(download the updated source under its original file name),
**Copy source** (clipboard), **Reset** (restore the original
source and texts), and a dirty indicator ("● Unsaved changes" /
"No changes"). The toolbar tooltip states the v1 limit:
**editing is text-only — blocks cannot be added, removed, or
reordered**, and styles, URLs, and structure are not editable.

**Keyboard.** Edit mode preserves the §7.1.5 focus model and
extends it: Tab/Shift+Tab traverse a combined focus list —
interactive regions (links, buttons, inputs, videos) and editable
text regions interleaved in reading order — with the same drawn
multi-ring outline; Tab past either end still moves to the Reader
view button (from which the toolbar buttons are reachable by
ordinary DOM tabbing). Enter or Space on a focused text element
opens its editor (in edit mode this replaces link/button
activation — clicking a link edits its text instead of
navigating); focused form inputs keep their §7.1.6 typing
behaviour. Inside the editor, Tab commits and advances to the
next focusable element. A `#edit=<boxid>` URL fragment opens that
box's editor on load (for screenshots and keyboard testing, like
`#reader`/`#focus=N`).

**Proof and budget interaction.** An edit page carries a valid
proof record for its unedited state: `kelik verify` passes on it
(the toolbar is shell chrome, §7.1.8, so mirror equivalence is
unaffected). After in-browser edits the proof no longer matches
the page — by design, since the bytes changed — and the mirror
still shows the original text until recompilation. The workflow
is: edit, **Save .kelik**, recompile the downloaded source (which
carries a fresh proof and mirror). The budget contract (§6.7)
applies to the edit output as emitted, edit runtime counted.

**Limits, stated plainly.** Text-only (above); the mirror and
Reader view show pre-edit text after in-browser edits until the
source is recompiled; edit pages embed the full `.kelik` source,
so treat them as authoring artifacts, not production pages to
publish where source exposure matters; the editor is a plain
textarea (no rich text, no spell-check control beyond the
browser's). Non-edit compiles are unaffected: the edit runtime is
emitted only in edit mode, and normal html/canvas output is
unchanged from spec 2.0 apart from proof version fields.

### 7.2 HTML target (default)

The HTML target emits semantic HTML with a single inline `<style>` block
and, only when the page contains a `FORM`, any `ACTION`, or a
`CAROUSEL`, a small inline `<script>` runtime. Loose top-level content
is grouped into `.wrap` divs (the content column); `MAIN` is
transparent, so its band children keep page-flow treatment. The
mapping is:

| Kelik | HTML output |
| ------ | ----------- |
| `PAGE` | `<!DOCTYPE html><html lang="…">…</html>` |
| `HEAD TITLE` | `<title>` |
| `HEAD DESCRIPTION` | `<meta name="description">` |
| `HEAD AUTHOR` | `<meta name="author">` |
| `HEAD LANGUAGE` | `<html lang="…">` (known language names map to ISO codes — `English`→`en`, `German`→`de`, etc.; a two-letter code passes through; default `en`) |
| `STYLE` global props | `body { … }` rule |
| `STYLE` element rule | Rule with the element's selector (`BUTTON`→`button`, `LINK`→`a`, `IMAGE`→`img`, `LIST`→`ul`, `ITEM`→`li`, `TEXT`→`span`, `VIDEO`→`video`, `INPUT`→`input`, `FORM`→`form`, others lowercased tag names) |
| `H1`/`H2`/`H3`/`P` | `<h1>`/`<h2>`/`<h3>`/`<p>` |
| `TEXT` | `<span>` |
| `ITEM` | `<li>` |
| `CODE` (v1.1) | `<pre><code>` with the code text HTML-escaped |
| `HEADER`/`NAV`/`MAIN`/`SECTION`/`FOOTER`/`DIV`/`TABLE` | Same-named elements |
| `SIDEBAR` (v1.1) | `<aside>`; base CSS floats it left at the `SIDEBAR` style `WIDTH` (default 250px) with its `BACKGROUND`, `MAIN` is offset beside it, and a 760px media query stacks it full-width. The `ACTIVE` link carries `class="active"` (button-background fill) and `aria-current="page"`. |
| `TABLE`/`ROW`/`CELL` (v1.1) | `<table>`/`<tr>`/`<th>` (first row) or `<td>`; base CSS gives the header row the button background, zebra rows, and cell padding. A `TABLE` without `ROW`s renders its children stacked, as in v1.0. |
| `HEADER`/`SECTION`/`FOOTER` with `BACKGROUND` or `BACKGROUNDIMAGE` in page flow (v3.0) | Full-width band element (`class="band"`, square corners) wrapping a `<div class="wrap">` content column (`max-width` = page `WIDTH`, default 860px). A banded header's `.wrap` is a flex row: `H1` at logo size, `NAV` pushed right, active link highlighted, links inherit the header colour. `STICKY "true"` adds `position:sticky`. The same element nested in a `DIV`/column renders as an inset styled box. |
| `COLUMNS` (v3.0) | `<div class="cols">` with inline `grid-template-columns: repeat(n, 1fr)` and `gap`; a 760px media query stacks to one column. Non-`DIV`/`SECTION` children are wrapped in a `<div>`. |
| `CAROUSEL`/`SLIDE` (v3.0) | `<div class="car" data-car>` with a scroll-snap `.car-track` of `<figure>` slides (cover image at uniform `HEIGHT`, `<figcaption>` with the title in `<strong>`), prev/next buttons and dot buttons; the runtime adds paging, dot sync, five-second auto-advance (paused on hover/focus) and arrow keys. `--pv` carries `VISIBLE`; below 760px slides take the full width. |
| `BACKGROUNDIMAGE`/`OVERLAY` (v3.0) | `<img class="k-bg">` (absolute, cover, `alt` = `BGALT`) plus an optional `<span class="k-ov">` overlay inside a `position:relative` band/box; children render in the `.wrap` above it. |
| `LIST` | `<ul>` |
| `IMAGE` | `<img src alt loading="lazy" decoding="async">` plus `width`/`height` attributes when given (a trailing `px` is stripped). Base CSS keeps aspect (`max-width:100%; height:auto`); `RADIUS` adds `border-radius`, and a non-`auto` `HEIGHT` adds cover sizing (`height` + `object-fit:cover` + `object-position` from `POSITION`). |
| `LINK` | `<a href>` with `TEXT` (or the URL) as its content; `ACTIVE TRUE` adds `class="active"` and `aria-current="page"` (v1.1). With `BACKGROUND` (v3.0) it renders as a pill call to action (`class="pill"` plus inline background/colour/radius/border/width). |
| `BUTTON` | `<button type="button">`, or `type="submit"` for `SUBMIT_FORM` inside a form; `ACTION` becomes a `data-kelik-action` attribute handled by the runtime; `VARIANT "dark"` adds `class="dark"` (`#282A35` background, v1.1); `VARIANT "outline"`/`"pill"` and `BACKGROUND`/`COLOR`/`WIDTH` style the button (v3.0). |
| `INPUT` | `<label for>` + `<input>`; the `id` is `f-` plus a slug of `NAME`; `REQUIRED TRUE` adds `required`; `PLACEHOLDER` adds `placeholder` |
| `VIDEO` | `<video controls src>` plus `width`/`height` when given |
| `FORM` | `<form class="kelik-form">`; the title, if any, becomes an `<h2>` |
| `SCRIPT` | Nothing (reserved, §6.6) |

STYLE properties map to CSS: `BACKGROUND`→`background`, `COLOR`→`color`,
`FONT`→`font-family`, `SIZE`→`font-size`, `RADIUS`→`border-radius`,
`PADDING`→`padding`, `MARGIN`→`margin`, `WIDTH`→`width`,
`HEIGHT`→`height`, `ALIGN`→`text-align`, `WEIGHT`→`font-weight`,
`BORDER`→`border`, `DISPLAY`→`display`, `GAP`→`gap`,
`LINEHEIGHT`→`line-height`, `MARGINTOP`→`margin-top`,
`MARGINBOTTOM`→`margin-bottom`, `LETTERSPACING`→`letter-spacing`,
`TRANSFORM`→`text-transform`; `SHADOW` presets map to `box-shadow`
values and `STICKY` on `HEADER` maps to `position:sticky`. Global
`WIDTH` is consumed as the `.wrap` max-width rather than a `body`
width. Container instance props become inline styles on that element
(structural props such as `BACKGROUNDIMAGE`/`VISIBLE` are handled by
the mapping above, not copied into CSS). Headings with `SIZE` over
40px gain a sub-760px media query scaling them to 55%, matching the
canvas target.

The runtime (emitted only when needed) implements the actions of §6.5 with
event delegation: clicks on `[data-kelik-action]` elements, and form
submission with `preventDefault`, a thank-you message inserted via
`textContent`, and a form reset. The carousel runtime (v3.0, emitted
only for pages with a `CAROUSEL`) pages the scroll-snap track from
the arrow/dot buttons, syncs the active dot on scroll, auto-advances
every five seconds pausing on pointer hover or focus, and handles
`ArrowLeft`/`ArrowRight` when the carousel holds focus. Decorative
arrow glyphs are wrapped in `aria-hidden` spans so proof text tokens
count content only. The runtime contains no `eval` and never inserts
author text via `innerHTML` (§11).

The semantic mirror of §7.1.2 is the same content mapping without the
`<style>` block or runtime; the two targets share this mapping code path
so mirror and HTML-target content agree by construction.

### 7.3 Target selection and choosing a target

**Selection (normative, v2.0).** The target for a compile is resolved
in this order:

1. An explicit target: the CLI `--target` flag, a `kelik.json`
   `"target"` in project builds (§10.2), or the `target` option of
   the programmatic `compile()` API.
2. The page's `HEAD TARGET` property (§6.2), when present and valid.
3. `html`.

An invalid `TARGET` value is KL3024 (error, with a fix) — resolution
never silently guesses. `kelik check` and budget enforcement (§6.7)
measure the resolved target. The resolved target is reported in
compile output and in the proof record's `target` field.

**Edit mode overrides target selection (v2.1).** When Click-to-Edit
is enabled (`--edit`, API `edit: true`, or `HEAD EDIT TRUE` —
§7.1.9), the resolved target is `canvas` regardless of the order
above, because editing is a canvas feature. When that overrides an
explicit `"html"` (a `TARGET "html"` pin or `--target html`), the
CLI prints a note and the API returns `editNote`; an edit compile
with no explicit html target needs no note. An explicit
`edit: false` disables a page's `EDIT TRUE`.

**Choosing.** `html` is the default because it is the target with
native semantics, the smallest output, and zero hidden-text risk.
Choose `canvas` explicitly when identical, compiler-controlled
rendering is the goal.

| Need | Target |
| ---- | ------ |
| Default; smallest output; SEO-critical pages | `html` |
| Selectable/copyable text by default, find-in-page | `html` |
| Native form controls; autofill; text entry on mobile | `html` |
| In-page video playback with native controls | `html` |
| Identical drawn appearance in every browser | `canvas` |
| Drawn surface with Reader view as the text fallback | `canvas` |

Both targets are indexable: the HTML target natively, the canvas
target via its mirror (§7.1.3). Indexable is not a ranking claim;
§7.1.3 states what is known, what is not claimed, and how the open
question is being measured.

### 7.4 Lightweight output rules

These rules are normative for both targets; they are the reason Kelik
pages load fast.

1. **Single file.** One HTML file per page. CSS and JavaScript are inline;
   the only external requests a page may make are for images and videos
   the author referenced.
2. **Minified.** Generated HTML, CSS, and JavaScript are minified.
   Minification must not alter text content: whitespace between tags may
   be removed, but author text is preserved exactly.
3. **System fonts.** The default font stack is the operating system's
   (`system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`).
   No web fonts are downloaded unless the author names a `FONT` — and even
   then the name is only referenced, never fetched by generated code.
4. **Only what's used.** The HTML target emits base CSS rules only for
   element kinds the page actually uses, and emits its runtime only when
   the page has a form or an action. The canvas target emits its engine
   once, driven by scene data (§7.1.4); a page with no interactive
   elements still needs the engine to draw, but the scene data is minimal.
5. **Lazy images.** HTML target: `loading="lazy" decoding="async"`.
   Canvas target: image loading begins when the image approaches the
   viewport (§7.1.4).
6. **Measured weight.** The compiler reports each output's byte size (and,
   for the canvas target, the mirror's share of it) so page weight is
   visible, not guessed. As reference points from the prototype
   translator: a plain HTML-target page was 356 bytes with zero JavaScript;
   a full business page was 1,927 bytes (~1,090 gzipped). Canvas-target
   pages carry the engine's fixed cost on top of comparable scene data;
   the build report states the measured numbers per page rather than
   promising a figure here.

### 7.5 Proof record and badge (v1.2)

Every emitted document, on both targets, embeds a **proof record**: a
compact JSON object mirrored in an HTML comment
(`<!--kelik-proof:{...}-->`) and in `<meta name="kelik-proof">`. The
proof is always embedded — it is part of the document's measured
weight, and the compiler reports its byte cost (`stats.proofBytes`,
~1.1 KB on a plain page: two copies of a ~500-byte record). The proof
is deterministic: no timestamps, no randomness; the same source always
produces byte-identical proof bytes.

The record claims:

| Field | Claim |
| ----- | ----- |
| `v`, `kelik`, `spec`, `target` | Proof format version (1), compiler version, spec version, output target. |
| `bytes`, `gzip` | UTF-8 byte size and gzip size (node zlib) of the whole document. |
| `build` | Deterministic build hash (below). |
| `visible`, `mirror`, `mirrorOk` | SHA-256 of the normalised visible text and of the normalised mirror text, and whether they are equal. |
| `requests` | External requests on load: distinct absolute `http(s)` URLs in resource-loading positions (`img`/`video` src). Anchor hrefs are navigation, not requests; relative resources are same-origin. Zero unless the author referenced an external image or video. |
| `budget` | `[limitBytes, withinBudget]`, or `null` when no budget applies. |
| `requestBudget` | `[limitRequests, withinBudget]` (v3.10); absent when no request budget applies. |
| `budgetRelaxed`, `requestBudgetRelaxed` | The `RELAXED` reason strings (v3.10), present only when the page declared them. The budget tuples stay truthful (`false` when exceeded); verify honours the excess only with the reason present. |
| `badge` | Whether the proof badge is rendered. |
| `a11y.alt` | `[images, imagesWithAlt, ok]` — every emitted `<img>` carries an `alt` attribute (missing source `ALT` warns KL3014 at compile time). |
| `a11y.headings` | `[levels, ok]` — heading levels in document order; sane means the first heading is `H1` and levels never skip. |
| `a11y.contrast` | WCAG contrast pairs `[pair, fg, bg, ratio, ok]` for the theme's text/background combinations (text, heading, link, button, button-dark, code, header, sidebar — those the page uses). Ratios use the WCAG 2.x relative-luminance formula, rounded to two decimals (black on white = 21); `ok` is ratio ≥ 4.5, `null` when a colour is not a plain colour (e.g. a gradient). |
| `a11y.tapTargets` | `[targets, targetsAtLeast44px, ok]` (v3.10) — tap targets measured from the emitted document (§7.8). Absent only when the recomputed value is `[0, 0, true]` (no tap targets). |
| `a11y.formLabels` | `[fields, labelledFields, ok]` (v3.10) — form fields with an accessible label in the emitted document (§7.8). Absent only when `[0, 0, true]`. |
| `a11y.checks` | Per-check results (v3.10): a name→ok map for `alt`, `headings`, `contrast`, `tap-targets`, `form-labels`. Present only when a check fails; absence is the canonical "all five pass" claim. Verify recomputes the checks and compares, so the omission cannot hide a failure. |
| `forms.destinations` | Declared form destinations (v3.10): `[{name, host, fields}]` across all forms (§10.4). Absent when no form routes fields. |

**Normalised text.** Visible text is collected in document order
(headings, paragraphs, list items, code, table cells, link and button
labels, form titles and field labels, image alt text, badge text);
mirror text is extracted from the mirror (canvas target) or the body
(HTML target) the same way. Normalisation removes decorative curly
quotes, strips a leading em/en-dash attribution marker, collapses
whitespace, drops empty tokens and joins with newlines. Both sides use
the identical normalisation, so it reconciles purely decorative
framing without hiding content differences. On the canvas target the
two hashes are computed from genuinely different layers (the scene
the canvas draws vs the mirror HTML), which makes the equality claim
a machine-checked form of the anti-cloaking rule (§7.1.2). The
equality claim is *machine-verifiable by third parties*: anyone can
run `kelik verify` on the shipped file and recompute both hashes.
It is a claim about the document's internal consistency, explicitly
not a guarantee from any search engine about indexing or ranking
(§7.1.3).

**Build hash (normative).** Replace the proof JSON payload in both
the comment and the meta with the canonical proof JSON (object keys
sorted, no insignificant whitespace) in which `bytes` and `gzip` are
0 and `build` is 64 zero characters; SHA-256 the UTF-8 bytes of the
result. Because only the three volatile fields are zeroed, the hash
covers every other byte of the document and every other proof field:
flipping any content byte, or tampering with any proof field, breaks
the build-hash claim. (The size and gzip claims are themselves
recomputed directly, so tampering with them fails those claims
instead.) A `pad` field of `"0"`s may appear when the size/gzip
fixed-point needed it; it is covered by the hash like any field.

**Edit pages (v2.1).** A Click-to-Edit page (§7.1.9) carries a
proof record like any canvas page, computed over the edit document
as emitted (edit runtime included in `bytes` and in the budget
claim). `kelik verify` passes on the unedited edit page. After
in-browser edits the record no longer describes the page — the
edited `.kelik` source should be recompiled, which issues a fresh
proof. The proof makes no claim about post-edit state.

**Badge.** `HEAD BADGE TRUE` renders a small footer badge —
`Built with Kelik · {size} · verified`, where `{size}` is the
document's true size (`356 B`, `1.9 KB`, …) — linking to
`https://kelik-theta.vercel.app/commands.html`. On the canvas target
the badge is a drawn footer link and appears in the mirror like any
other content; on the HTML target it is a `<footer class="kelik-badge">`
with one small CSS rule. When `BADGE` is absent or `FALSE` the badge
costs zero bytes: output is byte-identical to a badge-less page apart
from the proof record itself (whose `badge` field reads `false`).

### 7.6 Verification (v1.2)

`kelik verify <file.html>` re-reads an emitted file, extracts the
proof, and **recomputes every claim from the file itself**: sizes,
build hash, visible/mirror hashes (from the embedded scene and
mirror on the canvas target; from the body on the HTML target),
request count, ALT coverage, heading order, contrast pairs (from the
embedded theme or stylesheet), budget compliance, and badge presence
with its exact size text. It prints PASS/FAIL per claim and overall,
exits 0 on pass and 1 on fail, and supports `--json`.

Verification passes when the proof is present and self-consistent,
every claim recomputes exactly, the mirror is equivalent to the
visible content, and the budget (when one applies) is met.
Accessibility findings inside the proof (a contrast pair below 4.5, a
skipped heading level) are reported claims: they pass verification
when they recompute accurately, and the report shows them — verify
proves the record is truthful; it does not gate on WCAG perfection.

Since v3.10 the verifier additionally: requires the `a11y` section
to be present and well-formed (a missing or malformed section fails
at any version, claim `a11y-section`); recomputes tap targets, form
labels and the per-check summary from the document (claims
`a11y-tap-targets`, `a11y-form-labels`, `a11y-checks` — canonical
omissions compare against the recomputed values, so removing a
failing claim fails); checks the request budget (claim
`request-budget`); accepts an exceeded byte or request budget only
when the proof records a non-empty `RELAXED` reason and the tuple
still recomputes truthfully; and re-derives form destinations from
the document's `data-destinations` attributes (and the canvas scene
`dst` lists, which must agree) against `forms.destinations` (claim
`form-destinations`). Proofs stamped before 3.10.0 verify the
extended claims only when the fields are present.

### 7.7 Safe interactions (spec 3.7)

Kelik pages never run author JavaScript. Interactivity is declared
with a fixed vocabulary and compiled to a small, fixed runtime; the
compiler validates every target at build time, and the proof record
lists the interaction kinds a page uses (`interactions` claim,
re-derived by `kelik verify` from the document's markers). The
runtime is feature-gated: a page with no interactions ships no
interaction code.

**Element identity.** Any element may carry `ID "name"` (letters,
digits, `-`, `_`; must start with a letter). Ids must be unique
(KL3047). `HIDDEN "true"` starts an element hidden; its content
stays in the HTML source and the canvas mirror.

**Click actions.** A `BUTTON` may carry
`ONCLICK "<verb> <arg>"` (also written `ON CLICK TOGGLE "details"`):

| Verb | Argument | Effect |
| --- | --- | --- |
| `TOGGLE` | element id | Show/hide the element; the button carries `aria-expanded`/`aria-controls` |
| `SHOW` / `HIDE` | element id | Show or hide the element |
| `OPEN` / `CLOSE` | modal id | Open/close a `MODAL` |
| `COPY` | text | Copy the text to the clipboard (announced via an aria-live region) |
| `SHARE` | optional title | Web Share API, falling back to copying the page link |

`TOGGLE`/`SHOW` targets start hidden unless they carry
`OPEN "true"`. Unknown verbs are KL3048; unknown ids, `OPEN` on a
non-modal, `TOGGLE` on a modal, and duplicate ids are KL3047 (with
did-you-mean fixes). A modal nothing opens, or an id nothing
references, is KL3049 (warning). `ONCLICK` cannot combine with
`ACTION` (KL3048). Author strings reach the page only as text
content or clipboard payloads — never as code; there is no `eval`,
no `innerHTML` sink for author text, and URLs stay under the §6.3
allowlist.

**Widgets.**

- `TABS` holds `TAB "Label"` panels (`ID`, `ACTIVE` 1-based).
  HTML uses the WAI-ARIA tabs pattern (roving tabindex,
  Arrow/Home/End keys); canvas draws a focusable tab bar. All
  panels are in the document/mirror.
- `ACCORDION` holds `ITEM "Title"` panels (`ID`, `MULTI`,
  `OPEN` 1-based). Headers are real buttons with
  `aria-expanded`/`aria-controls` in HTML and focusable hit
  regions on canvas. All item content is in the mirror.
- `MODAL "id"` (`TITLE`, `CLOSE`) is a dialog opened by
  `ONCLICK "OPEN id"`. HTML uses the native `<dialog>` (Esc and
  backdrop close, focus returns to the opener); canvas draws a
  dimmed overlay card, traps focus inside it while open, and
  returns focus on close. Modal content is in the mirror.
- `COUNTDOWN "2027-01-01T09:00"` (optional `LABEL`/`DONE` block)
  renders a live timer (`role="timer"`, 1s updates); without
  JavaScript it shows the target date. Naive datetimes use the
  visitor's local time. Malformed targets are KL3048.
- `OPENHOURS` (`HOURS` required, e.g.
  `"Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"`; `OPEN`/`CLOSED`
  templates with `{closes}`, `{next}`, `{hours}`) renders a live
  open/closed badge in the visitor's local time, refreshed every
  minute; overnight ranges (close before open) run past midnight.
  Without JavaScript it shows the opening-hours text.
- `REVEAL "fade|slide|zoom"` animates an element in when it
  scrolls into view. Content is visible without JavaScript and
  under `prefers-reduced-motion`.
- `SHOWIF "<field> EQUALS <value>"` on a form field (operators
  `EQUALS`, `NOTEQUALS`, `EMPTY`, `NOTEMPTY`; field matched by
  `INPUT NAME`) shows the field only while the condition holds;
  hidden fields are disabled so they never submit. Outside a
  `FORM` it is KL3048; an unknown field is KL3047.

On the canvas target every interactive element is a keyboard-
focusable hit region in reading order with a drawn focus ring;
tabs support Arrow/Home/End, accordion headers ArrowUp/ArrowDown,
Escape closes an open modal, and Tab is trapped inside an open
modal. The Reader view carries the same content (tabs as a real
tablist, accordion as `<details>`, modal as a labelled section).

### 7.8 Accessibility (spec 3.7)

Accessibility is checked at compile time, not left to the author:

- **KL3014 is an error** (was a warning): `IMAGE`/`SLIDE` without
  `ALT` fails the build with a machine fix; `ALT ""` remains the
  explicit decorative marker.
- **KL3050** heading order: levels must descend one at a time
  (warning, with a rename fix). A brand `H2` in the header
  before the page `H1` is a legitimate outline; the warning
  fires only when the page has no `H1` at all. Block-form
  headings accept style override lines (`SIZE`, `WEIGHT`,
  `COLOR`, `ALIGN`, `MARGINTOP`, `MARGINBOTTOM`, `FONT`,
  `CLASS`) so the accessible level can keep its visual size —
  e.g. an `H2` card title at `SIZE "20px"` instead of an `H3`
  that skips a level. Header brand headings (`H1` or `H2`)
  render at brand size in both targets.
- **KL3051** contrast: text/background pairs from page, heading,
  button, link, container and class colours are measured against
  WCAG 4.5:1 (3:1 for large text); the warning carries the
  computed ratio and a suggested passing colour.
- **KL3052** tap targets: explicit `HEIGHT`/`PADDING`/`SIZE`
  values that make a control smaller than 44px warn.
- **KL3053** landmarks: a page without `MAIN`, or repeated
  `NAV`/`HEADER`/`FOOTER` landmarks without `ARIA "…"` labels,
  warns.
- **KL3054** accessible names: controls with empty or
  "click here"-style names warn.
- **KL3084** form labels (v3.10): an `INPUT` whose `NAME` is
  present but empty, blank or symbol-only warns, because `NAME`
  becomes the field's visible label. A wholly missing `NAME`
  remains KL3002.

**Accessibility proof (v3.10).** The compile-time checks above are
promoted into the proof record (§7.5): `a11y.alt`,
`a11y.headings` and `a11y.contrast` as before, plus
`a11y.tapTargets`, `a11y.formLabels` and the `a11y.checks`
summary. Tap targets and form labels are measured from the
**emitted document**, not from author props, so the claim is about
what ships: on the HTML target, buttons and non-inline links are
measured from the emitted CSS (font size, line height, vertical
padding and borders, `min-height`/`height` floors; links inside
paragraphs, headings, list items and table cells are inline text
links and excluded, as are widget chrome controls); on the canvas
target, scene buttons and pill links are measured with the
runtime's own metrics. Form fields count as labelled when they
carry a non-empty `aria-label`, an `aria-labelledby`, a matching
`<label for>`, or a wrapping `<label>` (hidden fields, the
honeypot and toggle checkboxes are excluded). `kelik verify`
recomputes all of it (§7.6). KL3052 remains the author-facing
warning and is deliberately conservative: it estimates from
explicit props only, so it can warn where the emitted CSS (e.g.
the 48px button `min-height`) already passes the proof claim.
docs/GUARANTEES.md states the models and their limits precisely.

Both targets emit a skip-to-content link as the first body
element, `:focus-visible` outlines, and semantic landmarks
(`header`/`nav`/`main`/`footer`). `kelik a11y <file> [--json]
[--strict]` prints the full report with fixes (exit 1 on errors,
or on warnings under `--strict`); `kelik explain` carries the same
findings in its Accessibility section.

**Focus modality (3.8).** Focus indicators are keyboard-only by
default, matching native browser behaviour: pointer, mouse and
touch activation never paints an outline or border (HTML:
`:focus:not(:focus-visible){outline:none}` plus
`-webkit-tap-highlight-color:transparent`; canvas: the runtime
tracks the last input modality and draws the focus ring only
after Tab navigation or `#focus=N`). Keyboard users always get
the ring (WCAG 2.4.7). An author who wants the ring for pointer
users too sets `FOCUSRING "always"` next to `FOCUSCOLOR` (both
targets; HTML emits `:focus` instead of `:focus-visible`).

**Motion (3.8).** Carousel next/previous (buttons, dots, drag
release, auto-advance) animate with a 450ms ease-out cubic
transform; page entry fades/rises over 250ms with the page
background painted before first frame (no white flash);
pressed controls scale to 0.97 for 120ms. All motion is instant
under `prefers-reduced-motion`. Canvas scroll frames draw only
the visible slice (culling + sprite caches), keeping sustained
frame times inside a 60fps budget on the reference pages.

### 7.9 Assets & fonts (spec 3.7)

`kelik assets [dir|files...]` scans the images a project
references and writes responsive variants (webp + jpg at 480/960/
1440px by default, quality 80, never upscaled) plus
`kelik-assets.json`, a manifest of intrinsic dimensions and
variant byte sizes (image processing uses the optional `sharp`
dependency; without it the command fails with install guidance).
Remote images are skipped; SVG/GIF pass through with recorded
dimensions.

When a manifest is present (auto-loaded from the project
directory, or `--assets <path>`), the HTML target emits
`srcset`/`sizes`/`width`/`height` for images, slides and hero
backgrounds (first image eager, the rest lazy), and the canvas
target picks the nearest variant for the viewport × device pixel
ratio. Typical-variant bytes (the ≤960px variant) count toward
the `BUDGET` contract and are recorded in the proof (`assets`
claim: responsive-image count + bytes; verify re-derives the
count). A local image missing from the manifest is KL3062
(warning; the original is used).

`FONT "Inter"` declares a font (page-level or in a `LAYOUT`):
`SOURCE` is a local woff2/woff/ttf/otf file (self-hosted,
`font-display: swap` by default, preloaded) or
`"google:Inter:400,700"` for Google Fonts — an explicit opt-in;
Google sees visitor IPs when the stylesheet loads, so self-hosted
is the privacy-preserving default. `WEIGHT` (100–900 or
`variable`), `STYLE`, and `DISPLAY` refine the declaration;
invalid declarations are KL3055. On canvas, first paint waits for
declared fonts (800ms cap) so text does not flash in a fallback
face.

---

## 8. Error codes

Every diagnostic has a stable code. Codes are grouped by compiler phase:
**KL1xxx** lexer, **KL2xxx** parser, **KL3xxx** semantic analysis,
**KL4xxx** project/CLI. Errors prevent code generation; warnings do not. Codes are never
reused or renumbered within a major version (§12).

| Code   | Severity | Phase    | Meaning |
| ------ | -------- | -------- | ------- |
| KL1001 | error    | lexer    | Unterminated string: missing closing quote before end of line. |
| KL1002 | error    | lexer    | Unexpected character (including digit-led runs such as `16px`, which must be quoted strings). |
| KL1003 | warning  | lexer    | Invalid escape sequence in a string; the character is treated literally. |
| KL2001 | error    | parser   | Expected token: a required token or end of line was not found. |
| KL2005 | error    | parser   | `END` name mismatch: `END <NAME>` does not match the innermost open block. |
| KL2006 | error    | parser   | Content outside `PAGE`: a file must contain exactly one `PAGE` block. |
| KL2007 | error    | parser   | Duplicate `PAGE` block. |
| KL2002 | error    | parser   | Unclosed block: end of input reached inside an open block. The span points at the block's opening line. |
| KL2003 | error    | parser   | Unexpected `END`: an `END` with no matching open block. |
| KL2004 | error    | parser   | Missing string: a command that requires a string argument (e.g. `H1`, `PAGE` name where given) reached end of line without one. |
| KL3001 | error    | semantic | Unknown command: a word in command position (or a style selector) that is not valid there. |
| KL3002 | error    | semantic | Missing required property (e.g. `IMAGE` without `SOURCE`). |
| KL3003 | error    | semantic | Invalid URL: scheme not in the allowlist, or empty URL (§6.3). |
| KL3004 | error    | semantic | Invalid action: unknown `ACTION` value, `SUBMIT_FORM` outside a form, or `OPEN_CONTACT` with no form on the page. |
| KL3005 | error    | semantic | Duplicate block: a second `HEAD`, `STYLE`, `BODY`, or `SCRIPT` in one page. |
| KL3006 | warning  | semantic | Unknown property for the enclosing block; the property is ignored. |
| KL3007 | warning  | semantic | Duplicate property; the first occurrence wins. |
| KL3008 | error    | semantic | Invalid input type: `INPUT TYPE` not one of `TEXT EMAIL PASSWORD NUMBER TEL DATE`. |
| KL3009 | warning  | semantic | Missing `TITLE` in `HEAD` (or no `HEAD` block). |
| KL3010 | error / warning | semantic | Invalid property value kind (boolean where a string is required, or vice versa), `BUTTON VARIANT` outside `primary|dark|outline|pill`, `IMAGE POSITION`/`SHADOW`/`TRANSFORM`/`STICKY`/`OVERLAY`/`VISIBLE` outside their allowlists, or plugin value outside its allowlist — error; `ITEM` outside `LIST` — warning. |
| KL3011 | warning  | semantic | `INPUT` outside `FORM`: inputs only submit inside a form. |
| KL3012 | error / warning | semantic | Missing `BODY` block (error); empty `BODY` rendering no content (warning). |
| KL3013 | error    | semantic | Duplicate generated element ID: two `INPUT` `NAME`s produce the same ID. |
| KL3014 | error (v3.7; warning before) | semantic | `IMAGE` or `SLIDE` missing `ALT` text (accessibility, §7.8). `ALT ""` is the explicit decorative marker. Carries a fix. |
| KL3015 | error    | semantic | Unknown plugin command: no registered plugin provides this `plugin:NAME`. |
| KL3016 | warning  | parser   | Spec version mismatch: the file declares a `// kelik: X.Y` major different from the compiler's, or a newer minor than the compiler implements (§4.1 item 7). |
| KL3017 | error    | semantic | Invalid plugin: malformed plugin/command shape, duplicate registration, or a plugin `check()` threw. |
| KL3019 | error    | semantic | Invalid style value: contains `<`, `>`, `{`, `}`, `;`, `url(` or `expression(` (§6.4). |
| KL3020 | warning  | semantic | Misplaced structural command (v1.1): `CELL` outside `ROW`, `ROW` outside `TABLE`, a non-`ROW` child of `TABLE`, a non-`H3`/`LINK` child of `SIDEBAR`, or `SIDEBAR` not a direct child of `BODY` (§4.1 item 9). Rendering falls back gracefully. |
| KL3021 | error    | semantic | Invalid `BUDGET` format (v1.2): expected a size such as `"20KB"` (§6.7). Carries a fix. |
| KL3022 | error    | semantic | Budget exceeded (v1.2; total page weight v3.20): total page weight (document + measured local subresources + asset-variant bytes) larger than the effective `BUDGET`, or a referenced local file the build cannot measure while a budget is in force. Reports total bytes, budget bytes, overage and largest contributors (§6.7). |
| KL3023 | warning  | semantic | Near budget (v1.2): total page weight within 10% of the `BUDGET` limit, contributors named (§6.7). |
| KL3024 | error    | semantic | Invalid `TARGET` (v2.0): `HEAD TARGET` is not `"html"` or `"canvas"` (§6.2, §7.3). Carries a fix. |
| KL3025 | warning  | semantic | Misplaced layout structure (v3.0): `COLUMNS` with fewer than 2 or more than 4 children or a non-`DIV`/`SECTION` child, `CAROUSEL` with no `SLIDE` or a non-`SLIDE` child, `SLIDE` outside `CAROUSEL`, or `STICKY` on a non-`HEADER` element (§4.1 item 10). Rendering falls back gracefully. |
| KL3026 | error    | semantic | Invalid layout size (v3.0; strict since v3.10): malformed `IMAGE`/`SLIDE` sizes, `RADIUS`, `LETTERSPACING`, `MARGINTOP`/`MARGINBOTTOM`, page-level `WIDTH` outside 480–1600px, or any length property (`SIZE`, `WIDTH`, `HEIGHT`, `PADDING`, `MARGIN`, `GAP`, `LINEHEIGHT`, …) whose value is not a valid length with a supported unit (`px`, `%`, `em`, `rem`, `vw`, `vh`, `ch`, unitless `0`; `fr` in ratios) — `"17pixels"` is an error, never passed through (§6.2, §6.4). Carries a unit-suggestion fix. |
| KL3027 | warning  | semantic | Hero background without a description (v3.0): `BACKGROUNDIMAGE` with no `BGALT` on the element or its rule (§6.4). |
| KL3028 | error    | semantic | Invalid `ACCENT` segment (v3.1): empty, not an exact substring of the heading `TEXT` in order, or an invalid colour (§13.4). Carries a fix. |
| KL3029 | warning  | semantic | Misplaced `CALLBAR` (v3.1): not a direct `BODY` child, or a child that is not a `LINK`/`BUTTON` action (§13.4). |
| KL3030 | error    | semantic | Secret in source (v3.3): a GitHub-token-shaped string or a `TOKEN` property anywhere in the source. Tokens are entered at runtime, never compiled in (§13.5). Carries a fix. |
| KL3031 | error    | semantic | Invalid DATA schema (v3.3): bad table name, no `FIELD`s and no `RECORD`s, bad `FIELD` type, a `CHOICE`/`ENUM` field with no declared values, duplicate table/field, `FIELD` or `RECORD` outside `DATA`, or invalid `EDITABLE` (§13.5). Carries fixes. |
| KL3032 | error    | semantic | Invalid repository reference (v3.3): `GITHUB` missing or not `"owner/repo"`, or `REPO` not `"private"`/`"public"` (§13.5). Carries fixes. |
| KL3033 | error    | semantic | PRIVATE fields in a public repository (v3.3): the build refuses to target a public repo with `PRIVATE` fields; `kelik.json` visibility wins over the source `REPO` prop (§13.5). Carries a fix when the source declares `REPO "public"`. |
| KL3034 | error / warning | semantic | Data binding problem (v3.3): `DATATABLE`/`DATAFORM` names an undeclared table, or a write view has no `ACCOUNT` block — error; a `DATA` table never displayed — warning (§13.5). Carries fixes. |
| KL3035 | error / warning | semantic | Invalid `ACCOUNT` (v3.3): `LOGIN` missing or not `"github"`, or a duplicate `ACCOUNT` — error; `ACCOUNT` with no `DATA` table — warning (§13.5). Carries fixes. |
| KL3036 | error    | semantic | Invalid `SUBMIT` mode (v3.3): not `"direct"` or `"pr"` (§13.5). Carries a fix. |
| KL3037 | error    | semantic | Invalid or reserved `FIELD` name (v3.3): names become JSON keys (lowercase letters, digits, underscores); `id`, `created`, `updated`, `rev`, `deleted` and prototype keys are reserved (§13.5). Carries a fix. |
| KL3038 | error    | semantic | `INCLUDE` problem (v3.5): the partial path is empty, the file cannot be resolved, includes nest deeper than 16 levels, or an include cycle exists (§10.3). |
| KL3039 | error / warning | semantic | `LAYOUT`/`PAGES` problem (v3.5): unknown or unresolvable layout, duplicate `LAYOUT`, layout without exactly one `SLOT`, nested layout, or a `SLOT` outside layout merge — error; `PAGES` without a project page list and layout name mismatch — warning (§10.3). |
| KL3040 | error    | semantic | Unknown design token (v3.5): a `TOKEN "name"` reference has no matching entry in the project tokens (`kelik.json` `tokens`) (§10.3). |
| KL3041 | error / warning | semantic | Form delivery problem (v3.5): `ACTION` is not `"web3forms"` or an https endpoint — error; a `FORM` without `ACTION` does not deliver enquiries, a Web3Forms form has a missing/placeholder `KEY`, `KEY` is set without the web3forms preset, or an `ACTION` form has no `INPUT` fields — warning (§10.4). |
| KL3042 | error    | semantic | Invalid integration (v3.5): `ANALYTICS` is not a GA4 measurement ID (`G-…`), or `BUSINESS` is missing `NAME`, has an unknown `TYPE`, or a malformed `PHONE`/`EMAIL`/`HOURS` value (§10.5). |
| KL3043 | error    | semantic | Unknown class (v3.4): an element's `CLASS` names a class that no `STYLES` block defines. Carries a did-you-mean fix (§6.4). |
| KL3044 | error    | semantic | Invalid class composition (v3.4): `EXTENDS` names an unknown class, or the `EXTENDS` chain cycles (§6.4). |
| KL3045 | error    | semantic | Duplicate or malformed class (v3.4): two `CLASS` blocks in one `STYLES` share a name, or a class name is not a valid identifier (letters, digits, `-` and `_`, starting with a letter) (§6.4). |
| KL3046 | warning  | semantic | Unused class (v3.4): a page `STYLES` class is never applied on the page (§6.4). |
| KL3056 | error    | semantic | Invalid `SEALKEY` pin (v3.3 hardening): not a base64-encoded 32-byte X25519 public key; the runtime would refuse to seal against a mismatched published key (§13.5). |
| KL3047 | error    | semantic | Interaction target problem (v3.7): an `ONCLICK` verb or `SHOWIF` names a missing element id / form field, `OPEN`/`CLOSE` names a non-`MODAL`, `TOGGLE` names a `MODAL`, or two elements share one `ID` (§7.7). Carries did-you-mean fixes. |
| KL3048 | error    | semantic | Invalid interaction spec (v3.7): unknown `ONCLICK` verb or malformed id, `ONCLICK` combined with `ACTION` or placed off a `BUTTON`, empty `TABS`/`ACCORDION`, `ACTIVE`/`OPEN` out of range, malformed `COUNTDOWN` target or `OPENHOURS` `HOURS`, bad `REVEAL` value, `SHOWIF` outside a `FORM` (§7.7). |
| KL3049 | warning  | semantic | Unreachable interaction (v3.7): a `MODAL` nothing opens, or an `ID` nothing references (anchor `URL "#id"` counts as a reference) (§7.7). |
| KL3050 | warning  | semantic | Heading order (v3.7): heading levels skip a level or the first heading is not H1 (§7.8). Carries a rename fix. |
| KL3051 | warning  | semantic | Contrast (v3.7): a text/background pair measures below WCAG 4.5:1 (3:1 large text); the message carries the ratio and a suggested passing colour (§7.8). |
| KL3052 | warning  | semantic | Tap target (v3.7): an explicit `HEIGHT`/`PADDING`/`SIZE` makes a control smaller than 44px (§7.8). |
| KL3053 | warning  | semantic | Landmarks (v3.7): no `MAIN`, or repeated `NAV`/`HEADER`/`FOOTER` landmarks without `ARIA` labels (§7.8). |
| KL3054 | warning  | semantic | Accessible name (v3.7): a control has an empty or "click here"-style accessible name (§7.8). |
| KL3055 | error    | semantic | Invalid `FONT` (v3.7): missing `SOURCE`, unknown font file type, malformed `google:` source, or `WEIGHT` outside 100–900/`variable` (§7.9). |
| KL3057 | error    | semantic | Supabase connection problem (v3.7): missing/invalid project URL or `ANONKEY`, a `LOGIN` that does not match the table backend, or a form whose `SUBMIT` mode does not fit its backend (§13.7). Carries fixes. |
| KL3058 | error    | semantic | Supabase privacy problem (v3.7): `PUBLIC TRUE` with `PRIVATE` fields (the KL3033 mirror), or `ENCRYPTED` fields on a public `queue` table with no `SEALKEY` to seal submissions to (§13.7). Carries fixes. |
| KL3059 | error    | semantic | Action binding problem (v3.7): invalid/duplicate `ACTION` name, `TABLE`/`INSERT` naming a non-Supabase table, `DECREMENT` naming a non-numeric field, `CALL`/`ROWCALL` naming no `ACTION`, or a non-positive `QTY` (§13.7). Carries did-you-mean fixes. |
| KL3060 | error    | semantic | Realtime/RPC on the GitHub backend (v3.7): `LIVE` or `ROWCALL` on a GitHub table — switch the table to `SUPABASE` or remove the prop (§13.7). |
| KL3061 | error    | semantic | Payment problem (v3.7): provider not `"stripe"`, a `LINK` that is not a Stripe Payment Link URL, a malformed amount, a `PAYBUTTON` with no `PAYMENT`/`LINK`, or `AMOUNT` naming no field (§13.7). |
| KL3062 | warning  | semantic | Asset problem (v3.7): a referenced local image has no entry in the asset manifest (run `kelik assets`); the original image is used meanwhile (§7.9). |
| KL3063 | error    | semantic | Relation problem (v3.8): a `RELATION` field names no DATA table, omits its target, relates across backends/projects, uses an invalid `ONDELETE` mode or `SETNULL` while `REQUIRED`; or a `DATATABLE JOIN` names a target the table does not relate to, or a field the target does not declare (§13.8). |
| KL3064 | error    | semantic | Permission/ownership problem (v3.8): `OWNER` on the GitHub backend, multiple `OWNER` fields, `OWNER REQUIRED` with queue submissions, `PERUSER` without `ENCRYPTED`/`OWNER`/a server backend or on a queue table, `PERMIT` naming an undeclared role or actor, `owner-row` permits without an `OWNER` field, invalid `ROLES` (§13.8). |
| KL3065 | error    | semantic | Backend-logic problem (v3.8): a `FUNCTION` without a known `TABLE`, a duplicate function name, an invalid `AUTH`, an `ON … CALL` naming an unknown table or function, a `SCHEDULE` with an invalid cron expression or unknown `CALL` target (§13.8). |
| KL3066 | error    | semantic | API/query problem (v3.8): an `API` line naming an unknown or GitHub-backend table, a duplicate `API` declaration, or a `DATATABLE PAGE`/`SEARCH`/`SORT` that is invalid (page size outside 1–500, unknown field, bad direction) (§13.8). |
| KL3070 | error/warning | expand | Component problem (v3.8): `USE` names no declared `COMPONENT` (error, did-you-mean fix), a `COMPONENT` is declared twice or has an empty template (error), or a `COMPONENT` is never used (warning) (§13.9). V3.10: also covers installed registry components — a recorded component file missing or unparsable (error), a duplicate installed component (error), and a page `COMPONENT` overriding an installed one (warning) (§13.12). |
| KL3071 | error | expand | Component prop problem (v3.8): `USE` sets an undeclared prop or omits a `REQUIRED` one, a `PROP` name is invalid/duplicated, or a `{{placeholder}}` names no declared `PROP` (§13.9). Prop names are identifiers (start lowercase, then letters/digits/`_`); hyphenated names and names colliding with body commands (`button`, `text`, …) are invalid because a `USE` line could never set them. |
| KL3072 | error | expand | Component expansion problem (v3.8): a component (indirectly) `USE`s itself or nests deeper than 16 levels, a template has more than one `SLOT`, or `USE` provides slot children to a component without a `SLOT` (§13.9). |
| KL3073 | error | semantic | MySQL/PostgreSQL configuration (v3.8): a `MYSQL`/`POSTGRES` table has no generated-API base URL, or the URL is not https (loopback http allowed for development). Database connection strings are never valid here (§13.9). |
| KL3074 | error | semantic | MySQL/PostgreSQL privacy/submit (v3.8): a `PUBLIC` table declares `PRIVATE` fields, `SUBMIT "pr"` on a SQL backend, or `ENCRYPTED` queue submissions without a `SEALKEY` (§13.9). |
| KL3075 | error | semantic | `DATASTATS` problem (v3.8): no statistic requested (`SUM`/`COUNT`/`RECENT`), `SUM` names an unknown or non-numeric field, or `COUNT`/`RECENT` is not `TRUE`/`FALSE` (§13.9). |
| KL3077 | error | semantic | `RECORD` value does not match its declared `FIELD` type (v3.10): malformed number/date/url/image/email/tel/money/bool value, an empty `RELATION`, an `OWNER` field set from source, or a `PRIVATE`/`ENCRYPTED` field seeded from source (§13.5). Carries a fix. |
| KL3078 | error | semantic | `RECORD` omits a `REQUIRED` field, or sets it empty (v3.10) (§13.5). Carries an insert-placeholder fix. |
| KL3079 | error | semantic | `RECORD` sets a field the table does not declare (v3.10) (§13.5). Carries a rename/remove fix. |
| KL3080 | warning | semantic | Untyped DATA (v3.10): a `DATA` table has `RECORD`s but no `FIELD` declarations, so records cannot be type-checked. Add `FIELD` lines (§13.5). |
| KL3081 | error | semantic | `RECORD` value is not one of the declared `CHOICE`/`ENUM` values (v3.10) (§13.5). Carries a closest-value fix. |
| KL3082 | error | semantic | `RECORD` sets the same field twice (v3.10) (§13.5). Carries a remove-line fix. |
| KL3083 | error | semantic | Field-reference type mismatch (v3.10): a `DATATABLE FILTER` value does not fit the declared field type, or a `status` filter is not `pending`/`approved`/`rejected`/`paid` (§13.5). Carries a fix. |
| KL3084 | warning | semantic | Form label unusable (v3.10): an `INPUT` `NAME` is present but empty, blank or symbol-only, so the field has no usable label (§7.8). Carries a fix. |
| KL3085 | error | semantic | Request budget exceeded (v3.10): the page loads more external requests than its `REQUESTS` budget allows; the offending URLs are named (v3.20) (§6.7). |
| KL3086 | warning | semantic | Budget exceeded but explicitly relaxed (v3.10): the byte or request budget is over, with a `RELAXED` reason recorded in the proof (§6.7). |
| KL3087 | error | semantic | Invalid `REQUESTS` format (v3.10): expected a count such as `"2"` (§6.7). Carries a fix. |
| KL3088 | error | semantic | `RELAXED` without a reason (v3.10): `RELAXED` must carry a non-empty reason string (§6.7). Carries a fix. |
| KL3089 | error | semantic | Form field flows nowhere (v3.10): in a form with declared `DESTINATION`s, an `INPUT` has no `SEND` routing (§10.4). Carries an insert fix. |
| KL3090 | error | semantic | Form field sent to an undeclared destination (v3.10): `SEND` names no declared `DESTINATION`, or `SEND` appears on an `INPUT` outside a `FORM` (§10.4). Carries a fix. |
| KL3091 | error | semantic | Invalid `DESTINATION` (v3.10): duplicate or reserved name, bad slug, or an endpoint that is not `"web3forms"` or an https URL (§10.4). Carries a fix. |
| KL3092 | warning | semantic | Unused `DESTINATION` (v3.10): a declared destination receives no fields (§10.4). |
| KL3093 | error | semantic | Invalid colour value (v3.10): a colour property (or gradient stop, border or shadow colour) is not a valid `#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`, `rgb()`/`rgba()`/`hsl()`/`hsla()`, or named colour — `"#0B6E4"` is an error, never passed through (§6.4). Carries a repair fix. |
| KL3094 | error | semantic | Broken local link (v3.10): a `LINK`/`ACCENT` target names a local page that is not in the project's known page set (§6.3). Carries a did-you-mean fix. |
| KL3100 | error | semantic | Unknown EFFECT kind or option (v3.11, §13.14). Carries a did-you-mean fix. |
| KL3101 | error | semantic | Invalid EFFECT option value: COUNT, COLOR, SPEED, STAGGER, DEPTH, ANGLE or gradient stops out of range/malformed (v3.11). |
| KL3102 | error | semantic | Particle budget exceeded: COUNT over 160 per effect or 320 per page without RELAXED (v3.11). |
| KL3103 | warning | semantic | Particle budget relaxed with a stated reason; the reason is recorded in the proof (v3.11). |
| KL3104 | error | semantic | RELAXED without a reason on an over-budget EFFECT PARTICLES (v3.11). |
| KL3105 | error | semantic | EFFECT outside a host container (SECTION/HEADER/FOOTER/DIV) (v3.11). |
| KL3106 | error | semantic | Duplicate EFFECT kind on one container (v3.11). |
| KL3107 | warning | semantic | Dead effect: nothing for the effect to animate (v3.11). |
| KL3108 | error | semantic | Gradient stop fails contrast against the host text colour; carries a passing-shade fix (v3.11). |
| KL3109 | error | semantic | Invalid COUNTER: non-numeric value, DURATION outside 0–10000 or DECIMALS outside 0–3 (v3.11, §13.15). |
| KL3110 | error | semantic | Invalid video option: LIGHTBOX/ONVIEW not boolean, BYTES/VIDEOBYTES not an integer, VIDEOBG misplaced or VIDEOPOSTER without VIDEOBG (v3.11). |
| KL3111 | warning | semantic | Declared video size over the 6 MB budget (v3.11). |
| KL3112 | error | semantic | TABS AUTO outside 2000–60000 ms (v3.11). |
| KL3113 | error | semantic | Wizard structure invalid: STEPS needs ≥2 STEPs, fields outside STEPs, submit outside the last STEP, STEP outside a wizard form, or PILLS with fewer than two options (v3.11). |
| KL3114 | error | semantic | MEGA off NAV, mega nav without links, or FEATURED outside a mega nav (v3.11). |
| KL3115 | error | semantic | Sticky-split invalid: STICKY "split"/SPLIT off SECTION, or fewer than two children (v3.11). |
| KL3116 | error | semantic | CONSENT/BACKTOTOP invalid: duplicates, or PRIVACYURL not a valid URL (v3.11). |
| KL3117 | error | semantic | STEPS/MOSAIC invalid: empty, untitled step, or non-IMAGE mosaic child (v3.11). |
| KL3118 | error | semantic | HOVERREVEAL without exactly one CARDOVERLAY child, or CARDOVERLAY outside a hover card (v3.11). |
| KL3119 | error | semantic | PEEK off CAROUSEL (v3.11). |
| KL3120 | error | semantic | REVEAL WORDS host has no leaf text child to reveal (v3.11). |
| KL3121 | error | semantic | BIND names an undeclared DATA table (v3.12, §13.16). |
| KL3122 | error | semantic | BIND TEMPLATE placeholder names no FIELD on the bound table (v3.12). |
| KL3123 | error | semantic | Live binding has no resolvable public read URL (v3.12). |
| KL3124 | error | semantic | BIND placeholder references a PRIVATE/ENCRYPTED/OWNER/PASSWORD field (v3.12). |
| KL3125 | error | semantic | Live read is not public: GitHub repository not recorded public, or Supabase/SQL table without PUBLIC TRUE (v3.12). |
| KL3126 | error | semantic/parser | Invalid BIND template: empty, disallowed node, placeholder in a non-placeholder prop, or TEMPLATE outside BIND (v3.12). |
| KL3127 | error | semantic | Invalid LIVE value, or REFRESH outside 0 / 15–3600 seconds (v3.12). |
| KL3128 | error/warning | semantic | Live table without a FIELD schema (error); live table without a RECORD snapshot or never bound (warning) (v3.12). |
| KL3129 | error | semantic | BIND inside FORM (v3.12). |
| KL3130 | error | project | Invalid blog configuration in kelik.json (v3.13, §13.17). |
| KL3131 | error | semantic | Invalid PUBLISHED date: HEAD PUBLISHED is not an ISO date/datetime (v3.13). |
| KL3132 | error | blog | Invalid blog post: missing/duplicate slug, cover without alt text, over-length field, or unknown field (v3.13). |
| KL3133 | error | media | Media problem: rejected upload, missing file, or delete refused because the image is in use (v3.13). |
| KL3134 | error | extensions | Extension install/settings/insert refused: the change failed the build gate and was rolled back (v3.13). |
| KL3135 | error | themes | Theme palette cannot reach WCAG AA contrast on every pair; nothing was applied (v3.13). |
| KL3136 | error | blog | Unpublished-post leak guard: a draft or scheduled post appears in published output (v3.13). |
| KL3137 | error | semantic | DATA LOCAL misuse: LIVE, PRIVATE/ENCRYPTED fields, or a data view on a LOCAL table (v3.13). |
| KL3140 | error | project | Database secret in kelik.json "database" (password/service key/token) — secrets live server-side only (v3.14, §13.18). |
| KL3141 | error | project | Invalid database table prefix: letters/numbers/underscores only, max 32, starting with a letter or underscore (v3.14). |
| KL3142 | error | database | Database connection refused or unreachable at install/test time, with a plain-language reason (v3.14). |
| KL3143 | error | database | Destructive database change refused: installs and migrations are additive only (v3.14; internal guard). |
| KL3144 | error | database | Backend switch verification failed: copied rows did not match the original; the site stays on the old backend (v3.14). |
| KL3145 | error | database | Database not configured: the chosen backend's connection is missing (v3.14). |
| KL3150 | error | extensions | Invalid extension manifest: kelik-extension.json missing, not JSON, wrong manifestVersion, or a forbidden __proto__/constructor/prototype key (v3.15, §13.19). |
| KL3151 | error | extensions | Invalid extension identity: name not a lowercase slug, version not MAJOR.MINOR.PATCH, or author/description/category/minKelik/license malformed (v3.15). |
| KL3152 | error | extensions | Invalid extension components: empty/duplicate component list, missing or unparsable component file, declared name mismatch, or an undeclared .kelik file in the package (v3.15). |
| KL3153 | error | extensions | Invalid extension setting: unknown component/prop, bad type, CHOICE without choices, invalid default, or an undeclared {{prop}} placeholder (v3.15). |
| KL3154 | error | extensions | Invalid extension data schema: bad table/field name or type, CHOICE fields without choices, seed rows using undeclared fields (v3.15). |
| KL3155 | error | extensions | Unsafe extension package: forbidden file types (no code ships), path traversal, symlinks, duplicate entries, or size/count limits exceeded (v3.15). |
| KL3156 | error | extensions | Forbidden construct: plugin: commands, INCLUDE, PLAYGROUND, CALL, PAYBUTTON, budget RELAXED, USE of unshipped components, or non-https/mailto/tel URL schemes (v3.15). |
| KL3157 | error | extensions | Permission audit failure: a component touches data, form destinations, external hosts, live refresh or particle budgets its manifest does not declare — including read-only declarations that write (v3.15; declared-but-unused permissions warn). |
| KL3158 | error | extensions | Extensions registry problem: invalid marketplace index, non-https package URL, failed download, or bytes not matching the pinned sha256 hash (v3.15). |
| KL3159 | error | extensions | Extension install refused: permissions not approved, community package not acknowledged, gauntlet or build-gate failure, downgrade, or same version with different bytes than the pinned hash — the site is unchanged (v3.15). |
| KL3160 | error | parser | Invalid shop structure: SHOP holds PRODUCT/DISCOUNT/SHIPPING/TAX/CHECKOUTFIELD/FXRATE only, or a missing quoted SKU/code/id (v3.17, §13.21; extended v3.19 §13.23). |
| KL3161 | error | semantic | Invalid product: missing NAME/PRICE, malformed PRICE/STOCK, duplicate SKU (v3.17). |
| KL3162 | error | semantic | Price guarantee: CHECKOUTPRICE differs from PRICE — shown price must equal charged price (v3.17). |
| KL3163 | error | semantic | Invalid checkout route: STRIPE/PAYPAL link, WHATSAPP number or ORDERS endpoint malformed (v3.17). |
| KL3164 | error | semantic | Dead checkout: no products, or no checkout route (v3.17). |
| KL3165 | error | semantic | Invalid discount: exactly one of PERCENT/AMOUNT, unique codes (v3.17). |
| KL3166 | error | semantic | Secret key in SHOP config: secret keys stay in the merchant's own backend; only hosted links/publishable keys in a site (v3.17). |
| KL3167 | error | semantic | Invalid variable product: ATTRIBUTE/VARIATION options, duplicate variation SKU, malformed variation PRICE/STOCK (v3.19, §13.23). |
| KL3168 | error | semantic | Invalid shipping method: NAME/TYPE/money/country codes, weight method without PERKG (v3.19). |
| KL3169 | error | semantic | Invalid tax setup: TAX NAME/RATE/country codes, TAXDISPLAY not incl/excl (v3.19). |
| KL3170 | error | semantic | Invalid checkout field: LABEL/TYPE/select OPTIONS (v3.19). |
| KL3171 | error | semantic | Invalid display currency: FXRATE ISO code/SYMBOL/RATE, CURRENCYCODE (v3.19). |
| KL3172 | error | semantic | Invalid product extra: sale window/price, WEIGHT, TYPE/TAXSTATUS, grouped/external/linked SKUs, downloadable delivery (v3.19). |
| KL3177 | error | semantic | Invalid QUERY loop: LIMIT outside 1–100, SORT outside date/title/price, ORDER outside asc/desc, SORT field missing on the source, or LIVE/REFRESH on a compile-time QUERY (§13.29). |
| KL3185 | error | semantic | Invalid AGENT task (3.20.41): missing/invalid task name, missing or overlong GOAL, ALLOW naming an unknown tool or a forbidden payment/login/password tool, MAXSTEPS outside 1–40, CONFIRM outside risky/always, or an unknown/duplicate prop (§13.31). |
| KL3095 | warning | semantic | Unverified local link (v3.10): a local page target could not be verified because the compile context knows only part of the page set (e.g. single-file compile) (§6.3). |
| KL4001 | error    | project  | `kelik.json` cannot be read or is not valid JSON. |
| KL4002 | error    | project  | Invalid field value in `kelik.json`. |
| KL4080 | error    | registry | Registry transport problem (v3.10): invalid registry URL, a non-https registry URL (http is allowed only for localhost), or a failed registry fetch (§13.12). |
| KL4081 | error    | registry | Invalid registry index or component source (v3.10): the index fails schema validation, or a component file does not parse as `COMPONENT` blocks / declares a different component than the index promises. Nothing is installed (§13.12). |
| KL4082 | error    | registry | Unknown component name in the chosen registry (v3.10) (§13.12). |
| KL4083 | error    | templates | Template problem (v3.10): unknown template name, or `kelik new` target directory is not empty without `--force` (§13.12). |

Diagnostic *codes* are locale-independent; diagnostic *messages* may be
localised with `--lang` (§13.1). Localisation replaces only the message
text (instance detail is preserved) and adds `lang`/`fallback` fields to
JSON output — codes, spans, severities and fixes never change, so tooling
keyed on `code` is unaffected by locale.

Diagnostics render in the classic compiler format with the offending source
line and a caret span:

```
index.kelik:14:5: error KL3002: IMAGE is missing required property SOURCE
    IMAGE
    ^^^^^
```

---

## 9. Syntax decisions log

Each decision below is part of the v1.0 language. Changing one is a
breaking change (§12).

1. **Line-oriented syntax.** One command per line; line ends are tokens.
   *Rationale:* the language's readers are non-programmers; "one line, one
   thing" needs no explanation, and error spans point at whole lines.
2. **`//` line comments.** *Rationale:* the prototype translator had no
   comments, which made annotated examples impossible. `//` is familiar
   from many languages and cannot be confused with Kelik content, since
   URLs appear only inside strings.
3. **Keywords case-insensitive, canonical UPPERCASE.** *Rationale:*
   beginners should not be punished for `Page` vs `PAGE`; a single
   canonical form keeps examples and formatted output uniform.
4. **No numeric literals.** Sizes and counts are strings (`"16px"`).
   *Rationale:* CSS values carry units; a bare number would need a unit
   system. Strings pass CSS values through unchanged on both targets.
5. **Double-quoted strings only, three escapes** (`\"`, `\\`, `\n`).
   *Rationale:* one quoting rule, minimal escape surface. Other escapes
   warn (KL1003) instead of failing, so `\t` in pasted text degrades
   gracefully.
6. **Strings cannot span lines.** *Rationale:* keeps the line-oriented
   model intact; `\n` covers intentional line breaks in text.
7. **Named closers for top-level blocks** (`END HEAD`, `END BODY`, …);
   bare `END` allowed for inner blocks, named form must match.
   *Rationale:* long pages stay navigable — the reader can see which block
   a closer ends — while short inner blocks stay terse.
8. **`BUTTON` has an inline form** (`BUTTON "Learn More"`).
   *Rationale:* the common case (a labelled button with no action) should
   be one line, like the leaf commands.
9. **`TEXT` is overloaded** as a leaf command and a property name.
   *Rationale:* `TEXT "…"` reads naturally in both roles; context
   disambiguates without new vocabulary.
10. **Style rules use the element keyword as selector** (`BUTTON … END`
    inside `STYLE`). *Rationale:* no selector syntax to learn; the author
    styles "the button" by naming it.
11. **`SCRIPT` is reserved and inert in v1.0.** *Rationale:* the block
    exists in the language's surface from the start so a future scripting
    feature needs no new syntax, while v1.0 keeps a zero author-code
    security surface (§11).
12. **Unknown words lex as identifiers, not lexer errors.**
    *Rationale:* a mistyped command (`HEDER`) deserves a semantic error
    with a suggestion (KL3001), not a raw "unexpected character".
13. **The lexer guarantees a terminated final line** (synthetic `Newline`
    before `EOF`). *Rationale:* the parser treats every line uniformly;
    a missing trailing newline in a file is never an error.
14. **`ALT` is required on `IMAGE`** (may be `""`). *Rationale:*
    alternative text is how the mirror, screen readers, and search
    engines understand images; requiring the author to write it — even
    empty — makes the choice conscious.
15. **`data:` URLs are rejected.** *Rationale:* they bloat single-file
    output and are a script-injection vector; external or relative image
    URLs cover the legitimate cases.
16. **One `PAGE` per file; multi-page sites are projects** (§10).
    *Rationale:* one file = one page keeps the mental model and the
    output mapping trivial.
17. **Indentation is insignificant.** *Rationale:* whitespace-sensitive
    syntax punishes exactly the beginners Kelik is for. Indentation is
    encouraged for readability and enforced by formatters, not the parser.
18. **Duplicate properties: first wins, with a warning.**
    *Rationale:* matches the AST's lookup rule and CSS's forgiving
    spirit; the warning tells the author one of the two is dead.
19. **Canvas renders with a semantic mirror; HTML is the default
    target (2.0).** (§7.1.1, §7.3.) *Rationale:* the 1.0 direction —
    output containing no HTML/CSS content elements, kept indexable and
    accessible by the mirror — remains available as an explicit
    choice. External review showed defaulting to it imposed canvas's
    costs on every page and overstated its SEO position; 2.0 makes
    the native, smallest, zero-hidden-text-risk target the default
    and canvas opt-in via `TARGET "canvas"`. Supersedes the 1.0 form
    of this decision ("canvas is the primary target").
20. **No raw-HTML escape hatch.** There is no way to embed arbitrary HTML
    or CSS in a Kelik program. *Rationale:* an escape hatch would void
    the safety guarantees of §11 and the mirror's anti-cloaking rule.
21. **Tutorial layout is language, not convention (v1.1).** `SIDEBAR`,
    `CODE`, and `ROW`/`CELL` tables are first-class commands rather than
    `DIV` recipes. *Rationale:* documentation sites are Kelik's flagship
    use case; the canvas engine can only do two-column layout, code
    boxes, and proportional tables if the language names them.
22. **Placement problems warn, never blank the page (v1.1).** Misplaced
    `CELL`/`ROW`/`SIDEBAR` content is KL3020 (warning) with a rendering
    fallback. *Rationale:* a beginner's slightly-wrong table should still
    show its text while the diagnostic teaches the right shape.
23. **`BUTTON VARIANT "dark"` is a fixed colour, not a style lookup
    (v1.1).** The dark variant is always `#282A35` with white text.
    *Rationale:* "dark" must mean the same thing on every page and both
    targets; authors wanting another colour restyle `BUTTON` itself.
24. **Budget units are decimal (v1.2).** `1KB = 1000 bytes`.
    *Rationale:* page weight is quoted decimally by browsers, hosts and
    performance tools; binary units remain available as `KiB`/`MiB` for
    authors who mean them.
25. **The proof record is always embedded (v1.2).** There is no opt-out.
    *Rationale:* a proof that can be switched off proves nothing about
    the pages that matter; the record's ~1.1 KB cost is measured and
    reported instead of hidden, and the budget contract counts it.
26. **Target selection is explicit, then page, then html (v2.0).**
    CLI/project target beats `HEAD TARGET`, which beats the `html`
    default (§7.3); an invalid `TARGET` is KL3024, never a silent
    guess. *Rationale:* a page should be able to pin its rendering
    in source (so recompiling a canvas site keeps its look), while
    tooling retains the final say; 1.x files without `TARGET` keep
    compiling and are told exactly what changed (`kelik migrate`).
27. **Reader view renders the mirror, never a copy (v2.0).** The
    canvas target's text fallback is the single mirror node shown
    visibly (§7.1.5). *Rationale:* a second, divergent text copy
    would void the anti-cloaking rule and the proof's
    mirror-equivalence claim; one source keeps both true by
    construction.
28. **Indexability is claimed; ranking equivalence is measured, not
    claimed (v2.0).** (§7.1.3.) *Rationale:* the mirror makes canvas
    pages indexable — a verifiable property of the document. Whether
    search engines treat mirror content like HTML content is an
    empirical question; Kelik ships the measurement protocol
    (`examples/seo-test/`) instead of an assertion.
29. **Click-to-Edit round-trips through source spans, text-only
    (v2.1).** (§7.1.9.) An edit page embeds its source and a span
    map; a commit replaces exactly one string literal and shifts
    later spans, so the downloaded source is always a valid Kelik
    program whose recompile is the source of truth. *Rationale:*
    editing the drawn page is only trustworthy if the round-trip
    back to source is mechanical and lossless — a visual editor
    that regenerates source from a scene would lose comments,
    formatting, and anything the scene does not model. Text-only
    v1 keeps the invariant trivially: one literal in, one literal
    out, everything else byte-identical.
30. **Background bands bleed; the column is explicit (v3.0).**
    A page-flow `HEADER`/`SECTION`/`FOOTER` with a background spans
    the viewport, and the content column defaults to 860px
    (`STYLE WIDTH` overrides). *Rationale:* real sites are built
    from full-bleed bands with a centred measure; the pre-3.0 inset
    rounded band made faithful rebuilds impossible. Because this
    changes a rendering default, it is a major-version break (§12);
    nesting a band in a `DIV` is the documented inset escape.
31. **Instance props, not classes (v3.0).** A container's leading
    style lines style that one instance. *Rationale:* element rules
    alone cannot express a hero, a card and a call-to-action band on
    one page; classes would add a naming/selector system Kelik
    deliberately lacks. Leading position keeps the grammar
    unambiguous — no style-prop word can start a body command.
32. **Columns are equal-width (v3.0).** `COLUMNS` divides its width
    evenly among 2–4 columns. *Rationale:* equal columns cover the
    card/feature/price grids real pages use, keep both targets'
    geometry identical, and avoid a track-sizing language; unequal
    ratios can be added later without breaking equal pages.
33. **Slides are prop blocks (v3.0).** `CAROUSEL` contains `SLIDE`
    blocks (`SOURCE`/`ALT`/`CAPTION`) rather than `IMAGE` children
    with following `TEXT`. *Rationale:* a slide is one unit with
    required alt text and one caption; pairing an image with a
    following text node would make slide boundaries — and the
    mirror order — guesswork. The caption's `" — "` split gives a
    title without a second prop.
34. **Background images must describe themselves (v3.0).**
    `BACKGROUNDIMAGE` without `BGALT` warns KL3027. *Rationale:* a
    hero image carries meaning a screen reader cannot see; the
    mirror needs its text alternative to stay honest (§7.1.2), the
    same reasoning that makes `IMAGE ALT` required (decision 14).
35. **Gradients are the one CSS function backgrounds accept
    (v3.0).** `BACKGROUND` may be `linear-gradient(...)` with colour
    stops. *Rationale:* gradient heroes and cards are ubiquitous in
    real designs; the canvas engine parses the same restricted
    grammar it validates, so both targets render the same stops
    without opening arbitrary CSS functions.

---

## 10. Files and projects

### 10.1 Source files

Kelik source files use the extension **`.kelik`** and are UTF-8 text.
One file is one page (§9.16). Compiling `about.kelik` produces
`about.html`; an edit-mode compile (§7.1.9) produces
`about.edit.html` by default, so edit pages never overwrite the
production page by accident.

### 10.2 Project file: `kelik.json`

A project is a directory containing a `kelik.json` file. The file is
optional: a missing file means defaults apply and no diagnostic is
produced. `kelik build [dir]` compiles the project's entry file into
its output directory; single-file commands (`compile`, `check`) load
the nearest `kelik.json` (the input file's directory first, then the
working directory) for its `plugins` and `budget` defaults.

```json
{
  "name": "zee-developers",
  "entry": "index.kelik",
  "outDir": "dist",
  "target": "html",
  "budget": "20KB",
  "plugins": ["./plugins/testimonial.js"]
}
```

| Field     | Type     | Required | Meaning |
| --------- | -------- | -------- | ------- |
| `name`    | string   | no       | Project name. Default: the directory name. |
| `entry`   | string   | no       | Entry `.kelik` file `kelik build` compiles. Default: `main.kelik`, else `index.kelik` when present. |
| `outDir`  | string   | no       | Output directory, relative to the project root. Default `"dist"`. |
| `target`  | string   | no       | `"html"` or `"canvas"`. Overrides the entry page's `HEAD TARGET` in builds (§7.3). Unset: the page's `TARGET`, then `html`. |
| `budget`  | string/number | no  | Default page-weight budget, e.g. `"20KB"` (§6.7). A page `BUDGET` overrides it. |
| `requestBudget` | string/number | no | Default request budget (v3.10), e.g. `"2"` or `2` (§6.7). A page `REQUESTS` overrides it. |
| `plugins` | string[] | no       | Plugin module paths, relative to the project root (§13). |
| `data`    | object   | no       | Kelik Data connection (§13.5), written by `kelik db create`: `{ "repo": "owner/repo", "tables": { "<table>": { "visibility": "private", "submit": "pr" } } }`. Never contains secrets. Recorded visibility overrides the source `REPO` prop for KL3033. |
| `supabase` | object  | no       | Supabase connection (§13.7), written by `kelik db create --backend supabase`: `{ "url": "https://your-ref.supabase.co", "anonKey": "eyJ…" }`. The anon key is public by design (row-level security is the boundary); a service-role key here is rejected (KL3030/KL4002). Source `SUPABASE`/`ANONKEY` props win over this entry. |
| `layouts` | object   | no       | Layout name → layout file path (§10.3), e.g. `{ "main": "layouts/main.kelik" }`. Unlisted names resolve to `layouts/<name>.kelik`. |
| `tokens`  | object   | no       | Design tokens (§10.3): name → string value, referenced from any property as `TOKEN "name"`. |
| `styles`  | string   | no       | Project STYLES file (class library, §6.9), merged under page classes. |
| `pages`   | array    | no       | Multi-page build list (§10.3): `{ "file", "path", "label", "nav"? }`. `kelik build` compiles every entry; `PAGES` nav is generated from it. |
| `forms`   | object   | no       | Form delivery defaults (§10.4): `{ "web3formsKey": "…" }`. The Web3Forms access key is public by design (it routes mail; it is not a secret). |
| `components` | object | no     | Installed registry components (§13.12), written by `kelik add`: `{ "<slug>": { "version", "component", "file", "registry"? } }`. The compiler loads each recorded file from `components/` into every page's COMPONENT map. |
| `registry` | string  | no       | Component registry index URL (§13.12) used by `kelik add` without `--registry`. Must be https (http only for localhost). Unset: the registry built into the kelik package. |

Invalid JSON is KL4001; an invalid field value is KL4002. Links
between pages use ordinary relative URLs (`URL "about.html"`),
validated by the URL policy (§6.3); the compiler does not rewrite
URLs between targets. Since v3.10 the compiler also checks that a
local page link names a page the project actually builds: in
project builds (and single-file commands inside a project) the
known page set is the `pages` list — including entries with
`"nav": false` — and a link to a page outside it is **KL3094**
(error, with a did-you-mean fix). In a bare single-file compile
only the file's own page is known, so sibling links warn
**KL3095** (could not be verified) instead of erroring; external
URLs, `mailto:`/`tel:` and `#anchors` are never existence-checked,
and asset paths (images, scripts) are not page-checked. See
docs/GUARANTEES.md for the severity rules.

### 10.3 Multi-page projects: INCLUDE, LAYOUT, PAGES, tokens (3.5)

A multi-page project shares structure instead of repeating it.
Expansion runs at compile time, before semantic analysis, and is
deterministic: the same project always expands to the same page.

**`INCLUDE "partials/header.kelik"`** (body command) splices the
partial's body nodes in place. Paths resolve relative to the
including file. Includes nest; a cycle, a missing file, or nesting
deeper than 16 is **KL3038**. Diagnostics inside a partial keep
their own file and line: spans carry the partial's path, so error
output names the file the author must edit. `INCLUDE` in a file
compiled without expansion context is KL3038.

**Layouts.** A layout file declares `LAYOUT "name"` with `HEAD`,
`STYLE` and `BODY` sections; its `BODY` contains exactly one
`SLOT "content"`. A page declares `LAYOUT "main"` (page level) and
supplies `BODY` content, which replaces the slot. Merging is
page-wins: a page `HEAD` property overrides the layout's, a page
style rule property overrides the layout's per property, and
anything the page omits falls back to the layout. A layout with
zero or multiple slots, a missing layout file, or a name mismatch
is **KL3039**; a layout page without `BODY` is KL3012. Layouts do
not nest. `SLOT` outside a layout is KL3039.

**One header, one footer (3.20.13).** In a project build the
shared layout — `main` when declared, else the first declared
layout, else an on-disk `layouts/main.kelik` — is the website's
one header/footer and applies automatically to every page
(pages, posts, archive, single, 404, search, shop), whether or
not the page repeats `LAYOUT "main"`. Editing the layout once
updates every page. A page hides the shared chrome only
explicitly, with `LAYOUT "none"`. When the layout already carries
a top-level `HEADER`/`FOOTER`, a page's own top-level copy is
left out with a KL3039 warning, so chrome never doubles or
differs between pages (the current-page nav highlight is the
only per-page difference).

**`PAGES`** (body command, normally inside a layout `NAV`) expands
to one `LINK` per `kelik.json` `pages` entry with `"nav"` not
false, in list order, marking the link whose `path` matches the
page being built `ACTIVE`. Layout-authored links inside a `NAV`
are marked the same way; links elsewhere (footer quick links)
never gain `ACTIVE`. `PAGES` with no project page list is a
KL3039 warning and expands to nothing. `kelik build` compiles
every `pages` entry to its `path` (output name from the path);
`--target` and `--out` override the project target/output
directory for a second build (e.g. an HTML-target copy).

**Design tokens.** Any property value may be written
`TOKEN "brand"`; expansion substitutes the `kelik.json` `tokens`
value before analysis, so codegen only ever sees literals. An
unknown token — or any token use without a project — is
**KL3040**. The printer round-trips the `TOKEN` form, so sources
stay token-based. `TOKEN` here is a design token, unrelated to
credentials (KL3030 still rejects credential-shaped strings).

### 10.4 Form delivery (3.5)

`FORM` leading properties configure real delivery:

```kelik
FORM "Enquiry"
    ACTION "web3forms"
    KEY "…"            // or kelik.json forms.web3formsKey
    SUBJECT "New enquiry"
    SUCCESS "…"        // optional; shown only on confirmed 2xx
    ERROR "…"          // optional
    INPUT …
    BUTTON
        TEXT "Send"
        ACTION "SUBMIT_FORM"
    END
END
```

`ACTION "web3forms"` posts JSON to `https://api.web3forms.com/submit`
with the access key; any other `ACTION` must be an `https://`
endpoint (`http://localhost` is allowed for tests). Submission is
a `fetch` POST with a loading state; **success is shown only after
a confirmed 2xx response** (for Web3Forms, its JSON `success` flag
must not be false). Every form carries a `botcheck` honeypot
checkbox: a filled honeypot is silently dropped (bots see the
success text; nothing is sent). A form with no `ACTION`, or a
Web3Forms form whose key is missing or still a placeholder
(`REPLACE…`, `your_…`, `placeholder`, `changeme`), is
**unconfigured**: it warns **KL3041** at compile time and at
runtime tells the visitor honestly that the form is not connected
— it never fakes a successful send. A non-https endpoint is a
KL3041 error. Both targets behave identically; the canvas mirror
form carries the same endpoint attributes, honeypot and status
line, so Reader-view submissions deliver too. The proof record
claims each form's endpoint hosts, configured count and honeypot
field; `kelik verify` checks them (`form-endpoint` claim).

**Declared destinations and field routing (v3.10).** A form may
declare named destinations and route each field to them:

```kelik
FORM "Enquiry"
    DESTINATION "crm" "https://hooks.example.com/crm"
    DESTINATION "email" "web3forms"
    KEY "…"
    INPUT
        TYPE "EMAIL"
        NAME "Email"
        SEND "crm,email"
    END
    INPUT
        TYPE "TEL"
        NAME "Phone"
        SEND "crm"
    END
END
```

`DESTINATION "name" "endpoint"` names an endpoint: `"web3forms"`
(the preset, using the form `KEY`) or an https URL (`http://`
loopback allowed). Names are lowercase slugs; `"action"` is
reserved. `SEND "a,b"` on an `INPUT` routes that field to the
named destinations. Declaring any `DESTINATION` (or any `SEND`)
puts the form in **checked-routing mode**, and the compiler then
rejects, with coded diagnostics: a field with no `SEND` (**KL3089**
— collected data must flow somewhere declared), a `SEND` naming
no declared destination (**KL3090**), and a malformed
`DESTINATION` (**KL3091**); a destination receiving no fields
warns (**KL3092**). A form that also sets `ACTION` gains an
implicit destination named `"action"` for that endpoint. Forms
without `DESTINATION`/`SEND` keep the legacy behaviour above
unchanged.

At runtime each destination receives a POST containing **only**
its routed fields (the Web3Forms access key and subject are added
only for `web3forms` destinations); success is shown only when
every destination confirms 2xx. The honeypot behaviour is
unchanged. Routing needs the JavaScript runtime: a checked-routing
form emits no native `action` attribute (a native post would send
every field to one endpoint, breaking the checked routing), so
without JavaScript the form cannot deliver — Reader-view canvas
mirror forms carry the routing data but no field names, so they
cannot leak fields either. The proof record claims the routed
destinations (`forms.destinations`: name, endpoint host, field
names); `kelik verify` re-derives them from the emitted document
(`form-destinations` claim). What is tracked is exactly this:
form fields → declared destinations. There is no general dataflow
analysis beyond forms, and nothing about what an endpoint does
after receiving a submission is checked (docs/GUARANTEES.md).

### 10.5 Integrations: ANALYTICS and BUSINESS (3.5)

`ANALYTICS "G-XXXX"` in `HEAD` injects the standard GA4 `gtag`
snippet (measurement id validated as `G-[A-Z0-9]{4,}`).
`ANALYTICS "vercel"` (3.20.3) injects the Vercel Web Analytics
and Speed Insights first-party deferred scripts
(`/_vercel/insights/script.js`,
`/_vercel/speed-insights/script.js`) — cookieless, enabled in
the Vercel project dashboard. Anything else is **KL3042**. With
a CONSENT banner both providers load only after Accept. Kelik
emits no other trackers, and the proof record claims the
provider so `kelik verify` checks the snippet is present.

A page-level `BUSINESS` block emits schema.org JSON-LD:

```kelik
BUSINESS
    TYPE "DrivingSchool"   // default LocalBusiness; allowlisted
    NAME "WH Driving School"   // required
    PHONE "07729 820644"
    EMAIL "…"
    URL "https://…"
    AREA "Luton, Dunstable"    // comma list → areaServed
    HOURS "Mo-Sa 08:00-20:00"  // schema.org openingHours format
    PRICE "££"
END BUSINESS
```

`TYPE` must be an allowlisted schema.org local-business type;
`NAME` is required; `PHONE`/`EMAIL`/`HOURS`/`URL` are format
checked (**KL3042**). The JSON-LD is emitted with sorted keys and
`<` escaped, identically on both targets. Proof claims record the
analytics id and business type/name; `kelik verify` checks them
(`integrations` claim). Kelik never invents business facts: what
is not declared is not emitted.

---

## 11. Security rules

Kelik output must be safe to serve even when the author pastes untrusted
text into a program. These rules are normative for code generation.

1. **No author code execution.** Kelik v1.0 has no scripting surface:
   `SCRIPT` is inert (§6.6), and generated JavaScript contains no `eval`,
   no `Function` constructor, and no code derived from author strings.
   Author text enters generated code only as string data.
2. **Escaping, always.** On the HTML target and in the canvas target's
   mirror, author text is HTML-escaped (`&`, `<`, `>` in text; plus `"`
   in attribute values). In generated JavaScript, author strings are
   emitted as properly escaped string literals. Runtime DOM updates use
   `textContent`, never `innerHTML` with author data.
3. **URL validation.** Every URL passes the allowlist of §6.3 before
   emission, on both targets and in the mirror. Control characters are
   stripped before the scheme check so `java\tscript:`-style smuggling
   cannot pass.
4. **Style-value validation.** Style values containing `<`, `>`, `{`,
   `}`, or `;` are rejected (KL3019), so a value cannot break out of its
   CSS declaration or the `<style>` element.
5. **JSON-LD safety.** The JSON-LD block is generated from `HEAD` values
   with JSON string escaping, and any `</` sequence in a value is escaped
   so it cannot terminate the `<script>` element early.
6. **Mirror integrity.** The mirror is generated from the same AST walk
   as the canvas scene (§7.1.2); the anti-cloaking rule is enforced by
   construction, not by author discipline.
7. **Edit-mode data is inert.** A Click-to-Edit page (§7.1.9) embeds
   its `.kelik` source and span map as JSON string data (escaped
   like all generated JS data, rule 2); the edit runtime contains
   no `eval` and treats edited text as data — a commit only ever
   replaces a string literal in the embedded source, with §3.3
   escaping, so edited text cannot inject markup, script, or
   Kelik structure into the downloaded source. The Save download
   is a plain-text `.kelik` file produced locally (Blob URL); the
   edit runtime makes no network requests. Edit pages do expose
   their full source to anyone who opens them — that is their
   purpose as authoring artifacts (§7.1.9 limits).
8. **Preview sandboxing.** Tooling that previews compiled output (e.g.
   Kelik Studio) must render it in a sandboxed frame: an `<iframe>` with
   `sandbox="allow-scripts"` and **without** `allow-same-origin`, so
   previewed code runs with an opaque origin and cannot reach the host
   application's storage, cookies, or DOM. Generated pages themselves
   need no special serving headers, but hosts may add a
   `Content-Security-Policy` of `default-src 'none'; script-src
   'unsafe-inline'; style-src 'unsafe-inline'; img-src http: https: data:`
   — generated pages make no other requests (§7.4).

---

## 12. Versioning

- The language is versioned `MAJOR.MINOR` (this document: **3.8**). The
  compiler is versioned with semantic versioning; compiler 3.8.0
  implements language 3.8.
- **Language 3.8 is an additive minor release (Website Builder +
  full-stack data).** It adds `COMPONENT`/`USE` reusable
  parameterised templates with one `SLOT` (KL3070–KL3072),
  `DATASTATS` aggregate panels (KL3075), MySQL/PostgreSQL Kelik
  Data backends behind a generated serverless API (`DATA …
  MYSQL|POSTGRES`, `ACCOUNT LOGIN "api"`, KL3073–KL3074,
  `kelik db create --backend mysql|postgres`, `kelik db user
  add`), the `kelik admin` dashboard generator, Kelik Studio
  (visual editor over the same `.kelik` source), and full-stack
  data depth: `RELATION`/`OWNER`/`PERUSER` fields, `ROLES`/
  `PERMIT`, view queries (`JOIN`/`PAGE`/`SEARCH`/`SORT`),
  `FUNCTION`/`ON … CALL`/`SCHEDULE`/`API` (KL3063–KL3066). No
  3.7 program becomes an error.
- **Language 3.7 is an additive minor release (safe interactions +
  Supabase backend).** It adds the `TABS`/`TAB`, `ACCORDION`,
  `MODAL`, `COUNTDOWN` and `OPENHOURS` constructs — interactive
  components with no arbitrary scripting — plus accessibility and
  asset-pipeline hardening, and the Supabase backend for Kelik
  Data (§13.7): `DATA … SUPABASE`, `ACCOUNT LOGIN "supabase"`,
  `SUBMIT "queue"`, `LIVE` tables, `ACTION`/`CALL` transactions,
  Stripe `PAYMENT`/`PAYBUTTON`, diagnostics KL3057–KL3061, the
  `kelik db create --backend supabase` migration generator, and
  the `data-payments` proof claim. No 3.6 program becomes an
  error.
- **Language 3.6 is an additive minor release (AI Website Generation
  Engine).** It adds the engine layer (§13.6): the `brief.json`
  format with `KB####` diagnostics, deterministic generation from
  industry packs, the repair loop over compiler machine fixes,
  deterministic visual QA, deploy helpers, and the MCP-style agent
  tool manifest. No commands, properties or `KL####` codes are
  added; generated projects declare `// kelik: 3.6`. Renderer
  tap-target CSS is strengthened (nav/brand padding, 48px form
  fields) so generated sites pass the QA thresholds.
- **Language 3.5 is an additive minor release (multi-page +
  integrations).** It adds `INCLUDE` partials (KL3038), `LAYOUT`/
  `SLOT`/`PAGES` (KL3039), design tokens `TOKEN "name"` (KL3040),
  working form delivery (`ACTION "web3forms"` or an https endpoint,
  honeypot, confirmed-2xx success; KL3041), `ANALYTICS` and the
  `BUSINESS` schema.org block (KL3042), and the `layouts`, `tokens`,
  `styles`, `pages` and `forms` fields of `kelik.json`.
- **Language 3.4 is an additive minor release (styling system).**
  It adds `STYLES`/`CLASS` with `EXTENDS` composition and
  HOVER/ACTIVE/FOCUS/MOBILE/TABLET variants (KL3043–KL3046), the
  `CLASS` property on elements, and precise style controls
  (per-side borders, letter-spacing, shadows, image aspect/position,
  form grids).
- **Language 3.3 is an additive minor release (Kelik Data).** It adds
  GitHub-as-Database (§13.5): the `ACCOUNT`, `DATA`, `FIELD`,
  `DATATABLE` and `DATAFORM` constructs, diagnostics KL3030–KL3037,
  the `kelik db create|migrate|status` commands, the `data` field of
  `kelik.json`, and `data` claims in the proof record (verified by
  `kelik verify` as `data-schema` / `data-encryption`). Pages without
  `DATA` compile byte-identically apart from proof version fields;
  no 3.2 program becomes an error.
- **Language 3.2 is a renderer release (native scroll).** No commands,
  properties or diagnostic codes are added; canvas output changes:
  the document scrolls natively (fixed viewport canvas + `body::after`
  spacer, visible-slice culling, sticky header / `CALLBAR` on an
  overlay canvas with an opaque backing strip), touch uses
  `touch-action: pan-y` with a pointer direction lock for carousel
  drags and tap suppression after scroll, the backing-store ratio is
  capped at 3, SVG images are supersampled to 512px for WebKit, and
  fixed-`HEIGHT` boxes centre content that fits instead of growing
  past their height. `grammar.json` changes only in `specVersion`.
  No existing program changes meaning; a 3.1 file compiles under 3.2
  without comment.
- **Language 3.1 is an additive minor release (mobile parity).** It
  adds the block-form heading with `ACCENT` segments (KL3028), the
  `CALLBAR` container (KL3029), block-form `CODE` with `TITLE` /
  `HIGHLIGHT`, and the `INLINE` property on `LINK`/`BUTTON`, plus
  renderer behaviour under 760px: hamburger navigation for
  `HEADER`+`NAV`, a collapsible Chapters bar for `SIDEBAR`, chip
  flow for pill/`INLINE` link runs, `COLUMNS` flow/2×2 mobile
  modes, CODE line wrapping, hero overlay anchoring, equal-height
  column cards, a uniform spacing rhythm, 48px minimum tap
  targets, and the Reader-view button's bottom-right home. No 3.0
  program becomes an error; a bare `H1`/`CODE` line now opens the
  block form (a missing `TEXT` reports KL2004 with a fix).
  Mobile constructs are documented in §13.4.
- **Language 2.3 is an additive minor release.** It adds voice- **Language 3.0 is a breaking release.** The breaking change is a
  rendering default: page-flow `HEADER`/`SECTION`/`FOOTER` elements
  with a background now bleed edge-to-edge (pre-3.0 bands were inset
  boxes), and the HTML content column defaults to 860px (pre-3.0
  HTML used 1100px; canvas already used 860px). Everything else in
  3.0 is additive: `COLUMNS`, `CAROUSEL`/`SLIDE`, container instance
  props, page-level `WIDTH`, sticky headers, hero backgrounds,
  component styling props, image radius/cover sizing, button
  variants `outline`/`pill`, pill links, and diagnostics
  KL3025–KL3027. No 2.x program becomes an error; a banded 2.x page
  renders wider, and nesting the band in a `DIV` (or setting
  `STYLE WIDTH "1100px"` for the old HTML measure) restores the old
  look. Compiling a 2.x file warns KL3016 naming this change, and
  `kelik migrate` reports it per file.

  authoring (§13.3: the `kelik voice` command, its spoken-command
  grammar, the `voiceToKelik()` API, the `KV####` voice-diagnostic
  codes, and the Kelik Studio microphone contract in
  docs/VOICE.md). Voice is an authoring tool, not a language
  change: no commands, properties or `KL####` diagnostic codes are
  added, so `grammar.json` changes only in `specVersion`; no
  existing program changes meaning and compiled output is unchanged
  apart from proof version fields. A 2.2 file compiles under 2.3
  without comment.
- **Language 2.2 is an additive minor release.** It adds EXPLAIN mode
  (§13.2: `kelik explain`, its JSON schema, and the `explain()` API) and
  the i18n mechanism (§13.1: message catalogs keyed by diagnostic code
  and explain string, `--lang` on `check`/`compile`/`explain`, additive
  `lang`/`fallback` JSON fields). No commands, properties or diagnostic
  codes are added, so `grammar.json` changes only in `specVersion`; no
  existing program changes meaning and compiled output is unchanged
  apart from proof version fields. A 2.1 file compiles under 2.2
  without comment.
- **Language 2.1 is an additive minor release.** It adds the `EDIT`
  head property, Click-to-Edit mode (§7.1.9: `--edit`, the
  `.edit.html` output name, edit-mode target selection), AST
  `textSpan`/`valueSpan` fields, and the `edit-runtime` byte part.
  No existing program changes meaning; non-edit output is
  byte-identical to 2.0 apart from proof version fields. A 2.0
  file compiles under 2.1 without comment; a 2.1 file using
  `EDIT` under a 2.0 compiler warns KL3006 (unknown property) and
  compiles without edit mode.
- **Language 2.0 is a breaking release.** The breaking change is the
  default output target: a compile with no explicit target and no
  `HEAD TARGET` produced `canvas` under 1.x and produces `html`
  under 2.0. Everything else in 2.0 is additive: the `TARGET` head
  property, diagnostic KL3024, canvas accessibility upgrades
  (reading-order focus, landmark mirror, Reader view), and
  `grammar.json`'s `defaultTarget` field. 1.2 was additive over 1.1
  (the `BUDGET`/`BADGE` head properties, proof records, `kelik
  verify`, three diagnostic codes); 1.1 was additive over 1.0
  (tutorial-layout commands, two properties, one diagnostic code).
- **1.x and 2.x files still compile under 3.0.** No older program
  becomes an error. A 1.x file without `TARGET` changes *output*
  (html instead of canvas, the 2.0 change); adding
  `TARGET "canvas"` to its `HEAD` restores the 1.x target, and the
  3.0 band/column remedies above restore the pre-3.0 geometry.
  Compiling a file that declares an older major warns KL3016 naming
  the applicable changes, and `kelik migrate` reports them per file
  (compatible, with the default-target note for 1.x files without
  `TARGET` and the layout note for 1.x/2.x files). Files declaring a
  major the compiler does not implement (e.g. 0.x or 4.x) are not
  migrated automatically.
- **Minor language versions are additive:** new commands, properties,
  actions, and diagnostic codes may be added; existing programs keep their
  meaning. New diagnostic codes take the next free number in their range.
- **Major language versions may break:** removing or changing a command,
  property, a default, or any decision in §9 requires a major version bump.
- Diagnostic codes are never reused or renumbered within a major version,
  so tooling and documentation can rely on them.
- A file declares the language version it targets with a
  `// kelik: X.Y` header (§4.1 item 7). A compiler warns (KL3016) when
  the declared major differs from its own, or the declared minor is
  newer than it implements; older minors of the same major compile
  without comment.
- Deprecated features (none so far) are announced in a minor version,
  keep working with a warning for at least one minor cycle, and are
  removed only in a major version.

---

## 13. Agent-facing artifacts

Kelik is designed to be written and maintained by AI agents as well as
people. The following artifacts are part of the language's definition;
this section states their contract. (The artifacts themselves live
alongside this specification in the compiler repository.)

- **`grammar.json`** — a machine-readable definition of the language:
  the keyword table (§3.2), the EBNF productions (§4), per-block property
  tables with required flags and value kinds (§6.2, §6.4), the URL and
  action policies (§6.3, §6.5), the output targets with the default
  target (§7.3), and the diagnostic code table (§8). It is
  generated from the same source of truth the semantic analyzer uses, so
  the machine-readable and human-readable definitions cannot drift apart.
  Where `grammar.json` and this document disagree, this document wins and
  the discrepancy is a bug.
- **Structured diagnostics.** Every diagnostic is available as JSON:
  `{ "severity", "code", "message", "line", "column", "endLine",
  "endColumn", "fix"?, "lang"?, "fallback"? }`. The `lang`/`fallback`
  fields appear only for localised output (§13.1); English JSON is
  byte-identical in shape to 2.1. Codes are the stable KL codes of §8. Where a
  mechanical fix exists (a mistyped command, a missing required
  property, an invalid `TARGET`), `fix` carries `{ description, edits }`
  in machine-applicable form (apply edits in reverse document order,
  then recompile).
- **AST as JSON + source printer.** The AST (§5) serializes to JSON
  losslessly, and the source printer renders an AST back to canonical
  Kelik source (uppercase keywords, one command per line, standard
  indentation). Round-tripping source → AST → source → AST is stable:
  the second AST equals the first.
- **Deterministic output.** Compiling the same source with the same
  compiler version and options produces byte-identical output. Code
  generation uses no timestamps, random values, or environment-dependent
  ordering. This makes compiled output diffable and cacheable.
- **Proof records and verification (v1.2).** Every emitted document
  embeds the proof record of §7.5, and `kelik verify` recomputes it
  from the file (§7.6). Agents can therefore check a compiled page —
  its weight, its budget compliance, its mirror equivalence — without
  trusting the build that produced it.
- **Programmatic API.** The compiler exposes a `compile(source, options)`
  function returning `{ output, diagnostics, ast }` without touching the
  filesystem, so agents and editors can compile in-process.
- **Edit spans (v2.1).** `compile(source, { edit: true })` returns
  the edit span map (`editSpans`: box id, kind, offsets,
  line/column, current text) alongside `edit`/`editNote`, and the
  span-replacement helpers (`applySpanEdit`, `escapeKelikString`,
  `unescapeKelikLiteral`) are exported, so agents and editors can
  perform the same lossless text edits the browser runtime does
  (§7.1.9) and recompile to verify.
- **Agent documentation.** `docs/AGENTS.md` (how to work on the compiler),
  `llms.txt` (index of documentation for language models), and a one-screen
  language card (the whole language on one page: commands, properties,
  actions, error codes) accompany this specification.
- **Migration.** `kelik migrate <file>` reports the spec version a
  file declares and what moving to the compiler's version means: for
  1.x files under 2.0 it reports compatibility plus the
  default-target change (and the `TARGET "canvas"` remedy when the
  file has no `TARGET`); for unsupported majors it exits 1 (§12).

### 13.1 Internationalisation (v2.2)

Compiler messages live in **catalogs keyed by stable message IDs**:
diagnostic codes (`KL####`) and EXPLAIN strings (`explain.*`).
Templates may carry `{placeholder}` slots; diagnostic templates
receive `{message}` (the instance-specific English message) and
`{code}`, so localisation never loses detail such as property names
or byte counts.

- **Locales.** `en` is complete (every diagnostic code's meaning
  plus all explain strings) and is the default and the fallback.
  `ur` (Urdu) is a **stub locale** proving the mechanism: the
  explain headings and the most common diagnostics (KL1001, KL2002,
  KL3002, KL3009, KL3014, KL3022). Kelik is a world project —
  English completeness comes first; further locales and fuller
  coverage are additive catalog work, not language changes.
- **Selection.** `--lang <code>` on `kelik check`, `kelik compile`
  and `kelik explain` (or `lang` in `compile()`/`explain()`
  options). An unknown code is a usage error (exit 2) listing the
  available languages. Localisation affects diagnostic messages
  (human and JSON) and explain headings/fixed lines; explain body
  prose in a stub locale falls back to English.
- **Fallback marking.** A key missing from the requested locale
  renders its English text. In JSON diagnostics this is explicit
  and additive: localised entries gain `"lang": "<code>"` and
  `"fallback": true|false` (`true` = untranslated, English kept).
  English output carries neither field, so existing consumers are
  unaffected. Codes, spans, severities and fixes are never
  localised.
- **Catalog contract.** Adding a locale is adding a catalog; adding
  a message is adding its English entry (and translations where
  available). Message IDs are stable within a major version, like
  diagnostic codes.

### 13.2 EXPLAIN mode (v2.2)

`kelik explain <file.kelik> [--target html|canvas] [--lang <code>]
[--json]` prints a plain-English walkthrough of one page. It is a
reading of the page, not a compile: it writes no output file. The
walkthrough contains:

- **Page summary:** title; description (or "no description — add
  one for Google"); the resolved target and why (flag / `HEAD
  TARGET` / default, with the target's trade-off in one line);
  budget status (bytes used vs `BUDGET`, or both targets' sizes
  when no budget is set); paragraph/word counts and a reading-time
  estimate (words ÷ 200, minimum one minute).
- **Structure:** one sentence per top-level body block (header,
  nav, sidebar, main, sections, footer, …), plus totals for lists,
  tables (rows × columns), code blocks and images.
- **Heading outline:** the H1→H2→H3 tree in document order.
- **Forms inventory:** each form's fields (name, type, required)
  and its submit button's label (or that it has none).
- **Links inventory:** internal vs external counts and every link,
  flagging duplicates (same text and URL) and empty-text links
  (no `TEXT`, so the raw URL is shown).
- **Style summary:** theme colours/font/size, per-element rules,
  and WCAG contrast pairs with ratios — the proof record's pairs
  (§7.5) when the page compiles, recomputed from `STYLE` otherwise.
- **Accessibility & SEO checks:** title/description presence,
  exactly-one-H1, heading order, ALT coverage, contrast ≥ 4.5:1,
  link text, image `WIDTH` presence, form submit buttons, budget,
  and the mirror statement — for canvas, the honest §7.1.3 wording
  (indexable via the mirror; ranking equivalence under
  measurement); for html, native semantics with no mirror needed.
- **Suggestions:** at most five, each derived from a check that
  actually failed (missing `DESCRIPTION`/`TITLE`, no/multiple H1,
  heading skip, a low-contrast pair with its measured ratio,
  missing `ALT`, image without `WIDTH`, empty link text, an email
  field that is not `REQUIRED`, a form without a submit button,
  budget overage or headroom under 10%, a canvas target on an
  SEO-critical-looking page). Each suggestion states what is wrong,
  why it matters, and the exact Kelik snippet that fixes it. A page
  passing every check gets none ("No suggestions — this page
  passes all checks").
- **Diagnostics:** the compiler's errors/warnings in plain English,
  each with a "what to do" line (the diagnostic's fix description
  when it has one, else per-code guidance).

Explain is **best-effort**: a file with compile errors still gets a
walkthrough of the recovered AST (sizes are then reported as
unknown), because "explain my broken page" is the primary use.
Exit codes: 0 when a walkthrough was produced (a `PAGE` could be
read), 1 when the file is unreadable or has no readable `PAGE`,
2 for usage errors (including an unknown `--lang`).

**JSON schema (`--json`).** The report is one JSON object with
deterministic ordering (document order for blocks, outline, forms,
links and diagnostics; fixed check/suggestion order):

```json
{
  "file": "page.kelik",
  "title": "string | null",
  "description": "string | null",
  "target": "html | canvas",
  "targetSource": "flag | head | default",
  "edit": false,
  "sizes": { "html": 3103, "canvas": 18178 },
  "budget": { "limit": 20000, "used": 3103, "ok": true },
  "outline": [{ "level": 1, "text": "…" }],
  "blocks": [{ "kind": "HEADER", "summary": "…" }],
  "stats": { "paragraphs": 2, "words": 27, "readingTimeMinutes": 1,
             "lists": 1, "listItems": 3,
             "tables": [{ "rows": 2, "cols": 2 }],
             "codeBlocks": 0, "images": 1 },
  "forms": [{ "title": "Contact", "submitLabel": "Send",
              "fields": [{ "name": "Email", "type": "EMAIL", "required": true }] }],
  "links": { "internal": 3, "external": 0,
             "items": [{ "text": "Home", "url": "/", "external": false,
                         "emptyText": false, "duplicate": false }] },
  "images": [{ "source": "/x.jpg", "alt": "…", "width": "600px", "height": null }],
  "style": { "background": "#F5F8FC", "color": "#172B4D", "font": "Arial",
             "size": null,
             "rules": [{ "selector": "BUTTON", "props": { "BACKGROUND": "#1677FF" } }],
             "contrast": [{ "pair": "text", "fg": "#172b4d", "bg": "#f5f8fc",
                            "ratio": 13.24, "ok": true }] },
  "checks": [{ "id": "heading-order", "pass": true, "detail": "…" }],
  "suggestions": [{ "id": "missing-description", "message": "…", "fix": "HEAD\n…" }],
  "diagnostics": [{ "severity": "error", "code": "KL3002", "message": "…",
                    "line": 6, "column": 5, "endLine": 8, "endColumn": 8,
                    "guidance": "…", "fix": { "…": "…" } }],
  "lang": "en"
}
```

`sizes` values are `null` when that target does not compile;
`budget` is `null` when no budget applies (its `used`/`ok` are
`null` when the size is unknown). Check IDs: `title-present`,
`description-present`, `single-h1`, `heading-order`,
`alt-coverage`, `contrast`, `link-text`, `image-dimensions`,
`form-submit`, `budget`, `mirror`. Suggestion IDs:
`missing-title`, `missing-description`, `no-h1`, `multiple-h1`,
`heading-skip`, `low-contrast`, `missing-alt`, `image-no-width`,
`empty-link-text`, `form-email-not-required`, `form-no-submit`,
`over-budget`, `near-budget`, `canvas-for-seo`, `fix-errors`.
The schema is additive within a major version: fields may be
added, never removed or retyped. Programmatically, `explain(source,
options)` returns this report and `renderExplainText(report)`
renders the human walkthrough; `explain` never throws on bad
source (it reports diagnostics instead).

### 13.3 Voice authoring (v2.3)

`kelik voice` converts a **spoken-style command transcript** into
Kelik source with a deterministic, rule-based parser — no LLM, no
network, no randomness; the same transcript always produces
byte-identical source. Speech-to-text is out of scope: the input
is text. The full user guide, command table, colour table, Zarvik
alias table and worked examples live in docs/VOICE.md; this
section states the contract.

- **Input.** `--transcript <file|->` (`-` = stdin) or a positional
  transcript file. UTF-8 text, one command per line or
  sentence-separated (splits on `.`/`!`/`?` before a letter, so
  URLs and decimals survive). Matching is case-insensitive and
  punctuation-tolerant; blank lines and `//` comments are ignored;
  spoken fillers (`please`, `now`, …) are tolerated. Payload text
  keeps its spoken case and is emitted through the same string
  escaping as the compiler, so generated source is always
  well-formed.
- **Spoken grammar (summary).** Page creation (`create a page
  called <Title>` → `PAGE` + `TITLE`; absent, the title defaults
  to "My Page" with a `KV1003` note), `set the description to …`,
  headings (`H1` first, then `H2`; "big" = `H1`, "small" = `H3`),
  paragraphs, buttons (`dark button` → `VARIANT "dark"`), links
  (both word orders; spoken URLs — "example dot com slash menu" —
  normalised; only the §6.3 URL allowlist is accepted), lists
  (consecutive items group into one `LIST`; `items a, b and c`
  adds a whole list), images (`described as <alt>` — alt text is
  required; without it the line is skipped with instructions),
  `add a contact form` (name/email/message + submit), form fields
  (type inferred from the label; `INPUT NAME`s kept unique),
  sections (following commands nest until `end the section`),
  tables (`columns …` + `add a row …`), style commands (`make the
  heading <colour>`, `make buttons <colour>` with an automatically
  readable text colour, `set the background to <colour>`; colour
  names map to documented CSS hex values, literal hex accepted),
  `use the canvas` → `TARGET "canvas"`, and `set a budget of 20 KB`
  → `BUDGET` (digits, English number words, Zarvik numbers).
  Zarvik aliases use only real Guide v1.0 words (`keli`, `zena`,
  `bera`, `miri`, `lumi`, `vidi`, number words) — docs/VOICE.md
  cites each one; where the guide has no word, none is invented.
- **Partial success.** An ununderstood line never aborts the run:
  the understood commands still generate a complete page, and each
  skipped line is reported with its line number, a plain-English
  reason, and the closest understood command (token similarity).
  The generated source is checked internally; for understood
  commands it always passes (a `KL####` error in the report is a
  parser bug, surfaced as such).
- **Diagnostics.** Voice diagnostics use `KV####` codes — `KV1001`
  not an understood command, `KV1002` understood shape but missing
  or invalid detail (no alt text, unknown colour, unusable URL,
  …), `KV1003` default-title note (warning) — with spans pointing
  at transcript lines. `KL####` diagnostics from checking the
  generated source follow, spans pointing at that source. In JSON
  both use the §13 diagnostic shape.
- **CLI.** `kelik voice --transcript <file|-> [-o page.kelik]
  [--stdout] [--json]`. Plain mode writes `<title-slug>.kelik`
  (or `-o`); `--stdout` prints the source; `--json` prints
  `{ ok, partial, output, title, commands, source, diagnostics,
  skipped, check }` and writes a file only with `-o`. Exit codes:
  0 = clean (every command understood, generated source checks
  clean), 1 = partial success or generated source failed check,
  2 = usage error. `kelik voice --help` lists every understood
  command.
- **API.** `voiceToKelik(transcript, options?)` returns
  `{ source, diagnostics, skipped: [{ line, text, reason,
  suggestion? }], ok, partial, commands, title }`;
  `options.defaultTitle` names the page when no create command is
  given, `options.check: false` skips the internal compile check.
  It never throws on a bad transcript.
- **Microphone contract (Kelik Studio).** Real listening happens
  in the browser: Studio's Web Speech API `SpeechRecognition`
  produces final-result transcripts (interim results are
  display-only) and feeds them to this parser via
  `voiceToKelik()` or `kelik voice --transcript - --json`.
  `skipped[]` + `suggestion` drive the "did you mean …?" UI.
  `SpeechRecognition` availability varies by browser (Chrome yes;
  elsewhere the fallback is typing the same commands). Studio is
  not part of this release — the contract is normative here and
  in docs/VOICE.md.
- **Free-form intent is not voice.** "Make a website for my bakery
  with a menu and contact form" is a description, not a command;
  the deterministic parser does not understand descriptions. That
  path belongs to AI agents (grammar.json + docs/AGENTS.md +
  check/explain/verify loop); docs/VOICE.md carries a worked
  example. The three paths (command transcripts, microphone,
  agent intent) are documented side by side so none is oversold.


### 13.4 Mobile rendering (v3.1)

Under a 760px viewport width both targets rearrange the same
blocks; authors write no mobile-specific code.

- **Hamburger navigation.** A `HEADER` containing a `NAV` shows a
  46px menu button instead of the link row. Canvas: tapping (or
  Enter/Space when focused) toggles a panel listing the nav links
  and any header pill CTA; Escape closes it. HTML: a visually
  hidden checkbox + label (SVG burger, no JavaScript) toggles the
  same panel; the checkbox is keyboard-focusable with a visible
  focus ring. The header brand shrinks to fit beside the logo and
  wraps to two lines rather than clipping.
- **SIDEBAR.** Renders as a "Chapters" toggle bar, collapsed by
  default; expanding shows the chapter links stacked. Desktop
  keeps the full column. The mirror/Reader view always lists
  every link.
- **Standalone NAV bands** flow as wrapping chips (canvas) or a
  horizontally scrollable row (HTML) — never a multi-line wrap.
  Pattern guidance: a chapter strip that duplicates the sidebar
  belongs on chapter pages only; landing pages should rely on the
  header nav + sidebar so visitors never see two competing menus.
- **Chip flow.** Consecutive pill links (with `BACKGROUND`) or
  `INLINE TRUE` links/buttons flow into wrapping rows. `COLUMNS`
  whose children all carry a pixel `WIDTH` flows like badges,
  shrinking a pair to fit two per row when each fits 66% of the
  column; exactly four plain children form a 2×2 grid; anything
  else stacks. Column cards whose band starts at the column top
  stretch to the row height.
- **ACCENT.** Block-form headings colour segments of the heading
  text. Segments must occur in `TEXT` in order without overlap
  and carry a valid colour (KL3028, with fixes). Colour is the
  only difference: mirror, proof and accessibility text use the
  plain `TEXT`.
- **CALLBAR.** 2–4 `LINK`/`BUTTON` children of a direct BODY
  child render as a bottom-fixed bar (72px) on mobile and
  nothing on desktop; page content gains bottom padding so the
  bar never covers text. Canvas hits for the bar are pinned to
  the viewport. Misplacement or non-action children warn KL3029.
- **CODE.** Long lines wrap on canvas (continuation lines indent
  two spaces) and scroll horizontally on HTML. Block-form `CODE`
  with `TITLE "page.kelik"` and `HIGHLIGHT TRUE` adds a window
  title bar and syntax colouring (keywords, strings, comments,
  numbers; palette adapts to the CODE background luminance). The
  title text joins the mirror so proof hashes stay honest.
  Block-form `CODE` also accepts style overrides (`CLASS`, `SIZE`,
  `PADDING`, `COLOR`, `BACKGROUND`, `RADIUS`, `LINEHEIGHT`,
  `FONT`, `MARGINTOP`, `MARGINBOTTOM`) so a code window can shrink
  on small screens — e.g. a class with a `MOBILE` `SIZE` variant;
  HTML puts the class on the `<pre>`/window, canvas carries the
  size as `sz`/`szS`, and an unknown class is KL3043.
- **Hero overlays.** A child with a negative `MARGINTOP` following
  a sibling is anchored so its bottom sits 16px above the
  previous sibling's visual bottom (clamped to stay 8px below
  the previous sibling's top); the parent's height follows the
  previous sibling. Cover images (`HEIGHT` + `POSITION`) cap at
  1.2× their laid width on mobile so overlay cards sit inside
  the photo instead of below a tall crop.
- **Spacing rhythm.** Band sections pad 24px vertically, cards
  20px, cards inside `COLUMNS` 16px; pill/button tap targets are
  at least 48px tall. The Reader-view button is fixed
  bottom-right (88px up when a CALLBAR is present on mobile).

### 13.5 Kelik Data — GitHub-as-Database (v3.3)

Kelik Data gives a page a database with no server and no separate
database account: records live as JSON in a GitHub repository, read
and written from the visitor's browser through the GitHub Contents
API. The compiler generates the sign-in bar, table views and forms;
encryption of private fields is enforced by the compiler, not left
to the author.

#### Language

```kelik
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "phone" TEL PRIVATE
    FIELD "item" TEXT
    REPO "private"
    SUBMIT "pr"
END DATA
BODY
    DATATABLE "orders"
        TITLE "Orders"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        TITLE "Place an order"
        SUBMIT "pr"
        BUTTON "Send order"
    END DATAFORM
END BODY
```

- `ACCOUNT` is a page-level block (direct child of `PAGE`, at most
  once). `LOGIN` is required and must be `"github"` (KL3035).
- `DATA "<table>"` is a page-level block. The repository is given
  inline (`GITHUB "owner/repo"`) or as a `GITHUB` prop line inside
  the block. Props: `REPO "private"|"public"` (default `"private"`,
  the author's declaration of the repository's visibility) and
  `SUBMIT "direct"|"pr"` (default `"direct"`). Table names become
  file names (`data/<table>.json`): lowercase letters, digits and
  hyphens (KL3031).
- `FIELD "<name>" <TYPE> [PRIVATE] [REQUIRED]` declares a column.
  `TYPE` is one of the input types (`TEXT EMAIL PASSWORD NUMBER
  TEL DATE`) or a data type (`MONEY BOOL CHOICE ENUM URL IMAGE
  RELATION OWNER`, §13.7–13.8). `CHOICE`/`ENUM` declare their
  values inline: `FIELD "kind" ENUM "starter,main,dessert"`.
  Field names become JSON keys: lowercase letters, digits and
  underscores; `id`, `created`, `updated`, `rev`, `deleted` and
  prototype keys (`__proto__`, `constructor`, `prototype`) are
  reserved (KL3037). A table needs at least one field or at least
  one `RECORD` (KL3031).

#### Typed DATA and seed records (v3.10)

`FIELD` declarations are the table's schema, and since v3.10 the
compiler checks the data against them. A `RECORD` block inside
`DATA` declares a **seed record** — initial data the compiler
validates and `kelik db create`/`db migrate` write into the
backend:

```kelik
DATA "menu" GITHUB "owner/repo"
    FIELD "name" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
    FIELD "available" BOOL
    FIELD "photo" IMAGE
    FIELD "link" URL
    FIELD "kind" ENUM "starter,main,dessert" REQUIRED

    RECORD
        "name" "Soup of the day"
        "price" "4.50"
        "available" TRUE
        "kind" "starter"
    END RECORD
END DATA
```

Every record value is type-checked at compile time: `NUMBER`
must be a finite number, `MONEY` an amount with at most two
decimals (optional `£`/`$`/`€`), `BOOL` true/false, `DATE` a real
`YYYY-MM-DD` date, `EMAIL`/`TEL` well-formed, `URL` a scheme or
relative URL without whitespace, `IMAGE` a path ending in an
image extension, `CHOICE`/`ENUM` one of the declared values,
`RELATION` non-empty. Violations are coded errors with
machine-applicable fixes: type mismatch **KL3077**, missing or
empty required field **KL3078**, undeclared field **KL3079**,
value outside the declared `CHOICE`/`ENUM` set **KL3081**, the
same field set twice **KL3082**. `OWNER` fields are set by the
backend and `PRIVATE`/`ENCRYPTED` values must never be plaintext
in source, so seeding any of them is KL3077. Field *uses* are
checked against the schema too: `DATATABLE FILTER` values must
fit the declared type (**KL3083**; a `status` filter must be
`pending`/`approved`/`rejected`/`paid`), and unknown fields in
`FILTER`/`SEARCH`/`SORT`/`JOIN`/`DATASTATS SUM` carry
did-you-mean fixes (KL3034/KL3066/KL3063/KL3075). A table with
`RECORD`s but no `FIELD`s still compiles — untyped DATA is
backwards compatible — but warns **KL3080** suggesting `FIELD`
declarations, since its records cannot be type-checked.

Seeding: `kelik db create` and `db migrate` validate every seed
again before writing and refuse to proceed on an invalid one.
On the GitHub backend a new table's `data/<table>.json` is
written with its seeds (ids `seed-1`, `seed-2`, …, revision 1;
existing files are never overwritten). On SQL backends the
generated schema gains idempotent seed INSERTs (queue tables
seed as `approved`); on Supabase, seed ids become deterministic
UUIDs, and a `RELATION` seed value of the form `seed-N` resolves
to that seed's UUID (other relation values pass through and may
fail the foreign key — seed relations by `seed-N`). Runtime
record validation mirrors the compile-time rules, so records
written through the page are held to the same schema. What is
not checked: whether a `RELATION` target record exists (only
`seed-N` references are resolvable at compile time), and
per-record template rendering — Kelik has no per-record custom
row-template syntax, so field-use checking covers the query
props above, not free-form templates (docs/GUARANTEES.md).
- `SEALKEY "<base64>"` (optional DATA prop) pins the owner's seal
  public key into the compiled page. The runtime refuses to seal
  when `schema.json` publishes a different key, so a swapped key
  cannot redirect submissions (KL3056 for a malformed pin).
- `DATATABLE "<table>"` renders the records. Props: `TITLE`,
  `EDITABLE TRUE` (add/edit/delete controls for signed-in users).
- `DATAFORM "<table>"` renders an add-record form from the fields.
  Props: `TITLE`, `SUBMIT`, `BUTTON` (submit label).
- Write views (`EDITABLE TRUE`, `SUBMIT "direct"`) require an
  `ACCOUNT` block (KL3034). `SUBMIT "pr"` forms work signed-out.
- A token-shaped string (`ghp_…`, `github_pat_…`) or a `TOKEN`
  property anywhere in the source is a hard error (KL3030): tokens
  exist only at runtime.

#### Storage format

The repository holds `schema.json`
(`{ "kelikData": 1, "tables": { "<table>": { fields, submit,
visibility } }, "sealKey": "<base64>", "verifier": {…} }`) and one
`data/<table>.json` per table (`{ "kelikData": 1, "table":
"<table>", "records": [...] }`). A record is `{ id, created,
updated, rev, fields }` (timestamps are ISO strings; `rev` is a
monotonic per-record revision incremented on every edit). A
deleted record remains as a **tombstone** (`deleted: true`,
`fields: {}`) so a concurrent older edit cannot resurrect it;
`kelik db compact` removes old tombstones. A `PRIVATE` field
value is always stored as ciphertext, in one of two forms:
`{ "k": "aes-gcm", "v": 2, "iv": "<base64>", "ct": "<base64>" }`
(password-encrypted, direct writes) or `{ "k": "sealed", "v": 2,
"epk": "<base64>", "iv": "<base64>", "ct": "<base64>" }` (sealed
to the owner's seal key, PR submissions — see below); other
values are plain JSON strings. Values without `v` are format v1
(pre-hardening): still decryptable, upgraded to v2 on the next
owner sign-in or `kelik db unseal`. Unknown versions and
malformed ciphertexts fail closed — they are never treated as
plaintext. `verifier` is an AES-GCM encryption of a known
constant under the password key, letting sign-in prove the
password before any write. Repository JSON is treated as
untrusted input: records are sanitized on load (inert ids,
schema fields only, scalar-or-ciphertext values, size caps) and
malformed files fail closed instead of reading as empty. `sealKey` is the owner's X25519 public key
(base64 raw 32 bytes), published by `kelik db create`; the
matching private key is stored only in the owner's local
`.kelik-secrets.json` (gitignored) and never appears in the
repository or in compiled output. The seal key is not part of
the hashed table schema, so rotating it does not change the
proof's schema claim.

#### Encryption (compiler-enforced)

`PRIVATE` fields are encrypted in the browser with AES-GCM-256
(format **v2**). A master key is derived from the password typed
on the sign-in bar: PBKDF2-HMAC-SHA256, salt
`"kelik-data:<owner/repo>"`, **600 000 iterations** (OWASP
Password Storage guidance). HKDF-SHA256 then separates two keys:
the field key (`kelik-field-v2`) encrypts `PRIVATE` values, the
token key (`kelik-token-v2`) encrypts the stored GitHub token —
compromise of one does not yield the other. Each v2 ciphertext
carries a random 96-bit IV (never reused), is bound to its
context by additional authenticated data
(`kelik-v2\n<repo>\n<table>\n<record-id>\n<field>` — a ciphertext
copied to another field, record, table or repository fails
authentication), and the plaintext is padded to a 32-byte
multiple so ciphertext length leaks only a coarse size bucket.
Format v1 (210 000 iterations, single key, no AAD) remains
readable; v1 values are upgraded to v2 when the owner next
signs in or runs `kelik db unseal`, and `kelik db
rotate-password` re-encrypts everything under a new password.
There is no opt-out: a `PRIVATE` field is always encrypted
before any direct write. The compiler **fails the build** when
a table with `PRIVATE` fields targets a public repository
(KL3033); the visibility recorded in `kelik.json` by `kelik db
create`/`status` overrides the source `REPO` prop because it
reflects the repository as it actually exists. The runtime
re-checks the repository's real visibility at sign-in **and
immediately before every write**, and refuses to use private
data with a public repository.

Sign-in is transactional: the token is verified against the
repository, visibility is confirmed, and the password is proven
(against the stored `verifier`, or by decrypting an existing
ciphertext) **before** anything is persisted or any write is
enabled — a wrong password can never encrypt new data under
the wrong key. New passwords must satisfy a minimum policy
(≥10 characters, not a repeated character, not a common
password); existing weak passwords still unlock, with a
warning. Repeated failures back off exponentially. A
read-only token (no push permission) yields a read-only
session with editing disabled. The session auto-locks after
15 minutes idle; signing out clears keys and decrypted caches,
and "Forget saved sign-in" deletes the stored token blob.

The GitHub token is entered on the sign-in bar and stored only
in the browser's `localStorage`, encrypted with the token key
above (v2 blob, AAD-bound to the repository); it is sent only
to the GitHub API, never in a URL, and never embedded in
compiled output. Use a fine-grained token scoped to the single
database repository (Contents + Pull requests). The runtime's
API-base override (`window.KELIK_DATA_API`) is honoured only
for `https://api.github.com` or loopback test hosts, so it
cannot redirect a token to another server.

#### Sealed submissions

A PR-mode submitter cannot know the owner's password, so
`PRIVATE` values in a PR submission are **sealed** to the
owner's seal public key instead of being password-encrypted:
per value, the runtime generates an ephemeral X25519 keypair,
runs ECDH with the `sealKey` from `schema.json` (fetched at
submission time; when the page pins `SEALKEY`, the published
key must match the pin), derives an AES-GCM-256 key with
HKDF-SHA256 (salt `"kelik-seal:<owner/repo>"`, info
`"kelik-sealed-field-v2"`) and encrypts with the same
context-bound AAD and padding as v2 field encryption,
producing `{ "k": "sealed", "v": 2, "epk", "iv", "ct" }`.
The submission branch therefore carries only ciphertext — there
is no plaintext window. When the owner signs in and provides
the seal private key in the sign-in bar's optional "Seal key
(owner, optional)" field (kept in memory only, checked against
the published `sealKey`, cleared on sign-out), sealed values
are unsealed, re-encrypted under the password key and
committed; `kelik db unseal` does the same from the command
line. A wrong seal key or tampered ciphertext fails closed:
the sealed value is left untouched and nothing is written for
that table. Legacy plaintext `PRIVATE` values (pre-sealing
data) are encrypted on the same pass.

Sealing needs WebCrypto X25519, which the runtime
feature-detects (`subtle.generateKey({name:"X25519"})` in a
try/catch). Where it is unavailable, anonymous PR submission of
`PRIVATE` fields is **refused** with an honest warning and
nothing is sent: the visitor must sign in and use direct mode,
or use a newer browser. The same refusal applies when the
database publishes no `sealKey`. There is no plaintext
fallback.

#### Writes, conflicts, moderation

Direct writes use the Contents API's SHA optimistic concurrency:
read, merge, write; on a 409 the file is refetched, records merge
by `id` and the write retries, at most three times. Merge order
is by per-record `rev` (monotonic, clock-independent), then
`updated`, then a deterministic content hash — every client
reaches the same winner, and a same-`rev` conflict (two editors
changed one record concurrently) is reported in the status line
rather than silently resolved. Deletes write tombstones (see
Storage format), so a stale concurrent edit cannot resurrect a
deleted record. Writes made while offline are queued in
`localStorage` (already-encrypted records and tombstones, capped
at 100) and replayed on reconnect; the status line says so
honestly. `SUBMIT "pr"` creates a branch
(`kelik-submit/<table>-<record-id>`), commits the record there and
opens a Pull Request; the owner merges to accept. If the branch
or PR already exists (a retried submission), the existing PR is
returned instead of an error. Before every write the runtime
re-checks the repository's visibility and refuses when a
`PRIVATE` table's repository has become public. GitHub
rate-limit responses surface as an honest "rate limited" status
with the retry delay, never as a sign-in failure. `PRIVATE`
values in a PR submission arrive **sealed** to the owner's seal
key (see Sealed submissions above) — the branch carries only
ciphertext — and become readable when the owner unseals them on
sign-in or with `kelik db unseal`. The Node-side PR helper
refuses to open a Pull Request carrying plaintext `PRIVATE`
values at all. Signed-out visitors on a public repository get a
prefilled GitHub issue link instead (sealed values stay
ciphertext in the issue payload too); on a private repository
they are asked to sign in. Reads fall back to a `localStorage`
cache with an honest "Offline — showing last synced records."
banner. All record text is rendered with `textContent`, never
`innerHTML`.

#### Targets, mirror and proof

Both targets render the same data panels. On the HTML target they
are ordinary sections; on canvas they are DOM panels positioned
over layout space the scene reserves (the canvas draws nothing
there; panels hide in Reader view, where the mirror carries the
same static text). The static text of a panel — heading, note,
field labels, submit button or loading line — is part of the
mirror/proof token stream; dynamic records never are. The schema
travels in a deterministic embedded JSON config
(`#kelik-data-config`); the runtime is a fixed string, so output
stays byte-identical for identical input. The proof record gains
a `data` claim (per table: repository, SHA-256 of the canonical
schema, PRIVATE-field count, submit mode); `kelik verify`
recomputes the schema hash from the embedded config
(`data-schema`) and checks the AES-GCM/PBKDF2 runtime markers, the
absence of any embedded token, and that no `PRIVATE` field targets
a public repository (`data-encryption`). The proof `requests`
claim still counts static resources only; data traffic goes to
`api.github.com` at runtime and is disclosed by the `data` claim.
The runtime exposes `window.KelikData` (`ready`, `unlock`, `lock`,
`addRecord`, `submitForm`, `getRecords`, `refresh`, `state`).

#### CLI

- `kelik db create [name]` — creates the private repository
  (`kelik-db-<name>`, or the repository the source declares),
  writes `schema.json` and empty table files, applies branch
  protection best-effort (Pull Request required, owner may merge),
  and records the connection in `kelik.json` (no secrets). It
  also generates the owner seal keypair: the public key is
  published as `sealKey` in `schema.json`, the private key is
  stored only in `.kelik-secrets.json` in the project directory
  (gitignored, owner-only permissions). Re-running `create`
  reuses the existing keypair.
- `kelik db migrate` — diffs the source schema against the
  repository's `schema.json`, commits the new schema and creates
  missing table files. Removed fields stay in the schema marked
  `removed: true`; stored values are never deleted. The
  published `sealKey` is preserved; a schema gaining `PRIVATE`
  fields without one gets a fresh keypair.
- `kelik db status` — repository visibility, seal-key presence
  (published + locally stored), per-table record counts,
  sealed-pending and plaintext-PRIVATE counts and schema drift;
  refreshes the recorded visibility in `kelik.json`.
- `kelik db sealkey` — reports the published seal key and local
  private-key state. `--export` prints the private key (base64)
  for owner backup; `--import <base64>` stores a backed-up key
  after verifying it matches the published `sealKey` (mismatch
  refuses unless `--force`); `--regen` rotates to a fresh
  keypair and republishes, refusing while sealed submissions
  are pending unless `--force` (rotation orphans values sealed
  to the old key).
- `kelik db unseal` — unseals sealed submissions with the local
  seal private key and re-encrypts them under the password key
  (v2), committing per table. It verifies the seal key against
  the published `sealKey` and the password against the stored
  `verifier` (or an existing encrypted value), fails closed (no
  write) on any mismatch or tampered value, upgrades v1
  ciphertexts to v2, and publishes the `verifier`. The password
  comes from `KELIK_DATA_PASSWORD` or a masked prompt;
  `KELIK_SEAL_KEY` overrides the stored private key.
- `kelik db compact [--days N] [--force]` — removes deletion
  tombstones older than N days (default 30). Removing a
  tombstone too early lets a long-offline device resurrect the
  record, so `--days 0` requires `--force`.
- `kelik db rotate-password` — verifies the current password,
  then re-encrypts every `PRIVATE` value under a new password
  (policy-checked) and republishes the `verifier`; per-table
  commits, fails closed on any undecryptable value. The new
  password comes from `KELIK_DATA_NEW_PASSWORD` or a masked
  prompt. Saved browser sign-ins must re-enter the new password.

The token comes from `KELIK_GITHUB_TOKEN` or a masked terminal
prompt; `KELIK_GITHUB_API` overrides the API base (tests).

#### Honest limits

- **Throughput.** Every write is a GitHub commit through the
  Contents API. This suits small sites (orders, enquiries,
  bookings — tens of writes a day), not high-volume apps. GitHub
  API rate limits apply (5 000 requests/hour authenticated).
- **Conflicts.** Concurrent writes merge by record id and `rev`;
  two people editing the *same* record concurrently resolve
  deterministically (higher `rev`, then `updated`, then content
  hash) and the conflict is reported, but one edit still wins —
  there are no transactions. Deletes are tombstones; a device
  offline longer than the `kelik db compact` cutoff (default 30
  days) can resurrect a deleted record.
- **Metadata.** Anyone who can read the repository sees record
  counts, non-private fields in plaintext, ciphertext sizes
  (padded to 32-byte buckets), and commit timing/authors.
  `PRIVATE` fields cannot be searched or sorted server-side —
  decryption happens in the browser after load.
- **Shared-key encryption.** Anyone holding both the password and
  a repository token can read `PRIVATE` fields. This protects
  data at rest on GitHub and from anyone who finds the repo; it
  is not per-user access control. Losing the password loses the
  `PRIVATE` values — GitHub holds only ciphertext. Losing the
  seal private key likewise loses every still-sealed submission:
  back it up (`kelik db sealkey --export`). The full threat
  model — what GitHub sees, token and browser-storage handling,
  branch/PR exposure, the X25519 fallback, XSS caveats, and why
  payment or regulated data must never be stored — is in
  `SECURITY.md`.
- **Public repositories** expose record counts, timestamps and
  every non-private field to the world; that is why `PRIVATE`
  fields are refused there. On a private repository, PR-mode
  submissions need a signed-in visitor (or the owner's token);
  fully anonymous submissions need a public repository.
- **Canvas panels** reserve fixed height (tables scroll inside
  the panel) and are hidden in Reader view, where the mirror
  shows the panel's static text and a note that records load
  live. Panel text is not Click-to-Edit editable in 3.3.
- **Recovery.** The repository is the backup: every write is a
  commit, so `git log`/`git revert` on GitHub recovers any state.
  Deleting the repository deletes the database.


### 13.6 AI Website Generation Engine (v3.6)

The engine turns a structured business **brief** into a complete,
verified website. It is an orchestration layer around the compiler:
the compiler stays deterministic and LLM-free; an AI agent (or Kelik
Studio, or a person) writes the brief and drives the loop

```
brief ──validate──▶ generate ──▶ repair ──▶ qa ──▶ deploy ──▶ verify
```

**Brief format.** `brief.json` is a JSON object: `name` and `type`
(required; type selects an industry pack), plus optional `tagline`,
`description`, `location {city, areas, address}`, `contact {phone,
whatsapp, email}`, `services [{name, description, price, duration}]`,
`hours` (schema.org shorthand) and `hoursText`, `photos [{src, alt,
caption}]`, `reviews [{author, text, rating, source}]`, `brand
{primary, accent, background, ink, logo}` (hex colours), `pages`
(page kinds: home, services, prices, about, contact), `tone`,
`form {action, web3formsKey, subject}`, `analytics` (GA4 ID),
`domain` (site origin), `socials`, `established`, `priceRange`.
`kelik brief validate` (API `validateBrief`) returns structured
`KB####` diagnostics addressed by JSON path (KB1001 shape, KB1002
unknown field, KB1003 required/type, KB1004 unknown type, KB1005
location, KB1006 contact, KB1007 no contact method (warning),
KB1008 services, KB1009 missing price/services (warning), KB1010
photos, KB1011 reviews, KB1012 brand, KB1013 pages, KB1014 tone,
KB1015 form, KB1016 analytics, KB1017 domain, KB1018 socials).
Errors block generation; warnings never do.

**Generation.** `kelik generate --brief <f> --out <dir>` (API
`generateSite(brief)` → `{ ok, files, todos, diagnostics }`) is
pure and deterministic: the same brief produces a byte-identical
project. Industry packs (`driving-school`, `trades`, `restaurant`,
`salon`, `generic-business`) supply page blueprints (home, services,
prices, about, contact with pack labels/slugs), section libraries
and copy scaffolds whose slots are filled only from brief facts.
The generated project contains `kelik.json` (layouts, tokens,
styles, pages, forms), `layouts/main.kelik` (header with `PAGES`
nav, `SLOT`, footer, mobile `CALLBAR`), `styles.kelik` (project
classes), `partials/cta.kelik`, one `.kelik` per page (per-page
SEO title/description, `BUSINESS` LocalBusiness schema, working
form on the contact page), `sitemap.xml`, `robots.txt`, the
normalised `brief.json`, and `TODO.md`. Brand colours are resolved
through design tokens; a brand colour failing WCAG AA contrast
with both white and ink text is darkened deterministically and
reported. Local photos become deterministic SVG placeholders
flagged in `TODO.md` until replaced with real files.

**Honesty rule.** Prices and facts come only from the brief. A
service without a price renders "Ask for a quote" and a `needed`
TODO; missing photos/reviews/hours/domain/form key likewise become
TODOs with honest placeholder copy. The engine never invents a
price, a review, a rating or a founding year.

**Repair.** `kelik repair [dir]` (API `repairProject`) compiles
every page, groups diagnostics carrying machine `fix` edits by
target file (span `file` maps INCLUDE/LAYOUT/STYLES diagnostics to
their files), applies them in reverse document order, and
recompiles — bounded by `--max-iterations` (default 8). The report
logs each iteration (errors before/after, applied fixes) and lists
remaining diagnostics; diagnostics without fixes are reported,
never guessed. `--dry-run` computes without writing.

**QA.** `kelik qa [dir]` (API `qaProject`) runs deterministic
checks with fixed thresholds: compile-clean, proof verification,
title (10–70 chars), meta description, exactly one H1, image alt
text, local image existence, internal-link resolution, non-empty
sections, proof contrast pairs ≥ 4.5:1, form deliverability
(proof `forms.configured`), and LocalBusiness schema presence.
Browser checks (headless Chromium via playwright-core, skipped
with a stated reason when unavailable) screenshot every page at
1300×900 and 390×844 and measure horizontal overflow (tolerance
1px), tap targets (controls and pill links ≥ 44px; inline text
links, honeypots and hidden toggles exempt), broken images,
console errors and rendered empty sections. Output:
`qa/qa-report.json`, `qa/qa-report.html`, `qa/screenshots/*.png`.
Exit 0 iff no check fails (warnings allowed).

**Deploy.** `kelik deploy --target vercel|github-pages [dir]`
builds the project (refusing on compile errors), writes `dist/`
plus static assets, and either runs the Vercel CLI when installed
(`vercel deploy dist --prod --yes`; the CLI reads its own login or
`VERCEL_TOKEN` — Kelik never handles tokens) or writes
`.github/workflows/kelik-pages.yml`. `--dry-run` prints the exact
steps without writing or executing.

**Agent contract.** `kelik tools` prints an MCP-style tool
manifest (`kelik_generate`, `kelik_repair`, `kelik_qa`,
`kelik_verify`, `kelik_brief_validate`, `kelik_deploy`) with JSON
input schemas including the brief schema; the same manifest is
checked in as `docs/engine-tools.json` and returned by
`buildToolManifest()`. The JS API (`generateSite`,
`repairProject`, `qaProject`, `validateBrief`, `deployProject`)
is the Kelik Studio groundwork: brief form → generate → preview →
Click-to-Edit → deploy (see docs/ENGINE.md).

#### Honest limits

- Generation quality is bounded by the brief: thin briefs produce
  correct but plain sites with long TODO lists. The engine does
  not write marketing copy beyond pack scaffolds.
- QA screenshots are evidence, not judgement: QA catches overflow,
  contrast, tap-target, link, image and console defects; it does
  not grade design taste.
- Deploy depends on external CLIs/accounts (Vercel, GitHub). The
  engine prepares and verifies everything up to the account step.
- Canvas-target QA uses the same static checks; browser probes run
  against the HTML target the engine generates by default.

### 13.7 Kelik Data — Supabase backend + payments (v3.7)

Kelik Data (§13.5) gains a second backend. The language is the
same; the author switches one word:

```
ACCOUNT
    LOGIN "supabase"
END ACCOUNT

DATA "orders" SUPABASE "https://your-ref.supabase.co"
    ANONKEY "eyJ..."              // the anon (public) key
    SEALKEY "<owner public key>"  // for ENCRYPTED public submissions
    SUBMIT "queue"
    FIELD "name" TEXT PRIVATE ENCRYPTED REQUIRED
    FIELD "item" TEXT REQUIRED
    FIELD "total" MONEY REQUIRED
END DATA
```

`kelik db create --backend supabase` generates
`supabase/migrations/<timestamp>_kelik_data.sql` (tables, indexes,
row-level-security policies, realtime publication entries and
`ACTION` RPCs), a Stripe webhook Edge Function snippet and a
setup guide, and records `{url, anonKey}` in `kelik.json`. The
Supabase project itself is created by the owner; Kelik never
holds a service-role key. `kelik db migrate --backend supabase`
regenerates the migration; `kelik db status --backend supabase`
reports per-table counts visible to the anon key.

#### When to use which backend

- **GitHub (§13.5):** free forever, zero extra accounts, tens of
  writes a day, every write a commit. No realtime, no roles, no
  transactions; PR moderation for public submissions.
- **Supabase:** realtime displays, roles (owner/staff/kitchen),
  atomic transactions, payments, hundreds of writes a day. Free
  tier covers a small business (500 MB database, realtime, auth);
  free projects pause after 7 days without activity — a trading
  business will not pause, and `kelik db status` wakes one.
  Growth path is Supabase Pro ($25/mo) on the owner's account.
  Stripe charges per successful payment only; page hosting stays
  free on any static host.

#### Schema, RLS and roles

FIELD types map to Postgres: `TEXT`/`TEL`/`EMAIL`/`PASSWORD`/
`CHOICE` → `text` (CHOICE adds a `check` constraint from its
option list: `FIELD "size" CHOICE "S,M,L"`), `NUMBER` → `numeric`,
`MONEY` → `numeric(12,2)`, `DATE` → `date`, `BOOL` → `boolean`.
`REQUIRED` → `not null`. Every table gets `id`, `created_at`,
`updated_at` (trigger-maintained) and row-level security:

- `PUBLIC TRUE` tables: anonymous `select` (a menu, a catalogue).
  `PUBLIC TRUE` with any `PRIVATE` field is a build failure
  (KL3058) — the Supabase mirror of KL3033.
- All tables: signed-in roles `owner`/`staff`/`kitchen` (a
  `profiles` table + `kelik_role()`) may select/insert/update;
  only `owner` may delete. `PRIVATE` on Supabase therefore means
  "row-level security restricts reads to signed-in roles" —
  server-enforced, unlike the GitHub backend's client-side model.
- `SUBMIT "queue"` adds a `status` column
  (`pending`/`approved`/`rejected`/`paid`) and an anonymous
  insert policy `with check (status = 'pending')` — the Supabase
  equivalent of PR mode. `SUBMIT "pr"` on Supabase is KL3036.
- `DATATABLE … LIVE TRUE` adds the table to the
  `supabase_realtime` publication; the runtime subscribes over
  the Phoenix websocket protocol and falls back to polling
  (5 s default) when the socket is unavailable. `LIVE`/`ROWCALL`
  on a GitHub table is KL3060. `FILTER "status=pending"` scopes a
  view; `ROWCALL "sell-item"` renders a per-row action button.

#### Encryption on Supabase

`ENCRYPTED` (implies `PRIVATE`) keeps client-side AES-GCM
(PBKDF2 600k → HKDF `kelik-field-v2`, AAD `table/field/id`) on
top of RLS. Signed-in staff encrypt/decrypt with their sign-in
password. Public queue submitters have no password, so their
ENCRYPTED values **seal to the owner's X25519 public key**
(`SEALKEY`, the same sealed-box as §13.5 PR submissions); the
owner imports the private half once per browser
(`KelikSupabase.importSealKey`). `ENCRYPTED` + `queue` with no
`SEALKEY` is KL3058 — the compiler refuses a form whose
submissions would be locked on arrival. Record ids are minted
client-side so sealed/encrypted AAD binds to the real id in the
first write (anonymous submitters cannot PATCH afterwards).
Magic-link sign-ins have no password, so ENCRYPTED fields show
"Locked" until a password sign-in or seal-key import.

#### Transactions: ACTION and CALL

```
ACTION "sell-item"
    TABLE "menu"
    DECREMENT "stock"
    INSERT "orders"
END ACTION
```

compiles to one `security definer` Postgres RPC
(`kelik_sell_item(p_id, p_qty)`) that decrements stock only
`where stock >= qty` — otherwise it raises
`kelik: insufficient stock` — and inserts the order row in the
same transaction (sale conventions: `item ← name`,
`quantity ← qty`, `total ← price × qty`; queue tables land as
`approved`). Two tills can never sell the last portion twice.
`CALL "sell-item" "Sell"` (with an optional `QTY` prop block) and
`DATATABLE … ROWCALL` invoke it from the page; the RPC refuses
anonymous callers (`kelik_role() is null` → 42501). Unknown
actions, non-Supabase targets and non-numeric `DECREMENT` fields
are KL3059.

#### Payments: PAYMENT and PAYBUTTON

```
PAYMENT "stripe"
    LINK "https://buy.stripe.com/..."        // default
    LINK "12.50" "https://buy.stripe.com/..." // per-amount
END PAYMENT

PAYBUTTON "Pay for my order"
    AMOUNT "total"
    ORDER "orders"
END PAYBUTTON
```

Payment Links are fixed-price by nature, so amounts map to
declared links: the button resolves `LINK` (explicit) >
the link whose amount equals the customer's latest `ORDER`
record's `AMOUNT` field > the default link, and appends
`client_reference_id=<order id>`. On return with
`?kelik_paid=<id>` the runtime marks the order `paid` (staff can
always confirm manually); for server-verified confirmation the
CLI generates a Stripe webhook Edge Function that verifies the
signature and flips `status` to `paid` on
`checkout.session.completed`. Dynamic amounts beyond declared
links need the Stripe API and are out of scope for the static
runtime. Card data never touches Kelik — checkout is Stripe's
page. Non-Stripe links, malformed amounts and unbound buttons
are KL3061. The proof record claims the payment links
(`data-payments`); `kelik verify` fails a document whose claimed
links were swapped.

#### Security rules (compiler-enforced)

- The anon key is public-safe **only** because RLS is the
  boundary; the compiler rejects service-role keys anywhere in
  source or output — `sb_secret_…` and service-role JWTs are
  KL3030, and `kelik verify` re-checks the emitted document.
- `LOGIN` must match the backend (`"supabase"` tables need
  `LOGIN "supabase"`) — KL3057. Missing/invalid URL or ANONKEY
  is KL3057 with a fix.
- The runtime is a small fetch-based PostgREST/GoTrue/Realtime
  client (no SDK); records render via `textContent` only.

#### Honest limits

- Payment Links are fixed amounts; see above.
- Realtime depends on the Supabase websocket; polling fallback
  bounds staleness to the poll interval.
- ENCRYPTED needs a password sign-in (or the seal private key)
  to read; losing both loses the values — RLS alone cannot
  recover ciphertext.
- The mock-tested runtime is verified against a
  PostgREST-shaped local mock and SQL review; a real project is
  the owner's 3-minute setup (generated guide), after which
  `kelik db status --backend supabase` confirms reachability.

### 13.8 Kelik Data — full-stack completion (v3.8)

Spec 3.8 closes the remaining full-stack gaps on the Supabase
backend: relations and joins, per-user permissions and
ownership, generated backend functions with triggers and
schedules, a documented public API surface, and server-side
pagination/search/sort. The GitHub backend gains the same
language surface where it honestly can (relations resolved
client-side, client-side queries) and says so where it cannot.

#### Relations and joins

`FIELD "customer_id" RELATION "customers"` declares a foreign
key to another DATA table on the same backend and project.
`ONDELETE RESTRICT` (default — the database refuses to delete a
referenced row), `CASCADE` (referencing rows are deleted too)
or `SETNULL` (the link is cleared; not with `REQUIRED`) sets
the delete behaviour. On Supabase the generated migration adds
a real `uuid` column plus a guarded `foreign key … on delete …`
constraint (added after every table exists, so declaration
order and self-references work). On GitHub the field stores
the related record's id and the runtime resolves labels
client-side — referential integrity is *not* enforced there:
deleting a customer leaves orders pointing at a missing id,
which renders as the short id. The compiler validates targets
(KL3063, with did-you-mean fixes), rejects cross-backend and
cross-project relations, and warns on self-relations.

Forms render a relation picker: a `<select>` populated from
the related table, labelled by its first text field. Tables
display the related label in the relation column, and
`DATATABLE … JOIN "customers.name,customers.phone"` adds joined
columns — PostgREST embedding (`select=*,customers(name)`) on
Supabase, client-side resolution on GitHub. JOIN entries must
follow a declared RELATION to a field the target declares
(KL3063). Note that embedding respects the target table's RLS:
a role that cannot read `customers` sees empty joined cells,
which is the honest behaviour.

#### Per-user permissions and ownership

`ROLES "owner,staff,kitchen,customer"` declares the project's
role names (the union across tables becomes the `profiles`
check constraint; default `owner,staff,kitchen`). Repeatable
`PERMIT "READ owner-row,owner,staff,kitchen"`,
`PERMIT "WRITE …"`, `PERMIT "DELETE …"` lines set the
permission matrix per table. Actors are `public` (anyone,
including anonymous), `authenticated` (any signed-in user),
`owner-row` (the row's OWNER field equals the caller), or a
declared role. The matrix compiles to one RLS policy per
operation and actor class; the 3.7 defaults (staff read/write,
owner delete, public read only with `PUBLIC TRUE`) are just
the default matrix, and an `OWNER` field adds `owner-row`
read/write by default.

`FIELD "owner_id" OWNER` (Supabase and MySQL/PostgreSQL only)
is a `uuid` referencing `auth.users`, defaulting to
`auth.uid()` — forms never ask for it and inserts never name
it. With `owner-row` permits, each signed-in user sees and
edits only their own rows while staff roles see everything;
the database enforces this, not the page. A nullable OWNER
field lets anonymous queue submissions coexist: guest rows
have no owner and stay staff-only. `OWNER` + `REQUIRED` +
queue submissions is an error (KL3064), as are multiple OWNER
fields and `owner-row` permits without an OWNER field.
`PERMIT "READ public"` on a table with PRIVATE fields is
KL3058: RLS is row-level, not column-level, so public read
would expose private values; publish a column-restricted view
with `API … PUBLIC` instead (below). `WRITE public` warns —
anyone could then change rows.

Per-user encryption: `FIELD … PRIVATE ENCRYPTED PERUSER`
derives the AES-GCM key per signed-in user (the PBKDF2/HKDF
salt includes the user id), so one user's ciphertext cannot be
opened with another user's key even for the same password.
PERUSER requires ENCRYPTED, an OWNER field and a server
backend, and cannot combine with queue submissions (anonymous
submitters have no personal key) — KL3064. This replaces the
shared-key model *for those fields*: on the GitHub backend all
PRIVATE fields share one password key (anyone with the
password reads everything — appropriate for a single-owner
business), while PERUSER + owner-row RLS on Supabase gives
each customer cryptographic and row-level isolation. Losing a
user's password loses that user's PERUSER values; there is no
recovery key unless the owner keeps one.

#### Backend functions, triggers, schedules

`FUNCTION "order-confirmation"` with `TABLE "orders"` and
`AUTH "required"|"none"` generates a Supabase Edge Function
scaffold at `supabase/functions/kelik-order-confirmation/
index.ts`: a typed row interface from the FIELD definitions,
input validation derived from those fields (required, email,
number, date, choice membership, relation id shape), and an
auth check — a user JWT verified with `auth.getUser`, or the
service-role key for database-originated calls. The handler
body is a marked TODO: Kelik generates and validates the
shell, it does not invent business logic (sending the email,
calling a third-party API). Deploy with
`supabase functions deploy kelik-order-confirmation`.

`ON INSERT "orders" CALL "order-confirmation"` (also UPDATE,
DELETE) generates a Postgres trigger that posts the changed
row to the function via `supabase_functions.http_request`
(pg_net). `SCHEDULE "daily-report"` with `CRON "0 8 * * *"`
(five-field cron, validated — KL3065) registers a pg_cron job
invoking the function of the same name (or `CALL "other"`).
Both need their extensions enabled (pg_net, pg_cron) and the
service-role key pasted over the `<SERVICE_ROLE_KEY>`
placeholder **in the SQL editor only** — the key never lives
in Kelik source, kelik.json or the page; the generated
function accepts service-role callers as trusted database
calls and everyone else must present a valid user JWT (when
AUTH is `required`). Unknown tables/functions, duplicate
names and invalid cron expressions are KL3065.

#### Public API surface

`API "menu" PUBLIC` publishes a read-only PostgREST view
`kelik_api_menu` containing only non-PRIVATE, non-ENCRYPTED
columns, granted to `anon`. `API "orders" AUTHENTICATED`
documents the table endpoint under RLS. `kelik db create
--backend supabase` writes `supabase/API.md`: endpoints, curl
examples, join syntax, pagination/filter parameters and
rate-limit guidance. Unknown or GitHub-backend tables and
duplicate API lines are KL3066 — the GitHub backend has no
query API to publish.

#### Server-side queries and scale

`DATATABLE` gains `PAGE "50"` (page size 1–500), `SEARCH
"name,item"` (case-insensitive contains over text fields,
with a search box) and `SORT "created desc"`; together with
the existing `FILTER`, a Supabase panel issues one PostgREST
request per screen — embedded joins, `eq`/`ilike` filters,
`order=`, and `limit`/`offset` with an exact count for the
pager — instead of downloading the table. Invalid values are
KL3066. The migration indexes RELATION, OWNER, queue-status
and every FILTER/SORT/SEARCH field. On GitHub the same props
apply client-side over the loaded records (honest note in the
generated docs): the whole table is already in memory, which
is that backend's scaling limit.

Measured guidance, stated plainly:

- **GitHub backend** fits hundreds to a few thousand records
  per table with low write rates (every write is a commit;
  concurrent writers merge by revision). Reads load the whole
  table file. When a table grows past a few thousand rows, or
  many users write concurrently, move it to Supabase — the
  DATA declaration changes, the page does not.
- **Supabase free tier** (500 MB database, auth, realtime,
  Edge Functions) comfortably covers a small business trading
  daily; free projects pause after 7 days without activity,
  which a live business site will not hit. **Pro ($25/mo)**
  removes the pause, raises compute/storage and adds backups
  and log retention — the step to take when the database
  approaches the free limits, when the business cannot
  tolerate a paused project, or when point-in-time recovery
  matters. PostgREST itself is stateless; the practical
  ceiling is database CPU, which is why generated queries are
  indexed and paginated rather than whole-table.
- **Transactions**: ACTION RPCs (§13.7) remain the atomic
  multi-step write. Relations add referential integrity;
  triggers add server-side reactions. There is no general
  multi-statement transaction language — a workflow needing
  more than one atomic step belongs in an Edge Function
  calling RPCs, or in a hand-written RPC the owner adds.

#### Honest limits

- Kelik generates function *scaffolds*, not business logic:
  the TODO handler is the owner's code, running on Supabase
  Edge Functions with their limits (Deno runtime, per-request
  CPU/time caps, cold starts). Arbitrary server code beyond
  the generated functions is out of scope.
- Everything in this section except client-side relations
  and queries depends on Supabase (or the generated
  MySQL/PostgreSQL API, §13.9, which enforces the same PERMIT
  matrix in its server code). The GitHub backend cannot
  enforce foreign keys, per-user rows or server-side queries.
- RLS is row-level: column-level privacy comes from PRIVATE
  fields + ENCRYPTED/PERUSER, or from publishing a restricted
  view with `API … PUBLIC` — never from a PERMIT alone.
- Trigger/cron invocation trusts the service-role key pasted
  into the SQL editor; rotating that key means re-running the
  trigger/schedule SQL. Kelik never sees or stores it.
- The runtime is verified against a PostgREST-shaped mock
  (embedding, pagination, search, owner isolation) and SQL
  review; a real project remains the owner's 3-minute setup.

### 13.9 Website Builder ecosystem (v3.8)

Spec 3.8 grows Kelik from a language + engine into a website
builder ecosystem: reusable components, aggregate data panels,
two more database backends, a generated admin dashboard, and a
visual editor — all over the same `.kelik` source of truth.
Architecture and capability matrix: `docs/BUILDER.md`.

#### Components: `COMPONENT` / `USE`

A `COMPONENT` is a page-level, parameterised body template.
`PROP "name" TYPE ["default"] [REQUIRED]` lines declare its
parameters; the remaining body commands form the template.
`{{name}}` placeholders in leaf text, heading accents, string
prop values, form titles, tab labels and accordion titles are
substituted at expansion time; the template's single
`SLOT "content"` is replaced by the `USE` block's children.
`USE "PriceCard"` is followed by lowercase prop lines
(`title "Manual lessons"`) and optional slot children, closed
by `END USE`; a bare `USE "Name"` line works when every prop
has a default. Body commands win over prop names, so a prop
cannot be named like a body command (e.g. `text`). Components
may `USE` other components (depth cap 16). Expansion runs
after `INCLUDE` expansion and before semantic analysis, so
both targets render identical output and diagnostics inside a
template point at the template. Unknown/duplicate components
are KL3070, prop problems KL3071, cycles/multiple SLOTs/
orphan slot children KL3072. The printer round-trips
`COMPONENT`/`USE`, so visual editors can rewrite them
deterministically.

#### `DATASTATS`

`DATASTATS "orders"` renders live aggregates for a table:
`COUNT TRUE` (record count), `SUM "total"` (comma-separated
`NUMBER`/`MONEY` fields) and `RECENT TRUE` (latest record
date). At least one statistic is required; unknown or
non-numeric `SUM` fields are KL3075. Every backend computes
the same three numbers: the generated MySQL/PostgreSQL API
aggregates server-side (`GET /tables/:table/stats`), Supabase
aggregates the rows visible under RLS, and the GitHub backend
aggregates loaded records (sums over `PRIVATE` fields stay
locked until sign-in). Dynamic values never enter the static
mirror or proof text; the mirror carries the heading, note,
stat labels and loading line only.

#### MySQL/PostgreSQL backends

Browsers cannot speak MySQL/Postgres wire protocols, so these
backends put a generated serverless API between the page and
the owner's database:

```
page runtime ──HTTPS JSON──▶ generated API ──SQL──▶ MySQL/Postgres
```

`DATA "orders" MYSQL "https://api.example.com"` (or
`POSTGRES`) names the API base URL; a `kelik.json` `"sql":
{ "apiUrl": … }` entry can supply it. `ACCOUNT LOGIN "api"`
signs in against the API (email + password, HMAC bearer
token). `kelik db create --backend mysql|postgres` generates:

- `schema.sql` — dialect DDL: a `kelik_users` table (salted
  PBKDF2 password hashes), one table per `DATA` block (typed
  columns, `status` on queue tables, foreign keys for
  `RELATION` with `ONDELETE`, indexes for relation/owner/
  view-query fields);
- a deployable API (`--target vercel` function or
  `--target worker` Cloudflare Worker + Hyperdrive) whose
  platform-neutral core binds every value as a SQL parameter
  (`?` MySQL, `$n` Postgres), takes identifiers only from a
  generated allowlist, enforces the `PERMIT` matrix (public
  reads strip `PRIVATE` fields, owner-row scope filters to
  the caller's rows, queue submissions are forced to
  `status=pending`, only write-role moderators may change
  status), validates/coerces input against the `FIELD`
  definitions, and serves list/search/filter/sort/pagination
  plus `/stats` aggregates;
- `SETUP.md` — the owner's deploy steps. Database
  credentials and `KELIK_API_SECRET` live only in the API's
  environment, never in source, `kelik.json` or the page.
  `kelik db user add <email> --role owner` writes a
  `kelik_users` insert (password hashed locally, never
  stored); `kelik db status` checks `<api>/health`;
  `kelik db migrate` regenerates schema + API (the schema is
  create-if-not-exists; column changes to existing tables
  need a reviewed `ALTER TABLE`).

The DATA language is identical across backends: `PRIVATE` is
enforced by the API's field stripping + permits, `ENCRYPTED`
adds client-side AES-GCM (public queue submissions seal to
the owner's `SEALKEY`, as on Supabase), `OWNER`/`PERUSER`
work through the API's per-request checks. `LIVE`/`ROWCALL`
stay Supabase-only (KL3060). Missing/invalid API URLs are
KL3073; `PUBLIC` + `PRIVATE`, `SUBMIT "pr"`, and unsealed
`ENCRYPTED` queue submissions are KL3074.

#### Admin generator: `kelik admin`

`kelik admin --from page.kelik [--out admin.kelik]
[--compile]` generates an admin dashboard **as Kelik source**
from the page's `DATA` schemas: an `ACCOUNT` login matching
the backend, per-table `DATASTATS`, searchable/paginated
editable `DATATABLE` browsers (with `JOIN` display columns),
a pending moderation queue (`FILTER "status=pending"`) for
queue tables, and add-record `DATAFORM`s. The page's `DATA`
blocks are reused verbatim, so the admin works on GitHub,
Supabase and SQL backends alike and compiles to both targets
with the usual proof record. On mixed-backend pages the
login matches the first table's backend; other-backend tables
render read-only with an explanatory note.

#### Kelik Studio

Kelik Studio (`studio/`, built to `studio/dist`) is the
visual editor: a static web app running the compiler/engine
in the browser. It edits multi-page projects (page list,
layout/tokens), offers a section/component palette with
drag-to-reorder, a live compiled preview in an iframe with
desktop/tablet/mobile breakpoint widths, a property panel
(text, token colours, spacing, breakpoint overrides written
as generated classes), click-to-edit text, brief → generate,
repair/QA/deploy panels, a data panel with API docs view,
and a role simulator (preview as owner/staff/public — UI
preview only; real enforcement stays server-side). The
source of truth remains `.kelik` text: every visual edit
rewrites source deterministically through the AST printer,
and round-trip stability is tested (`tests/studio.test.ts`).

#### Honest limits

- SQL backends are verified against an in-memory SQL executor
  and generated-API handler tests, not a live MySQL/Postgres
  server; the owner's deploy steps are in the generated
  `SETUP.md`, after which `kelik db status` confirms
  reachability.
- Studio drag-and-drop reorders section cards (HTML5 DnD);
  free-form canvas dragging is not claimed. The role
  simulator previews visibility; it does not authenticate.
- Admin dashboards inherit each backend's honest limits
  (GitHub write volume, Supabase RLS scope, SQL API hosting).

### 13.10 MCP server (v3.9)

The Kelik MCP server exposes the compiler and the Generation
Engine to any Model Context Protocol client (Claude Code, Cursor,
and other MCP hosts) as tools with compile-time guarantees. It is
a transport, not a language change: no new commands, props or KL
codes; grammar.json changes only in `specVersion` /
`compilerVersion`.

**Transport.** JSON-RPC 2.0 over stdio (newline-delimited), the
MCP stdio transport. Entry points: `kelik mcp` and the standalone
`kelik-mcp` bin. Protocol revisions 2024-11-05, 2025-03-26 and
2025-06-18 are supported; the server negotiates the client's
requested revision when supported and otherwise answers
2025-03-26. Methods: `initialize`, `notifications/initialized`,
`ping`, `tools/list`, `tools/call`, `resources/list`,
`resources/read`. Malformed lines answer JSON-RPC parse errors;
unknown methods answer -32601; notifications never receive
responses. Nothing but protocol frames is written to stdout.

**Tools.** Each tool declares a JSON-Schema input and returns a
structured result (text content + `structuredContent`):

- `kelik_grammar` — the language card (or full grammar JSON):
  every command, prop, rule and error code, generated from the
  same tables the semantic analyzer uses.
- `kelik_compile` — single `source` or project `files` map →
  ok, byte/gzip/request stats, proof summary, structured
  diagnostics with machine-applicable fixes. Any error means
  `ok: false` and no output; partial success is never returned.
  `output: "full"` adds the HTML.
- `kelik_verify` — recompute a document's embedded proof record;
  PASS/FAIL per claim.
- `kelik_explain` — a diagnostic code, a construct, or a source
  walkthrough.
- `kelik_generate` — brief → validate → generate → repair → QA
  → compiled summary; missing business data becomes owner TODOs,
  prices are never invented.
- `kelik_repair` — apply compiler-issued fixes until clean;
  returns repaired source and what changed.
- `kelik_qa` — structured QA report (static checks always;
  headless-browser viewport checks only when `browser: true`).
- `kelik_proof_report` (v3.20, the 8th tool) — shareable proof
  report page from emitted documents (§13.25).

**Resources.** `kelik://card` (language card, markdown) and
`kelik://grammar` (grammar.json).

**Determinism and safety.** Tool results are deterministic: same
inputs, byte-identical outputs. The server is fully local — it
makes no network calls and reads or writes no files; tools
operate only on the inputs they are given. QA browser checks run
only on explicit request. Invalid arguments return MCP
`isError` results; tool failures never crash the server.

**Honest limits.** The stdio transport serves one local client
per process; there is no hosted/remote MCP endpoint in 3.9.
Deploy remains a CLI concern (`kelik deploy`), deliberately not
an MCP tool: publishing is a human-approved step.

### 13.11 Developer experience: formatter, LSP, fix diffs (v3.10)

Editor tooling is a transport over the same compiler tables, not
a language change: no new commands, props or KL codes.

**Formatter (`kelik fmt`).** Rewrites a `.kelik` file into
canonical form, in place, or stdin→stdout with `-`. `--check`
writes nothing, prints a diff summary (lines that would change,
first differing lines) and exits 1 when any file is unformatted;
`--json` reports per-file verdicts. Exit codes: 0 formatted, 1
check failed / read error / parse errors in a formatted file
(the file is still formatted best-effort), 2 usage errors.
Formatting is **idempotent** (`fmt(fmt(x)) == fmt(x)`) and
**comment-preserving**. Canonical form:

- 4 spaces of indentation per nesting level. `PAGE` and
  `LAYOUT` are transparent: their direct children (`HEAD`,
  `BODY`, …) sit at column 0, matching `examples/`.
- One space between tokens; language words in UPPERCASE
  (keywords, commands, property names, enum words). Identifiers
  that are not language words — `USE` prop names,
  `plugin:NAME` commands — keep the author's case. String
  contents are never touched.
- Named END lines (`END HEAD`, `END SECTION`, `END TAB`, …).
  Plugin blocks keep the bare `END` the parser expects.
- Property lines are reordered into the **canonical property
  order** of their block: the order the properties are declared
  in the grammar tables (`src/grammar.ts`). `HEAD` uses
  `HEAD_PROPS` order (TITLE, DESCRIPTION, LANGUAGE, AUTHOR,
  BUDGET, BADGE, TARGET, EDIT, ANALYTICS, CANONICAL, OGIMAGE,
  PUBLISHED — spec 3.13 article date, §13.17);
  `BUSINESS` uses `BUSINESS_PROPS`; `FORM` uses `FORM_PROPS`
  followed by `STYLE_PROPS`; style contexts (`STYLE`, element
  rules, `CLASS` blocks and variants, container instance props,
  heading block props) use `STYLE_PROPS`; every other prop
  block uses its command's prop table (e.g. `IMAGE`: SOURCE,
  ALT, WIDTH, …). Properties absent from the table keep their
  relative order after the known ones. Reordering applies to
  runs of consecutive property lines within one block; a
  comment line directly above a property travels with it, and a
  blank line ends a run. `USE` values, `COMPONENT` `PROP`
  declarations, plugin props and block order are never
  reordered.
- Blank lines collapse to at most one (placement otherwise
  preserved); no trailing whitespace; LF endings; exactly one
  trailing newline; a leading BOM is dropped. `SCRIPT` block
  contents are re-indented but otherwise untouched.

Structure (nesting depth, END labels, property groups) comes
from the parsed AST — page, layout, styles-file and partial
(INCLUDE) files all format. Files with parse errors format
best-effort from a tolerant line scanner, and their diagnostics
are reported. The printer (§AST round-trip) remains the
AST→source renderer for generated code; the formatter works
over the author's source so comments and layout survive.
Programmatic API: `formatSource()`, `checkFormatted()`,
`canonicalPropOrder()`.

**Fix diffs.** Human diagnostics from `kelik check` /
`kelik compile` now show a compact "yours → fixed" snippet
under every diagnostic that carries a machine fix: the
offending lines (`-`) and the lines the fix produces (`+`),
capped at six lines per side. The explain report carries the
same snippet per diagnostic (`diff` field; rendered in text
output), so MCP `kelik_explain` source walkthroughs show it
too. One shared helper (`src/diff.ts`: `fixDiff`,
`renderFixDiff`, `formatDiagnosticsWithDiffs`) renders all
three surfaces; JSON diagnostic output is unchanged.

**Language server (`kelik lsp`).** LSP over stdio (JSON-RPC 2.0,
Content-Length framing, zero runtime dependencies), also as
the `kelik-lsp` bin. Full-document sync; diagnostics compiled
with the document's nearest `kelik.json` project context so
the editor matches `kelik check` (diagnostics inside INCLUDE
partials / LAYOUT files publish against those files); hover
and completion from the grammar tables (block-aware commands,
properties, enum values); formatting via the formatter above;
quick-fix code actions applying diagnostic fixes. The VS Code
extension in `editors/vscode` is the reference client
(vscode-languageclient, with a check-on-save fallback). Full
guide: docs/LSP.md.

**Honest limits.** The LSP server speaks full-document sync
only and offers no rename/references/document symbols yet.
Completion context is a tolerant line scan, so plugin-command
properties complete generically. The formatter canonicalises
presentation only: it never reorders blocks, never rewrites
string contents, and leaves lines the lexer would reject
(KL1002) untouched apart from indentation.
### 13.12 Ecosystem: component registry, templates, share links (v3.10)

**Component registry.** A registry is an index JSON
(`registryVersion: 1`) plus one `.kelik` file per component;
the full format, publishing guide and security rules are
normative in docs/REGISTRY.md. The CLI surface:

- `kelik registry list [--registry <url>] [--json]` and
  `kelik registry search <term>` enumerate a registry: the
  built-in registry shipped in the package (`registry/`:
  navbar, hero, pricing, reviews, gallery, faq, contact-form,
  footer), a `--registry` URL, or the project's `kelik.json`
  `"registry"` URL, in that precedence.
- `kelik add <name> [--registry <url>] [--dir <project>]
  [--json]` installs a component: its source is written to
  `components/<name>.kelik` in the project and recorded in
  `kelik.json` `"components"` as `{ version, component, file,
  registry }`. Re-adding reports the version change.
- Remote registries and component files must be https; plain
  http is refused (KL4080) except for localhost. The index
  is schema-validated and the component source must parse as
  `COMPONENT` blocks declaring the component the index
  promises, or nothing installs (KL4081). An unknown name is
  KL4082.
- At compile time the expansion phase loads every recorded
  component file into the page's COMPONENT map (§13.9):
  `USE` resolves installed components exactly like page
  components, diagnostics inside a template name the
  component file, a page `COMPONENT` of the same name
  overrides the installed one (KL3070 warning), and installed
  components never warn when unused. Builds stay offline and
  deterministic — the network is touched only by `kelik add`.
- Component files contain bare `COMPONENT` blocks (no `PAGE`
  wrapper); content outside a `COMPONENT` block is KL3070.

**Templates.** `kelik new <template> [dir] [--force] [--json]`
scaffolds a complete project from `templates/` in the package
(business, restaurant, portfolio, landing); `kelik new
--list` enumerates them. A scaffold refuses a non-empty
target without `--force` (KL4083). Every template compiles
and passes `kelik verify` out of the box, uses installed
registry components for its sections, carries honest
placeholder copy instead of invented facts (prices and
reviews are props/placeholders the owner replaces), and
ships a README with the next steps. The token
`{{project-name}}` in template text files is replaced with a
humanised form of the target directory name.

**Playground share links.** A `PLAYGROUND` (§13.9) emits a
*Copy share link* button. Clicking it encodes the editor
source into the URL hash — `#k1.<base64url>` over the
deflated UTF-8 source (CompressionStream `"deflate"`), with
a `#k0.<base64url>` raw fallback where compression is
unavailable — copies the link, and updates the address bar.
Opening a link whose hash carries a share payload loads that
source into the first playground on the page and compiles
it; any malformed, oversized (>256 KB decoded) or
non-share hash is ignored and the default preset loads.
Choosing a preset clears the hash. Share links are an HTML
target feature; the canvas fallback is unchanged.
### 13.13 Guarantees (v3.10, Track A)

Version 3.10 promotes four compile-time guarantees from
conventions to checked claims, and closes three validator gaps
found by the seeded-error benchmark trial. Everything is
backwards compatible: untyped DATA, forms without destinations,
and projects without budgets compile exactly as before (with new
warnings where a guarantee could apply but was not declared).
docs/GUARANTEES.md is the honest companion: what each check
covers, what it does not, and where the models stop.

1. **Typed DATA** (§13.5): `FIELD` types now include `ENUM`,
   `URL` and `IMAGE`; `RECORD` seed blocks are type-checked
   against the schema (KL3077–KL3082), field uses in
   `FILTER`/`SEARCH`/`SORT`/`JOIN`/`SUM` are checked against the
   declared types (KL3083), untyped DATA warns (KL3080), and
   `kelik db create`/`migrate` seed the backends from validated
   records.
2. **Accessibility proof** (§7.5, §7.6, §7.8): the proof record
   carries tap-target and form-label measurements taken from the
   emitted document plus a per-check summary; `kelik verify`
   recomputes them, and a missing or tampered a11y section
   fails. KL3084 warns on unusable form labels at compile time.
   Contrast pairs in the proof include the footer band
   (compiler 3.10.1): when the emitted document declares footer
   link inheritance and carries a footer band, the pair
   `footer` (footer foreground on footer background) is
   recorded and recomputed by verify; documents emitted before
   3.10.1 recompute to their recorded pairs unchanged. Compile
   -time contrast (KL3051) is band-aware: ancestor band
   backgrounds from element rules, classes and inline props
   seed the measurement.
3. **Budget enforcement** (§6.7): byte and request budgets are
   hard errors when exceeded (KL3022/KL3085). The only opt-out
   is `RELAXED "reason"`, recorded in the proof and honoured by
   verify (KL3086); `REQUESTS` sets a request budget per page,
   `requestBudget` in kelik.json sets the project default.
4. **Form destination routing** (§10.4): forms declare
   `DESTINATION`s and route fields with `SEND`; a collected
   field that flows nowhere (KL3089) or to an undeclared
   destination (KL3090) fails the build. The proof claims the
   routing and verify re-derives it. Scope is deliberately
   narrow: form fields → declared destinations, nothing more.
5. **Strict value validation**: colours are validated wherever
   a colour is accepted (KL3093 — `"#0B6E4"` no longer passes
   through to CSS), lengths require supported units (KL3026 —
   `"17pixels"` errors with a `17px` fix), and local page links
   are checked against the known page set (KL3094 in project
   builds, KL3095 when the page set is only partly known).

The seeded-error benchmark trial (ten seeded defects in a
reference page) caught 7/10 before these fixes — missing the
malformed colour, the bad size unit and the broken link — and
10/10 after; `tests/seeded-errors.test.ts` regression-protects
the trial.

### 13.14 Effects (v3.11)

`EFFECT` lines decorate a host container (`SECTION`, `HEADER`,
`FOOTER` or `DIV`) behind its content. Effects are decorative
by construction: layers are `aria-hidden`, `pointer-events:
none`, absolutely positioned, and animate `transform`/`opacity`
only, so they never shift layout, cover text, or enter the
accessibility tree. The effects runtime is emitted only when a
page uses an effect (the lightweight rule).

```kelik
SECTION
    EFFECT PARTICLES COUNT "80" COLOR "#6E9BFF" SPEED slow LINKED
    EFFECT GRADIENT FROM "#E8F0FE" TO "#F3E8FD" ANGLE "135"
    EFFECT PARALLAX DEPTH "0.3"
    EFFECT REVEAL WORDS STAGGER "80"
    H1 "Welcome"
END
```

- **PARTICLES** — a seeded particle field on a decorative
  canvas (HTML) or in the canvas render loop (canvas target).
  `COUNT` defaults to 90; the hard budget is 160 per effect and
  320 per page (KL3102), scaled down automatically on small
  screens. Over-budget requires `RELAXED "reason"` (KL3103
  warning; bare `RELAXED` is KL3104). `SPEED` is `slow`,
  `normal` or `fast`; `LINKED` draws connecting lines between
  near particles. A frame guard measures frame time: sustained
  slow frames reduce the active particle count automatically
  (documented behaviour, not a silent failure).
- **REVEAL** — children fade/translate in as they enter the
  viewport, staggered by `STAGGER` ms. `WORDS` reveals leaf
  text word by word (per-word spans on HTML, per-word alpha on
  canvas); the full text is always in the document and mirror.
  Hiding is gated on the JS-enabled class, so no-JS renders
  everything immediately.
- **PARALLAX** — the decorative layer (background image,
  gradient or particles, in that priority) moves at `DEPTH`
  (0..1) of the scroll delta, clamped to ±12% of the host
  height with overscan so edges never show.
- **GRADIENT** — an animated `FROM`→`TO` background gradient at
  `ANGLE` degrees. Both stops are contrast-checked against the
  host's effective text colour (KL3108, with a passing-shade
  fix), so a gradient can never make text unreadable.

**Guarantees.** Under `prefers-reduced-motion` every effect is
disabled and content is fully visible immediately. Unknown
kinds/options are KL3100 (with a fix), invalid values KL3101,
misplaced effects KL3105, duplicate kinds KL3106, and effects
with nothing to animate warn as KL3107. The proof record lists
the effect kinds, the particle totals and any RELAXED reasons;
`kelik verify` recomputes them from the document. Engine
briefs accept `effects: { particles, reveal, parallax,
gradient }` — the engine applies particles + gradient +
parallax to the hero and reveal to sections, with gradient
stops lightened until body text passes WCAG AA.

### 13.15 FitLab interaction pack (v3.11)

Thirteen interaction features modelled on production
marketing sites (the FitLab pattern), each declarative, each
with a no-JS fallback, reduced-motion behaviour, proof claim
and verify recomputation. Diagnostics are KL3109–KL3120.

1. **Video hero** — container props `VIDEOBG "file.mp4"`,
   `VIDEOPOSTER`, `VIDEOBYTES`, `VIDEOBGALT`: a muted looping
   autoplay background video behind the hero content. The
   poster shows under reduced-motion and without JS; a
   declared size over 6 MB warns (KL3111). The canvas target
   draws the poster (canvas cannot play video — a documented
   limit).
2. **Counters** — `COUNTER "9.7" SUFFIX "/10" LABEL "…"`
   counts up on view with ease-out easing; the final formatted
   value is in the HTML and mirror (SEO sees the real number).
3. **Word reveal** — `EFFECT REVEAL WORDS` (§13.14).
4. **Modals from cards** — `DIV ONCLICK "OPEN id"` makes a
   whole card open a `MODAL` (focus trap, Esc, aria). Without
   JS the modal content is visible inline.
5. **Multi-step wizard** — `FORM STEPS` with `STEP "Label"`
   groups, a "Step n of m" progress indicator, per-step
   validation and Previous/Next (`NEXTLABEL`/`PREVLABEL`).
   `INPUT TYPE "PILLS" OPTIONS "A|B|C"` is a pill
   multi-select (required means at least one chosen). The
   submit button lives in the last STEP; DESTINATION/SEND
   taint rules are unchanged; no-JS renders one long form.
   Structural errors are KL3113.
6. **Auto tabs** — `TABS AUTO "5000"` advances with a progress
   line, pausing on hover, focus and reduced-motion
   (KL3112 outside 2000–60000 ms).
7. **Peek carousel** — `CAROUSEL PEEK`: the next slide peeks
   from the edge (82% slide width by default), finite, arrows
   disable at the ends (KL3119 off CAROUSEL).
8. **Mega menu** — `NAV MEGA`: a Menu button opens a
   full-screen overlay; DIV children are columns, `FEATURED`
   marks the featured card. Esc closes, focus is trapped and
   returned; no-JS renders a normal nav (KL3114).
9. **Video lightbox / on-view** — `VIDEO … LIGHTBOX` renders
   a poster button opening a dialog player; `ONVIEW`
   autoplays muted in view, never under reduced-motion
   (KL3110).
10. **Sticky split** — `SECTION STICKY` (or `SPLIT "true"`):
    the first column sticks while the rest scrolls (the
    locations pattern); stacks on narrow screens (KL3115).
11. **Consent + back-to-top** — `CONSENT` renders a cookie
    banner (Accept/Refuse, optional `PRIVACYURL`); the choice
    is stored and `ANALYTICS` loads only after Accept.
    `BACKTOTOP "label"` shows after 600px of scroll (KL3116).
12. **Steps + mosaic** — `STEPS`/`STEP` numbered process
    steps; `MOSAIC` asymmetric image grid (first tile 2×2,
    every fourth spans two columns) with overlay captions
    (KL3117). Both ship as registry components
    (`process-steps`, `mosaic-gallery`, plus `stat-counters`
    and `consent-banner`).
13. **Hover-reveal cards** — `DIV HOVERREVEAL` with a
    `CARDOVERLAY` child reveals overlay content on
    hover/focus; touch devices show it statically (KL3118).

Engine briefs accept `features: { videoHero, counters,
peekCarousel, modals, autoTabs, wizard, stickyLocations,
consent, backToTop, steps, mosaic, hoverCards, megaMenu,
videoLightbox }`. Counter values and video files come only
from the brief — the engine never invents statistics. Engine
QA adds checks for reduced-motion safety, the particle
budget, no-JS visibility, transform/opacity-only motion,
counter final values, wizard rendering, consent-gated
analytics and video posters.

### 13.16 Live-Data Mode (v3.12)

Content bound to a backend updates on the live site when
edited in the admin — no rebuild — while the page shell stays
static. Diagnostics are KL3121–KL3129. Full guide:
docs/LIVE-DATA.md; demo: examples/live-gym.

1. **Marking live.** `DATA "prices" GITHUB "owner/repo" LIVE`
   (header keyword, or a `LIVE TRUE` prop line) marks a typed
   collection live-bound; `BIND "prices" LIVE` marks one
   binding. This is content freshness, distinct from
   `DATATABLE LIVE` (§13.7 realtime panels).
2. **BIND + TEMPLATE.** `BIND "table"` renders one `TEMPLATE`
   row per record. `{field}` placeholders substitute row
   values (`{{` is a literal brace) in leaf text and in the
   `URL`/`SOURCE`/`SRC`/`ALT`/`CAPTION`/`TEXT`/`LABEL`/`TITLE`
   props. Template nodes: leaves, containers, `IMAGE`,
   `LINK`, `BUTTON`, `USE`, `EFFECT` — forms, inputs, data
   views and nested `BIND` are KL3126; `BIND` inside `FORM`
   is KL3129. Binding props: `EMPTY` (no-rows note),
   `REFRESH` (seconds; 0 = once, else 15–3600, KL3127),
   `CLASS`, `ID`. Unknown tables are KL3121, unknown
   placeholder fields KL3122 (both with fixes).
3. **Public projection.** Only public fields are exposed:
   `PRIVATE`, `ENCRYPTED`, `OWNER` and `PASSWORD` fields are
   excluded, and binding one is KL3124. A live table without
   a `FIELD` schema is KL3128 (fetched rows could not be
   validated); without `RECORD` seeds it warns KL3128.
4. **Snapshot + runtime.** The build bakes the snapshot rows
   into the document as real content (SEO, no-JS, first
   paint). `kelik build` refreshes the snapshot from the
   backend when kelik.json `"live"` is configured; any fetch
   failure falls back to the `RECORD` seeds with a warning.
   The live runtime ships only when a live binding exists. It
   fetches the collection JSON, validates the whole payload
   against the typed schema (any invalid row rejects the
   payload), and swaps rows in one frame with the container
   height held — no layout shift. Fetch failure keeps the
   last good snapshot; there is no error UI. Backend values
   are untrusted input: they render through text nodes and a
   URL allowlist, never as HTML. Caching is
   stale-while-revalidate with `ETag`/`If-None-Match` and an
   optional payload `version`. `window.KelikLive.refresh()`
   forces a re-fetch; `data-kelik-live-state` reports
   `snapshot`/`fresh`.
5. **Read URLs.** GitHub: `raw.githubusercontent.com/<repo>/
   <branch>/data/<table>.json` (repository must be public,
   KL3125). Supabase: PostgREST with the anon key under RLS
   (`PUBLIC TRUE` required, KL3125). SQL: `<apiUrl>/live/
   <table>`. kelik.json `"live"` may override with `readUrl`
   (`<readUrl>/<table>.json`, https or localhost). No
   resolvable URL is KL3123.
6. **Writes.** `liveWrite(table, rows, target)` validates the
   full replacement row set server-side (unknown fields and
   bad types rejected) before writing: Supabase PostgREST
   upsert with the service key (JSON bodies —
   parameterised by construction), GitHub Contents API
   commit with a rev check (stale rev = conflict), or a local
   JSON store. Secrets come from the environment only. The
   Editor admin REST shape is `GET|PUT /api/live/:table`,
   `POST /api/live/:table/rows`, `DELETE
   /api/live/:table/rows/:id` (422 schema errors, 409 rev
   conflicts, ETag on reads); `kelik live serve` implements
   it locally for demos.
7. **Proof + QA.** The proof record carries `live.bindings`
   (id, table, live, backend, rows, snapshot SHA-256,
   fields) and `live.runtime`; `kelik verify` re-derives
   bindings from the document (embedded config on HTML, bind
   scene nodes on canvas), recomputes snapshot hashes,
   validates snapshot rows, and checks runtime presence
   matches live bindings. Engine QA adds `live-snapshot`,
   `live-runtime`, `live-urls` (static) and
   `live-freshness`, `live-fallback`, `live-cls`, `live-xss`,
   `live-schema` (browser, mock-backend interception).
8. **Canvas.** Bind scenes carry snapshot rows plus the
   template; the canvas runtime rebuilds the scene from
   fresh rows and redraws. The mirror keeps the snapshot
   text. Freshness contract: the mirror is the last build
   snapshot; runtime content is the same fields with fresher
   values — never different claims. A rebuild re-syncs the
   mirror.

### 13.17 Studio Power Pack: themes, blog, media, extensions (v3.13)

Kelik Studio gains four builder powers — themes,
posts, media, plugins — rebuilt on Kelik guarantees: every
mutation is a draft behind the same proof/verify gate, and
nothing ships that fails it. Diagnostics are KL3130–KL3137.
Full guide: docs/STUDIO-POWER.md.

1. **Themes.** A theme is a design preset (palette, font
   pairing, radius/shadow/spacing personality) plus a
   contrast guarantee. Applying one rewrites the project
   tokens (`brand`, `accent`, `paper`, `ink`, `surface`,
   `muted`, `onbrand`), remaps layout colour roles onto
   those tokens, merges themed classes into the styles
   file, and span-edits layout `FONT` props — the site's
   own classes and content are preserved. The palette is
   resolved deterministically: six foreground/background
   pairs (button text on brand, body text on paper and
   surface, secondary text on paper, accent on paper,
   brand on paper) must each reach WCAG AA 4.5:1; a pair
   that fails is auto-adjusted (lightened/darkened, or the
   button text colour re-picked) with a plain-language
   note — never silently broken. A palette no adjustment
   can save is KL3135 and nothing is applied. Theme
   previews compile the real site with the candidate
   palette; apply is gated by a full build and reversible
   through Publish → History. The customise panel edits
   brand/accent/paper/ink with a live contrast readout
   over the same resolver.
2. **Blog CMS.** `kelik.json` gains `"blog": { "path",
   "title", "siteUrl"?, "author"? }` (KL3130 on a malformed
   config). Posts live in `blog/posts.json` as typed
   records (title, slug, body, excerpt, cover + coverAlt,
   categories, tags, status, publishAt, SEO title/
   description, author) validated like DATA (KL3132).
   The compiler generates the blog index and one page per
   visible post, an RSS 2.0 feed (`blog.xml`), and — when
   the project already emits one — a refreshed sitemap.
   Post pages carry HEAD `PUBLISHED` (an ISO date;
   malformed is KL3131), which emits `og:type article`,
   `article:published_time` and a schema.org `BlogPosting`
   JSON-LD block in both targets; `kelik verify` requires
   all three. **Scheduling is enforced by construction:**
   the generated index mirrors only visible posts
   (published and due) into its DATA `RECORD`s and live
   rows, post pages are generated only for visible posts,
   and a KL3136 guard fails the build if an unpublished
   post's title, slug or excerpt appears in any output
   file (index, pages, RSS, sitemap, live rows). Bodies
   use a small safe formatting set (paragraphs, `##`/`###`
   headings, `-` lists, `>` quotes, code fences,
   `![alt](src)` images, `[text](url)` links); body text
   is data — it compiles to Kelik leaves, so markup in a
   body is inert text, never HTML. When the project has a
   live backend (§13.16) the visible rows sync through
   `liveWrite` at publish, so the index stays fresh
   without a rebuild; with no backend the blog binds a
   `DATA "posts" LOCAL` table (below).
3. **`DATA … LOCAL`.** A build-time-only table: `FIELD`s
   and `RECORD` seeds compile into the page like any
   snapshot, but no backend, runtime or read URL exists.
   `LIVE` on a LOCAL table, `PRIVATE`/`ENCRYPTED` fields
   on one, and data views (`DATATABLE`/`DATAFORM`) over
   one are KL3137; `BIND` is the intended view. A LOCAL
   table ships no data runtime, and verify requires
   runtime markers only when a runtime-backed table is
   claimed.
4. **Media Library.** Uploads pass the editor's hardened
   pipeline (8 MB cap, magic-byte sniffing, SVG and
   polyglot rejection, sharp re-encode with metadata
   stripped — KL3133 on any problem) and immediately get
   responsive variants (480/960/1440 webp+jpg) merged
   into `kelik-assets.json`, so compiled pages carry
   srcset/sizes/width/height with no separate assets
   step. Alt text lives in `assets/media.json`; a missing
   alt is flagged in the library and fails the build the
   moment the image is used (KL3014). Replace keeps the
   same path (variants regenerate); delete is refused
   while the image is used anywhere (pages, layouts,
   components, posts) unless forced. The image picker is
   available in Edit, in the brief wizard's photo steps,
   and for blog covers.
5. **Extensions.** The component registry (§13.12) gains
   an extension manifest per component: `category`,
   `minKelik`, and declared `settings` (each naming a real
   `USE` prop: TEXT, NUMBER, CHOICE with choices, or
   BOOLEAN). Studio's Extensions gallery installs with
   one click — install, uninstall, settings changes and
   page inserts all run the full build gate and roll back
   with a plain reason on failure (KL3134), so an
   extension can never break a site or bypass proof.
   Uninstall is refused while a page uses the component
   (force removes the `USE` blocks). The manifest format
   is the contract for future third-party extensions;
   3.13 ships first-party registry installs only.
6. **Menus.** The Menus editor reorders, renames and
   shows/hides `kelik.json` `pages` entries (the same
   list `PAGES` expands from) — gated by the same build
   check, so a menu change that breaks a link is refused
   with the reason.

### 13.18 Studio Database Choice (v3.14)

Studio gains a **Database** section: the owner chooses where the
site's data lives — **GitHub** (free & simple), **Supabase**
(free tier + logins), **MySQL** (existing hosting), **Postgres**
(advanced) or **Local** (testing). The choice is recorded in
`kelik.json` `"database"` as identifiers only (`backend`, and
for SQL: `host`, `port`, `database`, `username`, `tablePrefix`,
`ssl`); a secret key in that block is KL3140.

1. **The 5-minute database setup.** The MySQL/Postgres form asks
   for five familiar fields: **Database name**, **Username**,
   **Password**, **Database host** (default `localhost`),
   **Table prefix** (default `kelik_`), plus Port (3306/5432)
   and an SSL toggle. "Test connection" and "Preview tables"
   precede the single **Run the installation** button, which
   tests, creates tables and seeds them with the site's current
   content, then shows a success screen listing every table.
   The prefix applies to all generated tables (`kelik_prices`,
   `kelik_users`) and is validated: letters, numbers and
   underscores only (KL3141).
2. **Additive only.** Installation and later schema changes run
   `CREATE TABLE IF NOT EXISTS` and `ADD COLUMN` for what is
   missing (KL3143 guards the planner). Tables and columns are
   never dropped or retyped by Kelik.
3. **Parameterised by construction.** Every value reaches SQL
   as a bound parameter; identifiers come only from validated
   DATA schemas through the identifier allowlist. The test
   suite proves a hostile value (`x'); DROP TABLE…`) travels in
   the parameter list and never in the SQL text.
4. **Credentials server-side.** Localhost Studio stores them in
   `.kelik-editor/database.json` (mode 0600, excluded from
   publish snapshots); the live API reads `KELIK_DB_*`
   environment variables and refuses writes. Passwords never
   appear in `kelik.json`, published files, proof records
   (backend name only) or browser responses. Connection errors
   are plain-language (KL3142) and scrubbed of the password.
   Least-privilege guidance is shown in the form: a dedicated
   user with CREATE/ALTER/SELECT/INSERT/UPDATE/DELETE on this
   database only.
5. **One write path.** Admin edits, blog sync and Live-Data all
   write through `liveWrite` — now with `mysql`/`postgres`
   targets beside supabase/github/local. Publishing with a
   Studio-chosen backend pushes every table's current rows to
   it and records `lastSync`. Live reads for SQL backends use
   the generated API's `GET /live/<table>` route (PUBLIC tables
   only, public projection — PRIVATE/ENCRYPTED/OWNER/PASSWORD
   fields never leave the API), recorded as `live.readUrl`.
6. **Switching backends.** "Copy data and switch" reads every
   table from the old backend, validates it against the typed
   schema, writes it to the new one, then reads it back and
   compares row counts and snapshot hashes. Any mismatch is
   KL3144: the site stays on the old backend, which is never
   modified by a switch.
7. **Health.** The Database section shows connection status,
   per-table row counts, storage size (where the backend
   reports it) and the last sync time.
8. **Supabase discipline.** Choosing Supabase shows the RLS
   checklist (RLS on, public SELECT only on PUBLIC tables,
   service key server-side only) and stores the service key
   with the credentials, never in `kelik.json` (the anon key
   stays in `"supabase"`, public by design).

Diagnostics are KL3140–KL3145. Full guide: docs/DATABASES.md.

### 13.19 Plugin SDK: third-party extensions (v3.15)

Anyone may build an extension other people install. The
defining rule: **an extension is declarative**. It ships
components in Kelik's own grammar, a manifest declaring
exactly what those components touch, and nothing else — no
code runs, no markup is injected, and no data is reachable
beyond the declaration. Every claim in the manifest is
checked before install.

1. **Package.** A folder or `.zip` containing
   `kelik-extension.json` (`manifestVersion: 1`): identity
   (slug name, `MAJOR.MINOR.PATCH` version, author,
   description 10–280 chars, category, `minKelik`, license),
   `components[]` (name + package-relative `.kelik` file),
   `settings[]` (name, component, prop, label, type
   TEXT/NUMBER/BOOL/CHOICE/COLOR/URL/TEL, default, required,
   choices, help), `data[]` (typed table schemas with
   optional seed rows) and `permissions` (data read/write,
   form destinations by name+kind, `liveData`, external
   link/media hosts, particle budget, byte/request budgets).
   Write implies read; declared tables and permissions must
   agree (KL3157). Only `.kelik`, `.json`, `.md`, `.txt`
   files may ship; caps are 64 files, 5 MB total, 1 MB per
   file; traversal, absolute paths, symlinks, duplicates and
   non-UTF-8 content are refused (KL3155). Manifest JSON
   carrying `__proto__`/`constructor`/`prototype` keys is
   refused before parsing into objects (KL3150). The package
   hash is sha256 over the canonical manifest JSON plus
   path-sorted file bytes.
2. **Permission audit.** Components are parsed and walked:
   BIND/DATATABLE/DATASTATS require read; DATAFORM and
   editable DATATABLE require write; BIND placeholders must
   name schema fields; LIVE bindings require `liveData`;
   FORM ACTION/DESTINATION endpoints must exactly match
   declared destinations and INPUT SEND names must be
   declared; static link/media hosts must be declared (a
   prop-only URL hides its host and is refused — the host
   must appear literally); particle counts sum against the
   declared budget; `{{prop}}` placeholders must name
   declared props. Forbidden constructs (KL3156): `plugin:`
   commands, INCLUDE, PLAYGROUND, CALL, PAYBUTTON, budget
   RELAXED, USE of unshipped components, and URL schemes
   other than https/mailto/tel.
3. **The gauntlet** (`kelik extension test`). Manifest →
   audit → a synthesized test page (DATA … LOCAL from the
   declared schemas with seed rows, every component USEd
   with sample settings) compiled with the package's
   components → proof verification → accessibility errors
   fail → measured byte/request deltas against the declared
   budgets → XSS fuzz: hostile values through every setting
   must be refused by type validation, refused by the
   compiler, or render inert with the proof still verifying
   (executable residue is detected by a tag/script scanner,
   never by substring matching on inert text).
4. **Install.** Studio (Community plugins) or
   `kelik extension install`: inspect runs the gauntlet and
   renders the plain-language permissions screen from the
   manifest; install requires explicit approval of exactly
   those permissions (Community-badge packages require a
   second acknowledgement), then applies behind the §13.17
   build gate (snapshot → write → full build → restore on
   failure). Components land in `components/<slug>.kelik`;
   the record in `kelik.json` `extensions[name]` pins
   version, hash, badge, permissions and setting values.
   Declared tables the site lacks are scaffolded as LOCAL
   tables on a generated `src/ext-<name>-data.kelik` page
   (not in menus); inserting a component adds the DATA
   declaration to the page when missing. Updates re-run the
   gauntlet, diff permissions (new grants need fresh
   approval; numeric widenings count as grants), refuse
   downgrades and same-version byte changes (KL3159).
   Uninstall removes components and records, refuses while
   components are still USEd unless forced (forced removal
   deletes the USE blocks), and keeps data tables unless
   the owner chooses deletion.
5. **Marketplace.** The registry index
   (`registryVersion: 1`) lists name, version, author,
   description, category, `minKelik`, https `packageUrl`,
   pinned sha256 `hash`, badge (`verified` = passed the
   gauntlet in registry CI; `community` = not CI-verified)
   and declared permissions. Studio caches the index under
   `.kelik-cache/` and serves it labelled when offline;
   downloads are hash-checked before the local gauntlet
   runs (KL3158). The default registry is the
   `kelik-extensions` repository; submissions are pull
   requests gated by CI running `kelik extension test`.

Diagnostics are KL3150–KL3159. Full guide: docs/PLUGINS.md.

### 13.20 Figma import (v3.16)

`kelik figma <file-url-or-key>` imports a Figma design as a
Kelik project. The defining rule: **nothing is silently
dropped** — whatever Kelik cannot represent exactly becomes a
`// TODO(figma):` comment in the generated source and an
entry in `FIGMA-IMPORT.md` naming the Figma node.

1. **Access.** The importer reads `GET /v1/files/{key}` and
   exports image fills via `GET /v1/images/{key}` (PNG, 2x).
   Every user supplies their OWN Figma personal access
   token; there is no shared or embedded token. Resolution
   order: `--token` flag, `FIGMA_TOKEN` environment variable,
   then `~/.kelik/figma-token` (written only by
   `kelik figma --save-token`, mode 0600, outside every
   project). The token travels only in the `X-Figma-Token`
   header; it never enters project files, generated output
   or logs. Missing-token, 403, 404 and 429 responses
   produce plain messages (the missing-token message walks
   through creating a token). File keys parse from
   `figma.com/design|file|proto|board/<key>/...` URLs or a
   bare key.
2. **Pages.** Top-level frames on the first canvas become
   pages under `src/` (Home/Landing/single-frame → `index`;
   slug collisions get numeric suffixes). Recognisable
   nav/header and footer frames move into the shared
   `layouts/main.kelik` (logo image or brand link + `PAGES`
   nav + optional CTA pill; footer columns + `PAGES` nav),
   keeping the design's header/footer band colours
   (contrast-adjusted only as far as the proof requires,
   reported). A thin top contact bar becomes a band above
   the header; a composite header frame (top bar + logo/nav
   + hero banner) is split into its parts. Duplicate
   header/footer frames stacked at one spot import the
   topmost (last in layer order — the one visitors see) and
   exclude every copy from the body. Body sections sort by
   visual position, not layer order.
3. **Mapping.** Auto-layout HORIZONTAL frames become
   `COLUMNS` (2–4 per row, `GAP` from itemSpacing, `RATIOS`
   from child widths, `VALIGN`/`JUSTIFY` from axis
   alignment); VERTICAL frames stack; free-positioned
   frames rebuild in visual reading order with a report
   entry. TEXT maps by font size (≥40 H1, ≥28 H2, ≥20 H3,
   else P) keeping weight, colour, alignment and line
   height; one H1 per page is enforced (extra H1-sized
   headings demote to H2 at the same visual size). Solid
   fills become backgrounds/text colours; the palette
   collects into `brand`/`accent`/`paper`/`ink` tokens by
   frequency and luminance, referenced as tokens in STYLE
   rules and classes and as literals in body props. Text
   colours failing 4.5:1 on their background are adjusted
   and reported; dark bands carry light text so the
   band-aware contrast proof (KL3051) passes. Button-shaped
   frames (solid fill, one centred label) become pill
   `LINK`s (≥44px tap target), linked to a same-named page
   when one exists. Strokes → `BORDER`, corner radii →
   `RADIUS`, drop shadows → explicit `SHADOW`; repeated box
   styles become classes in `styles.kelik` (every SECTION
   carries the `section` class, per the spacing audit).
   Linear gradients map to CSS gradients (angle
   approximated, reported); image fills export to
   `images/` with layer-name ALT text and design aspect
   ratios; failed exports become labelled SVG placeholders.
   A frame whose image fill sits behind heading/body text
   (hero/banner) maps to `BACKGROUNDIMAGE` + `OVERLAY` +
   `BGALT` — text over the photo, never stacked below it.
   Small saturated icon badges keep their colour square and
   glyph image; a big stat number plus its label becomes one
   inline `COLUMNS` row (`RATIOS "auto,1fr"`); generic image
   layer names borrow the nearest card heading for the file
   name, and images collect in visual order, so card photos
   cannot shuffle between cards. The dominant saturated
   heading colour lands on the layout `H2` rule,
   contrast-adjusted to the nearest passing shade and
   reported (e.g. `#0089D1` → `#0079B8` on white).
   Fonts map to the closest named stack with fallbacks;
   substitutions are reported.
4. **Approximations.** Vectors, boolean operations, stars,
   polygons and lines; radial/angular/diamond gradients;
   inner shadows, layer/background blur, blend modes and
   element opacity; justified text; mixed styles inside
   one text box; generic image layer names — each yields a
   report entry (and a source comment where a node was
   skipped). The importer never invents sections or forms:
   a form appears only when the design itself contains form
   elements. It does add a `BUSINESS` block from contact
   text it can see (phone/email found in the design). A card
   rectangle overlapping the bottom of an image band imports
   as a section pulled over the band with a negative
   `MARGINTOP` equal to the design overlap; a full-bleed
   footer pattern/watermark image imports as the footer
   `BACKGROUNDIMAGE` under a wash of the footer colour at
   (1 − design opacity); hero and footer padding is derived
   from the design geometry instead of fixed values. The CLI
   runs a build check after writing and reports the result
   honestly. Import is a starting point, never pixel-perfect.

The mapper is pure and deterministic: the same Figma
document produces a byte-identical project. Full guide:
docs/FIGMA.md.


### 13.21 Kelik Shop (v3.17)

`SHOP "id"` declares a complete shop: props `CURRENCY`,
`WHATSAPP` (international digits), `STRIPE` (the merchant's own
Stripe Payment Link), `PAYPAL` (PayPal link), `COD TRUE`,
`ORDERS` (https endpoint receiving order JSON for the Studio
orders inbox) and `ACCOUNTS TRUE` (optional customer accounts).
It holds `PRODUCT "sku"` blocks (`NAME`, `PRICE`, optional
`CHECKOUTPRICE`, `PHOTO`, `ALT`, `STOCK`, `DESCRIPTION`) and
`DISCOUNT "CODE"` blocks (exactly one of `PERCENT`/`AMOUNT`).

Guarantees, enforced at build time (KL3160–KL3165): the price
shown is the price charged (a differing `CHECKOUTPRICE` fails
the build), stock 0 renders out-of-stock and cannot be ordered,
cart totals are integer-minor exact with quantities clamped to
stock, and a shop with no checkout route fails instead of
shipping a dead checkout button. Card checkout hands off to
the merchant's hosted payment page — card data never touches
Kelik, no secret key belongs in source, and money goes direct
to the merchant. Cash on Delivery and WhatsApp order (full cart
in the message) are built in.

Multi-user: team roles owner (everything), editor (products,
content, orders, discounts — never payments or settings) and
viewer (read-only), invited by email per site; the permission
matrix in `src/shop.ts` is the single source of truth enforced
server-side where a backend exists (local Studio mode is
labelled). Customer accounts are optional per shop (sign-in,
order history, saved details); a customer only ever sees their
own orders, and guest checkout is always available. Studio's
Shop & Team tab manages products, the orders inbox
(new/paid/shipped), low-stock flags and team invites.

Privacy hard rule: users' data, API keys and logins never come
to Kelik. Merchant secret keys stay in the merchant's own
backend/hosting environment (KL3166 rejects secret patterns in
config; verify fails documents containing one); customer
passwords and team roles live in the merchant's chosen backend,
hashed/enforced there; there is no central Kelik database of
shops, orders or customers. A future hosted cloud would be
opt-in only, with this rule revisited first.

### 13.22 Studio Shop editing, accounts UI, operations (v3.18)

Studio's Shop & Team tab is editable: add/edit/delete products
(name, price, photo, alt, stock, description) and create/edit/
delete discount codes write `PRODUCT`/`DISCOUNT` blocks through
the pure model in `src/studio/shop.ts`; every edit re-runs the
build gate and reverts on any error diagnostic, so the price/
stock/checkout guarantees of §13.21 hold for Studio edits too.

Customer accounts: `ACCOUNTS TRUE` renders a guest / sign-in /
create-account toggle with an email + password form. The new
`AUTH "https://…"` prop names the merchant's own backend auth
endpoint (KL3163 when not https); sign-in/sign-up POST only
there, the page never stores the password, and a signed-in
customer sees only their own orders. Without `AUTH` the form
states accounts are not connected yet and guest checkout still
works — no central Kelik auth or password store exists.

Studio Settings (model in `src/studio/ops.ts`): SMTP settings
with an env block whose password is set only in the merchant
backend/hosting environment, a test-email route through the
merchant mail endpoint (refusing honestly when none is
connected), and team-invite / order-confirmation message
models; an update-available banner from a live npm version
check with changelog, `npm update -g kelik`, and a verify-gated
switch/rollback plan (content and data are separate layers);
and a custom-domain wizard emitting exact A/CNAME/TXT records
(SPF/DKIM values are labelled placeholders from the mail
provider) with live DNS-over-HTTPS propagation checks. The
media library groups responsive variants under their original
photo even when the asset manifest is missing.

### 13.23 Shop parity constructs (v3.19)

Layer boundary: the constructs in this section belong to the Kelik
*language* (grammar, compiler guarantees, MCP, CLI). Managing them
visually — products, orders, refunds, customers, reports, reviews —
belongs to Kelik CMS/Studio, the app built on the language; Studio
edits language source through the same build gate. Internal gap
audit: `docs/SHOP-GAP-AUDIT.md` (never name competitors in public
copy).

`PRODUCT` gains `TYPE` (simple/variable/grouped/external),
`SALEPRICE` with `SALEFROM`/`SALETO`, `CATEGORIES`, `TAGS`, `WEIGHT`
(grams), `SHIPPINGCLASS`, `TAXCLASS`, `TAXSTATUS`, `VIRTUAL`,
`DOWNLOADABLE` + `DOWNLOAD` (merchant-backend file id, never a public
URL), `RELATED`/`UPSELL`/`CROSSSELL`, `FEATURED`, `BACKORDERS`,
`LOWSTOCK`, `SOLDINDIVIDUALLY`, `GROUP`, `EXTERNALURL`/
`EXTERNALBUTTON`, plus `ATTRIBUTE "name"` blocks (`VALUES`) and
`VARIATION "sku"` blocks (`OPTIONS "Size=M; Colour=Red"`, own
`PRICE`/`SALEPRICE`/`CHECKOUTPRICE`/`STOCK`/`PHOTO`/`WEIGHT`/class/
virtual/downloadable/backorders). A variation must choose every
attribute exactly once from its values (KL3167); its shown price is
its charged price (KL3162) and its stock alone gates ordering.
The catalogue renders search, category/tag filter, sort and
in-stock filter; related products fall back to same-category.

`SHOP` gains `CURRENCYCODE`, `STORENAME`, `COUNTRY`, `TAXINCLUDED`,
`TAXDISPLAY` (`incl`/`excl`, display only) and merchant-backend
endpoints `REVIEWS`, `DOWNLOADS`, `REFUNDS`, `MAIL`, `ABANDONED`
(+ `ABANDONEDDELAY` hours), all https or KL3163. Child blocks:
`SHIPPING "id"` (zone methods: `ZONE`, `NAME`, `TYPE`
flat/free/pickup/weight, `COUNTRIES`, `POSTCODES`, `PRICE`,
`FREEOVER`, `PERKG`, `CLASS`/`CLASSFEE`, `TAXABLE`/`TAXCLASS`;
KL3168), `TAX "id"` (`NAME`, `CLASS`, `RATE` percent stored as
integer basis points, `COUNTRIES`, `POSTCODES`, `COMPOUND`,
`ONSHIPPING`; KL3169), `CHECKOUTFIELD "id"` (`LABEL`, `TYPE`,
`REQUIRED`, `PLACEHOLDER`, `OPTIONS`; KL3170) and `FXRATE "USD"`
(`SYMBOL`, merchant `RATE`; display only, charging stays in the base
currency and the page says so; KL3171). `DISCOUNT` gains `EXPIRES`,
`MINSPEND`, `MAXSPEND`, `USAGELIMIT` (counted by the merchant
backend), `PRODUCTS`/`CATEGORIES` scope and `FREESHIPPING`.

Cart arithmetic is integer-minor exact end to end: subtotal −
discount (eligible lines only) + shipping + tax, tax added only
when entered prices exclude it; tax-included prices have their tax
extracted, never added twice; discount allocation across tax
classes is largest-remainder exact; virtual/downloadable-only carts
pay no shipping; a physical cart with no eligible shipping method
cannot check out. Downloadable products require a shop `DOWNLOADS`
endpoint (KL3172) — after payment the merchant backend issues a
short-lived secure link; no file URL ever appears in the page.
Reviews are verified-buyer only (email must match a paid order
containing the product, re-checked by the merchant backend) with
pending/approved moderation. Refunds are recorded with status and
capped at paid − earlier refunds; gateway execution happens only
through the merchant `REFUNDS` endpoint with its own secret keys,
otherwise the refund is manual. Order notes are internal or
customer-visible; status-change and abandoned-cart email use the
merchant mail endpoint / SMTP settings (passwords stay in that
backend), abandoned snapshots are consent-gated, and no shop, order
or customer data is stored by Kelik. Studio (CMS layer) derives
customers and sales reports (revenue/orders/top products/date
range, CSV) from merchant-backend orders, creates manual orders
with the same exact math, and imports/exports products as CSV.

### 13.24 Kelik Builder and Studio Shop screens (v3.19, CMS/Studio layer)

This section belongs to Kelik CMS/Studio, the visual admin app
built on the Kelik language — not to the language itself. No new
language commands are introduced; everything below edits or reads
language source and merchant-backend data through the contracts
above.

**Kelik Builder** is Studio's visual page builder. Its block
palette inserts ordinary language blocks (heading, text, image,
button, columns, section, product grid, form, video, spacer,
testimonial, pricing, FAQ, gallery, countdown, contact & map,
shop) by drag-and-drop or click; blocks reorder by drag or
keyboard, and the property panel edits text, colours (live
contrast verdict against KL3051), 8-point spacing, alignment and
image alt. Preview switches Desktop / Tablet / Mobile-390;
undo/redo covers every edit including Shop-tab source edits.
Save records a version of the page's `.kelik` source; Publish
proceeds only when compilation has zero errors, the proof record
verifies and no Builder validation fails; rollback restores a
saved version. The pure model is `src/builder/kelik-builder.ts`;
the surface is `studio/builder.js` + `studio/builder.css`.

**Studio Shop screens** manage the §13.21–13.23 constructs
visually over the pure models in `src/studio/shop.ts`: products
and discount codes (source edits through the build gate), orders
(search, status with customer-email model, internal/customer
notes), customers derived from orders (search, notes), sales
reports (gross/net, refunds, discounts, shipping, tax, top
products, by-day table, CSV), refunds (recorded from an order,
status tracked, executed by the merchant `REFUNDS` endpoint or
manually), review moderation (verified-buyer reviews held
pending until approved) and abandoned carts (consent-gated,
reminder due after `ABANDONEDDELAY`, message preview, mark
recovered). Role gating uses the team matrix: owner everything
including payments and invites; editor products, content, orders
and discounts, never payments; viewer read-only — enforced
server-side where a backend exists, labelled local mode
otherwise. No shop, order or customer data is stored by Kelik.

### 13.25 Speed budget, proof report, form inbox, version history (v3.20)

Two layers, kept distinct. The **language layer** gains the
total-page-weight speed budget (§6.7) and the **proof report**:
one self-contained HTML page (zero external requests, no
JavaScript, no timestamps — same pages in, same report out)
summarising, per page, every guarantee `kelik verify` recomputes
from the emitted document — "passes N of M guarantees". Only
recomputed claims plus the proof's own recorded measurements
(labelled as such) appear; a failing claim is shown failing, and
a missing/tampered proof counts as failing, never silently
dropped. Recorded accessibility findings are reported as
recorded — verify proves the record truthful, it does not
certify WCAG perfection, and the report says so. Entry points:
`kelik build --proof-report` (emits `proof-report.html`),
`kelik verify <dir> --report[=path]`, MCP `kelik_proof_report`,
and the `buildProofReport()` API (`src/proof-report.ts`).

The **CMS/Studio layer** (visual admin built on the language;
no new language commands) gains:

- **Form inbox** (`src/studio/inbox.ts`, Studio "Inbox &
  versions" tab): site form enquiries with reply status
  (new / replied / done), search/filter and counts. Role gating
  uses the team matrix with the dedicated `manage-enquiries`
  permission (owner + editor manage; viewer read-only),
  enforced server-side where a backend exists. Sources are
  labelled honestly: "local" rows live only in this browser;
  "backend" rows come from the owner's own backend. Kelik
  stores no enquiry data centrally; a Web3Forms form delivers
  to the owner's email inbox and cannot be read back into
  Studio, and the UI states that.
- **Version history + rollback** (`src/studio/versions.ts`): a
  snapshot is taken on publish; rollback restores a snapshot
  only when the restored version passes the verify gate. If
  verify fails, the current version is kept untouched and the
  caller gets a clear error — a broken old version can never
  replace a working site. Publishing and rolling back need the
  `publish` permission (owner + editor; viewer read-only). The
  Builder and the editor API enforce the same keep-current rule.
- **Extensions registry**: the public registry content (two
  gauntlet-verified extensions, hash-pinned packages) is ready;
  Studio's gallery cache no longer serves stale entries.
- **Figma import fidelity**: footer pattern
  (`BACKGROUNDIMAGE` + `OVERLAY`), stats-overlap `MARGINTOP`
  exactness and geometry padding improve, fixture-asserted.
  Import is closer, never claimed pixel-perfect.

### 13.26 Custom code block and Studio parity (v3.20.2, spec 3.20)

The **language layer** gains `CUSTOM "name"` … `END CUSTOM`, the
custom-code escape hatch: author-supplied HTML/CSS/JS that Kelik
does **not** verify. Optional `HEIGHT`, `TITLE` and declared
`INPUT` names; exactly one `CODE`. On the HTML target it renders
in a sandboxed iframe (`sandbox="allow-scripts"`, never
`allow-same-origin`, code attribute-escaped into `srcdoc`, TITLE
as accessible name) so it cannot reach the parent page, DOM,
cookies or storage; the canvas target draws a labelled
placeholder and never executes it. Every block warns **KL3173**
(unverified; Kelik guarantees cover the rest of the page, not
the block) and the proof record lists block count and names
marked unverified; `kelik verify` re-derives them from
`data-kelik-custom` markers and checks the sandbox contract.
**KL3174** refuses secret-key patterns and
`javascript:`/`vbscript:`/`data:text/html` URLs in CODE —
sandboxed code still ships in the page, so secrets stay in the
owner's backend. **KL3175** refuses malformed blocks. Prefer a
declarative construct whenever one fits.

The **CMS/Studio layer** reaches parity between the hosted
Studio and the editor Studio (`kelik editor`): both carry Shop
+ setup, Builder, Pages + Add Page, the six layout themes with
import/export, English risk alerts (database export-first), form
inbox and version history. Builder in both Studios offers the
full element palette (container, columns, heading, paragraph,
image, button, slider, gallery, form, video, accordion, tabs,
pricing, testimonials, product grid, shop, custom code),
per-element user **classes and id** (id unique per page,
duplicates refused; anchor links verified) and scoped custom
CSS (`.class` rules only; `!important` and external imports
refused). Adding a Custom code block or applying custom CSS
shows an English risk warning first; publish stays
verify-gated.

### 13.27 Head & Footer extras (v3.20.4, spec 3.20)

HEAD gains four repeatable constructs so users manage their own
head links/meta and footer content in source: `LINK "rel"
"https://…" ["type"]`, `META "name:key" "content"` /
`META "property:key" "content"` (bare key = name; og:/twitter:/
article: = property), `FOOTERLINK "Label" "href"` and
`FOOTERTEXT "…"`. In a layout HEAD they apply site-wide; a page
entry with the same identity (LINK rel+href, META kind+key,
FOOTERLINK label+href) wins, FOOTERTEXT lines accumulate.
Validation (**KL3176**): head-link hrefs are absolute https
without credentials; rel is allowlisted (canonical, alternate,
author, help, license, next, prev, search, me, webmention,
pingback, dns-prefetch, preconnect, icon, apple-touch-icon,
manifest, amphtml, archives, bookmark, tag) — stylesheet,
import and script-bearing rels are refused, so code can never
be smuggled through a `<link>` (CUSTOM is the marked-unverified
route). A second canonical (with CANONICAL or another LINK) is
refused. Meta keys charset/viewport/refresh/content-type are
reserved, duplicate keys refused, content plain text ≤500
chars. Footer hrefs are https/mailto:/tel:/site-relative only;
footer text is plain text ≤300 chars, escaped, never raw HTML.
Max 50 of each kind. The proof record claims the extras under
integrations.headExtras; `kelik verify` recomputes their
presence and refuses a document with more than one canonical.

Both Studios carry a **Head & Footer** screen (editor sidebar,
hosted tab): scope whole-website or one page, add/remove rows
for head links, meta tags, footer links and footer text.
Verification/canonical/robots changes require the English
risk confirmation (server-enforced KE-RISK in the editor API);
saves are build-gated drafts — a refused build leaves sources
unchanged.

### 13.28 Studio logins in the website's own database (v3.20.5, spec 3.20)

One Studio, one website: each website gets its own Studio
instance/admin with its own database, its own logins and its own
one-time setup. My Sites is only a launcher listing separate
Studios; accounts, sessions and data never mix between websites,
and nothing is stored in a Kelik central database.

First-time setup order is fixed: (1) set up this website's
database, one time; (2) create the owner login, stored in that
database; (3) the website's Studio is ready. Passwords and the
one-time owner recovery code are scrypt hashes only, never plain
text. MySQL/Postgres/Supabase store accounts in
`<prefix>studio_logins` (additive creation, bound parameters,
service key server-side only for Supabase). Local and GitHub
backends are clearly labelled local-only with an English warning
— a public data repository must never hold password hashes.
Recovery uses the one-time code shown once at setup (hashed,
burned on use); Kelik cannot reset a lost login. Database
selected database is then locked for that website: no switch,
no disconnect in Studio — only export and import into the same
database (English risk alert, export-first). Changing database
means starting over with a new website setup from scratch.

### 13.29 Transform/placement props, QUERY loops, font library (spec 3.20)

Style props (STYLE, element rules, classes/variants, container
instances, and directly on IMAGE/SLIDE/LINK/BUTTON/INPUT/VIDEO):
`TRANSITION "all 300ms ease"` (comma parts of property, duration
in ms/s, optional easing — named, `cubic-bezier(...)` or
`steps(...)` — and delay; `url()`/`javascript:` refused,
KL3010/KL3019), `SCALE "1.05"`, `ROTATE "-2deg"`,
`TRANSLATEX`/`TRANSLATEY` (px/%), which compose with `LIFT`
into one CSS `transform`; `CURSOR` (`pointer|default|text|grab|
not-allowed`); `PLACEMENT` (`static|relative|absolute|fixed|
sticky` → CSS `position`; `POSITION` keeps meaning IMAGE
object-position) with `OFFSETOP/OFFSETLEFT/OFFSETRIGHT/
OFFSETBOTTOM` (px/%/`auto`); and `REVEALDURATION`/
`REVEALDELAY` (milliseconds 0–10000, KL3048) timing the
element's `REVEAL` animation. Author transitions and reveal
timing collapse under `prefers-reduced-motion`; reveal content
is visible without JavaScript. These props emit HTML-target
CSS; the canvas target does not draw them (same limit as
`OPACITY`).

`QUERY "posts"|"products"|<DATA table>` is a compile-time
content loop over the BIND snapshot machinery:

```
QUERY "posts" LIMIT "3" SORT "date" ORDER "desc"
    TEMPLATE
        H3 "{title}"
        P "{excerpt}"
    END TEMPLATE
END QUERY
```

`LIMIT` is 1–100; `SORT` is `date|title|price` (the source must
carry a date/created/date_label, title/name or price/amount
field); `ORDER` is `asc|desc` (default desc for date, asc
otherwise); header props may also be prop lines; `EMPTY`,
`CLASS`, `ID` work as on BIND. Rows come from the declared
table's RECORD seeds, from build-supplied snapshot rows
(compile option `liveSnapshots` keyed by source name), or —
for `"products"` with a SHOP block and no `DATA "products"` —
from the SHOP products. `"posts"`/`"products"` need no DATA
declaration (built-in placeholder fields; a declared table's
FIELD schema wins). Sorting is deterministic (missing sort
values last, title/slug tie-breaks), output is byte-identical
for identical input, and no rows renders the EMPTY note.
Honest limit: QUERY never refreshes at runtime — `LIVE`/
`REFRESH` on QUERY are KL3177; use `BIND … LIVE` for live
refresh, and rebuild/republish to refresh a QUERY snapshot.
Unknown sources KL3121, placeholders KL3122, private fields
KL3124, template problems KL3126, QUERY in FORM KL3129.

The Studio font library (`src/studio/font-library.ts`) is a
curated catalog model — system, Google and self-hosted entries
`{family, category, weights, source, stack}` with search/filter
and validation. Applying a font writes ordinary source (FONT
declaration plus STYLE FONT; system fonts need no declaration,
stale declarations are removed) and fetches nothing at compile
time. Self-hosted entries name a font file the owner ships
with the site; Google entries add one external request per
page, stated in the apply notes.

### 13.30 Display conditions and popup rules (spec 3.20)

`SHOWWHEN "<clauses>"` / `HIDEWHEN "<clauses>"` on a container,
`FORM`, `MODAL`, `BUTTON`/`LINK`/`IMAGE`/`VIDEO` or widget target
content at visitors. Clauses are comma-separated (every SHOWWHEN
clause must hold; any HIDEWHEN clause hides) and `|` means
alternatives: `page:home|post|page|archive|search|404|shop|product`
(or a page slug), `path:blog/*`, `category:news|sport`,
`tag:…`, `author:…`, `user:signed-in|signed-out|<role>`,
`device:mobile|tablet|desktop`, `referrer:google.com|direct`,
`campaign:<utm_campaign>`, `after:`/`before:`/`date:` ISO dates
(`date:` may be a `from..to` range). Invalid rules are KL3179;
on `INPUT`/`SLIDE` wrap the field in a `DIV` instead.

Resolution is honest about what is known when: page type/path,
category, tag and author are decided at compile time when the
build supplies that context (`displayContext`; author falls back
to HEAD `AUTHOR`, page type/path to the known page path) — a
decided-hide element is pruned from the page and its reader
mirror together, a decided-show element ships with no runtime
cost. Visitor-dependent clauses (user, device, referrer,
campaign, date) ship as a visible `data-kelik-display` rule
(canvas: scene `dsp`) evaluated by the shipped runtime; a
SHOWWHEN element starts hidden and is revealed only when the
rule proves true, so without JavaScript it stays hidden, while
HIDEWHEN starts visible. Category/tag clauses with no compile
context cannot be proven in the browser: the compiler warns
KL3179 and they never match. The user signal is a documented
hook, not server-verified auth: a site backend may set
localStorage/cookie `kelik-user` to `signed-in` or role names,
and Kelik Data session keys count as signed-in. Targeted
content remains in the page source and mirror — display
conditions are presentation targeting, not access control.

A `MODAL` becomes a popup with rule props (invalid: KL3180;
popup props off a `MODAL` are KL3180): `TRIGGER` lists automatic
openers — `load`, `load:5s`, `scroll:50%`, `element:<id>`
(scroll-to-element), `idle:30s`, `exit` (exit intent, desktop
mouse-to-top) — any one fires. `FREQUENCY` is `once`, `session`,
`always`, `cap:3` or `cap:3/7d` (counted in browser storage
only when the popup actually opens automatically). `DEVICE`,
`REFERRER` and `SCHEDULE "from..to"` (either end optional) gate
the automatic triggers; `SHOWWHEN`/`HIDEWHEN` on the modal gate
click opening too, and a display-gated modal is excluded from
the no-JavaScript inline fallback. `CLOSEAFTERSUBMIT "true"`
closes the popup shortly after a form inside it confirms
success (failed or unconnected forms never close it). A modal
with a `TRIGGER` needs no opener button (no KL3049). Both
targets implement the same rules with the same storage keys;
the proof record claims `display`/`popup` interaction kinds and
verify re-derives them from the shipped markers. Builder's
Advanced panel edits these props with the same validation, and
the hosted editor exposes them through its display-panel op.

### 13.31 Global custom CSS + default container/flex/col system (spec 3.20)

One place for the whole website's CSS: Appearance → Customizer /
Global Styles in both Studios carries a **Global custom CSS**
textarea. It persists in the project state
(`siteTools.globalStyles.customCss` in kelik.json / hosted
project state) and saving stamps it as repeatable HEAD
`GLOBALCSS "…"` lines (one CSS line per prop) into the shared
layout HEAD when the site has a layout, otherwise every page
HEAD; generated blog index/post pages read the same state.
A page GLOBALCSS set replaces the layout set whole. Compilation
emits the CSS verbatim in `<style data-kelik-global-css>` after
Kelik's generated CSS on every page (both targets; canvas
Reader/mirror), so the Builder canvas preview — the compiled
page — matches the published page, and user rules override the
defaults. Clearing the box removes the stamp everywhere;
hand-written GLOBALCSS lines are adopted into the box on load.
Validation (**KL3183**, plain language, same rules in Studio
and compiler): @import, external url()s, javascript:/vbscript:/
data:text/html URLs, expression()/behavior/-moz-binding, HTML
markup, secret-key shapes, unbalanced braces/brackets/quotes/
comments and >20000 characters are refused. Raw owner CSS is
not contrast/layout-verified: the proof record claims it under
integrations.globalCss as unverified (bytes + hash) and
`kelik verify` recomputes it from the emitted block.

Default global CSS ships with every site (shown read-only in
the same screen; only classes a page uses are emitted):
responsive `.container` (mobile ≤760px full width with 16px
side padding, tablet 761–1024px max 720px, desktop >1024px max
1140px, centred) and `.container-fluid`, `.flex-row` /
`.flex-col`, `.row`, and the column system `.col-1`…`.col-12`
(N/12 of the row, desktop) with `.col-md-N` (tablet) and
`.col-sm-N` (mobile) media queries. A site's own STYLES class
of the same name layers over the default, and global custom
CSS overrides both.

### 13.32 Live API and clean URLs (v3.20.24, spec 3.20)

The generated MySQL/Postgres API (spec 3.8) gains built-in Live
API routes over auto-created, prefix-aware tables
(`kelik_live_content`, `kelik_live_products`,
`kelik_live_orders`, `kelik_live_forms`): public
`GET /live/content|products` (published rows only),
`POST /live/orders` (merchandise total recalculated server-side
from database prices, conditional stock reservation, idempotent
client order id) and `POST /live/forms`; owner/admin/editor/
staff database logins manage everything under `/admin/live/…`
(role re-read per request, `PUT` replaces, `PATCH` merges).
Orders and enquiries are never public. `kelik.json` carries
only the public `"sql": { "apiUrl": "https://…" }` (http for
localhost only, no credentials/query/fragment; any other `sql`
key is refused) — credentials and the signing secret live only
in the API environment. A SHOP with no explicit `ORDERS`
endpoint posts checkout to `/live/orders` and only reports
success after the API accepts; a FORM with no `ACTION` posts to
`/live/forms`. Both Studios carry the same Live API screen
(byte-identical shared module); the password is never stored.
Full contract: docs/LIVE-API.md.

`LIVECONTENT "slug"` is the page construct for live content: a
snapshot article (`TITLE` required; `EXCERPT`/`BODY`/`PHOTO`/
`ALT`/`CLASS` optional) carrying the
`data-kelik-live-content` hook the runtime fills from the
database row with that slug — no rebuild, no redeploy. The
snapshot is what visitors, search engines and no-JS browsers
see, and what stays when the API is unreachable. Malformed
slug, missing `TITLE` or a non-https/non-relative `PHOTO` is
**KL3184**. Canvas draws the snapshot. Existing SHOP cards
update by SKU; a newly published simple product with no card
on the page is appended to the shop grid so it joins the cart.

Clean URLs: a page listed as `about.html` publishes at
`/about/` (output `about/index.html`), `blog/post.html` at
`/blog/post/`, home at `/`; `404.html` stays at the root as the
host error document and leaves the sitemap. Internal links,
canonicals, sitemap and RSS use the clean form, relative
references are rebased for the deeper folder, and each old
`.html` address gets a static redirect page to the clean URL.

### 13.31 Real agent + AGENT task construct (3.20.41)

Kelik's desktop app, `kelik voice-app` and `kelik agent "<goal>"`
run a real agent loop when the user chooses a model in Settings
(Gemini/Groq free keys, OpenAI, Claude, OpenRouter, Ollama local,
or an OpenAI-compatible endpoint): screenshot the screen, the
model thinks with the picture, one action runs (mouse
glide/click/drag/scroll at 0–1000 relative coordinates, type, key
combos, open/close apps, websites, search, songs, files), a new
screenshot verifies the result, and the loop repeats until done,
honestly stuck, the same step fails three times, or the step cap
(25 default) is reached. Everyday steps run with no permission
card; delete/run-command/install ask once every time; passwords,
card numbers and payments are never typed or made — no such tool
exists — and wipe/shutdown commands are refused. With no model
configured Kelik says so plainly and falls back to shortcut
commands; it never pretends. The API key and screenshots go only
to the provider the user chose.

The language declares such a task with the `AGENT` construct:

```kelik
AGENT "book-table"
    GOAL "Book a table for two on Friday evening"
    ALLOW "look,click,type,key,open_url"
    MAXSTEPS "20"
    CONFIRM "risky"
    LABEL "Book with Kelik"
END AGENT
```

`GOAL` is required (≤500 chars). `ALLOW` is a comma list from the
closed tool vocabulary (look, click, double_click, right_click,
move, drag, scroll, type, key, open_app, close_app, open_url,
search_web, play_song, read_file, write_file, run_command,
delete_file, install, wait; default all). `MAXSTEPS` is 1–40.
`CONFIRM` is `risky` (default) or `always`; there is no `never`
for risky steps. Naming a payment/login/password tool, an unknown
tool, or any malformation is **KL3185**. The HTML target renders a
labelled card (`data-kelik-agent`) with the goal and a
machine-readable task record; canvas draws the same labelled card
and never acts. Nothing runs from the web page itself — the
visitor's own Kelik agent runs the task under exactly the
declared limits (`runKelikAgentTask`). Full guide:
docs/KELIK-AGENT.md.
