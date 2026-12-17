/**
 * Mobile parity + renderer quality (spec 3.1): ACCENT heading
 * segments (KL3028), CALLBAR (KL3029), hamburger nav, Chapters
 * sidebar toggle, CODE wrapping + window chrome/highlighting,
 * chip flow, COLUMNS mobile modes, Reader button placement.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic.js";
import { print, canonicalize } from "../src/printer.js";
import { buildGrammarJson } from "../src/grammar.js";
import { buildScene } from "../src/codegen/canvas.js";
import { createRegistry } from "../src/plugins.js";

function page(body: string, style = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    ...(style ? ["STYLE", style, "END STYLE"] : []),
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const NAV_PAGE = page(
  [
    "    HEADER",
    '        H1 "WH Driving School"',
    "        NAV",
    "            LINK",
    '                TEXT "Home"',
    '                URL "/"',
    "            END",
    "            LINK",
    '                TEXT "Prices"',
    '                URL "/prices"',
    "            END",
    "            LINK",
    '                TEXT "07700 900123"',
    '                URL "tel:+44 7700 900123"',
    '                BACKGROUND "#d90416"',
    "            END",
    "        END",
    "    END",
    '    P "Body"',
  ].join("\n"),
  '    HEADER\n        BACKGROUND "#010a1e"\n        COLOR "#ffffff"\n    END',
);

describe("ACCENT heading segments (spec 3.1)", () => {
  const source = page(
    [
      "    H1",
      '        TEXT "LEARN. DRIVE. SUCCEED."',
      '        ACCENT "DRIVE." "#0b4fc0"',
      '        ACCENT "SUCCEED." "#e8262f"',
      "    END",
    ].join("\n"),
  );

  it("parses the block form and round-trips through the printer", () => {
    const first = parse(source);
    expect(first.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const printed = print(first.ast!);
    expect(printed).toContain('ACCENT "DRIVE." "#0b4fc0"');
    const second = parse(printed);
    expect(canonicalize(second.ast!)).toEqual(canonicalize(first.ast!));
    expect(print(second.ast!)).toBe(printed);
  });

  it("renders coloured spans on HTML and rich text on canvas, plain text in the mirror", () => {
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain('<span style="color:#0b4fc0;font-size:inherit');
    expect(html).toContain('<span style="color:#e8262f;font-size:inherit');
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain('"ac":[{"s":"DRIVE.","c":"#0b4fc0"}');
    expect(canvas).toContain("LEARN. DRIVE. SUCCEED.");
    const scene = buildScene(parse(source).ast!, createRegistry());
    const heading = scene.find((n) => n.t === "h");
    expect(heading && heading.t === "h" ? heading.ac : undefined).toEqual([
      { s: "DRIVE.", c: "#0b4fc0" },
      { s: "SUCCEED.", c: "#e8262f" },
    ]);
  });

  it("reports KL3028 with a machine fix when a segment is not in the text", () => {
    const bad = page(
      ["    H1", '        TEXT "Hello world"', '        ACCENT "Mars" "#ff0000"', "    END"].join("\n"),
    );
    const { ast } = parse(bad);
    const diags = analyze(ast!).filter((d) => d.code === "KL3028");
    expect(diags).toHaveLength(1);
    expect(diags[0].fix?.edits.length).toBeGreaterThan(0);
  });

  it("reports KL3028 for an invalid accent colour", () => {
    const bad = page(
      ["    H1", '        TEXT "Hello world"', '        ACCENT "world" "not-a-colour!"', "    END"].join("\n"),
    );
    const { ast } = parse(bad);
    expect(analyze(ast!).some((d) => d.code === "KL3028")).toBe(true);
  });
});

describe("CALLBAR (spec 3.1)", () => {
  const source = page(
    [
      '    P "Body"',
      "    CALLBAR",
      "        LINK",
      '            TEXT "Call"',
      '            URL "tel:+44 7700 900123"',
      '            BACKGROUND "#d90416"',
      "        END",
      "        LINK",
      '            TEXT "WhatsApp"',
      '            URL "https://wa.me/447700900123"',
      '            BACKGROUND "#1faa55"',
      "        END",
      "    END",
    ].join("\n"),
  );

  it("is in the grammar with KL3029 documented", () => {
    const grammar = buildGrammarJson();
    expect(grammar.commands.map((c) => c.name)).toContain("CALLBAR");
    expect(grammar.errorCodes.map((e) => e.code)).toContain("KL3029");
    expect(grammar.errorCodes.map((e) => e.code)).toContain("KL3028");
  });

  it("renders a mobile-only fixed bar on HTML and a callbar scene node on canvas", () => {
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain('<nav class="callbar" aria-label="Quick contact">');
    expect(html).toContain(".callbar{display:flex;position:fixed");
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain('"k":"callbar"');
    expect(canvas).toContain("layCallbar");
    expect(canvas).toContain("Quick contact");
  });

  it("warns KL3029 when nested or holding non-actions", () => {
    const nested = page(
      [
        "    SECTION",
        "        CALLBAR",
        "            LINK",
        '                TEXT "Call"',
        '                URL "tel:+441234567890"',
        "            END",
        "            LINK",
        '                TEXT "Text"',
        '                URL "tel:+441234567891"',
        "            END",
        "        END",
        "    END",
      ].join("\n"),
    );
    const { ast } = parse(nested);
    expect(analyze(ast!).some((d) => d.code === "KL3029")).toBe(true);
  });
});

describe("mobile navigation (spec 3.1)", () => {
  it("HTML: checkbox hamburger wraps the header nav, CTA stays inside", () => {
    const html = compile(NAV_PAGE, { target: "html" }).html!;
    expect(html).toContain('class="k-tgl"');
    expect(html).toContain('aria-label="Menu"');
    expect(html).toContain('<nav class="k-mnav">');
    expect(html).toContain("header:has(.k-tgl:checked) nav.k-mnav{display:flex}");
    expect(html).toContain("tel:+44 7700 900123");
  });

  it("HTML: NAV nested in header COLUMNS (Header Builder) still gets hamburger", () => {
    const nested = page([
      "    HEADER",
      "        COLUMNS",
      "            DIV",
      '                H1 "Brand"',
      "            END",
      "            DIV",
      "                NAV",
      "                    LINK",
      '                        TEXT "Home"',
      '                        URL "index.html"',
      "                    END",
      "                END",
      "            END",
      "        END",
      "    END",
      '    H2 "Hi"',
    ].join("\n"));
    const html = compile(nested, { target: "html" }).html!;
    expect(html).toContain('class="k-mnav-b"');
    expect(html).toContain('<nav class="k-mnav">');
  });

  it("canvas: burger item, menu hit and panel layout are generated", () => {
    const canvas = compile(NAV_PAGE, { target: "canvas" }).html!;
    expect(canvas).toContain("layHeaderMobile");
    expect(canvas).toContain("kind:'menu'");
    expect(canvas).toContain("k:'burger'");
    expect(canvas).toContain("closeMenus");
  });

  it("Reader button lives bottom-right, above the call bar on mobile", () => {
    const canvas = compile(NAV_PAGE, { target: "canvas" }).html!;
    expect(canvas).toContain("#kelik-reader{position:fixed;bottom:14px;right:14px");
    const withBar = compile(
      page(
        [
          '    P "x"',
          "    CALLBAR",
          "        LINK",
          '            TEXT "Call"',
          '            URL "tel:+441234567890"',
          "        END",
          "        LINK",
          '            TEXT "Text"',
          '            URL "tel:+441234567891"',
          "        END",
          "    END",
        ].join("\n"),
      ),
      { target: "canvas" },
    ).html!;
    expect(withBar).toContain("#kelik-reader{bottom:88px}");
  });
});

describe("SIDEBAR Chapters toggle (spec 3.1)", () => {
  const source = page(
    [
      "    SIDEBAR",
      '        H3 "Kelik Tutorial"',
      "        LINK",
      '            TEXT "Intro"',
      '            URL "/intro"',
      "        END",
      "    END",
      "    MAIN",
      '        H1 "Article"',
      "    END",
    ].join("\n"),
  );

  it("HTML: collapsed Chapters toggle on mobile, links always in the DOM", () => {
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain('class="k-sb-b"');
    expect(html).toContain("Chapters");
    expect(html).toContain('<div class="sb-links">');
    expect(html).toContain("aside .k-tgl:checked~.sb-links{display:block}");
  });

  it("canvas: sbbar toggle replaces the link dump under 760px", () => {
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain("k:'sbbar'");
    expect(canvas).toContain("kind:'sbmenu'");
  });
});

describe("CODE wrapping and chrome (spec 3.1)", () => {
  it("canvas wraps long code lines; HTML scrolls", () => {
    const source = page(
      '    CODE "PAGE \\"This is a very long line of Kelik code that must wrap on a phone\\""',
    );
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain("measureText(rest.slice(0,take))");
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain("overflow-x:auto");
  });

  it("block form adds a title bar and syntax colouring on both targets", () => {
    const source = page(
      [
        "    CODE",
        '        TITLE "page.kelik"',
        "        HIGHLIGHT TRUE",
        '        TEXT "PAGE \\"Hi\\"\\n// a comment"',
        "    END",
      ].join("\n"),
    );
    const first = parse(source);
    expect(first.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const printed = print(first.ast!);
    expect(printed).toContain('TITLE "page.kelik"');
    expect(canonicalize(parse(printed).ast!)).toEqual(canonicalize(first.ast!));
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain('class="codewin"');
    expect(html).toContain('<span class="tk-k">PAGE</span>');
    expect(html).toContain('<span class="tk-c">// a comment</span>');
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain('"title":"page.kelik"');
    expect(canvas).toContain("drawCodeLine");
    // The title text is part of the mirror (no cloaking).
    expect(canvas).toContain("<p>page.kelik</p>");
  });
});

describe("chip flow and COLUMNS mobile modes (spec 3.1)", () => {
  it("pill runs flow on canvas; HTML gets cols-flow / cols-2m classes", () => {
    const source = page(
      [
        "    COLUMNS",
        "        DIV",
        '            WIDTH "170px"',
        '            P "A"',
        "        END",
        "        DIV",
        '            WIDTH "210px"',
        '            P "B"',
        "        END",
        "    END",
        "    COLUMNS",
        '        P "1"',
        '        P "2"',
        '        P "3"',
        '        P "4"',
        "    END",
      ].join("\n"),
    );
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain("cols cols-flow");
    expect(html).toContain("cols cols-2m");
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain("layColumns");
    expect(canvas).toContain("allFixed");
    expect(canvas).toContain("plain4");
  });

  it("INLINE links flow instead of stacking", () => {
    const source = page(
      [
        "    LINK",
        '        TEXT "Docs"',
        '        URL "/docs"',
        "        INLINE TRUE",
        "    END",
        "    LINK",
        '        TEXT "GitHub"',
        '        URL "https://example.com"',
        "        INLINE TRUE",
        "    END",
      ].join("\n"),
    );
    const canvas = compile(source, { target: "canvas" }).html!;
    expect(canvas).toContain("layFlow");
    expect(canvas).toContain('"inl":1');
  });
});
