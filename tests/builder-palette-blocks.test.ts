/**
 * Builder palette blocks added from the FEATURE-CHECKLIST block audit:
 * List, Quote, Table, Code display, Details, Separator, Buttons row,
 * Media & text, Cover, Row, Stack, Grid, File/download, Social links,
 * Search, Latest posts (QUERY posts), Navigation, Site title/logo/
 * tagline, and Embed (sandboxed CUSTOM iframe).
 *
 * Audio is deliberately absent: the language has no AUDIO command, so
 * there is no honest snippet to offer (asserted below against the
 * grammar). Every added block is inserted into a blank page and
 * compiled; placeholders carry no invented facts or prices and every
 * image/background image carries alt text.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { COMMANDS } from "../src/grammar.js";
import {
  BLOCK_PALETTE,
  addBlock,
  builderBlock,
  listBlocks,
} from "../src/builder/kelik-builder.js";
import { blankPageSource } from "../src/builder/studio-core.js";

const NEW_IDS = [
  "list",
  "quote",
  "table",
  "code",
  "details",
  "separator",
  "buttons",
  "media-text",
  "cover",
  "row",
  "stack",
  "grid",
  "file-download",
  "social-links",
  "search",
  "latest-posts",
  "navigation",
  "site-identity",
  "embed",
] as const;

const BASE = blankPageSource("Palette Blocks Test");

function diagnosticsFor(id: string) {
  const { source } = addBlock(BASE, id);
  return { source, diagnostics: compile(source).diagnostics };
}

describe("palette blocks from the block audit", () => {
  it("offers every added block exactly once", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    for (const id of NEW_IDS) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has no audio block because the language has no AUDIO command", () => {
    expect(COMMANDS.map((c) => c.name)).not.toContain("AUDIO");
    expect(BLOCK_PALETTE.map((b) => b.id)).not.toContain("audio");
  });

  it("each block inserts as one block and compiles with zero errors", () => {
    for (const id of NEW_IDS) {
      const { source, diagnostics } = diagnosticsFor(id);
      expect(listBlocks(source), id).toHaveLength(listBlocks(BASE).length + 1);
      expect(
        diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code} ${d.message}`),
        id,
      ).toEqual([]);
    }
  });

  it("each block adds no warnings, except embed's unverified notice", () => {
    // The blank page itself warns (no MAIN landmark, KL3053); what
    // matters is that inserting the block adds no warning of its own.
    const baseWarnings = compile(BASE)
      .diagnostics.filter((d) => d.severity !== "error")
      .map((d) => d.code);
    for (const id of NEW_IDS) {
      const { diagnostics } = diagnosticsFor(id);
      const warnings = diagnostics
        .filter((d) => d.severity !== "error")
        .map((d) => d.code);
      for (const code of baseWarnings) {
        const at = warnings.indexOf(code);
        if (at >= 0) warnings.splice(at, 1);
      }
      // Embed rides the sandboxed CUSTOM construct, which always warns
      // KL3173 (sandboxed + unverified) — named in its description.
      expect(warnings, id).toEqual(id === "embed" ? ["KL3173"] : []);
    }
  });

  it("no placeholder invents a price", () => {
    for (const id of NEW_IDS) {
      expect(builderBlock(id).source, id).not.toMatch(/[£$€]\s?\d/);
    }
  });

  it("every image and background image carries alt text", () => {
    for (const id of NEW_IDS) {
      const { source } = builderBlock(id);
      const images = source.match(/^\s*IMAGE$/gm)?.length ?? 0;
      const alts = source.match(/^\s*ALT "[^"]+"$/gm)?.length ?? 0;
      expect(alts, id).toBe(images);
      if (source.includes("BACKGROUNDIMAGE")) {
        expect(source, id).toMatch(/BGALT "[^"]+"/);
      }
    }
    // The Builder alt editor sees the media/identity images too.
    for (const id of ["media-text", "site-identity"]) {
      const { source } = addBlock(BASE, id);
      const added = listBlocks(source).at(-1);
      expect(added?.hasImage, id).toBe(true);
      expect(added?.imageAlt?.trim(), id).not.toBe("");
    }
  });

  it("uses the language construct each block is named for", () => {
    const expected: Record<string, string[]> = {
      list: ["LIST", "ITEM"],
      table: ["TABLE", "ROW", "CELL"],
      code: ["CODE"],
      details: ["ACCORDION", "ITEM"],
      separator: ["BORDERTOP"],
      buttons: ['DISPLAY "flex"', "LINK"],
      "media-text": ["COLUMNS", "IMAGE", "ALT"],
      cover: ["BACKGROUNDIMAGE", "OVERLAY", "BGALT"],
      row: ['DIRECTION "row"'],
      stack: ['DIRECTION "column"'],
      grid: ['DISPLAY "grid"', "RATIOS"],
      "file-download": ['URL "files/your-file.pdf"'],
      "social-links": ["your-handle"],
      search: ["FORM", "INPUT", "SUBMIT_FORM"],
      "latest-posts": ['QUERY "posts"', 'LIMIT "3"', 'SORT "date"', "{title}", "{url}"],
      navigation: ["NAV", "ARIA", "LINK"],
      "site-identity": ["IMAGE", "ALT", "Your site title", "tagline"],
      embed: ["CUSTOM", "<iframe", "https://example.com/embed"],
    };
    for (const [id, needles] of Object.entries(expected)) {
      for (const needle of needles) {
        expect(builderBlock(id).source, `${id} should contain ${needle}`).toContain(needle);
      }
    }
    // Details is a single disclosure, not a full accordion set.
    expect(builderBlock("details").source.match(/ITEM "/g)).toHaveLength(1);
    // Embed is honest about the sandbox in its palette description.
    expect(builderBlock("embed").description).toMatch(/sandboxed/i);
    expect(builderBlock("embed").description).toMatch(/unverified/i);
  });

  it("latest posts renders the newest three posts from the snapshot", () => {
    const { source } = addBlock(BASE, "latest-posts");
    const row = (n: number, date: string) => ({
      slug: `post-${n}`,
      title: `Post ${n}`,
      excerpt: `Excerpt ${n}`,
      date,
      date_label: date,
      url: `/posts/post-${n}`,
    });
    const result = compile(source, {
      liveSnapshots: {
        posts: [
          row(1, "2026-01-01"),
          row(2, "2026-02-01"),
          row(3, "2026-03-01"),
          row(4, "2026-04-01"),
        ],
      },
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Post 4");
    expect(result.html).toContain("Post 3");
    expect(result.html).toContain("Post 2");
    expect(result.html).not.toContain("Post 1");
    expect(result.html).toContain("/posts/post-4");
    // Newest first.
    expect((result.html ?? "").indexOf("Post 4")).toBeLessThan(
      (result.html ?? "").indexOf("Post 2"),
    );
  });

  it("latest posts shows its empty note when there are no posts yet", () => {
    const { source } = addBlock(BASE, "latest-posts");
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("No posts yet — check back soon.");
  });
});
