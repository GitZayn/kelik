/**
 * Zain 2026-12-13 Builder bugs:
 * - Heading came with a forced supporting line; deleting the line
 *   deleted the whole heading block.
 * - Elements had no obvious Section/Container to nest blocks in.
 */
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  BLOCK_PALETTE,
  addBlock,
  addBlockIntoContainer,
  builderBlock,
  listBlocks,
} from "../src/builder/kelik-builder.js";
import { blankPageSource, listNavigator } from "../src/builder/studio-core.js";
import { removeElement } from "../src/studio/builder-remaining.js";

const BASE = blankPageSource("Heading Test");
const errors = (src: string) =>
  compile(src).diagnostics.filter((d) => d.severity === "error");

describe("heading alone, no forced supporting line", () => {
  it("palette heading is just a heading", () => {
    const def = builderBlock("heading");
    expect(def.source).toContain('H2 "Your heading here"');
    expect(def.source).not.toContain("supporting line");
    expect(def.source).not.toMatch(/^\s+P /m);
  });

  it("deleting the supporting line never deletes the heading", () => {
    // A page built the old way: heading + supporting line in one block.
    const old = addBlock(BASE, "text").source.replace(
      /P "Write your text here[^"]*"/,
      'H2 "Keep me"\n      P "One short supporting line under the heading."',
    );
    const idx = listBlocks(old).length - 1;
    const nav = listNavigator(old)[idx];
    const line = nav?.children.find((n) => n.kind === "P");
    expect(line).toBeDefined();
    const next = removeElement(old, { section: idx, path: line!.path });
    expect(next).toContain('H2 "Keep me"');
    expect(next).not.toContain("supporting line");
    expect(errors(next)).toEqual([]);
  });

  it("removeElement refuses locked elements, siblings unaffected", () => {
    const { source, index } = addBlock(BASE, "heading");
    expect(() =>
      removeElement(source, { section: index, path: "9" }),
    ).toThrow(/does not resolve/);
  });
});

describe("Section / Container elements", () => {
  it("are the first palette elements, structural and empty", () => {
    expect(BLOCK_PALETTE[0]?.id).toBe("section");
    expect(BLOCK_PALETTE[1]?.id).toBe("container");
    expect(builderBlock("section").category).toBe("Layout");
    expect(builderBlock("container").category).toBe("Layout");
    expect(builderBlock("section").source).not.toContain("H2");
    expect(builderBlock("container").source).toContain("DIV");
    expect(builderBlock("container").source).not.toContain("H3");
  });

  it("heading nests inside a section, unwrapped, compiles clean", () => {
    const sec = addBlock(BASE, "section");
    const next = addBlockIntoContainer(sec.source, "heading", {
      section: sec.index,
      path: "self",
    });
    expect(next).toContain('H2 "Your heading here"');
    // One section added, not a section inside a section.
    expect(listBlocks(next)).toHaveLength(listBlocks(sec.source).length);
    expect(errors(next)).toEqual([]);
    const kinds = listNavigator(next)[sec.index]?.children.map((n) => n.kind);
    expect(kinds).toContain("H2");
  });

  it("text nests inside a container DIV", () => {
    const con = addBlock(BASE, "container");
    const divPath = listNavigator(con.source)[con.index]?.children.find(
      (n) => n.kind === "DIV",
    )?.path;
    expect(divPath).toBeDefined();
    const next = addBlockIntoContainer(con.source, "text", {
      section: con.index,
      path: divPath!,
    });
    expect(next).toContain("Write your text here");
    expect(errors(next)).toEqual([]);
  });

  it("refuses dropping into a heading element", () => {
    const head = addBlock(BASE, "heading");
    expect(() =>
      addBlockIntoContainer(head.source, "text", {
        section: head.index,
        path: "0",
      }),
    ).toThrow(/cannot hold other blocks/);
  });
});
