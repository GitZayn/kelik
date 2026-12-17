import { SPEC_VERSION } from "../src/grammar.js";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { generate } from "../src/codegen/index.js";
import { escapeHtml, escapeAttr } from "../src/codegen/html.js";
import { generateJs } from "../src/codegen/js.js";

/**
 * HTML-target code generation tests. Canvas is the default target
 * (see tests/canvas.test.ts); everything here explicitly selects
 * `--target html` semantics via { target: "html" }.
 */

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

function compileHtmlOk(source: string): { html: string; bytes: number } {
  const result = compile(source, { target: "html" });
  expect(result.target).toBe("html");
  expect(
    result.diagnostics.filter((d) => d.severity === "error"),
  ).toEqual([]);
  expect(result.html).not.toBeNull();
  return { html: result.html!, bytes: result.bytes };
}

function styleContent(html: string): string {
  const match = html.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  return match?.[1] ?? "";
}

describe("html target: zee-developers example", () => {
  const { html, bytes } = compileHtmlOk(readExample("zee-developers.kelik"));

  it("renders the document title", () => {
    expect(html).toContain("<title>Zee Developers | Web Design</title>");
  });

  it("renders the main heading", () => {
    expect(html).toContain("<h1>We Build Modern Websites</h1>");
  });

  it("renders the call-to-action button with its action attribute", () => {
    expect(html).toContain('data-kelik-action="OPEN_CONTACT"');
    expect(html).toContain("Get Started");
  });

  it("renders the services as list items", () => {
    expect(html).toContain("<li>Website Development</li>");
    expect(html).toContain("<li>Website Design</li>");
    expect(html).toContain("<li>SEO Services</li>");
  });

  it("renders nav links", () => {
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/about"');
    expect(html).toContain('href="/contact"');
  });

  it("lazy-loads images (hero image is eager for LCP)", () => {
    // Spec 3.7 asset pipeline: the first (hero) image loads eagerly
    // with sync decoding; later images lazy-load.
    expect(html).toContain('loading="eager"');
    expect(html).toContain('src="/images/website.jpg"');
    expect(html).toContain('alt="Website Development"');
  });

  it("stays under the 6700-byte lightweight budget incl. proof record (HTML target)", () => {
    // Spec 3.1: the mobile hamburger nav (CSS + markup) is part of
    // this page; a plain page without nav/code stays ~2.3 KB.
    // Budget raised from 5100 in the 3.8 polish pass: the page now
    // carries the a11y baseline (skip link + focus-visible +
    // focus-modality rules), page-enter/pressed smoothness CSS and
    // a11y proof fields — deliberate weight, gzip stays ~1.6 KB.
    // Raised 5900 → 6200 in the 3.8 builder pass: block links
    // carry a 44px tap-target minimum height (engine QA budget).
    // Raised 6200 → 6400 in 3.10 (Track A): the proof record now
    // carries measured a11y.tapTargets / a11y.formLabels claims
    // for this page's links, buttons and form fields.
    // Raised 6400 → 6450 in 3.20.14: measured 6403 after the
    // shared-layout chrome pass; deliberate, gzip unchanged.
    // Raised 6450 → 6600 in the MAK parity pass: measured 6571
    // after the header-nav nowrap fix (one-line shrinking nav,
    // social-div rules gated on actual social links).
    // Raised 6600 → 6650 in 3.20.45: measured 6612 after the
    // design-thinking pass; deliberate, gzip stays ~1.6 KB.
    // Raised 6650 → 6700 in 3.20.69: measured 6658 at the 2026-12-17 audit; deliberate.
    expect(bytes).toBeLessThan(6700);
    expect(bytes).toBe(Buffer.byteLength(html, "utf8"));
  });
});

describe("html target: plain example (lightweight guarantees)", () => {
  const { html, bytes } = compileHtmlOk(readExample("plain.kelik"));

  it("contains no <script> tag when the page has no actions", () => {
    expect(html).not.toContain("<script");
  });

  it("stays under the 2400-byte budget incl. proof record (HTML target)", () => {
    // 1504 bytes at 3.3. Since then the plain page gained the
    // spec 3.4 smoothness baseline (page-enter), the 3.6/3.7 a11y
    // baseline (skip link, focus-visible ring, a11y proof fields)
    // and the 3.8 focus-modality rules; pressed-state and
    // carousel rules are gated on use. 2277 bytes at 3.8, gzip
    // ~1.1 KB. The proof's gzip fixed-point pad ("pad":"0") is
    // version-dependent.
    expect(bytes).toBeLessThan(2400);
    expect(bytes).toBe(Buffer.byteLength(html, "utf8"));
  });

  it("emits only the CSS the page needs (no nav or form rules)", () => {
    const css = styleContent(html);
    expect(css).not.toContain("nav a");
    expect(css).not.toContain("form input");
  });

  it("generateJs returns an empty string for a plain page AST", () => {
    const { ast } = parse(readExample("plain.kelik"));
    expect(ast).not.toBeNull();
    expect(generateJs(ast!)).toBe("");
  });
});

describe("html target: contact example", () => {
  const { html } = compileHtmlOk(readExample("contact.kelik"));

  it("renders a form with required inputs", () => {
    expect(html).toContain("<form");
    // Both inputs are REQUIRED TRUE in the source.
    const requiredCount = (html.match(/<input[^>]*\brequired\b/g) ?? [])
      .length;
    expect(requiredCount).toBe(2);
    expect(html).toContain('type="email"');
    expect(html).toContain('placeholder="Enter your name"');
  });

  it("renders the submit button as type=submit", () => {
    expect(html).toContain('type="submit"');
    expect(html).toContain("Submit");
  });

  it("includes form CSS because the page uses a form", () => {
    expect(styleContent(html)).toContain("form input");
  });
});

describe("html target: escaping / XSS safety", () => {
  it("escapes markup in paragraph text", () => {
    const source = [
      'PAGE "X"',
      "HEAD",
      '    TITLE "X"',
      "END HEAD",
      "BODY",
      '    P "<script>alert(1)</script>"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const { html } = compileHtmlOk(source);
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert");
  });

  it("escapes ampersands in text", () => {
    const source = [
      'PAGE "X"',
      "HEAD",
      '    TITLE "Fish & Chips"',
      "END HEAD",
      "BODY",
      '    H1 "Fish & Chips"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const { html } = compileHtmlOk(source);
    expect(html).toContain("Fish &amp; Chips");
    expect(html).not.toContain("Fish & Chips");
  });

  it("escapeHtml escapes <, > and &", () => {
    expect(escapeHtml("<b>&</b>")).toBe("&lt;b&gt;&amp;&lt;/b&gt;");
  });

  it("escapeAttr escapes quotes for attribute contexts", () => {
    expect(escapeAttr('a"b')).toContain("&quot;");
    expect(escapeAttr("<x>")).not.toContain("<");
  });
});

describe("codegen dispatch: generate() and compile() targets", () => {
  it("generate(ast, 'html') returns html plus its byte size", () => {
    const { ast } = parse(readExample("plain.kelik"));
    const { html, bytes } = generate(ast!, "html");
    expect(html).toContain("<h1>Hello</h1>");
    expect(bytes).toBe(Buffer.byteLength(html, "utf8"));
  });

  it("generate(ast) defaults to the html target (spec 2.0)", () => {
    const { ast } = parse(readExample("plain.kelik"));
    expect(generate(ast!).html).not.toContain("<canvas");
    expect(generate(ast!).html).toContain("<h1>Hello</h1>");
    expect(generate(ast!, "canvas").html).toContain("<canvas");
  });

  it("generateJs emits runtime code when the page has actions", () => {
    const { ast } = parse(readExample("zee-developers.kelik"));
    expect(generateJs(ast!).length).toBeGreaterThan(0);
  });

  it("is deterministic: compiling twice yields byte-identical output", () => {
    const source = readExample("zee-developers.kelik");
    for (const target of ["canvas", "html"] as const) {
      const a = compile(source, { target });
      const b = compile(source, { target });
      expect(a.html).not.toBeNull();
      expect(a.html).toBe(b.html);
      expect(a.bytes).toBe(b.bytes);
    }
  });

  it("compile() exposes the agent-first API surface", () => {
    const result = compile(readExample("zee-developers.kelik"));
    // output mirrors html (the generated document, either target).
    expect(result.output).toBe(result.html);
    expect(result.output).not.toBeNull();
    // The AST is returned for tooling, stamped with the spec version.
    expect(result.ast).not.toBeNull();
    expect(result.ast?.kind).toBe("Program");
    expect(result.ast?.specVersion).toBe(SPEC_VERSION);
    // Stats: byte size, gzip size and request count.
    expect(result.stats.bytes).toBe(result.bytes);
    expect(result.stats.gzipBytes).toBeGreaterThan(0);
    expect(result.stats.gzipBytes).toBeLessThan(result.bytes);
    expect(result.stats.requests).toBeGreaterThanOrEqual(1);
  });

  it("compile returns null html when semantic analysis fails (both targets)", () => {
    const source = [
      'PAGE "X"',
      "HEAD",
      '    TITLE "X"',
      "END HEAD",
      "BODY",
      "    IMAGE",
      '        ALT "No source"',
      "    END",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    for (const target of ["html", "canvas"] as const) {
      const result = compile(source, { target });
      expect(result.html).toBeNull();
      expect(result.diagnostics.map((d) => d.code)).toContain("KL3002");
    }
  });
});
