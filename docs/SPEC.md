# Kelik Language Specification

**Version:** 3.0
**Status:** Stable for the v3.0 compiler. 3.0 is a breaking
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

This document is the normative specification of Kelik v3.0: its alphabet,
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
a `BACKGROUNDIMAGE` without `BGALT` warns KL3027.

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
  background. Enter or Space activates the focused link, button or
  video; typing edits the focused field. Tab past the last region
  (or Shift+Tab before the first) moves focus to the Reader view
  button, so the page's full focus order is: Reader view button,
  then the canvas regions in reading order.
- **Reader view (2.0).** A small "Reader view" button (top corner,
  `aria-pressed` toggle) swaps the canvas for the mirror rendered
  visibly with basic clean styling — text selection, find-in-page,
  and screen-reader parity — and back ("Canvas view"). Reader view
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
| `badge` | Whether the proof badge is rendered. |
| `a11y.alt` | `[images, imagesWithAlt, ok]` — every emitted `<img>` carries an `alt` attribute (missing source `ALT` warns KL3014 at compile time). |
| `a11y.headings` | `[levels, ok]` — heading levels in document order; sane means the first heading is `H1` and levels never skip. |
| `a11y.contrast` | WCAG contrast pairs `[pair, fg, bg, ratio, ok]` for the theme's text/background combinations (text, heading, link, button, button-dark, code, header, sidebar — those the page uses). Ratios use the WCAG 2.x relative-luminance formula, rounded to two decimals (black on white = 21); `ok` is ratio ≥ 4.5, `null` when a colour is not a plain colour (e.g. a gradient). |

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
| KL3014 | warning  | semantic | `IMAGE` or `SLIDE` missing `ALT` text (accessibility). |
| KL3015 | error    | semantic | Unknown plugin command: no registered plugin provides this `plugin:NAME`. |
| KL3016 | warning  | parser   | Spec version mismatch: the file declares a `// kelik: X.Y` major different from the compiler's, or a newer minor than the compiler implements (§4.1 item 7). |
| KL3017 | error    | semantic | Invalid plugin: malformed plugin/command shape, duplicate registration, or a plugin `check()` threw. |
| KL3019 | error    | semantic | Invalid style value: contains `<`, `>`, `{`, `}`, `;`, `url(` or `expression(` (§6.4). |
| KL3020 | warning  | semantic | Misplaced structural command (v1.1): `CELL` outside `ROW`, `ROW` outside `TABLE`, a non-`ROW` child of `TABLE`, a non-`H3`/`LINK` child of `SIDEBAR`, or `SIDEBAR` not a direct child of `BODY` (§4.1 item 9). Rendering falls back gracefully. |
| KL3021 | error    | semantic | Invalid `BUDGET` format (v1.2): expected a size such as `"20KB"` (§6.7). Carries a fix. |
| KL3022 | error    | semantic | Budget exceeded (v1.2): emitted output larger than the effective `BUDGET`. Reports actual bytes, budget bytes, overage and largest contributors (§6.7). |
| KL3023 | warning  | semantic | Near budget (v1.2): emitted output within 10% of the `BUDGET` limit (§6.7). |
| KL3024 | error    | semantic | Invalid `TARGET` (v2.0): `HEAD TARGET` is not `"html"` or `"canvas"` (§6.2, §7.3). Carries a fix. |
| KL3025 | warning  | semantic | Misplaced layout structure (v3.0): `COLUMNS` with fewer than 2 or more than 4 children or a non-`DIV`/`SECTION` child, `CAROUSEL` with no `SLIDE` or a non-`SLIDE` child, `SLIDE` outside `CAROUSEL`, or `STICKY` on a non-`HEADER` element (§4.1 item 10). Rendering falls back gracefully. |
| KL3026 | error    | semantic | Invalid layout size (v3.0): malformed `IMAGE`/`SLIDE` sizes, `RADIUS`, `LETTERSPACING`, `MARGINTOP`/`MARGINBOTTOM`, or page-level `WIDTH` outside 480–1600px (§6.2, §6.4). Carries a fix. |
| KL3027 | warning  | semantic | Hero background without a description (v3.0): `BACKGROUNDIMAGE` with no `BGALT` on the element or its rule (§6.4). |
| KL3028 | error    | semantic | Invalid `ACCENT` segment (v3.1): empty, not an exact substring of the heading `TEXT` in order, or an invalid colour (§13.4). Carries a fix. |
| KL3029 | warning  | semantic | Misplaced `CALLBAR` (v3.1): not a direct `BODY` child, or a child that is not a `LINK`/`BUTTON` action (§13.4). |
| KL3030 | error    | semantic | Secret in source (v3.3): a GitHub-token-shaped string or a `TOKEN` property anywhere in the source. Tokens are entered at runtime, never compiled in (§13.5). Carries a fix. |
| KL3031 | error    | semantic | Invalid DATA schema (v3.3): bad table name, no `FIELD`s, bad `FIELD` type, duplicate table/field, `FIELD` outside `DATA`, or invalid `EDITABLE` (§13.5). Carries fixes. |
| KL3032 | error    | semantic | Invalid repository reference (v3.3): `GITHUB` missing or not `"owner/repo"`, or `REPO` not `"private"`/`"public"` (§13.5). Carries fixes. |
| KL3033 | error    | semantic | PRIVATE fields in a public repository (v3.3): the build refuses to target a public repo with `PRIVATE` fields; `kelik.json` visibility wins over the source `REPO` prop (§13.5). Carries a fix when the source declares `REPO "public"`. |
| KL3034 | error / warning | semantic | Data binding problem (v3.3): `DATATABLE`/`DATAFORM` names an undeclared table, or a write view has no `ACCOUNT` block — error; a `DATA` table never displayed — warning (§13.5). Carries fixes. |
| KL3035 | error / warning | semantic | Invalid `ACCOUNT` (v3.3): `LOGIN` missing or not `"github"`, or a duplicate `ACCOUNT` — error; `ACCOUNT` with no `DATA` table — warning (§13.5). Carries fixes. |
| KL3036 | error    | semantic | Invalid `SUBMIT` mode (v3.3): not `"direct"` or `"pr"` (§13.5). Carries a fix. |
| KL3037 | error    | semantic | Invalid or reserved `FIELD` name (v3.3): names become JSON keys (lowercase letters, digits, underscores); `id`, `created`, `updated` are reserved (§13.5). Carries a fix. |
| KL4001 | error    | project  | `kelik.json` cannot be read or is not valid JSON. |
| KL4002 | error    | project  | Invalid field value in `kelik.json`. |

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
| `plugins` | string[] | no       | Plugin module paths, relative to the project root (§13). |
| `data`    | object   | no       | Kelik Data connection (§13.5), written by `kelik db create`: `{ "repo": "owner/repo", "tables": { "<table>": { "visibility": "private", "submit": "pr" } } }`. Never contains secrets. Recorded visibility overrides the source `REPO` prop for KL3033. |

Invalid JSON is KL4001; an invalid field value is KL4002. Links
between pages use ordinary relative URLs (`URL "about.html"`),
validated by the URL policy (§6.3); the compiler does not rewrite
URLs between targets.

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

- The language is versioned `MAJOR.MINOR` (this document: **3.3**). The
  compiler is versioned with semantic versioning; compiler 3.3.0
  implements language 3.3.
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
  TEL DATE`). Field names become JSON keys: lowercase letters,
  digits and underscores; `id`, `created`, `updated` are reserved
  (KL3037). A table needs at least one field (KL3031).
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
visibility } } }`) and one `data/<table>.json` per table
(`{ "kelikData": 1, "table": "<table>", "records": [...] }`). A
record is `{ id, created, updated, fields }`; timestamps are ISO
strings. A `PRIVATE` field value is stored as
`{ "k": "aes-gcm", "iv": "<base64>", "ct": "<base64>" }` once
sealed (see below); other values are plain JSON strings.

#### Encryption (compiler-enforced)

`PRIVATE` fields are encrypted in the browser with AES-GCM-256.
The key is derived from the password the user types on the sign-in
bar: PBKDF2, salt `"kelik-data:<owner/repo>"`, 210 000 iterations,
SHA-256. There is no opt-out: a `PRIVATE` field is always
encrypted before any direct write. The compiler **fails the
build** when a table with `PRIVATE` fields targets a public
repository (KL3033); the visibility recorded in `kelik.json` by
`kelik db create`/`status` overrides the source `REPO` prop
because it reflects the repository as it actually exists. The
runtime re-checks the repository's real visibility after sign-in
and refuses to use private data with a public repository.

The GitHub token is entered on the sign-in bar and stored only in
the browser's `localStorage`, encrypted with the same derived
key; it is sent only to the GitHub API. No token or password is
ever embedded in compiled output.

#### Writes, conflicts, moderation

Direct writes use the Contents API's SHA optimistic concurrency:
read, merge, write; on a 409 the file is refetched, records merge
by `id` (newer `updated` wins) and the write retries, at most
three times. `SUBMIT "pr"` creates a branch
(`kelik-submit/<table>-<record-id>`), commits the record there and
opens a Pull Request; the owner merges to accept. Because a public
visitor cannot know the owner's password, `PRIVATE` values in a
PR submission arrive unsealed on the (private) branch; the next
owner sign-in seals them automatically (re-encrypt + commit).
Signed-out visitors on a public repository get a prefilled GitHub
issue link instead; on a private repository they are asked to
sign in. Reads fall back to a `localStorage` cache with an honest
"Offline — showing last synced records." banner. All record text
is rendered with `textContent`, never `innerHTML`.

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
  and records the connection in `kelik.json` (no secrets).
- `kelik db migrate` — diffs the source schema against the
  repository's `schema.json`, commits the new schema and creates
  missing table files. Removed fields stay in the schema marked
  `removed: true`; stored values are never deleted.
- `kelik db status` — repository visibility, per-table record
  counts, unsealed-PRIVATE counts and schema drift; refreshes the
  recorded visibility in `kelik.json`.

The token comes from `KELIK_GITHUB_TOKEN` or a masked terminal
prompt; `KELIK_GITHUB_API` overrides the API base (tests).

#### Honest limits

- **Throughput.** Every write is a GitHub commit through the
  Contents API. This suits small sites (orders, enquiries,
  bookings — tens of writes a day), not high-volume apps. GitHub
  API rate limits apply (5 000 requests/hour authenticated).
- **Conflicts.** Concurrent writes merge by record id; two people
  editing the *same* record at the same moment resolve to the
  newer `updated`, silently. There are no transactions.
- **Shared-key encryption.** Anyone holding both the password and
  a repository token can read `PRIVATE` fields. This protects
  data at rest on GitHub and from anyone who finds the repo; it
  is not per-user access control. Losing the password loses the
  `PRIVATE` values — GitHub holds only ciphertext.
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

