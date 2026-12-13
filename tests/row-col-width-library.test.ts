/**
 * Zain MAK parity follow-ups: default row/col utility classes,
 * container/section width (full + custom), and the header/footer
 * library with per-page assignment.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "../src/compiler.js";
import { CSS_PANEL_GROUPS, listSiteClasses, setElementClasses } from "../src/builder/studio-core.js";
import {
  assignLayoutToPage,
  defaultHeaderFooterDesign,
  layoutFromDesign,
  pageLayoutAssignment,
} from "../src/studio/header-footer-builder.js";

function page(body: string): string {
  return [
    'PAGE "T"', "HEAD", '    TITLE "T"', "END HEAD", "BODY", "MAIN",
    body, "END", "END BODY", "END PAGE", "",
  ].join("\n");
}

const ROW = page([
  "    DIV",
  '        CLASS "row"',
  "        DIV",
  '            CLASS "col-8 col-md-6 col-sm-12"',
  '            BACKGROUND "#111111"',
  '            P "Wide"',
  "        END",
  "        DIV",
  '            CLASS "col-4 col-md-6 col-sm-12"',
  '            BACKGROUND "#222222"',
  '            P "Narrow"',
  "        END",
  "    END",
].join("\n"));

describe("default row/col utility classes", () => {
  it("compile with no STYLES definition, CSS emitted only for used utilities", () => {
    const r = compile(ROW);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toMatch(/\.row\{[^}]*display:flex[^}]*flex-wrap:wrap/);
    expect(r.html).toMatch(/\.col-8\{[^}]*flex-basis:66\.6667%[^}]*max-width:66\.6667%/);
    expect(r.html).toMatch(/\.col-4\{[^}]*flex-basis:33\.3333%/);
    expect(r.html).toMatch(/@media\(min-width:761px\) and \(max-width:1024px\)\{[^}]*\.col-md-6\{[^}]*50%/);
    expect(r.html).toMatch(/@media\(max-width:760px\)\{[^}]*\.col-sm-12\{[^}]*100%/);
    expect(r.html).not.toContain(".col-7{");
  });

  it("canvas scene carries percentage widths + mobile variant", () => {
    const r = compile(ROW, { target: "canvas" });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toContain('"wpc":66.6667');
    expect(r.html).toContain('"wpc":33.3333');
    expect(r.html).toContain('"mob":{"wpc":100}');
    expect(r.html).toContain('"wrap":1');
  });

  it("Builder class suggestions include utilities; setting one creates no STYLES def", () => {
    const src = page(['    SECTION', '        H2 "Hi"', "    END"].join("\n"));
    const suggestions = listSiteClasses(src);
    for (const name of ["row", "col-1", "col-12", "col-md-6", "col-sm-12"]) {
      expect(suggestions).toContain(name);
    }
    const out = setElementClasses(src, 0, "self", "col-6");
    expect(out).toContain('CLASS "col-6"');
    expect(out).not.toContain("STYLES");
    expect(compile(out).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("header/footer columns can use col utilities (flex row, not grid cell)", () => {
    const design = defaultHeaderFooterDesign("Acme");
    design.header.columns[0] = { ...design.header.columns[0]!, className: "col-3" };
    design.header.columns[1] = { ...design.header.columns[1]!, className: "col-6" };
    design.header.columns[2] = { ...design.header.columns[2]!, className: "col-3" };
    const layout = layoutFromDesign(design, "Acme");
    expect(layout).toContain('CLASS "row"');
    expect(layout).toContain('CLASS "col-3"');
    // Header columns are the flex row; footer keeps its grid.
    expect(layout.split("FOOTER")[0]).not.toContain("COLUMNS");
    const r = compile(
      ['PAGE "Home"', "HEAD", '    TITLE "Home"', "END HEAD", 'LAYOUT "main"', "BODY",
       '    H1 "Home"', "END BODY", "END PAGE", ""].join("\n"),
      { expand: { defaultLayout: "main", resolveLayout: () => ({ source: layout, file: "layouts/main.kelik" }) } },
    );
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toMatch(/\.col-3\{[^}]*25%/);
    expect(r.html).toMatch(/\.col-6\{[^}]*50%/);
  });
});

describe("container/section width", () => {
  it("WIDTH full is valid and spans the container on both targets", () => {
    const src = page(['    SECTION', '        WIDTH "full"', '        BACKGROUND "#123456"', '        H2 "Hi"', "    END"].join("\n"));
    const html = compile(src);
    expect(html.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html.html).toContain("width:100%");
    const canvas = compile(src, { target: "canvas" });
    expect(canvas.html).toContain('"wpc":100');
  });

  it("custom px/% width centres the section (html margins, canvas wpx/wpc)", () => {
    for (const width of ["600px", "50%"]) {
      const src = page(['    SECTION', `        WIDTH "${width}"`, '        BACKGROUND "#123456"', '        H2 "Hi"', "    END"].join("\n"));
      const html = compile(src);
      expect(html.html).toContain(`width:${width}`);
      expect(html.html).toContain("margin-left:auto");
      expect(html.html).toContain("margin-right:auto");
      const canvas = compile(src, { target: "canvas" });
      expect(canvas.html).toContain(width === "600px" ? '"wpx":600' : '"wpc":50');
    }
  });

  it("width control is prominent: first Style panel group, first field", () => {
    expect(CSS_PANEL_GROUPS[0]?.id).toBe("size");
    expect(CSS_PANEL_GROUPS[0]?.fields[0]?.prop).toBe("WIDTH");
    expect(CSS_PANEL_GROUPS[0]?.fields[0]?.label).toContain("Container width");
    expect(CSS_PANEL_GROUPS[0]?.fields[0]?.placeholder).toContain("full");
  });
});

describe("header/footer library + per-page assignment", () => {
  it("assignLayoutToPage writes/removes LAYOUT, default stays clean", () => {
    const src = ['PAGE "Home"', "HEAD", '    TITLE "Home"', "END HEAD", "BODY",
      '    H1 "Home"', "END BODY", "END PAGE", ""].join("\n");
    const assigned = assignLayoutToPage(src, "Landing Page");
    expect(assigned).toContain('LAYOUT "landing-page"');
    expect(pageLayoutAssignment(assigned)).toBe("landing-page");
    const back = assignLayoutToPage(assigned, null);
    expect(back).not.toContain("LAYOUT");
    expect(pageLayoutAssignment(back)).toBeNull();
  });

  it("two designs compile: assigned page gets its own header, default page the default", () => {
    const main = defaultHeaderFooterDesign("Acme");
    main.header.background = "#111111";
    const landing = defaultHeaderFooterDesign("Acme Landing");
    landing.header.background = "#EE0000";
    const layouts: Record<string, string> = {
      main: layoutFromDesign(main, "Acme", "main"),
      landing: layoutFromDesign(landing, "Acme", "landing"),
    };
    const mk = (title: string, layout?: string) => [
      `PAGE "${title}"`, "HEAD", `    TITLE "${title}"`, "END HEAD",
      ...(layout ? [`LAYOUT "${layout}"`] : []),
      "BODY", `    H1 "${title}"`, "END BODY", "END PAGE", "",
    ].join("\n");
    const opts = {
      expand: {
        defaultLayout: "main",
        resolveLayout: (name: string) =>
          layouts[name] ? { source: layouts[name] as string, file: `layouts/${name}.kelik` } : null,
      },
    };
    const home = compile(mk("Home"), opts);
    const land = compile(mk("Landing", "landing"), opts);
    expect(home.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(land.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(home.html).toContain("#111111");
    expect(home.html).not.toContain("#EE0000");
    expect(land.html).toContain("#EE0000");
    expect(land.html).toContain("Acme Landing");
  });

  it("both Studios ship the library UI (identical shared file)", () => {
    const hosted = readFileSync("studio/header-footer-builder-ui.js", "utf8");
    const editor = readFileSync("editor/ui/header-footer-builder-ui.js", "utf8");
    expect(editor).toBe(hosted);
    for (const hook of ["hfb-library", "data-hfb-design", "data-hfb-newdesign", "data-hfb-assign"]) {
      expect(hosted, hook).toContain(hook);
    }
    expect(readFileSync("studio/app.js", "utf8")).toContain("assignLayoutToPage");
    expect(readFileSync("editor/ui/admin.js", "utf8")).toContain("/header-footer-library/assign");
  });
});

describe("home link validation (header save bug)", () => {
  it("index.kelik / index.html / home links are valid in project builds", () => {
    for (const url of ["index.kelik", "index.html", "home", "home.html", "./index.html", "/index.html"]) {
      const src = page([
        "    LINK",
        '        TEXT "Home"',
        `        URL "${url}"`,
        "    END",
      ].join("\n"));
      const r = compile(src, {
        knownPages: { paths: ["home.html", "about.html"], authoritative: true, currentPage: "about.html" },
      });
      expect(
        r.diagnostics.filter((d) => d.code === "KL3094"),
        url,
      ).toEqual([]);
    }
  });

  it("a genuinely missing page still errors KL3094", () => {
    const src = page([
      "    LINK",
      '        TEXT "Nope"',
      '        URL "nope.html"',
      "    END",
    ].join("\n"));
    const r = compile(src, {
      knownPages: { paths: ["index.html"], authoritative: true, currentPage: "index.html" },
    });
    expect(r.diagnostics.some((d) => d.code === "KL3094")).toBe(true);
  });
});
