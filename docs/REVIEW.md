# Kelik Review — perfecting websites built in other languages

Kelik does not only build websites in its own language. If another
agent (ChatGPT, Cursor, Claude Code, …) or a human built a site in
**React / Next.js, Vue, Angular, Svelte, plain HTML/CSS/JS,
PHP / WordPress, Python (Django/Flask templates), Ruby/Rails ERB or
a static stack**, Kelik reviews it, applies the safe fixes, and
gives an honest proof — so the other agent ships a better result.

## CLI

```bash
kelik review ./my-react-site            # findings: code, severity, file:line, exact fix
kelik fix ./my-react-site               # preview diff of safe fixes
kelik fix ./my-react-site --write       # apply them
kelik proof ./my-react-site             # score before/after + verdict
kelik review ./my-react-site --json     # machine-readable, for agents
```

## MCP (for other agents)

Three tools, each taking a `files` map (path → content):

| Tool | What it does |
| --- | --- |
| `kelik_review` | Structured findings for a site in any stack. Call before shipping. |
| `kelik_fix` | Applies safe mechanical fixes, returns fixed files + diff + after-report. |
| `kelik_proof` | Score before/after, per-category pass/warn/fail, honest verdict. Show the user this, not a claim. |

The loop for another agent: build in your stack → `kelik_review` →
`kelik_fix` → fix the remaining human-decision items yourself →
`kelik_proof` → ship only on PASS / READY WITH WARNINGS.

## What is checked

- **Mobile** — viewport meta, fixed pixel widths that overflow
  phones, tap targets under 44px (CSS and Tailwind `h-*`), no
  media queries.
- **Accessibility** — contrast under WCAG AA 4.5:1 (CSS rules and
  Tailwind colour pairs), image alt text, form labels, `lang`.
- **SEO** — missing/generic `<title>`, meta description, JSON-LD,
  missing/multiple `<h1>`.
- **Forms** — no action/submit handler (enquiries go nowhere),
  Django POST without `{% csrf_token %}`, email fields typed as text.
- **Links** — dead `href="#"`, broken internal `.html` links,
  `target="_blank"` without `rel="noopener"`.
- **Performance** — eager below-fold images, missing width/height
  (layout shift), huge inlined base64 images, script count, size.
- **Security** — raw-HTML sinks per stack (`dangerouslySetInnerHTML`,
  `v-html`, `[innerHTML]`, `{@html}`, `|safe`, `raw`/`html_safe`),
  unescaped `echo $_GET` in PHP, WordPress `wp_head()` missing,
  JSX `class=`/`for=` mistakes.
- **Honesty** — prices and reviews/stars are flagged "verify real".
  Kelik **never edits or invents** prices, reviews or content.

## Safe fixes (applied automatically)

Viewport/lang meta, title/meta-description derived from the page's
own heading/paragraph, alt text from the file name, `loading="lazy"`,
44px tap targets, contrast colour, fixed width → fluid `max-width`,
form `aria-label`s, `type="email"`, `rel="noopener noreferrer"`,
JSX `className`/`htmlFor`, Django `{% csrf_token %}`. Everything
else is reported with the exact fix for a human/agent decision.

## Honest limits

Static analysis of source files — it does not run your app, render
JS, or test a live URL (Kelik QA's browser checks cover Kelik-built
pages). Framework component trees, CSS-in-JS and runtime data can
hide issues static checks cannot see; the proof verdict says what
remains instead of claiming perfection.
