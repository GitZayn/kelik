# Kelik Examples

Three small programs that show what Kelik looks like and what the compiler
produces. Compile any of them with:

```sh
node dist/cli.js compile examples/zee-developers.kelik
# canvas target (default): hybrid document — canvas visuals + SEO mirror
node dist/cli.js compile examples/zee-developers.kelik --target html
# HTML target: classic semantic HTML/CSS
```

## `plain.kelik` — the smallest useful page

The minimal Kelik program: a `PAGE` with a `HEAD` (just a `TITLE`) and a
`BODY` with one heading and one paragraph.

```kelik
PAGE "Plain"
HEAD
    TITLE "Plain Page"
END HEAD
BODY
    H1 "Hello"
    P "No actions here."
END BODY
END PAGE
```

What it demonstrates:

- The basic `PAGE` / `HEAD` / `BODY` / `END` block structure.
- The lightweight guarantee: because the page uses no actions, forms or
  navigation, the compiled output contains **no JavaScript at all** and only
  the CSS rules the page actually needs. The test suite budgets this example
  at **under 600 bytes** of HTML.

## `contact.kelik` — forms and inputs

A contact page with a `FORM` containing two `INPUT`s (text and email, both
`REQUIRED TRUE`) and a `BUTTON` whose `ACTION` is `SUBMIT_FORM`.

What it demonstrates:

- `FORM "title"` blocks and `INPUT` property blocks
  (`TYPE`, `NAME`, `PLACEHOLDER`, `REQUIRED`).
- Boolean property values (`REQUIRED TRUE`).
- How `SUBMIT_FORM` becomes a real `type="submit"` button in the output.
- Semantic checks that protect forms: invalid input types (KL3008) and
  duplicate generated input ids (KL3013) are compile-time errors.

## `zee-developers.kelik` — a full marketing page

A complete small-business homepage: header with navigation, a hero section
with an image and a call-to-action button, a services list, and a footer —
plus a `STYLE` block with global colours and a `BUTTON` rule.

What it demonstrates:

- `STYLE` blocks: global properties (`BACKGROUND`, `COLOR`, `FONT`) and
  per-element rules (`BUTTON` with `BACKGROUND`, `COLOR`, `RADIUS`).
- Layout containers: `HEADER`, `NAV`, `MAIN`, `SECTION`, `FOOTER`, `LIST`.
- `LINK` property blocks (`TEXT` + `URL`), `IMAGE` (`SOURCE` + `ALT`, compiled
  with `loading="lazy"`), and a `BUTTON` with `ACTION "OPEN_CONTACT"` (compiled
  to a `data-kelik-action` attribute plus the small action runtime).
- The lightweight guarantee at real-world scale: the test suite budgets this
  example at **under 2,200 bytes** of HTML.

## Running the examples through the tests

`tests/codegen.test.ts` compiles all three examples and asserts on the
output (titles, headings, list items, form behaviour, byte budgets, CSS
trimming, image lazy-loading), so the examples double as regression tests.
