# Voice authoring — can Kelik listen?

Two questions come up again and again about Kelik:

1. **"Can Kelik listen to my voice?"**
2. **"Can I just type (or say) 'make a website like this' and get a page?"**

The honest answer is that there are **three different paths**, and they
are not the same thing. This document describes all three, what each
one can and cannot do, and the exact contract between them.

| Path | Input | Who understands it | Needs AI? | Status |
| --- | --- | --- | --- | --- |
| 1. Command transcripts | Spoken-style commands as text | A deterministic rule-based parser (`kelik voice`) | No | **Built (v2.3)** |
| 2. Real microphone listening | Your actual voice | The browser (Web Speech API) turns speech into a transcript, then Path 1 parses it | No | Contract defined; Kelik Studio is built, but the microphone capture UI is not wired into it yet |
| 3. Free-form intent | "Make a website for my bakery with a menu and contact form" | An AI agent reading `grammar.json` + `AGENTS.md` | Yes — the agent | Works today with any capable agent |

The deterministic parser in Path 1 **does not understand free-form
descriptions** — and it is not supposed to. Commands are Path 1's job;
descriptions are Path 3's job. The microphone (Path 2) only ever
produces the text that Path 1 consumes.

---

## Path 1 — Command transcripts (`kelik voice`, v2.3)

`kelik voice` reads a transcript — text in the shape speech-to-text
produces — and converts spoken-style commands into Kelik source with a
deterministic, rule-based parser. No LLM, no network, no randomness:
the same transcript always produces byte-identical source. It works
offline, and because it only ever emits source built from understood
commands, the generated page is checkable by construction (the command
runs the compiler's check internally and reports the result).

```sh
kelik voice --transcript demo.txt            # writes my-bakery.kelik
kelik voice --transcript - --stdout          # read stdin, print source
kelik voice --transcript demo.txt --json     # machine-readable report
kelik voice --help                           # every understood command
```

Exit codes: **0** = every command understood and the generated source
checks clean; **1** = partial success (some lines skipped with
reasons, source still written and checks clean) or the generated
source failed check; **2** = usage error.

### Transcript format

- UTF-8 text, **one command per line OR sentence-separated**
  (`Add a heading Welcome. Add a paragraph …`).
- Matching is **case-insensitive and punctuation-tolerant**; payload
  text keeps its spoken case.
- Blank lines and `//` comment lines are ignored.
- Spoken fillers are tolerated (`please`, `now`, `then`, …).

### Command grammar

| Say | You get |
| --- | --- |
| `create a page called <Title>` / `make a page named <Title>` | `PAGE` + `HEAD TITLE` (if absent, the page defaults to "My Page" with a note) |
| `set the description to <text>` | `HEAD DESCRIPTION` |
| `add a heading <text>` | `H1` the first time, then `H2`; `add a big heading` = `H1`, `add a small heading` = `H3`; `add an h2 <text>` also works |
| `add a paragraph <text>` / `add text <text>` | `P` |
| `add a button <label>` | `BUTTON`; `add a dark button <label>` adds `VARIANT "dark"` |
| `add a link to <url> called <text>` / `add a link <text> to <url>` | `LINK`. Spoken URLs work: `example dot com slash menu` → `https://example.com/menu`. Only the Kelik URL allowlist (`http:`, `https:`, `mailto:`, `tel:`, relative) is accepted |
| `add a list item <text>` | `ITEM` — consecutive items form one `LIST`; any other command starts a new list |
| `add a list with items <a>, <b> and <c>` | a whole `LIST` at once |
| `add an image <src> described as <alt>` | `IMAGE` with `SOURCE` + `ALT`. Alt text is **required**: without it the line is skipped with a message saying exactly what to say |
| `add a contact form` | `FORM` with Full Name, Email and Message fields (all required) plus a Send submit button |
| `add a form field <label>` / `add an email field` | an `INPUT` in the current form (one is started if needed). The type is inferred from the label (email → `EMAIL`, phone → `TEL`, …); `add a required form field <label>` marks it required; email fields are required by default. `add a submit button <label>` closes the form |
| `add a section called <text>` | `SECTION` with an `H2`; following commands go inside until `end the section` or the next section |
| `add a table with columns <a> and <b>` | `TABLE` with a header row; `add a row <a>, <b>` appends rows |
| `make the heading <colour>` | `STYLE` colour rules for `H1`/`H2`/`H3` |
| `make buttons <colour>` | `BUTTON` background, with a readable text colour chosen automatically |
| `make links <colour>` / `make paragraphs <colour>` / `make the text <colour>` | the matching `STYLE` colour |
| `set the background to <colour>` | page `BACKGROUND` |
| `use the canvas` / `make it canvas` | `TARGET "canvas"` (`use html` switches back) |
| `set a budget of 20 KB` | `BUDGET "20KB"` — digits, English number words (`twenty KB`) and Zarvik numbers (`dek KB`) all work |

### Colours

Colour names map to standard CSS colour values, plus two documented
extras. A literal hex (`#04AA6D`, or `hash 04AA6D`) is accepted as-is.

| Name | Hex | | Name | Hex |
| --- | --- | --- | --- | --- |
| red | `#FF0000` | | navy | `#000080` |
| green | `#008000` | | gold | `#FFD700` |
| blue | `#0000FF` | | silver | `#C0C0C0` |
| black | `#000000` | | teal | `#008080` |
| white | `#FFFFFF` | | maroon | `#800000` |
| yellow | `#FFFF00` | | lime | `#00FF00` |
| orange | `#FFA500` | | kelik green | `#04AA6D` (Kelik brand green) |
| purple | `#800080` | | dark green | `#006400` |
| pink | `#FFC0CB` | | light blue | `#ADD8E6` |
| gray / grey | `#808080` | | dark blue | `#00008B` |
| brown | `#A52A2A` | | cream | `#FFFDD0` |

### When a line is not understood

Nothing is silently dropped and the run never aborts. Every skipped
line is reported with its line number, a plain-English reason, and the
closest understood command, e.g.:

```
Skipped line 2: "add a heding Welcome" — not an understood command. Closest understood command: "add a heading Welcome"
```

The understood commands still generate a complete page (partial
success, exit 1). Lines that are *almost* commands get specific
reasons: an image without alt text is told to add `described as …`; a
row without a table is told to add the table first; an unknown colour
lists the known names.

### Programmatic API

```ts
import { voiceToKelik } from "kelik";

const result = voiceToKelik(transcript);
// result: {
//   source: string,          // complete Kelik page
//   diagnostics: Diagnostic[], // KV#### voice diagnostics (transcript spans)
//                              // + KL#### diagnostics from checking the source
//   skipped: [{ line, text, reason, suggestion? }],
//   ok: boolean,             // everything understood + source checks clean
//   partial: boolean,        // some lines skipped, source still checks clean
//   commands: number,        // understood command count
//   title: string,
// }
```

Options: `voiceToKelik(transcript, { defaultTitle, check })` —
`check: false` skips the internal compile check.

### Worked example

[`examples/voice-demo.txt`](../examples/voice-demo.txt) is a real
transcript; `kelik voice --transcript examples/voice-demo.txt` writes
exactly the committed [`examples/voice-demo.kelik`](../examples/voice-demo.kelik)
(16 commands understood, generated source checks clean, compiles to a
3,748-byte page inside its own 20KB budget).

### Zarvik aliases

Kelik takes its name from Zarvik, Zain's spoken-language project, so
the voice parser accepts a small set of Zarvik command words as
aliases. English stays primary (Kelik is a world project). Every alias
below is a real word from the *Zarvik Language Guide v1.0* — no words
were invented for this feature.

| Say | Means | Guide source |
| --- | --- | --- |
| `keli page <Title>` | create a page — `keli` is the create verb (`keli heading …`, `keli button …` also work) | §6 Useful beginner verbs: *keli* = "to learn" (see note below) |
| `keli page zena <Title>` | create a page named … — *zena* = "name" | §9 Core Vocabulary: *Zena* = "name" |
| `keli bera <Title>` | create a page — *bera* = "book" | §9 Core Vocabulary: *Bera* = "book" |
| `miri <command>` | introduces a spoken command ("speak: …") | §6: *miri* = "to speak" |
| `lumi <url> called <text>` | add a link ("go to …") | §6: *lumi* = "to go" |
| `vidi <src> described as <alt>` | add an image ("see …") | §6: *vidi* = "to see" |
| `set a budget of dek KB` | Zarvik number words work in budgets (*un* 1 … *dek* 10, *dek-un* 11) | §9 Numbers |

> **A note on `keli`.** The Guide v1.0 (§6) lists *keli* as "to learn"
> ("Nami Zarvik keli" — "I learn Zarvik", §10). Kelik's name and its
> voice create-verb use *keli* in the project's "create / build"
> sense, as `llms.txt` has long stated. The alias table above cites
> the guide's meaning so the discrepancy is visible, not hidden; the
> guide's own rule (§11, rule 6) says an established word's meaning
> changes only with a new guide version, so reconciling the two is a
> Guide v1.1 decision, not something this parser silently does.

Where the guide has no word (heading, button, list, form, colour…),
the parser does not invent one — those commands stay English.

---

## Path 2 — Real microphone listening (Kelik Studio contract)

`kelik voice` consumes **text**. Turning a real voice into that text
happens in the browser, in Kelik Studio (the web editor), using the
Web Speech API (`SpeechRecognition`). Kelik Studio itself is
built and shipped (`kelik editor` + hosted Studio), but the
microphone capture UI is **not wired into it yet** — this
section is the integration contract it will implement, so the
two halves meet cleanly.

### The contract

1. **Capture.** Studio runs `SpeechRecognition` with
   `interimResults: true` for live display, but **only final results
   are committed**: when a result arrives with `isFinal === true`,
   its transcript text is appended to the session transcript.
   Interim (partial) results are display-only and never sent to the
   parser.
2. **Transcript format.** UTF-8 plain text, one command per line or
   sentence-separated — exactly the Path 1 format. Studio joins final
   results with newlines (one final result = one command line) and
   must not inject its own punctuation beyond what the recogniser
   returns.
3. **Parser entry points.** Studio calls the same code as the CLI:
   - in-process (bundled compiler): `voiceToKelik(transcript)` from
     the programmatic API, or
   - via the CLI: `kelik voice --transcript - --json` with the
     transcript on stdin.
4. **Response / error JSON.** The `--json` report (and the API result
   it mirrors) is what Studio displays:

   ```json
   {
     "ok": false,
     "partial": true,
     "output": null,
     "title": "My Bakery",
     "commands": 9,
     "source": "PAGE \"My Bakery\"\n…",
     "diagnostics": [
       { "severity": "error", "code": "KV1001",
         "message": "line 4: \"add a heding Menu\" — not an understood command. Closest understood command: \"add a heading Welcome\". Run \"kelik voice --help\" for the full list.",
         "line": 4, "column": 1, "endLine": 4, "endColumn": 20 }
     ],
     "skipped": [
       { "line": 4, "text": "add a heding Menu",
         "reason": "not an understood command",
         "suggestion": "add a heading Welcome" }
     ],
     "check": { "ok": true, "diagnostics": [] }
   }
   ```

   Studio renders `skipped[]` as "I didn't understand this — did you
   mean …?" prompts (the `suggestion` field), shows `source` in the
   editor, and treats `check.ok` as the page-health signal. `KV####`
   diagnostics point at transcript lines; `KL####` diagnostics point
   at the generated source (there should be no `KL` errors — if one
   appears it is a parser bug, and Studio should surface it as such).
5. **Availability.** The Web Speech API's `SpeechRecognition` is
   supported in Chrome (and Chromium-based browsers); availability
   varies elsewhere (Firefox does not ship it; Safari's support is
   partial and prefixed). Studio must feature-detect
   (`window.SpeechRecognition || window.webkitSpeechRecognition`)
   and fall back gracefully: **typing the same commands** into a
   text box feeds the identical parser, so voice is an input method,
   never a requirement. Recognition quality (accents, noise, the
   recogniser's own language model) is the browser's responsibility —
   the parser's punctuation/case tolerance and per-line error
   reporting are designed for imperfect transcripts.

---

## Path 3 — Free-form intent ("make a website like this")

"Make a website for my bakery with a menu and contact form" is a
**description**, not a command. The deterministic parser will not
understand it — by design. This is the AI-agent path, and it works
today:

1. The agent reads [`grammar.json`](../grammar.json) (the complete,
   machine-readable language definition) and
   [`docs/AGENTS.md`](AGENTS.md) (the workflow + one-screen language
   card).
2. The agent writes Kelik source directly — Kelik's closed vocabulary
   means the agent *cannot* emit broken markup or script injection;
   the worst case is a fixable diagnostic.
3. The agent runs the loop: `kelik check --json` → apply each
   diagnostic's machine-applicable `fix` → re-check → `kelik compile`
   → optionally `kelik explain` (plain-English walkthrough) and
   `kelik verify` (recompute the proof record).

### Worked example

**Intent (what the user says or types):**

> Make a website for my bakery with a menu and a contact form.

**The Kelik an agent writes:**

```kelik
PAGE "Sunrise Bakery"

HEAD
    TITLE "Sunrise Bakery | Fresh Bread Daily"
    DESCRIPTION "A neighbourhood bakery: sourdough, cakes and a daily menu. Order ahead for pickup."
    BUDGET "20KB"
END HEAD

STYLE
    BACKGROUND "#FFF8EE"
    COLOR "#2B2118"
    FONT "Georgia"

    BUTTON
        BACKGROUND "#8A5A2B"
        COLOR "#FFFFFF"
    END
END STYLE

BODY
    H1 "Sunrise Bakery"
    P "We bake sourdough, croissants and cakes every morning. Order ahead and pick up warm."

    SECTION
        H2 "Menu"
        LIST
            ITEM "Sourdough loaf — £4"
            ITEM "Butter croissant — £2.50"
            ITEM "Celebration cakes — from £25"
        END
    END

    SECTION
        H2 "Contact"
        FORM "Order Enquiry"
            INPUT
                TYPE "TEXT"
                NAME "Full Name"
                REQUIRED TRUE
            END
            INPUT
                TYPE "EMAIL"
                NAME "Email"
                REQUIRED TRUE
            END
            INPUT
                TYPE "TEXT"
                NAME "Message"
                REQUIRED TRUE
            END
            BUTTON
                TEXT "Send enquiry"
                ACTION "SUBMIT_FORM"
            END
        END
    END
END BODY

END PAGE
```

**Check output** (`kelik check bakery.kelik`):

```
No problems found.
```

(`kelik check --json` prints `[]`.) The page compiles inside its own
20KB budget, and `kelik explain bakery.kelik` can walk the owner
through it in plain English.

### Which path should you use?

- **You know the commands** (or you're dictating step by step): Path 1,
  by voice in Studio (Path 2) or by typing a transcript.
- **You know what you want, not the steps** ("a bakery site with a
  menu"): Path 3 — ask an agent, review with `kelik explain`.
- The paths compose: an agent can draft the page (Path 3), then you
  refine it with voice commands (Paths 1–2) or Click-to-Edit.
