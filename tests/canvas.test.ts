import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { generate } from "../src/codegen/index.js";
import { generateCanvas } from "../src/codegen/canvas.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

function compileCanvas(source: string): { html: string; bytes: number } {
  const result = compile(source, { target: "canvas" }); // explicit: html is the default since spec 2.0
  expect(
    result.diagnostics.filter((d) => d.severity === "error"),
  ).toEqual([]);
  expect(result.html).not.toBeNull();
  return { html: result.html!, bytes: result.bytes };
}

/** The inline runtime <script> body (skips JSON-LD blocks; "" when absent). */
function scriptContent(html: string): string {
  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  const runtime = scripts.find((m) => !/ld\+json/.test(m[1]));
  return runtime?.[2] ?? "";
}

/**
 * The <body> markup a sighted visitor actually sees: scripts, the
 * <noscript> fallback and the visually-hidden SEO/accessibility mirror
 * layer are removed. What remains must be the canvas shell only.
 * (The mirror is a semantic duplicate of the canvas content for search
 * engines and assistive tech — identical text, clip-hidden, never
 * display:none and never different from the visible content.)
 */
function bodyShell(html: string): string {
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? html;
  const noScripts = body
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, "")
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/g, "")
    // The Reader-view toggle is shell chrome (spec 2.0), not page content.
    .replace(/<button id="kelik-reader"[^>]*>[\s\S]*?<\/button>/g, "")
    // The skip link is accessibility chrome (spec 3.7), not page content.
    .replace(/<a class="k-skip"[^>]*>[\s\S]*?<\/a>/g, "");
  return stripHiddenMirror(noScripts);
}

/** Remove elements marked as the hidden mirror (class/style/aria hints). */
function stripHiddenMirror(markup: string): string {
  const tagPattern = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  const hiddenHint = /visually-hidden|sr-only|mirror|seo|clip/i;
  let result = "";
  let lastIndex = 0;
  let skipDepth = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(markup)) !== null) {
    const [whole, tagName, attrs] = match;
    const isClose = whole.startsWith("</");
    const isSelfClosing = whole.endsWith("/>") || /^(br|hr|img|input|meta|link)$/i.test(tagName);
    if (skipDepth === 0) {
      if (!isClose && !isSelfClosing && hiddenHint.test(attrs)) {
        result += markup.slice(lastIndex, match.index);
        skipDepth = 1;
        lastIndex = match.index + whole.length;
      }
    } else {
      if (isClose) {
        skipDepth -= 1;
        if (skipDepth === 0) lastIndex = match.index + whole.length;
      } else if (!isSelfClosing) {
        skipDepth += 1;
      }
    }
  }
  if (skipDepth === 0) result += markup.slice(lastIndex);
  return result;
}

const CONTENT_TAG =
  /<(h1|h2|h3|p|button|a|ul|ol|li|form|input|img|header|nav|main|section|footer|div|span|table)[\s>]/i;

/** Extract the element whose class list contains `className` (depth-aware). */
function extractElementByClass(html: string, className: string): string {
  const openPattern = new RegExp(
    `<([a-zA-Z][a-zA-Z0-9]*)[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>`,
  );
  const open = html.match(openPattern);
  if (!open || open.index === undefined) return "";
  const tag = open[1];
  const tagPattern = new RegExp(`</?${tag}\\b[^>]*>`, "g");
  tagPattern.lastIndex = open.index;
  let depth = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html)) !== null) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return html.slice(open.index, match.index + match[0].length);
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return html.slice(open.index);
}

/** The visually-hidden semantic mirror layer (.kelik-mirror). */
function mirrorHtml(html: string): string {
  return extractElementByClass(html, "kelik-mirror");
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Trimmed, non-empty text nodes of an HTML fragment. */
function textNodes(fragment: string): string[] {
  return fragment
    .replace(/<script[^>]*>[\s\S]*?<\/script>/g, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, " ")
    .split(/<[^>]+>/)
    .map((t) => decodeEntities(t).replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 0);
}

/** Every human-visible string in the source program, from the AST. */
function astTextSet(source: string): Set<string> {
  const { ast } = parse(source);
  const texts = new Set<string>();
  const page = ast?.page;
  if (page?.name) texts.add(page.name);
  for (const prop of page?.head?.props ?? []) {
    if (typeof prop.value === "string") texts.add(prop.value);
  }
  const walk = (nodes: readonly unknown[]): void => {
    for (const node of nodes as Record<string, unknown>[]) {
      if (node.kind === "Leaf" && typeof node.text === "string") {
        texts.add(node.text);
      }
      if (typeof node.text === "string" && node.text) texts.add(node.text);
      if (typeof node.title === "string" && node.title) texts.add(node.title);
      const props = node.props as
        | { name: string; value: string | boolean }[]
        | undefined;
      for (const prop of props ?? []) {
        if (typeof prop.value === "string") texts.add(prop.value);
      }
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(page?.body?.children ?? []);
  return texts;
}

/** All <style> contents outside <noscript>. */
function visibleCss(html: string): string {
  const withoutNoscript = html.replace(
    /<noscript[^>]*>[\s\S]*?<\/noscript>/g,
    "",
  );
  return [...withoutNoscript.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1])
    .join("\n");
}

describe("canvas target: shell shape", () => {
  const { html } = compileCanvas(readExample("zee-developers.kelik"));

  it("is no longer the default target of compile() (html is, since spec 2.0)", () => {
    const result = compile(readExample("zee-developers.kelik"));
    expect(result.target).toBe("html");
    expect(result.html).not.toContain("<canvas");
  });

  it("contains a <canvas> element", () => {
    expect(html).toContain("<canvas");
  });

  it("keeps the document <title> in the shell head", () => {
    expect(html).toContain("<title>Zee Developers | Web Design</title>");
  });

  it("has no VISIBLE content elements — canvas shell plus hidden mirror", () => {
    const shell = bodyShell(html);
    expect(shell).toContain("<canvas");
    expect(shell).not.toMatch(CONTENT_TAG);
    // Content strings live inside the mirror, not as visible body
    // children. (The canvas aria-label legitimately names the page
    // heading for assistive technology; strip it before checking.)
    expect(shell.replace(/aria-label="[^"]*"/g, "")).not.toContain("We Build Modern Websites");
    expect(mirrorHtml(html)).toContain("We Build Modern Websites");
  });

  it("contains the .kelik-mirror element", () => {
    expect(mirrorHtml(html)).not.toBe("");
    expect(html).toMatch(/class="[^"]*\bkelik-mirror\b/);
  });

  it("has no content-styling CSS outside Reader view (shell reset + mirror utility + reader chrome)", () => {
    const css = visibleCss(html);
    // Reader-view rules are scoped to body.kelik-reader; strip them and
    // the toggle button's own rule, then no content selectors may remain.
    const canvasCss = css
      .replace(/body\.kelik-reader[^{]*\{[^}]*\}/g, "")
      .replace(/#kelik-reader[^{]*\{[^}]*\}/g, "");
    expect(canvasCss).not.toContain("nav a");
    expect(canvasCss).not.toContain("form input");
    expect(canvasCss).not.toMatch(/(^|})\s*(h1|h2|h3|p|button|ul|ol|form|input|a)\s*[{,]/);
    // Reader view does style the mirror, but only under .kelik-reader.
    expect(css).toContain("body.kelik-reader .kelik-mirror");
  });

  it("is a single self-contained file (no external CSS/JS references)", () => {
    // Tag form only: the runtime JS legitimately contains "li<links.length".
    expect(html).not.toMatch(/<link[\s>]/);
    expect(html).not.toContain("<script src");
  });
});

describe("canvas target: generated drawing code", () => {
  const { html } = compileCanvas(readExample("zee-developers.kelik"));
  const js = scriptContent(html);

  it("draws text with fillText", () => {
    expect(js).toContain("fillText");
  });

  it("carries the heading text as a JS string literal", () => {
    expect(js).toContain("We Build Modern Websites");
    expect(js).toContain("Our Services");
    expect(js).toContain("Website Development");
  });

  it("includes click/pointer hit-testing for interactive elements", () => {
    expect(js).toMatch(/addEventListener\(\s*['"](click|pointerdown|pointermove|mousedown)['"]/);
  });

  it("handles the pointer cursor over clickable regions", () => {
    expect(js).toMatch(/cursor/);
  });

  it("generates syntactically valid JavaScript", () => {
    // Parse-only check: `new Function` compiles the body without running it.
    // This is a test-only technique; shipped compiler code never evals.
    expect(() => new Function(js)).not.toThrow();
  });
});

describe("canvas target: escaping / script breakout safety", () => {
  const source = [
    'PAGE "X"',
    "HEAD",
    '    TITLE "X"',
    "END HEAD",
    "BODY",
    // Kelik escapes: \" is a quote, \\ is a backslash; the literal
    // </script> must never reach the output unescaped.
    '    P "Quote: \\" Backslash: \\\\ Close: </script> after"',
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");

  const { html } = compileCanvas(source);
  const js = scriptContent(html);

  it("never lets a literal </script> appear inside the JS", () => {
    expect(js).not.toContain("</script");
    // Every </script> in the document is a real script element's closing
    // tag (runtime + JSON-LD) — none leaks from string data.
    const closers = html.split("</script>").length - 1;
    const openers = (html.match(/<script[\s>]/g) ?? []).length;
    expect(closers).toBe(openers);
  });

  it("escapes the closing tag inside string literals", () => {
    expect(js).toMatch(/<\\\/script>|\\u003c/i);
  });

  it("still generates syntactically valid JavaScript", () => {
    expect(() => new Function(js)).not.toThrow();
  });

  it("preserves the quote and backslash content (escaped)", () => {
    // The text round-trips through JS string escaping: \" and \\ appear.
    expect(js).toContain('\\"');
    expect(js).toContain("\\\\");
  });
});

describe("canvas target: contact example forms", () => {
  const { html } = compileCanvas(readExample("contact.kelik"));
  const js = scriptContent(html);

  it("draws input boxes (rectangles)", () => {
    expect(js).toMatch(/fillRect|strokeRect/);
  });

  it("carries the field labels/placeholders as string literals", () => {
    expect(js).toContain("Full Name");
    expect(js).toContain("Enter your name");
  });

  it("includes required-field validation", () => {
    // Both inputs are REQUIRED TRUE in the source: the data model carries
    // the required flag, and submit validation marks empty required
    // fields invalid instead of accepting the form.
    expect(js).toContain('"req":1');
    expect(js).toMatch(/\.req\b/);
    expect(js).toMatch(/inv/);
  });

  it("generates syntactically valid JavaScript", () => {
    expect(() => new Function(js)).not.toThrow();
  });
});

describe("canvas target: plain example and byte size", () => {
  it("plain page shell has no content elements either", () => {
    const { html } = compileCanvas(readExample("plain.kelik"));
    expect(bodyShell(html)).not.toMatch(CONTENT_TAG);
    expect(scriptContent(html)).toContain("Hello");
  });

  it("records byte size accurately (canvas runtime is inherently larger)", () => {
    const plain = compileCanvas(readExample("plain.kelik"));
    const zee = compileCanvas(readExample("zee-developers.kelik"));
    expect(plain.bytes).toBe(Buffer.byteLength(plain.html, "utf8"));
    expect(zee.bytes).toBe(Buffer.byteLength(zee.html, "utf8"));
    expect(plain.bytes).toBeGreaterThan(0);
    // No tight budget for canvas: the drawing/hit-testing runtime dominates.
    // The HTML target keeps the strict lightweight budgets (codegen tests).
  });
});

describe("canvas target: generateCanvas / generate dispatch", () => {
  it("generateCanvas returns the canvas shell document", () => {
    const { ast } = parse(readExample("plain.kelik"));
    const html = generateCanvas(ast!);
    expect(html).toContain("<canvas");
    expect(scriptContent(html)).toContain("fillText");
  });

  it("generate(ast) defaults to html; generate(ast, 'canvas') gives canvas", () => {
    const { ast } = parse(readExample("plain.kelik"));
    expect(generate(ast!).html).not.toContain("<canvas");
    expect(generate(ast!).html).toContain("<h1>Hello</h1>");
    expect(generate(ast!, "canvas").html).toContain("<canvas");
    const htmlTarget = generate(ast!, "html");
    expect(htmlTarget.html).toContain("<h1>Hello</h1>");
    expect(htmlTarget.html).not.toContain("<canvas");
  });
});

describe("canvas target: hybrid SEO / accessibility layer", () => {
  const source = readExample("zee-developers.kelik");
  const { html, bytes } = compileCanvas(source);
  const mirror = mirrorHtml(html);
  const js = scriptContent(html);

  it("carries title and meta description from HEAD", () => {
    expect(html).toContain("<title>Zee Developers | Web Design</title>");
    expect(html).toMatch(
      /<meta[^>]*name="description"[^>]*content="Professional website development services"/,
    );
  });

  it("includes valid JSON-LD WebPage structured data", () => {
    const match = html.match(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
    );
    expect(match).not.toBeNull();
    const data = JSON.parse(match![1]) as Record<string, unknown>;
    expect(data["@type"]).toBe("WebPage");
    expect(data.name).toBe("Zee Developers | Web Design");
    expect(data.description).toBe(
      "Professional website development services",
    );
  });

  it("mirror contains the same content the canvas draws", () => {
    expect(mirror).toContain("We Build Modern Websites");
    expect(mirror).toContain("Professional websites for businesses.");
    expect(mirror).toContain("Website Development");
    expect(mirror).toContain("Website Design");
    expect(mirror).toContain("SEO Services");
    expect(mirror).toContain('href="/"');
    expect(mirror).toContain('href="/about"');
    expect(mirror).toContain('href="/contact"');
    expect(mirror).toContain("Home");
    expect(mirror).toContain("About");
    expect(mirror).toContain("Contact");
    expect(mirror).toContain('alt="Website Development"');
  });

  it("every AST visible string appears in the mirror", () => {
    const mirrorText = textNodes(mirror).join("\n");
    const { ast } = parse(source);
    const visible: string[] = [];
    const walk = (nodes: readonly unknown[]): void => {
      for (const node of nodes as Record<string, unknown>[]) {
        if (node.kind === "Leaf" && typeof node.text === "string") {
          visible.push(node.text);
        }
        const props = node.props as
          | { name: string; value: string | boolean }[]
          | undefined;
        for (const prop of props ?? []) {
          if (
            (prop.name === "TEXT" || prop.name === "ALT") &&
            typeof prop.value === "string"
          ) {
            visible.push(prop.value);
          }
        }
        if (Array.isArray(node.children)) walk(node.children);
      }
    };
    walk(ast?.page?.body?.children ?? []);
    expect(visible.length).toBeGreaterThan(0);
    for (const text of visible) {
      expect(mirrorText, `mirror should contain "${text}"`).toContain(text);
    }
  });

  it("anti-cloaking: mirror has no strings absent from the source program", () => {
    const allowed = astTextSet(source);
    // "Skip to content" is accessibility chrome emitted by the
    // compiler on both targets, not page content.
    allowed.add("Skip to content");
    for (const text of textNodes(mirror)) {
      expect(
        allowed.has(text),
        `mirror text "${text}" must come from the source program`,
      ).toBe(true);
    }
  });

  it("mirror is clip-hidden, never display:none", () => {
    expect(html).not.toMatch(/kelik-mirror[^}]*display\s*:\s*none/);
    expect(html).toMatch(/clip\s*:\s*rect|clip-path\s*:\s*inset/);
  });

  it("canvas exposes accessibility attributes", () => {
    const canvasTag = html.match(/<canvas[^>]*>/)?.[0] ?? "";
    expect(canvasTag).toContain('role="application"');
    expect(canvasTag).toMatch(/aria-label="[^"]+"/);
    expect(canvasTag).toContain('aria-describedby="kelik-text"');
    expect(canvasTag).toContain('tabindex="0"');
    // The described-by target is the mirror itself.
    expect(html).toMatch(/id="kelik-text"/);
  });

  it("generated JS supports keyboard focus (keydown, Tab, focus ring)", () => {
    expect(js).toMatch(/addEventListener\(\s*['"]keydown['"]/);
    expect(js).toMatch(/Tab/);
    expect(js).toContain("strokeRect"); // focus ring drawing
  });

  it("noscript fallback un-hides the mirror", () => {
    const noscript = html.match(/<noscript[^>]*>([\s\S]*?)<\/noscript>/)?.[1] ?? "";
    expect(noscript).not.toBe("");
    expect(noscript).toContain(".kelik-mirror");
    expect(noscript).toMatch(
      /position\s*:\s*static|clip\s*:\s*auto|clip-path\s*:\s*none|width\s*:\s*auto|height\s*:\s*auto/,
    );
  });

  it("generated JS still parses", () => {
    expect(() => new Function(js)).not.toThrow();
  });

  it("records mirror byte cost honestly (part of total, no tight budget)", () => {
    const mirrorBytes = Buffer.byteLength(mirror, "utf8");
    expect(
      mirrorBytes,
      `mirror layer: ${mirrorBytes} of ${bytes} total bytes`,
    ).toBeLessThan(bytes);
    expect(mirrorBytes).toBeGreaterThan(0);
  });
});

describe("canvas target: --target html still produces HTML output", () => {
  it("compile(source, { target: 'html' }) renders real HTML elements", () => {
    const result = compile(readExample("zee-developers.kelik"), {
      target: "html",
    });
    expect(result.target).toBe("html");
    expect(result.html).toContain("<h1>We Build Modern Websites</h1>");
    expect(result.html).toContain('data-kelik-action="OPEN_CONTACT"');
    expect(result.html).not.toContain("<canvas");
  });
});
