/**
 * Kelik Studio core tests: the pure section-editing model behind the
 * visual editor. Every edit must round-trip through parse → print and
 * keep the page compiling with zero errors.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import {
  SNIPPETS,
  blankPageSource,
  deleteSection,
  deserializeProject,
  duplicateSection,
  getSectionStyleProps,
  insertSnippet,
  listDataTables,
  listSections,
  moveSection,
  roundTrip,
  serializeProject,
  setSectionProp,
  setSectionText,
  type StudioProject,
} from "../src/builder/studio-core.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = join(here, "..");

function compileErrors(source: string): string[] {
  return compile(source)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);
}

const BASE = [
  'PAGE "Studio Test"',
  "  HEAD",
  '    TITLE "Studio Test"',
  "  END HEAD",
  "  BODY",
  "    SECTION",
  '      H1 "Welcome"',
  '      P "Intro paragraph."',
  "    END SECTION",
  "    SECTION",
  '      H2 "Services"',
  '      P "What we do."',
  "      LINK",
  '        TEXT "See services"',
  '        URL "services.html"',
  "      END",
  "    END SECTION",
  "    SECTION",
  '      H2 "Contact"',
  '      P "Get in touch."',
  "    END SECTION",
  "  END BODY",
  "END PAGE",
  "",
].join("\n");

describe("round-trip stability", () => {
  it("print(parse(print(parse(src)))) === print(parse(src)) on engine-demo pages", () => {
    const siteDir = join(repo, "examples", "engine-demo", "site");
    const pages = readdirSync(siteDir)
      .filter((name) => name.endsWith(".kelik") && name !== "styles.kelik")
      .sort();
    expect(pages.length).toBeGreaterThanOrEqual(4);
    for (const name of pages) {
      const source = readFileSync(join(siteDir, name), "utf8");
      const once = roundTrip(source);
      const twice = roundTrip(once);
      expect(twice, `${name} must be round-trip stable`).toBe(once);
      // The canonical form also matches print(parse(src)) directly.
      const { ast } = parse(source);
      expect(ast).not.toBeNull();
      expect(once).toBe(print(ast as NonNullable<typeof ast>));
    }
  });

  it("is stable on the plain and layout examples", () => {
    for (const name of ["plain.kelik", "layout.kelik", "contact.kelik"]) {
      const source = readFileSync(join(repo, "examples", name), "utf8");
      expect(roundTrip(roundTrip(source)), name).toBe(roundTrip(source));
    }
  });
});

describe("listSections", () => {
  it("lists top-level BODY children with kinds, labels and texts", () => {
    const sections = listSections(BASE);
    expect(sections.map((s) => s.kind)).toEqual(["SECTION", "SECTION", "SECTION"]);
    expect(sections.map((s) => s.label)).toEqual(["Welcome", "Services", "Contact"]);
    expect(sections[0]?.texts.map((t) => t.text)).toEqual(["Welcome", "Intro paragraph."]);
    // Link label and URL are both editable texts.
    const services = sections[1]?.texts ?? [];
    expect(services.some((t) => t.text === "See services")).toBe(true);
    expect(services.some((t) => t.path.endsWith("#prop:URL") && t.text === "services.html")).toBe(
      true,
    );
  });

  it("returns [] for a source with no BODY", () => {
    expect(listSections("not kelik at all")).toEqual([]);
  });
});

describe("moveSection", () => {
  it("changes order and recompiles with zero errors", () => {
    const moved = moveSection(BASE, 0, 2);
    expect(listSections(moved).map((s) => s.label)).toEqual(["Services", "Contact", "Welcome"]);
    expect(compileErrors(moved)).toEqual([]);
  });

  it("moving back restores the canonical source", () => {
    const moved = moveSection(BASE, 0, 2);
    expect(moveSection(moved, 2, 0)).toBe(roundTrip(BASE));
  });

  it("rejects out-of-range indices", () => {
    expect(() => moveSection(BASE, 9, 0)).toThrow(RangeError);
    expect(() => moveSection(BASE, 0, 9)).toThrow(RangeError);
  });
});

describe("deleteSection and duplicateSection", () => {
  it("deletes a section and still compiles", () => {
    const out = deleteSection(BASE, 1);
    expect(listSections(out).map((s) => s.label)).toEqual(["Welcome", "Contact"]);
    expect(compileErrors(out)).toEqual([]);
  });

  it("duplicates a section directly after the original", () => {
    const out = duplicateSection(BASE, 1);
    expect(listSections(out).map((s) => s.label)).toEqual([
      "Welcome",
      "Services",
      "Services",
      "Contact",
    ]);
    expect(compileErrors(out)).toEqual([]);
  });
});

describe("setSectionText", () => {
  it("changes only the addressed text", () => {
    const before = listSections(BASE);
    const target = before[1]?.texts.find((t) => t.text === "What we do.");
    expect(target).toBeDefined();
    const out = setSectionText(BASE, 1, target?.path as string, "Everything we do, in one place.");
    const after = listSections(out);
    const changed: string[] = [];
    after.forEach((section, i) => {
      section.texts.forEach((text, j) => {
        if (text.text !== before[i]?.texts[j]?.text) changed.push(text.text);
      });
    });
    expect(changed).toEqual(["Everything we do, in one place."]);
    expect(compileErrors(out)).toEqual([]);
  });

  it("edits a link URL through its prop path", () => {
    const urlText = listSections(BASE)[1]?.texts.find((t) => t.path.endsWith("#prop:URL"));
    const out = setSectionText(BASE, 1, urlText?.path as string, "prices.html");
    expect(out).toContain('URL "prices.html"');
    expect(compileErrors(out)).toEqual([]);
  });

  it("edits a heading inside a duplicated section without touching the original", () => {
    const dup = duplicateSection(BASE, 0);
    const heading = listSections(dup)[1]?.texts[0];
    const out = setSectionText(dup, 1, heading?.path as string, "Welcome back");
    expect(listSections(out).map((s) => s.label)).toEqual([
      "Welcome",
      "Welcome back",
      "Services",
      "Contact",
    ]);
  });
});

describe("insertSnippet and SNIPPETS", () => {
  it("every snippet inserts and compiles with zero errors", () => {
    expect(SNIPPETS.length).toBeGreaterThanOrEqual(8);
    for (const snippet of SNIPPETS) {
      const out = insertSnippet(BASE, listSections(BASE).length, snippet.source);
      expect(compileErrors(out), `snippet ${snippet.id}`).toEqual([]);
      expect(listSections(out).length, `snippet ${snippet.id}`).toBeGreaterThan(
        listSections(BASE).length,
      );
    }
  });

  it("inserts at the front and clamps out-of-range positions", () => {
    const hero = SNIPPETS.find((s) => s.id === "hero") as (typeof SNIPPETS)[number];
    const front = insertSnippet(BASE, 0, hero.source);
    expect(listSections(front)[0]?.label).toBe("Your headline here");
    const clamped = insertSnippet(BASE, 999, hero.source);
    expect(listSections(clamped).at(-1)?.label).toBe("Your headline here");
    expect(compileErrors(front)).toEqual([]);
  });

  it("rejects a snippet that does not parse", () => {
    expect(() => insertSnippet(BASE, 0, "SECTION\n    H2 \"Unclosed\"\n")).toThrow(/does not parse/);
  });
});

describe("setSectionProp", () => {
  it("sets a base instance prop and reads it back", () => {
    const out = setSectionProp(BASE, 0, "BACKGROUND", "#123456");
    expect(out).toContain('BACKGROUND "#123456"');
    expect(getSectionStyleProps(out, 0).base.BACKGROUND).toBe("#123456");
    expect(compileErrors(out)).toEqual([]);
  });

  it("an empty value removes the prop", () => {
    const withBg = setSectionProp(BASE, 0, "BACKGROUND", "#123456");
    const removed = setSectionProp(withBg, 0, "BACKGROUND", "");
    expect(getSectionStyleProps(removed, 0).base.BACKGROUND).toBeUndefined();
  });

  it("breakpoint edits create a generated class with a MOBILE variant", () => {
    const out = setSectionProp(BASE, 1, "PADDING", "8px", "mobile");
    expect(out).toContain('CLASS "studio-1"');
    expect(out).toContain("MOBILE");
    expect(getSectionStyleProps(out, 1).mobile.PADDING).toBe("8px");
    expect(getSectionStyleProps(out, 1).base.PADDING).toBeUndefined();
    expect(compileErrors(out)).toEqual([]);
  });

  it("reuses the same generated class after the section moves", () => {
    const styled = setSectionProp(BASE, 1, "PADDING", "8px", "mobile");
    const moved = moveSection(styled, 1, 2);
    const restyled = setSectionProp(moved, 2, "PADDING", "10px", "tablet");
    const { ast } = parse(restyled);
    const studioClasses = (ast?.page?.styles?.classes ?? []).filter((c) =>
      c.name.startsWith("studio-"),
    );
    expect(studioClasses).toHaveLength(1);
    expect(getSectionStyleProps(restyled, 2).mobile.PADDING).toBe("8px");
    expect(getSectionStyleProps(restyled, 2).tablet.PADDING).toBe("10px");
    expect(compileErrors(restyled)).toEqual([]);
  });

  it("styles a leaf section directly (batch 2 nested element styling)", () => {
    const withLeaf = insertSnippet(BASE, 0, 'H2 "Loose heading"\n');
    expect(listSections(withLeaf)[0]?.kind).toBe("H2");
    const styled = setSectionProp(withLeaf, 0, "COLOR", "#111111");
    expect(getSectionStyleProps(styled, 0).base.COLOR).toBe("#111111");
    expect(compileErrors(styled)).toEqual([]);
  });
});

describe("listDataTables", () => {
  it("reports tables, backends and fields", () => {
    const source = [
      'PAGE "Data"',
      "  HEAD",
      '    TITLE "Data"',
      "  END HEAD",
      '  DATA "orders" GITHUB "owner/repo"',
      '    FIELD "name" TEXT PRIVATE REQUIRED',
      '    FIELD "total" MONEY',
      "  END DATA",
      '  DATA "menu" SUPABASE "https://ref.supabase.co"',
      '    FIELD "title" TEXT REQUIRED',
      "  END DATA",
      "  BODY",
      '    H1 "Data"',
      '    DATATABLE "orders"',
      "  END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const tables = listDataTables(source);
    expect(tables.map((t) => t.name)).toEqual(["orders", "menu"]);
    expect(tables[0]?.backend).toBe("github");
    expect(tables[0]?.repo).toBe("owner/repo");
    expect(tables[0]?.fields).toEqual([
      { name: "name", type: "TEXT", private: true, required: true, encrypted: false },
      { name: "total", type: "MONEY", private: false, required: false, encrypted: false },
    ]);
    expect(tables[1]?.backend).toBe("supabase");
    expect(listDataTables(BASE)).toEqual([]);
  });
});

describe("project serialization", () => {
  it("round-trips through JSON", () => {
    const project: StudioProject = {
      name: "Demo",
      pages: [
        { name: "Home", source: BASE },
        { name: "About", source: blankPageSource("About") },
      ],
    };
    expect(deserializeProject(serializeProject(project))).toEqual(project);
  });

  it("rejects malformed project JSON", () => {
    expect(() => deserializeProject("not json")).toThrow(/not valid JSON/);
    expect(() => deserializeProject('{"name":"x","pages":[]}')).toThrow(/no pages/);
    expect(() => deserializeProject('{"pages":[{"name":"a","source":"b"}]}')).toThrow(/name/);
  });

  it("blankPageSource compiles clean", () => {
    expect(compileErrors(blankPageSource("New page"))).toEqual([]);
    expect(listSections(blankPageSource("New page"))[0]?.label).toBe("New page");
  });
});
