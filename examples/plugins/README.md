# Kelik Plugins

Plugins add new `plugin:NAME` commands to Kelik **without forking the
compiler**. If a page needs a command the core language does not have — a
testimonial block, a price card, a countdown banner — write a plugin,
register it, and use the command in source the same day. Good plugin
commands are also how new core commands are prototyped (see
`docs/CONTRIBUTING.md`).

## Writing a plugin

A plugin is a plain object. JavaScript ESM works as-is; TypeScript users
get full types from `KelikPlugin` / `PluginCommand` in `src/plugins.ts`.
The worked example is [`testimonial.js`](./testimonial.js):

```js
export default {
  name: "testimonial",          // plugin identifier
  version: "1.0.0",
  commands: [
    {
      name: "TESTIMONIAL",      // written in source as plugin:TESTIMONIAL
      kind: "block",            // "leaf" | "block" | "container"
      description: "A customer testimonial quote with attribution.",
      example: 'plugin:TESTIMONIAL\n    QUOTE "..."\n    AUTHOR "..."\nEND',
      props: [
        { name: "QUOTE",  type: "string", required: true },
        { name: "AUTHOR", type: "string", required: true },
        { name: "ROLE",   type: "string", required: false },
      ],
      check(node, helpers) { /* optional: return Diagnostic[] */ },
      renderHtml(node, helpers) { /* return an HTML string */ },
      renderCanvas(node, helpers) { /* return CanvasOp[] */ },
    },
  ],
};
```

Rules the registry enforces (violations are `KL3017` diagnostics, never
exceptions):

- Command names: letters, digits and underscores, starting with a letter;
  canonical form is UPPERCASE. Source is case-insensitive
  (`plugin:testimonial` works).
- `kind` is `"leaf"` (inline text: `plugin:BADGE "New"`), `"block"` (prop
  lines until `END`), or `"container"` (props and/or child nodes until
  `END`). Block and container parse identically; the kind documents intent.
- Prop specs: `{ name, type: "string" | "boolean", required, values?,
  description? }`. Required props, unknown props and wrong value kinds are
  checked by the compiler (`KL3002` / `KL3006` / `KL3010`) before your
  `check()` runs.
- Duplicate command names across plugins: the first registration wins and
  the duplicate is a `KL3017` error.
- In a plugin block, a line starting with a known body command
  (`H1`, `P`, `BUTTON`, another `plugin:` command, ...) starts a child
  node; any other line is a `KEY value` prop. So plugin props cannot be
  named after body commands (`TEXT`, `BUTTON`, ...).

`check(node, helpers)` returns diagnostics in the standard shape
`{ severity, code, message, span, fix? }`. Point spans at the offending
prop (`helpers.getProp(node.props, "QUOTE").span`) and attach a `fix` when
the repair is mechanical — agents apply fixes automatically (see
`docs/AGENT-LOOP.md`).

`renderCanvas` returns **data ops**, not markup:

```js
{ op: "heading", level: 1|2|3, text }   { op: "text", text }
{ op: "quote", text, attribution? }     { op: "button", text, action? }
{ op: "image", src, alt }               { op: "spacer", height }
```

Ops feed both the drawn canvas and the semantic mirror layer, so plugin
content stays indexable by search engines and readable by assistive tech —
the mirror always carries exactly the strings the canvas draws.

## Trust model — read this

**Plugins are local code with compiler-level trust.** The compiler does
not sandbox them, and `renderHtml()` output is inserted into the page
**as-is**. Therefore:

- Escape every user value you interpolate: `helpers.escapeHtml(value)` for
  text, `helpers.escapeAttr(value)` inside attribute values. A quote
  containing `<script>` must come out as `&lt;script&gt;`.
- Only load plugins from sources you trust — the same rule as any build
  script or npm package you run locally.
- `renderCanvas` needs no escaping: ops are data and the generator
  JSON-escapes them.

## Loading a plugin

CLI: declare plugin files in `kelik.json` (paths relative to that file);
`kelik compile`, `check` and `bench` load them automatically:

```json
{ "plugins": ["./plugins/testimonial.js"] }
```

Programmatic API (agents, build scripts):

```js
import { compile } from "kelik";
import testimonial from "./examples/plugins/testimonial.js";

const result = compile(source, { target: "canvas", plugins: [testimonial] });
```

Then `plugin:TESTIMONIAL` works in `source` (see
[`../testimonial.kelik`](../testimonial.kelik)). Without the plugin
registered, the same source fails with `KL3015 Unknown plugin command
plugin:TESTIMONIAL` — by design: a page must never silently drop content
because a plugin was forgotten.

Agents discover plugin commands through `buildGrammarJson(registry)`:
pass the registry and the grammar JSON merges plugin commands (props,
descriptions, examples) alongside the core ones, so an agent can plan a
page using commands it has never seen before.
