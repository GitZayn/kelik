/**
 * Multi-page architecture (spec 3.5): INCLUDE partials with cycle
 * detection and span-mapped diagnostics, LAYOUT files with a SLOT,
 * PAGES navigation with active state, design tokens, and the CLI
 * multi-page build.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { main } from "../src/cli.js";
import { compile } from "../src/compiler.js";
import { formatDiagnostics } from "../src/diagnostics.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import type { ExpandOptions } from "../src/expand.js";

function page(body: string, extra = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    extra,
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const LAYOUT = [
  'LAYOUT "main"',
  "HEAD",
  '    TITLE "Layout Title"',
  '    LANGUAGE "English"',
  "END HEAD",
  "STYLE",
  '    BACKGROUND "#FFFFFF"',
  '    COLOR "#111111"',
  "    BUTTON",
  '        BACKGROUND "#111111"',
  "    END",
  "END STYLE",
  "BODY",
  "    HEADER",
  '        H1 "Shared Header"',
  "        NAV",
  "            PAGES",
  "        END",
  "    END",
  "    MAIN",
  '        SLOT "content"',
  "    END",
  "    FOOTER",
  '        P "Shared Footer"',
  "    END",
  "END BODY",
  "END LAYOUT",
  "",
].join("\n");

function layoutExpand(pagePath: string): ExpandOptions {
  return {
    resolveLayout: (name) =>
      name === "main" ? { source: LAYOUT, file: "layouts/main.kelik" } : null,
    pages: [
      { path: "index.html", label: "Home" },
      { path: "about.html", label: "About" },
    ],
    pagePath,
  };
}

describe("INCLUDE partials", () => {
  const partials: Record<string, string> = {
    "partials/promo.kelik": 'SECTION\n    H2 "Spring Offer"\n    P "Two free lessons."\nEND\n',
    "partials/nested.kelik": 'INCLUDE "partials/promo.kelik"\nP "Nested tail."\n',
    "partials/broken.kelik": "IMAGE\nEND\n",
    "partials/cycle-a.kelik": 'INCLUDE "partials/cycle-b.kelik"\n',
    "partials/cycle-b.kelik": 'INCLUDE "partials/cycle-a.kelik"\n',
  };
  const expand: ExpandOptions = {
    resolveInclude: (path) =>
      partials[path] === undefined ? null : { source: partials[path] as string, file: path },
  };

  it("inlines a partial into the page body", () => {
    const result = compile(
      page('    MAIN\n        H1 "Home"\n        INCLUDE "partials/promo.kelik"\n    END'),
      { expand },
    );
    expect(result.diagnostics.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
    expect(result.html).toContain("Spring Offer");
    expect(result.html).toContain("Two free lessons.");
  });

  it("supports nested includes", () => {
    const result = compile(
      page('    MAIN\n        H1 "Home"\n        INCLUDE "partials/nested.kelik"\n    END'),
      { expand },
    );
    expect(result.diagnostics.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
    expect(result.html).toContain("Spring Offer");
    expect(result.html).toContain("Nested tail.");
  });

  it("reports a missing partial as KL3038", () => {
    const result = compile(page('    INCLUDE "partials/nope.kelik"'), { expand });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3038");
    expect(result.html).toBeNull();
  });

  it("detects include cycles as KL3038", () => {
    const result = compile(page('    INCLUDE "partials/cycle-a.kelik"'), { expand });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3038");
    expect(result.html).toBeNull();
  });

  it("maps diagnostics inside a partial to the partial file", () => {
    const source = page('    INCLUDE "partials/broken.kelik"');
    const result = compile(source, { expand });
    const diag = result.diagnostics.find((d) => d.code === "KL3002");
    expect(diag).toBeDefined();
    expect(diag?.span.file).toBe("partials/broken.kelik");
    const formatted = formatDiagnostics(result.diagnostics, source);
    expect(formatted).toContain("partials/broken.kelik:");
  });

  it("reports KL3038 when INCLUDE survives without expansion", () => {
    const result = compile(page('    INCLUDE "partials/promo.kelik"'));
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3038");
  });
});

describe("LAYOUT + SLOT + PAGES", () => {
  const homePage = page('    H2 "Welcome home"', 'LAYOUT "main"');

  it("wraps the page body in the layout slot", () => {
    const result = compile(homePage, { expand: layoutExpand("index.html") });
    expect(result.diagnostics.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
    expect(result.html).toContain("Shared Header");
    expect(result.html).toContain("Welcome home");
    expect(result.html).toContain("Shared Footer");
  });

  it("generates nav from the project page list with active state", () => {
    const home = compile(homePage, { expand: layoutExpand("index.html") });
    const about = compile(page('    H2 "About us"', 'LAYOUT "main"'), {
      expand: layoutExpand("about.html"),
    });
    expect(home.html).toContain('href="index.html" class="k-link active" aria-current="page"');
    expect(home.html).toContain('href="about.html"');
    expect(home.html).not.toContain('href="about.html" class="active"');
    expect(about.html).toContain('href="about.html" class="k-link active" aria-current="page"');
  });

  it("page HEAD wins over layout HEAD; layout fills the gaps", () => {
    const result = compile(homePage, { expand: layoutExpand("index.html") });
    expect(result.html).toContain("<title>T</title>");
    expect(result.html).toContain('lang="en"');
  });

  it("page STYLE rules win over layout rules per property", () => {
    const styled = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      'LAYOUT "main"',
      "STYLE",
      "    BUTTON",
      '        BACKGROUND "#FF0000"',
      "    END",
      "END STYLE",
      "BODY",
      '    BUTTON\n        TEXT "Go"\n    END',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const result = compile(styled, { expand: layoutExpand("index.html") });
    expect(result.diagnostics.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
    expect(result.html).toContain("#FF0000");
    expect(result.html).not.toContain("background:#111111");
  });

  it("reports KL3039 when the layout has no SLOT", () => {
    const noSlot = LAYOUT.replace('        SLOT "content"\n', "");
    const result = compile(homePage, {
      expand: {
        resolveLayout: () => ({ source: noSlot, file: "layouts/main.kelik" }),
        pages: [],
        pagePath: "index.html",
      },
    });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3039");
  });

  it("reports KL3039 when the layout cannot be found", () => {
    const result = compile(homePage, { expand: { resolveLayout: () => null } });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3039");
  });

  it("reports KL3012 when a layout page has no BODY", () => {
    const noBody = ['PAGE "T"', "HEAD", '    TITLE "T"', "END HEAD", 'LAYOUT "main"', "END PAGE", ""].join("\n");
    const result = compile(noBody, { expand: layoutExpand("index.html") });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3012");
  });

  it("warns KL3039 when PAGES has no project page list", () => {
    const result = compile(page("    PAGES"), { expand: {} });
    const diag = result.diagnostics.find((d) => d.code === "KL3039");
    expect(diag?.severity).toBe("warning");
  });
});

describe("design tokens", () => {
  const tokenPage = [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "STYLE",
    '    BACKGROUND TOKEN "paper"',
    '    COLOR TOKEN "ink"',
    "    BUTTON",
    '        BACKGROUND TOKEN "brand"',
    '        COLOR "#FFFFFF"',
    "    END",
    "END STYLE",
    "BODY",
    "    MAIN",
    '        H1 "Hi"',
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");

  it("resolves TOKEN references from project tokens", () => {
    const result = compile(tokenPage, {
      expand: { tokens: { brand: "#0B6E4F", ink: "#14213D", paper: "#FFFFFF" } },
    });
    expect(result.diagnostics.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
    expect(result.html).toContain("#0B6E4F");
    expect(result.html).toContain("#14213D");
  });

  it("reports KL3040 for an unknown token", () => {
    const result = compile(tokenPage, { expand: { tokens: { brand: "#0B6E4F" } } });
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3040");
    expect(result.html).toBeNull();
  });

  it("reports KL3040 when tokens are used without a project", () => {
    const result = compile(tokenPage);
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3040");
  });

  it("printer round-trips TOKEN form, LAYOUT, INCLUDE and PAGES", () => {
    const source = page('    INCLUDE "partials/x.kelik"\n    PAGES', 'LAYOUT "main"');
    const { ast } = parse(source);
    const printed = print(ast);
    expect(printed).toContain('LAYOUT "main"');
    expect(printed).toContain('INCLUDE "partials/x.kelik"');
    expect(printed).toContain("PAGES");
    const tokenPrinted = print(parse(tokenPage).ast);
    expect(tokenPrinted).toContain('BACKGROUND TOKEN "brand"');
  });
});

describe("CLI multi-page build", () => {
  let dir: string;
  const originalCwd = process.cwd();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-multipage-"));
    process.chdir(dir);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it("builds every project page with shared layout and active nav", async () => {
    mkdirSync(join(dir, "layouts"), { recursive: true });
    writeFileSync(join(dir, "layouts", "main.kelik"), LAYOUT);
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({
        name: "multi",
        version: "1.0.0",
        layouts: { main: "layouts/main.kelik" },
        pages: [
          { file: "index.kelik", path: "index.html", label: "Home" },
          { file: "about.kelik", path: "about.html", label: "About" },
        ],
      }),
    );
    writeFileSync(join(dir, "index.kelik"), page('    H2 "Home page"', 'LAYOUT "main"'));
    writeFileSync(join(dir, "about.kelik"), page('    H2 "About page"', 'LAYOUT "main"'));

    expect(await main(["build"])).toBe(0);
    const index = readFileSync(join(dir, "dist", "index.html"), "utf8");
    const about = readFileSync(join(dir, "dist", "about.html"), "utf8");
    expect(index).toContain("Shared Header");
    expect(index).toContain("Home page");
    expect(index).toContain('href="index.html" class="k-link active" aria-current="page"');
    expect(about).toContain('href="about.html" class="k-link active" aria-current="page"');
  });

  it("fails the build when one page fails", async () => {
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({
        name: "multi",
        version: "1.0.0",
        pages: [{ file: "index.kelik", path: "index.html", label: "Home" }],
      }),
    );
    writeFileSync(join(dir, "index.kelik"), page('    INCLUDE "missing.kelik"'));
    expect(await main(["build"])).toBe(1);
  });
});
