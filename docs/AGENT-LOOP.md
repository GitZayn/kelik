# The Kelik Agent Loop

Kelik is built so an AI agent can improve its own output — and the
language itself — without a human in the middle of every step. The loop is:

```
brief ──► generate ──► check --json ──► apply fixes ──► compile ──► bench ──► iterate
              ▲                                                                │
              └──────────────────── diagnostics / numbers ◄────────────────────┘
```

Every step is machine-readable. Diagnostics carry stable codes, exact
spans, and (where the repair is mechanical) a structured `fix` the agent
applies directly. Compilation is deterministic — same source, same bytes —
so bench numbers are comparable run to run. And when the language lacks a
command, the agent does not stop: it writes a plugin, registers it, and
keeps going (see "Growing the language" below).

## The tools

| Step | CLI | Programmatic API |
|---|---|---|
| Discover the language | `kelik grammar` | `buildGrammarJson(registry?)` |
| Check without output | `kelik check page.kelik --json` | `compile(source, opts).diagnostics` |
| Apply a fix | — | `applyFix(source, diagnostic)` / `applyEdits(source, edits)` |
| Compile | `kelik compile page.kelik [--target canvas\|html] [--json]` | `compile(source, { target, plugins })` |
| Measure | `kelik bench --json` | `runBench(entries, { target, plugins })` |
| Inspect structure | `kelik ast page.kelik` | `compile(...).ast`, `print(ast)` |

`kelik grammar` prints `grammar.json`: every command (core **and**
plugin-registered, when the project declares plugins), its props with
types and required flags, examples, actions, input types, and the full
error-code table. An agent planning a page reads this first — it never has
to guess what the language can do.

## Diagnostics and the fix-edit format

`check --json` (and `compile().diagnostics`) returns an array of:

```json
{
  "severity": "error",
  "code": "KL3002",
  "message": "Missing required property AUTHOR in plugin:TESTIMONIAL",
  "span": { "line": 24, "column": 9, "endLine": 26, "endColumn": 13 }
}
```

Codes are stable and grouped: `KL1xxx` lexer, `KL2xxx` parser, `KL3xxx`
semantic. Plugin-relevant codes: `KL3015` unknown plugin command,
`KL3017` invalid plugin registration, `KL3018` testimonial quote too long
(example plugin). Spans are 1-based, end-exclusive.

When a repair is mechanical, a diagnostic also carries a structured fix:

```json
"fix": {
  "description": "Add the missing AUTHOR property",
  "edits": [
    { "line": 26, "column": 9, "endLine": 26, "endColumn": 9,
      "newText": "AUTHOR \"\"\n            " }
  ]
}
```

A `TextEdit` replaces the range `line:column` → `endLine:endColumn`
(end exclusive; an empty range is an insertion) with `newText`. Apply
with `applyFix(source, diagnostic)` — edits are applied in reverse
document order, so multiple fixes from one check round compose safely.
Apply all fixes from a round, then re-check: spans from the previous round
are stale after any edit.

Loop discipline:

1. **Errors first.** `output` is `null` while any error exists. Fix every
   error in the round before re-checking.
2. **Warnings are decisions, not noise.** A warning (long quote, missing
   ALT, unknown prop) means the page compiles but is worse than it should
   be. Fix it or record why not.
3. **Stop when clean, then measure.** A page is done when diagnostics are
   empty *and* the bench numbers are acceptable — not before.
4. **Never guess a command.** If `grammar.json` does not list it, either
   compose it from listed commands or write a plugin (below). A made-up
   command costs a `KL3001`/`KL3015` round-trip every time.

## Worked example

Brief: *"a website for a Birmingham driving school with prices and
testimonials."*

**Step 1 — discover.** The agent runs `kelik grammar`. The project
declares the testimonial plugin in `kelik.json`, so the grammar includes:

```json
{
  "name": "plugin:TESTIMONIAL",
  "kind": "block",
  "props": [
    { "name": "QUOTE",  "type": "string", "required": true },
    { "name": "AUTHOR", "type": "string", "required": true },
    { "name": "ROLE",   "type": "string", "required": false }
  ],
  "example": "plugin:TESTIMONIAL\n    QUOTE \"Passed first time — brilliant instructor.\"\n    AUTHOR \"Aisha Khan\"\n    ROLE \"Passed in Yardley, 2026\"\nEND"
}
```

**Step 2 — generate + check.** The agent drafts the page (prices as a
`LIST`, testimonials via the plugin) and checks it. Round 1 returns four
diagnostics (real output):

```json
{"severity":"error","code":"KL3002","message":"Missing required property AUTHOR in plugin:TESTIMONIAL","span":{"line":24,"column":9,"endLine":26,"endColumn":13}}
{"severity":"warning","code":"KL3018","message":"Quote is long; consider shortening","span":{"line":25,"column":13,"endLine":25,"endColumn":393}}
{"severity":"warning","code":"KL3006","message":"Unknown property RATING in plugin:TESTIMONIAL","span":{"line":31,"column":13,"endLine":31,"endColumn":23}}
{"severity":"error","code":"KL3002","message":"Missing required property SOURCE in IMAGE","span":{"line":35,"column":5,"endLine":37,"endColumn":9}}
```

**Step 3 — fix.** The agent adds the missing `AUTHOR`, removes the
unsupported `RATING` prop (the grammar never listed it — the agent
invented it), and adds the image `SOURCE`. Round 2: only the `KL3018`
long-quote warning remains; the page now compiles (14,358 bytes, canvas).

**Step 4 — iterate on quality.** The agent shortens the 380-character
quote to one punchy line. Round 3: zero diagnostics.

**Step 5 — bench.** `runBench` on the final page:

| Target | Bytes | Gzip bytes | Requests | Errors | Warnings |
|---|---:|---:|---:|---:|---:|
| canvas | 13,527 | 5,024 | 3 | 0 | 0 |
| html | 1,222 | 721 | 2 | 0 | 0 |

The final source (compiles clean on both targets):

```kelik
PAGE "Birmingham Driving School"

HEAD
    TITLE "Birmingham Driving School | Learn to Drive"
    DESCRIPTION "Driving lessons in Birmingham"
END HEAD

BODY
    H1 "Birmingham Driving School"
    P "Patient, friendly driving lessons across Birmingham."

    SECTION
        H2 "Lesson Prices"
        LIST
            ITEM "1 hour lesson — £38"
            ITEM "10 hour block — £350"
            ITEM "Intensive course — £950"
        END
    END

    SECTION
        H2 "What Our Learners Say"

        plugin:TESTIMONIAL
            QUOTE "Passed first time in Yardley! Calm, patient instructor — the mock test made all the difference."
            AUTHOR "Aisha Khan"
        END

        plugin:TESTIMONIAL
            QUOTE "Great lessons, passed with 2 minors."
            AUTHOR "Tom Bradley"
        END
    END

    IMAGE
        SOURCE "/images/learner.jpg"
        ALT "Learner driver on a Birmingham road"
    END

    BUTTON "Book a Lesson"
END BODY

END PAGE
```

Note what the loop caught that a human reviewer might miss: an invented
prop, two missing required props, and a testimonial too long to work as
marketing copy — the last one flagged by the *plugin's own* `check()`,
which is how domain knowledge enters the loop.

## Baseline benchmarks

`runBench` over the bundled examples (measured 2026-12-10, compiler
1.0.0; `compileMs` omitted — it is a wall-clock measurement, while every
column here is deterministic):

| Example | Target | Bytes | Gzip bytes | Requests | Errors |
|---|---|---:|---:|---:|---:|
| plain | canvas | 11,666 | 4,485 | 1 | 0 |
| contact | canvas | 12,007 | 4,609 | 1 | 0 |
| zee-developers | canvas | 12,878 | 4,841 | 2 | 0 |
| testimonial | canvas | 12,973 | 4,848 | 1 | 0 |
| plain | html | 356 | 285 | 1 | 0 |
| contact | html | 1,620 | 930 | 1 | 0 |
| zee-developers | html | 1,868 | 1,053 | 2 | 0 |
| testimonial | html | 910 | 579 | 1 | 0 |

Reading the numbers: the canvas target carries a fixed runtime (the
drawing/layout engine), so its floor is ~11.5 KB raw / ~4.5 KB gzipped
regardless of page size; content adds little. The HTML target has no
runtime — a plain page is 356 bytes. Requests = 1 document + referenced
images (the canvas count includes the mirror `<img>` and the scene
reference for the same image). When you change the compiler or a page,
re-run the bench and compare against this table: a change that grows
gzip bytes or requests without buying content is a regression.

## Growing the language (agent self-improvement)

The loop above improves *pages*. The same machinery improves *Kelik*:

1. **Hit a missing command? Write a plugin.** A plugin is one object
   (`examples/plugins/testimonial.js` is the template): declare props,
   add a `check()` for domain rules, render for both targets. Register
   it in `kelik.json` and the command appears in `grammar.json`
   immediately — every agent working on the project can use it from the
   next check round. No compiler fork, no waiting.
2. **Prove it in the loop.** Use the command on real pages; watch its
   diagnostics and bench numbers. A plugin whose `check()` never fires
   and whose output is heavy is a bad command — fix the plugin, not the
   pages.
3. **Promote winners to core.** When a plugin command proves broadly
   useful, propose it as a core command via `docs/CONTRIBUTING.md`:
   grammar entry, parser/semantic/codegen support for both targets,
   tests, spec update. Core promotion removes the `plugin:` prefix and
   makes the command part of the versioned language.
4. **Feed failures back.** Every `KL3015` an agent hits is a signal: a
   command agents expect but the language lacks. Log them; they are the
   roadmap for new plugins and core proposals.

The rule that keeps this safe: plugins run with compiler-level trust and
their HTML output is inserted as-is, so plugin authors escape all user
text (`helpers.escapeHtml` / `helpers.escapeAttr`). Canvas ops are data
and need no escaping. Only register plugins you trust.
