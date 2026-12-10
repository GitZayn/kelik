import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { createRegistry } from "../src/plugins.js";
import type { KelikPlugin } from "../src/plugins.js";
import { buildGrammarJson } from "../src/grammar.js";
// The example plugin is plain JS ESM; Vitest loads it directly.
// @ts-expect-error -- no type declarations for the .js example plugin
import testimonialPlugin from "../examples/plugins/testimonial.js";

const testimonial = testimonialPlugin as KelikPlugin;

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

function pageWith(body: string): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const TESTIMONIAL_BODY = [
  '    H1 "Reviews"',
  "    plugin:TESTIMONIAL",
  '        QUOTE "Passed <b>first</b> time & loved it"',
  '        AUTHOR "Aisha Khan"',
  '        ROLE "Passed in Yardley, 2026"',
  "    END",
].join("\n");

describe("plugin registry", () => {
  it("registers the testimonial plugin without diagnostics", () => {
    const registry = createRegistry([testimonial]);
    expect(registry.diagnostics).toEqual([]);
    expect(registry.get("plugin:TESTIMONIAL")?.name).toBe("TESTIMONIAL");
    expect(registry.get("testimonial")?.name).toBe("TESTIMONIAL");
    expect(registry.get("plugin:nope")).toBeUndefined();
    expect(registry.list()).toHaveLength(1);
    expect(registry.plugins).toEqual([testimonial]);
  });

  it("reports a bad command name as KL3017 instead of throwing", () => {
    const bad: KelikPlugin = {
      name: "bad",
      version: "1.0.0",
      commands: [
        {
          name: "BAD-NAME!",
          kind: "block",
          props: [],
          renderHtml: () => "",
          renderCanvas: () => [],
        },
      ],
    };
    const registry = createRegistry([bad]);
    expect(registry.diagnostics.map((d) => d.code)).toContain("KL3017");
    expect(registry.list()).toEqual([]);
  });

  it("reports a duplicate command as KL3017 and keeps the first", () => {
    const dupe: KelikPlugin = {
      name: "dupe",
      version: "1.0.0",
      commands: [
        {
          name: "TESTIMONIAL",
          kind: "leaf",
          props: [],
          renderHtml: () => "<p>dupe</p>",
          renderCanvas: () => [],
        },
      ],
    };
    const registry = createRegistry([testimonial, dupe]);
    expect(registry.diagnostics.map((d) => d.code)).toContain("KL3017");
    expect(registry.get("plugin:TESTIMONIAL")?.kind).toBe("block");
    expect(registry.list()).toHaveLength(1);
  });

  it("reports a missing renderer as KL3017", () => {
    const broken = {
      name: "broken",
      version: "1.0.0",
      commands: [{ name: "THING", kind: "block", props: [] }],
    } as unknown as KelikPlugin;
    const registry = createRegistry([broken]);
    expect(registry.diagnostics.map((d) => d.code)).toContain("KL3017");
  });
});

describe("plugin parsing", () => {
  it("parses plugin:TESTIMONIAL without KL2001 (namespaced token)", () => {
    const { ast, diagnostics } = parse(pageWith(TESTIMONIAL_BODY), createRegistry([testimonial]));
    expect(diagnostics.filter((d) => d.code === "KL2001")).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const body = ast?.page?.body;
    const plugin = body?.children.find((n) => n.kind === "Plugin");
    expect(plugin?.kind).toBe("Plugin");
    if (plugin?.kind === "Plugin") {
      expect(plugin.name).toBe("plugin:TESTIMONIAL");
      expect(plugin.props.map((p) => p.name)).toEqual(["QUOTE", "AUTHOR", "ROLE"]);
    }
  });

  it("parses the inline leaf form plugin:NAME \"text\"", () => {
    const { ast, diagnostics } = parse(pageWith('    plugin:BADGE "New"'));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const plugin = ast?.page?.body?.children.find((n) => n.kind === "Plugin");
    expect(plugin?.kind).toBe("Plugin");
    if (plugin?.kind === "Plugin") {
      expect(plugin.name).toBe("plugin:BADGE");
      expect(plugin.text).toBe("New");
    }
  });

  it("parses child body nodes inside a plugin block", () => {
    const body = [
      "    plugin:TESTIMONIAL",
      '        QUOTE "Great"',
      '        AUTHOR "Sam"',
      '        P "A child paragraph"',
      "    END",
    ].join("\n");
    const { ast, diagnostics } = parse(pageWith(body), createRegistry([testimonial]));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const plugin = ast?.page?.body?.children.find((n) => n.kind === "Plugin");
    expect(plugin?.kind).toBe("Plugin");
    if (plugin?.kind === "Plugin") {
      expect(plugin.props.map((p) => p.name)).toEqual(["QUOTE", "AUTHOR"]);
      expect(plugin.children).toHaveLength(1);
      expect(plugin.children[0]?.kind).toBe("Leaf");
    }
  });
});

describe("plugin compilation", () => {
  it("renders a blockquote with the escaped quote on the html target", () => {
    const result = compile(pageWith(TESTIMONIAL_BODY), {
      target: "html",
      plugins: [testimonial],
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.output).not.toBeNull();
    expect(result.output).toContain("<blockquote>");
    expect(result.output).toContain("Passed &lt;b&gt;first&lt;/b&gt; time &amp; loved it");
    expect(result.output).not.toContain("Passed <b>first</b>");
    expect(result.output).toContain("Aisha Khan, Passed in Yardley, 2026");
  });

  it("puts the quote in the canvas JS data and the semantic mirror", () => {
    const result = compile(pageWith(TESTIMONIAL_BODY), {
      target: "canvas",
      plugins: [testimonial],
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.output).not.toBeNull();
    const html = result.output!;
    // Mirror (visually hidden, HTML-escaped) carries the quote text.
    const mirror = html.match(/<div class="kelik-mirror"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    expect(mirror).toContain("Passed &lt;b&gt;first&lt;/b&gt; time &amp; loved it");
    expect(mirror).toContain("Aisha Khan");
    // Canvas scene JSON carries the same strings for drawing.
    const script = html.match(/var S=([\s\S]*?);var T=/)?.[1] ?? "";
    expect(script).toContain("Passed");
    expect(script).toContain("Aisha Khan");
  });

  it("compiles the testimonial example page cleanly on both targets", () => {
    const source = readExample("testimonial.kelik");
    for (const target of ["html", "canvas"] as const) {
      const result = compile(source, { target, plugins: [testimonial] });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.output).toContain("Aisha Khan");
      expect(result.output).toContain("Tom Bradley");
    }
  });

  it("fails with KL3015 and null output when the plugin is not registered", () => {
    const result = compile(pageWith(TESTIMONIAL_BODY), { target: "html" });
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3015");
  });

  it("fails with KL3002 when a required prop (QUOTE) is missing", () => {
    const body = [
      "    plugin:TESTIMONIAL",
      '        AUTHOR "Aisha Khan"',
      "    END",
    ].join("\n");
    const result = compile(pageWith(body), { target: "html", plugins: [testimonial] });
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3002");
  });

  it("warns KL3006 on an unknown prop but still compiles", () => {
    const body = [
      "    plugin:TESTIMONIAL",
      '        QUOTE "Great"',
      '        AUTHOR "Sam"',
      '        RATING "5"',
      "    END",
    ].join("\n");
    const result = compile(pageWith(body), { target: "html", plugins: [testimonial] });
    expect(result.output).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3006");
  });

  it("errors KL3010 when a string prop gets a boolean value", () => {
    const body = [
      "    plugin:TESTIMONIAL",
      "        QUOTE TRUE",
      '        AUTHOR "Sam"',
      "    END",
    ].join("\n");
    const result = compile(pageWith(body), { target: "html", plugins: [testimonial] });
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3010");
  });

  it("surfaces the plugin check() warning KL3018 for a long quote", () => {
    const body = [
      "    plugin:TESTIMONIAL",
      `        QUOTE "${"x".repeat(300)}"`,
      '        AUTHOR "Sam"',
      "    END",
    ].join("\n");
    const result = compile(pageWith(body), { target: "html", plugins: [testimonial] });
    expect(result.output).not.toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3018");
  });
});

describe("plugin grammar merge", () => {
  it("buildGrammarJson(registry) includes plugin:TESTIMONIAL", () => {
    const grammar = buildGrammarJson(createRegistry([testimonial]));
    const names = grammar.commands.map((c) => c.name);
    expect(names).toContain("plugin:TESTIMONIAL");
    const cmd = grammar.commands.find((c) => c.name === "plugin:TESTIMONIAL");
    expect(cmd?.props.map((p) => p.name)).toEqual(["QUOTE", "AUTHOR", "ROLE"]);
  });

  it("buildGrammarJson() without a registry has no plugin commands", () => {
    const grammar = buildGrammarJson();
    expect(grammar.commands.map((c) => c.name)).not.toContain("plugin:TESTIMONIAL");
  });
});
