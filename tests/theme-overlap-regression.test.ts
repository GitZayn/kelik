/**
 * Theme overlap regression (2026-12-14, Zain: applying a second
 * theme over an active theme overlapped both). Beyond the
 * 2-space-indent root cause covered in theme-apply-gaps, a second
 * apply also stacked damage of its own:
 *  - price/date leaves were re-wrapped line by line, nesting a new
 *    TEXT block on every apply until the page stopped compiling;
 *  - a shop/blog grid wrapper kept the previous theme's grid class
 *    (and column layout) under a generic/review theme;
 *  - STYLES definitions counted as "referenced", so stale theme
 *    classes never left the page;
 *  - duplicate STYLE/STYLES blocks from an earlier overlapped
 *    apply were never healed;
 *  - section classification was order-sensitive (quote-mark and
 *    substring matches), so a reordered homepage stole slots.
 * Applying theme B over theme A must now land where applying B
 * fresh lands, with every word kept exactly once.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { LocalStore } from "../src/editor/store.js";
import { compilePage } from "../src/editor/publish.js";
import {
  THEME_PRESETS,
  planTheme,
  resolveThemePalette,
  themeCandidate,
} from "../src/studio/themes.js";
import { applyThemeStructureToSource } from "../src/studio/theme-apply.js";

const HOME = `PAGE "Bloom & Co Florist"
HEAD
    TITLE "Bloom & Co Florist"
    DESCRIPTION "Fresh flowers delivered across Leeds."
END HEAD
BODY
    HEADER
        NAV
            LINK
                TEXT "Home"
                URL "index.html"
            END
        END NAV
    END HEADER
    MAIN
        SECTION
            H1 "Fresh flowers, delivered today"
            P "Hand-tied bouquets made this morning in our Leeds studio."
            BUTTON "Order flowers"
        END SECTION
        SECTION
            H2 "Questions, answered"
            ACCORDION
                ITEM "Do you deliver on Sundays?"
                    P "Yes, Sunday delivery runs 9am to 1pm across Leeds."
                END
            END
        END SECTION
        SECTION
            H2 "What our customers say"
            COLUMNS
                DIV
                    P "The peonies were stunning and lasted two weeks."
                    P "Priya, Headingley"
                END
                DIV
                    P "Ordered at 10am, delivered by lunch. Brilliant."
                    P "Marcus, Chapel Allerton"
                END
            END
        END SECTION
        SECTION
            H2 "Our services"
            COLUMNS
                DIV
                    H3 "Wedding flowers"
                    P "Bespoke bouquets and venue flowers for your day."
                    P "From £45"
                END
                DIV
                    H3 "Same-day delivery"
                    P "Order by 2pm for delivery anywhere in Leeds today."
                    P "From £25"
                END
            END
        END SECTION
        SECTION
            H2 "Need flowers today?"
            P "Send an enquiry and we will reply within one working hour."
            LINK
                TEXT "Contact us"
                URL "blog.html"
            END LINK
        END SECTION
    END MAIN
    FOOTER
        P "Bloom & Co, 12 Kirkgate, Leeds"
    END FOOTER
END BODY
END PAGE
`;

const BLOG = `PAGE "Blog"
HEAD
    TITLE "Flower journal"
    DESCRIPTION "Notes from the studio."
END HEAD
BODY
    MAIN
        SECTION
            H1 "From the studio journal"
            P "Seasonal notes and flower care."
            COLUMNS
                DIV
                    H2 "Keeping peonies fresh"
                    P "12 May 2026"
                    P "Trim stems at an angle and change the water daily."
                END
                DIV
                    H2 "Spring tulip guide"
                    P "28 April 2026"
                    P "Which tulips last longest in a vase, tested."
                END
            END
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function preset(id: string) {
  const found = THEME_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`no preset ${id}`);
  return found;
}

function apply(source: string, id: string, options: object): string {
  const p = preset(id);
  return applyThemeStructureToSource(source, p, resolveThemePalette(p.palette).palette, {
    installStyles: true,
    ...options,
  });
}

function classCounts(source: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const match of source.matchAll(/CLASS "([^"]*)"/g)) {
    for (const name of (match[1] as string).split(/\s+/).filter(Boolean)) {
      counts[name] = (counts[name] ?? 0) + 1;
    }
  }
  return counts;
}

function expectClean(source: string, label: string) {
  const result = compile(source);
  expect(
    result.diagnostics.filter((d) => d.severity === "error"),
    `${label}: ${JSON.stringify(result.diagnostics)}`,
  ).toEqual([]);
}

describe("second theme replaces the first, never overlaps", () => {
  it("every theme pair on the homepage lands on the fresh-theme classes", () => {
    const options = { isHomepage: true, pageKind: "home" as const };
    for (const a of THEME_PRESETS) {
      for (const b of THEME_PRESETS) {
        if (a.id === b.id) continue;
        const twice = apply(apply(HOME, a.id, options), b.id, options);
        const fresh = apply(HOME, b.id, options);
        expect(classCounts(twice), `${a.id} -> ${b.id}`).toEqual(classCounts(fresh));
        expect(twice, `${a.id} -> ${b.id}`).not.toContain(`theme-${a.id}-`);
        expect(twice.match(/^\s*STYLES$/gm), `${a.id} -> ${b.id}`).toHaveLength(1);
        for (const text of ["Priya, Headingley", "Wedding flowers", "12 Kirkgate"]) {
          expect(twice.split(text).length - 1, `${a.id} -> ${b.id}: ${text}`).toBe(1);
        }
        expectClean(twice, `${a.id} -> ${b.id}`);
      }
    }
  });

  it("twelve sequential applies still compile with one of everything", () => {
    const options = { isHomepage: true, pageKind: "home" as const };
    let source = HOME;
    for (const p of [...THEME_PRESETS, ...THEME_PRESETS]) {
      source = apply(source, p.id, options);
      expectClean(source, `after ${p.id}`);
    }
    const counts = classCounts(source);
    expect(counts["hero"]).toBe(2); // definition + usage
    expect(counts["theme-media"]).toBe(2);
    expect(counts["shop-grid"] ?? 0).toBe(0);
    expect(counts["blog-grid"] ?? 0).toBe(0);
  });

  it("blog date leaves are wrapped once, however often themes change", () => {
    const options = { isHomepage: false, pageKind: "blog" as const };
    let source = BLOG;
    for (const id of ["editorial", "bold-commerce", "warm-local", "dark-studio", "editorial"]) {
      source = apply(source, id, options);
      expectClean(source, `blog after ${id}`);
      expect(source).not.toMatch(/^[ \t]*TEXT[ \t]*\n[ \t]*TEXT[ \t]*$/m);
      expect(classCounts(source)["post-meta"], id).toBe(3); // definition + 2 dates
      expect(source.split("12 May 2026").length - 1).toBe(1);
    }
  });

  it("shop grid wrapper reverts to columns under a generic theme", () => {
    const options = { isHomepage: true, pageKind: "home" as const };
    const bold = apply(HOME, "bold-commerce", options);
    expect(bold).toContain('CLASS "shop-grid"');
    const warm = apply(bold, "warm-local", options);
    expect(warm).not.toContain("shop-grid");
    expect(warm).not.toContain("product-card");
    expect(warm).not.toContain("product-price");
    expect(warm).toContain("COLUMNS");
    expectClean(warm, "bold -> warm");
  });

  it("heals a page an earlier overlapped apply already damaged", () => {
    const damaged = HOME
      .replace(
        "BODY\n",
        'STYLE\n    BACKGROUND "#FF0000"\nEND STYLE\n' +
          'STYLE\n    BACKGROUND "#00FF00"\nEND STYLE\n' +
          'STYLES\n    CLASS "hero"\n        BACKGROUND "#FF0000"\n    END CLASS\nEND STYLES\n' +
          'STYLES\n    CLASS "my-own"\n        COLOR "#123456"\n    END CLASS\nEND STYLES\nBODY\n',
      )
      .replace(
        'P "From £45"',
        'P\n                        TEXT\n                            TEXT "From £45"\n' +
          '                            CLASS "product-price"\n                        END TEXT\n' +
          '                        CLASS "product-price"\n                    END P',
      );
    const healed = apply(damaged, "warm-local", { isHomepage: true, pageKind: "home" });
    expect(healed.match(/^\s*STYLE$/gm)).toHaveLength(1);
    expect(healed.match(/^\s*STYLES$/gm)).toHaveLength(1);
    expect(healed).toContain("my-own"); // owner's class rescued
    expect(healed).not.toContain("#00FF00");
    expect(healed).not.toMatch(/^[ \t]*TEXT[ \t]*\n[ \t]*TEXT[ \t]*$/m);
    expect(healed.split("From £45").length - 1).toBe(1);
    expectClean(healed, "healed");
  });

  it("editor Studio: sequential planTheme keeps blog/home clean", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-theme-overlap-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(
      path.join(dir, "kelik.json"),
      JSON.stringify({
        name: "bloom",
        entry: "src/index.kelik",
        outDir: "dist",
        target: "html",
        layouts: {},
        tokens: {},
        pages: [
          { file: "src/index.kelik", path: "index.html", label: "Home" },
          { file: "src/blog.kelik", path: "blog.html", label: "Blog" },
        ],
      }),
    );
    writeFileSync(path.join(dir, "src", "index.kelik"), HOME);
    writeFileSync(path.join(dir, "src", "blog.kelik"), BLOG);
    const store = new LocalStore(dir);
    let project = store.project();
    let files = store.files();
    for (const p of [...THEME_PRESETS, preset("warm-local")]) {
      const plan = planTheme(project, files, p);
      const candidate = themeCandidate(project, files, plan);
      project = candidate.project;
      files = candidate.files;
      const blog = files.read("src/blog.kelik") ?? "";
      expect(blog.split('CLASS "post-meta"').length - 1, p.id).toBe(2);
      expect(blog, p.id).not.toMatch(/^[ \t]*TEXT[ \t]*\n[ \t]*TEXT[ \t]*$/m);
      for (const [file, out] of [
        ["src/index.kelik", "index.html"],
        ["src/blog.kelik", "blog.html"],
      ] as const) {
        const compiled = compilePage(project, files, file, out, "html");
        expect(compiled.hasErrors, `${p.id} ${out}: ${JSON.stringify(compiled.diagnostics)}`)
          .toBe(false);
      }
    }
    const home = files.read("src/index.kelik") ?? "";
    expect(home).not.toContain("shop-grid");
    expect(home.match(/^\s*STYLE$/gm)).toHaveLength(1);
    expect(home.split("Wedding flowers").length - 1).toBe(1);
  });
});
