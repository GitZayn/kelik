/**
 * Plus-button add-inside: every section gets a plus bar under it
 * and every element row gets a plus, in BOTH Studios with the
 * same words — no dragging needed to put a Container (or any
 * block) inside a section, container or element. Plus the
 * 3-column and 4-column row blocks (more than 2 columns).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  BLOCK_PALETTE,
  addBlock,
  addBlockIntoContainer,
} from "../src/builder/kelik-builder.js";
import { blankPageSource, listNavigator } from "../src/builder/studio-core.js";

const errors = (source: string) =>
  compile(source).diagnostics.filter((d) => d.severity === "error");

const PAGE = [
  'PAGE "Plus"',
  "BODY",
  "SECTION",
  '    PADDING "64px 24px"',
  '    H2 "Welcome"',
  '    P "Intro text."',
  "    DIV",
  '        PADDING "24px"',
  '        P "Inside the box."',
  "    END DIV",
  "END SECTION",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

describe("plus-button add-inside model", () => {
  it("puts a Container inside a section (the reported failure)", () => {
    const out = addBlockIntoContainer(PAGE, "container", { section: 0, path: "self" });
    expect(errors(out)).toEqual([]);
    const nav = listNavigator(out)[0];
    const divs = nav?.children.filter((c) => c.kind === "DIV") ?? [];
    expect(divs).toHaveLength(2);
    // The new container is inside the section, not a new section.
    expect(listNavigator(out)).toHaveLength(1);
  });

  it("adds inside a nested element and after a leaf element", () => {
    const inside = addBlockIntoContainer(PAGE, "heading", { section: 0, path: "2" });
    expect(errors(inside)).toEqual([]);
    expect(listNavigator(inside)[0]?.children[2]?.children.map((c) => c.kind))
      .toContain("H2");
    // Leaf (H2 at path 0) cannot hold blocks: add-after slot 1.
    const after = addBlockIntoContainer(PAGE, "button", { section: 0, path: "self" }, 1);
    expect(errors(after)).toEqual([]);
    expect(listNavigator(after)[0]?.children[1]?.kind).not.toBe("P");
  });

  it("marks which elements can hold blocks for the plus button", () => {
    const nav = listNavigator(PAGE)[0];
    expect(nav?.canHold).toBe(true); // SECTION
    expect(nav?.children[0]?.canHold).toBe(false); // H2
    expect(nav?.children[1]?.canHold).toBe(false); // P
    expect(nav?.children[2]?.canHold).toBe(true); // DIV container
  });
});

describe("columns row, more than 2", () => {
  it("offers 3-column and 4-column rows that compile", () => {
    for (const [id, count] of [["columns-3", 3], ["columns-4", 4]] as const) {
      expect(BLOCK_PALETTE.some((b) => b.id === id)).toBe(true);
      const { source } = addBlock(blankPageSource("Cols"), id);
      expect(errors(source)).toEqual([]);
      const cols = listNavigator(source)
        .flatMap((s) => s.children)
        .find((c) => c.kind === "COLUMNS");
      expect(cols?.children).toHaveLength(count);
      expect(cols?.canHold).toBe(true);
    }
  });

  it("3/4 columns also go inside a section from the plus menu", () => {
    const out = addBlockIntoContainer(PAGE, "columns-3", { section: 0, path: "self" });
    expect(errors(out)).toEqual([]);
    expect(out).toContain("Third column");
  });
});

describe("plus UI in both Studios, same words", () => {
  const hosted = readFileSync(new URL("../studio/builder.js", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8")
    .replaceAll("\\u2014", "—");
  const words = [
    "Add inside this section",
    "Add inside this element",
    "Add after this element",
    "Choose a block — it goes inside, not after.",
    "This element cannot hold blocks, so the new block goes right after it, inside the same parent.",
    "Search blocks to add inside",
    "No block matches that search.",
    "add-inside-bar",
    "add-inside-menu",
    "nav-plus",
  ];
  it("hosted Studio has the plus bar, element plus and menu", () => {
    for (const w of words) expect(hosted).toContain(w);
    expect(hosted).toContain('"container", "heading", "text", "image", "button", "columns"');
  });
  it("localhost Studio has the plus bar, element plus and menu", () => {
    for (const w of words) expect(editor).toContain(w);
    expect(editor).toContain('"container", "heading", "text", "image", "button", "columns"');
  });
});
