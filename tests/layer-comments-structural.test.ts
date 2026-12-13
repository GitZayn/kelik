import { describe, expect, it } from "vitest";
import {
  copySection,
  deleteSection,
  duplicateSection,
  insertSnippet,
  listSections,
  moveSection,
  pasteSection,
  preserveLayerMeta,
  roundTrip,
  setSectionText,
} from "../src/builder/studio-core.js";
import {
  listLayers,
  parseLayerMeta,
  renameLayer,
  setLayerLocked,
} from "../src/studio/builder-remaining.js";
import { parse } from "../src/parser.js";

// Sections: 0 HEADER, 1 hero SECTION (in MAIN), 2 second SECTION, 3 FOOTER.
const PAGE = [
  'PAGE "Home"',
  "  BODY",
  "    HEADER",
  '      H2 "Site name"',
  "    END HEADER",
  "    MAIN",
  "      SECTION",
  '        H1 "Welcome"',
  '        P "First section body."',
  "      END SECTION",
  "      SECTION",
  '        H2 "Second"',
  '        P "Second section body."',
  "      END SECTION",
  "    END MAIN",
  "    FOOTER",
  '      P "Footer note"',
  "    END FOOTER",
  "  END BODY",
  "END PAGE",
  "",
].join("\n");

function named(): string {
  let source = renameLayer(PAGE, 0, "Top bar");
  source = renameLayer(source, 1, "Hero");
  source = setLayerLocked(source, { section: 1, path: "0" }, true);
  source = renameLayer(source, { section: 1, path: "0" }, "Headline");
  source = renameLayer(source, 2, "Second block");
  source = renameLayer(source, 3, "Footer");
  return source;
}

function expectParses(source: string): void {
  const { ast, diagnostics } = parse(source);
  expect(ast?.page).not.toBeNull();
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
}

function layerNames(source: string): (string | null)[] {
  return listLayers(source)
    .filter((layer) => layer.path === "self")
    .map((layer) => layer.name);
}

describe("layer comments across structural edits", () => {
  it("move: names and locks follow their own block", () => {
    const moved = moveSection(named(), 1, 2); // hero after second, still in MAIN range
    expectParses(moved);
    expect(listSections(moved).map((s) => s.label)).toEqual([
      "Site name", "Second", "Welcome", "Footer note",
    ]);
    expect(layerNames(moved)).toEqual(["Top bar", "Second block", "Hero", "Footer"]);
    // The nested headline lock travelled with the hero.
    expect(parseLayerMeta(moved, { section: 2, path: "0" })).toEqual({
      name: "Headline",
      locked: true,
    });
    expect(moved.match(/kelik:layer/g)).toHaveLength(5);
  });

  it("move across the MAIN boundary keeps the comment on the moved block", () => {
    const moved = moveSection(named(), 2, 0); // second block above the header
    expectParses(moved);
    expect(layerNames(moved)).toEqual(["Second block", "Top bar", "Hero", "Footer"]);
  });

  it("delete: survivors keep their names, the deleted name goes with it", () => {
    const deleted = deleteSection(named(), 1); // delete the hero
    expectParses(deleted);
    expect(layerNames(deleted)).toEqual(["Top bar", "Second block", "Footer"]);
    expect(deleted).not.toContain('name="Hero"');
    expect(deleted).not.toContain('name="Headline"');
    expect(deleted).not.toContain("locked=true");

    const deletedFirst = deleteSection(named(), 0);
    expect(layerNames(deletedFirst)).toEqual(["Hero", "Second block", "Footer"]);
    expect(parseLayerMeta(deletedFirst, { section: 0, path: "0" }).locked).toBe(true);
  });

  it("insert: existing names shift with their blocks, new block is unnamed", () => {
    const inserted = insertSnippet(
      named(),
      1,
      'SECTION\n  H2 "Inserted"\nEND SECTION\n',
    );
    expectParses(inserted);
    expect(listSections(inserted).map((s) => s.label)).toEqual([
      "Site name", "Inserted", "Welcome", "Second", "Footer note",
    ]);
    expect(layerNames(inserted)).toEqual([
      "Top bar", null, "Hero", "Second block", "Footer",
    ]);
    expect(parseLayerMeta(inserted, { section: 2, path: "0" })).toEqual({
      name: "Headline",
      locked: true,
    });

    const appended = insertSnippet(named(), 4, 'SECTION\n  H2 "Tail"\nEND SECTION\n');
    expect(layerNames(appended)).toEqual([
      "Top bar", "Hero", "Second block", "Footer", null,
    ]);
  });

  it("duplicate: the copy carries the layer name and nested locks", () => {
    const duplicated = duplicateSection(named(), 1);
    expectParses(duplicated);
    expect(layerNames(duplicated)).toEqual([
      "Top bar", "Hero", "Hero", "Second block", "Footer",
    ]);
    expect(parseLayerMeta(duplicated, { section: 2, path: "0" })).toEqual({
      name: "Headline",
      locked: true,
    });
  });

  it("copy/paste: the fragment carries its comments and paste re-applies them", () => {
    const fragment = copySection(named(), 1);
    expect(fragment).toContain('// kelik:layer name="Hero"');
    expect(fragment).toContain('// kelik:layer name="Headline" locked=true');

    const pasted = pasteSection(named(), fragment, 3);
    expectParses(pasted);
    expect(layerNames(pasted)).toEqual([
      "Top bar", "Hero", "Second block", "Hero", "Footer",
    ]);
    expect(parseLayerMeta(pasted, { section: 3, path: "0" })).toEqual({
      name: "Headline",
      locked: true,
    });
  });

  it("identical blocks: moving one does not swap their names", () => {
    const twins = [
      'PAGE "Twins"',
      "  BODY",
      "    MAIN",
      "      SECTION",
      '        H2 "Same"',
      "      END SECTION",
      "      SECTION",
      '        H2 "Same"',
      "      END SECTION",
      "      SECTION",
      '        H2 "Other"',
      "      END SECTION",
      "    END MAIN",
      "  END BODY",
      "END PAGE",
      "",
    ].join("\n");
    let source = renameLayer(twins, 0, "First twin");
    source = renameLayer(source, 1, "Second twin");
    source = renameLayer(source, 2, "Other block");
    const moved = moveSection(source, 0, 2);
    expect(layerNames(moved)).toEqual(["Second twin", "Other block", "First twin"]);
    const deleted = deleteSection(source, 0);
    expect(layerNames(deleted)).toEqual(["Second twin", "Other block"]);
  });

  it("a comment on MAIN itself survives structural and text edits", () => {
    const withMain = named().replace(
      "    MAIN\n",
      '    // kelik:layer name="Main landmark"\n    MAIN\n',
    );
    expect(moveSection(withMain, 1, 2)).toContain('name="Main landmark"');
    expect(deleteSection(withMain, 2)).toContain('name="Main landmark"');
    expect(insertSnippet(withMain, 1, 'SECTION\n  H2 "New"\nEND SECTION\n'))
      .toContain('name="Main landmark"');
    expect(setSectionText(withMain, 1, "0#text", "Changed")).toContain('name="Main landmark"');
    expect(roundTrip(withMain)).toContain('name="Main landmark"');
  });

  it("non-structural edits still preserve comments in place", () => {
    const edited = setSectionText(named(), 2, "0#text", "Renamed heading");
    expect(layerNames(edited)).toEqual(["Top bar", "Hero", "Second block", "Footer"]);
    expect(parseLayerMeta(edited, { section: 1, path: "0" }).locked).toBe(true);
    expect(roundTrip(named())).toContain('name="Hero"');
  });

  it("preserveLayerMeta does not duplicate a comment already present", () => {
    const source = named();
    const once = preserveLayerMeta(source, roundTrip(source));
    expect(once.match(/kelik:layer/g)).toHaveLength(5);
    const twice = preserveLayerMeta(source, once);
    expect(twice.match(/kelik:layer/g)).toHaveLength(5);
  });
});
