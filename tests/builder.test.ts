/**
 * Kelik Builder tests: the visual page builder inside Kelik Studio
 * (the CMS layer) over `.kelik` language source. Block operations,
 * undo/redo, source round-trip, contrast/spacing validation, and
 * the save / publish-gate / rollback version model.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  BLOCK_PALETTE,
  BuilderHistory,
  SPACING_SCALE,
  addBlock,
  applyBlockProps,
  builderBlock,
  canRollback,
  contrastVerdict,
  createVersionHistory,
  duplicateBlock,
  listBlocks,
  moveBlock,
  parseSpacing,
  publishGate,
  publishVersion,
  removeBlock,
  rollbackVersion,
  saveVersion,
  setBlockImageAlt,
  snapSpacing,
  validateBlockProps,
} from "../src/builder/kelik-builder.js";
import { blankPageSource, roundTrip, setSectionText } from "../src/builder/studio-core.js";

function compileErrors(source: string): string[] {
  return compile(source)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);
}

const BASE = blankPageSource("Builder Test");

describe("block palette", () => {
  it("offers every required block type", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    for (const required of [
      "heading", "text", "image", "button", "columns", "section",
      "product-grid", "form", "video", "spacer", "testimonial",
      "pricing", "faq", "gallery", "countdown", "contact-map", "shop",
    ]) {
      expect(ids).toContain(required);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every block inserts as one block and compiles with zero errors", () => {
    for (const def of BLOCK_PALETTE) {
      const { source, index } = addBlock(BASE, def.id);
      expect(listBlocks(source)).toHaveLength(listBlocks(BASE).length + 1);
      expect(index).toBe(listBlocks(BASE).length);
      expect(compileErrors(source), def.id).toEqual([]);
    }
  });

  it("every block uses 8-point spacing and image blocks carry alt", () => {
    for (const def of BLOCK_PALETTE) {
      const { source } = addBlock(BASE, def.id);
      const added = listBlocks(source).at(-1);
      expect(added).toBeDefined();
      const issues = validateBlockProps({
        color: added?.style.COLOR,
        background: added?.style.BACKGROUND,
        padding: added?.style.PADDING,
        align: added?.style.ALIGN,
        alt: added?.imageAlt ?? undefined,
        hasImage: added?.hasImage,
      });
      expect(issues.filter((i) => i.level === "fail"), def.id).toEqual([]);
      if (added?.hasImage) expect(added.imageAlt?.trim()).not.toBe("");
    }
  });

  it("unknown block id throws naming the palette", () => {
    expect(() => builderBlock("nope")).toThrow(/Unknown Kelik Builder block "nope"/);
    expect(() => addBlock(BASE, "nope")).toThrow(/heading/);
  });
});

describe("block operations", () => {
  it("add inserts at the requested position and clamps out-of-range", () => {
    const first = addBlock(BASE, "heading", 0);
    expect(first.index).toBe(0);
    expect(listBlocks(first.source)[0]?.label).toContain("Your heading here");
    const clamped = addBlock(BASE, "text", 999);
    expect(clamped.index).toBe(listBlocks(BASE).length);
    expect(addBlock(BASE, "text", -5).index).toBe(0);
  });

  it("move reorders blocks both ways", () => {
    let source = addBlock(BASE, "heading").source;
    source = addBlock(source, "faq").source;
    const labels = listBlocks(source).map((b) => b.label);
    const moved = moveBlock(source, labels.length - 1, 0);
    expect(listBlocks(moved)[0]?.label).toContain("Common questions");
    const back = moveBlock(moved, 0, labels.length - 1);
    expect(listBlocks(back).map((b) => b.label)).toEqual(labels);
    expect(() => moveBlock(source, 0, 99)).toThrow(RangeError);
  });

  it("duplicate copies the block right after itself", () => {
    const source = addBlock(BASE, "testimonial").source;
    const at = listBlocks(source).length - 1;
    const dup = duplicateBlock(source, at);
    const blocks = listBlocks(dup);
    expect(blocks).toHaveLength(at + 2);
    expect(blocks[at + 1]?.label).toBe(blocks[at]?.label);
    expect(compileErrors(dup)).toEqual([]);
  });

  it("remove deletes exactly that block", () => {
    const source = addBlock(BASE, "countdown").source;
    const at = listBlocks(source).length - 1;
    const removed = removeBlock(source, at);
    expect(listBlocks(removed)).toHaveLength(at);
    expect(removed).not.toContain("COUNTDOWN");
    expect(() => removeBlock(source, 99)).toThrow(RangeError);
  });

  it("a full edit session round-trips through the .kelik source", () => {
    let source = BASE;
    for (const id of ["section", "columns", "pricing", "faq", "shop", "contact-map"]) {
      source = addBlock(source, id).source;
    }
    source = moveBlock(source, 1, 3);
    source = duplicateBlock(source, 2);
    source = removeBlock(source, 0);
    // Canonical form is stable: print(parse(print(parse(src)))).
    expect(roundTrip(roundTrip(source))).toBe(roundTrip(source));
    expect(compileErrors(source)).toEqual([]);
    const result = compile(source);
    expect(result.html).not.toBeNull();
    expect(verifyDocument(result.html ?? "").ok).toBe(true);
  });
});

describe("block properties", () => {
  it("applyBlockProps writes colour, spacing and alignment; empty removes", () => {
    const { source, index } = addBlock(BASE, "heading");
    const styled = applyBlockProps(source, index, {
      background: "#0B3D66",
      color: "#FFFFFF",
      padding: "64px 24px",
      align: "center",
    });
    const blockInfo = listBlocks(styled)[index];
    expect(blockInfo?.style.BACKGROUND).toBe("#0B3D66");
    expect(blockInfo?.style.COLOR).toBe("#FFFFFF");
    expect(blockInfo?.style.PADDING).toBe("64px 24px");
    expect(blockInfo?.style.ALIGN).toBe("center");
    expect(compileErrors(styled)).toEqual([]);

    const cleared = applyBlockProps(styled, index, { background: "", align: "" });
    expect(listBlocks(cleared)[index]?.style.BACKGROUND).toBeUndefined();
    expect(listBlocks(cleared)[index]?.style.ALIGN).toBeUndefined();
    expect(listBlocks(cleared)[index]?.style.COLOR).toBe("#FFFFFF");
  });

  it("setBlockImageAlt edits the first image alt and round-trips", () => {
    const { source, index } = addBlock(BASE, "image");
    const edited = setBlockImageAlt(source, index, "Florist arranging a bouquet");
    expect(listBlocks(edited)[index]?.imageAlt).toBe("Florist arranging a bouquet");
    expect(edited).toContain('ALT "Florist arranging a bouquet"');
    expect(compileErrors(edited)).toEqual([]);
  });

  it("setBlockImageAlt throws on a block with no image", () => {
    const { source, index } = addBlock(BASE, "text");
    expect(() => setBlockImageAlt(source, index, "x")).toThrow(/no image alt/);
  });
});

describe("undo / redo", () => {
  it("steps back and forward through edits", () => {
    const history = new BuilderHistory("v0");
    history.push("v1");
    history.push("v2");
    expect(history.canUndo).toBe(true);
    expect(history.undo()).toBe("v1");
    expect(history.undo()).toBe("v0");
    expect(history.undo()).toBeNull();
    expect(history.canRedo).toBe(true);
    expect(history.redo()).toBe("v1");
    expect(history.current).toBe("v1");
  });

  it("a new edit clears the redo stack; identical pushes are ignored", () => {
    const history = new BuilderHistory("v0");
    history.push("v1");
    history.push("v1");
    history.undo();
    expect(history.canRedo).toBe(true);
    history.push("v2");
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe("v0");
  });

  it("rapid pushes with the same coalesce key are one undo step", () => {
    const history = new BuilderHistory("v0");
    history.push("t", { coalesceKey: "text:0", now: 1000 });
    history.push("te", { coalesceKey: "text:0", now: 1200 });
    history.push("tex", { coalesceKey: "text:0", now: 1400 });
    expect(history.undo()).toBe("v0");
    expect(history.redo()).toBe("tex");
    // A different key, or a long pause, starts a new step.
    history.push("other", { coalesceKey: "text:1", now: 1500 });
    history.push("later", { coalesceKey: "text:1", now: 9000 });
    expect(history.undo()).toBe("other");
    expect(history.undo()).toBe("tex");
  });

  it("reset starts over (page switch / rollback)", () => {
    const history = new BuilderHistory("v0");
    history.push("v1");
    history.reset("fresh");
    expect(history.current).toBe("fresh");
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });

  it("undo restores the exact .kelik source of a block edit", () => {
    const history = new BuilderHistory(BASE);
    const added = addBlock(BASE, "gallery").source;
    history.push(added);
    expect(history.undo()).toBe(BASE);
    expect(history.redo()).toBe(added);
  });
});

describe("contrast validation (guarantees KL3051 bands)", () => {
  it("passes at 4.5:1 and above", () => {
    const verdict = contrastVerdict("#1F2937", "#FFFFFF");
    expect(verdict.level).toBe("pass");
    expect(verdict.ratio).toBeGreaterThanOrEqual(4.5);
  });

  it("warns between 3:1 and 4.5:1 (large text only)", () => {
    // #8A8A8A on white measures ~3.45:1.
    const verdict = contrastVerdict("#8A8A8A", "#FFFFFF");
    expect(verdict.level).toBe("warn");
    expect(verdict.ratio).toBeGreaterThanOrEqual(3);
    expect(verdict.ratio).toBeLessThan(4.5);
    expect(verdict.message).toContain("KL3051");
  });

  it("fails below 3:1 and on unmeasurable colours", () => {
    expect(contrastVerdict("#CCCCCC", "#FFFFFF").level).toBe("fail");
    const bad = contrastVerdict("not-a-colour", "#FFFFFF");
    expect(bad.level).toBe("fail");
    expect(bad.ratio).toBeNull();
  });

  it("validateBlockProps measures the effective pair with page defaults", () => {
    expect(validateBlockProps({ color: "#1F2937", background: "#FFFFFF" })).toEqual([]);
    const warn = validateBlockProps({ color: "#8A8A8A" });
    expect(warn).toHaveLength(1);
    expect(warn[0]?.level).toBe("warn");
    const fail = validateBlockProps({ background: "#1F2937" });
    expect(fail[0]?.level).toBe("fail");
    expect(fail[0]?.field).toBe("background");
  });
});

describe("spacing validation (8-point scale)", () => {
  it("the scale is multiples of 8", () => {
    for (const step of SPACING_SCALE) expect(step % 8).toBe(0);
  });

  it("parses and snaps padding values", () => {
    expect(parseSpacing("48px 24px")).toEqual([48, 24]);
    expect(parseSpacing("0")).toEqual([0]);
    expect(parseSpacing("10%")).toBeNull();
    expect(parseSpacing("")).toBeNull();
    expect(snapSpacing("50px 20px")).toBe("48px 24px");
    expect(snapSpacing("13px")).toBe("16px");
    expect(snapSpacing("1rem")).toBeNull();
  });

  it("on-scale padding passes, off-scale warns with the snapped value", () => {
    expect(validateBlockProps({ padding: "48px 24px" })).toEqual([]);
    const issues = validateBlockProps({ padding: "50px 20px" });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.level).toBe("warn");
    expect(issues[0]?.message).toContain('"48px 24px"');
  });

  it("malformed padding and alignment fail; missing alt fails", () => {
    expect(validateBlockProps({ padding: "lots" })[0]?.level).toBe("fail");
    expect(validateBlockProps({ align: "justify" })[0]?.level).toBe("fail");
    expect(validateBlockProps({ align: "center" })).toEqual([]);
    const alt = validateBlockProps({ hasImage: true, alt: "  " });
    expect(alt[0]?.level).toBe("fail");
    expect(alt[0]?.message).toContain("KL3014");
    expect(validateBlockProps({ hasImage: true, alt: "A photo" })).toEqual([]);
    expect(validateBlockProps({ hasImage: false })).toEqual([]);
  });
});

describe("save / publish gate / rollback", () => {
  it("save records versions, is idempotent, and tracks current", () => {
    let history = createVersionHistory();
    history = saveVersion(history, "v1", { now: new Date("2026-12-12T10:00:00Z") });
    expect(history.versions).toHaveLength(1);
    expect(history.currentId).toBe(1);
    const again = saveVersion(history, "v1");
    expect(again).toBe(history);
    history = saveVersion(history, "v2");
    expect(history.versions).toHaveLength(2);
    expect(history.currentId).toBe(2);
    expect(canRollback(history)).toBe(true);
  });

  it("rollback returns the previous saved source, then stops", () => {
    let history = createVersionHistory();
    expect(rollbackVersion(history)).toBeNull();
    history = saveVersion(history, "v1");
    expect(rollbackVersion(history)).toBeNull();
    history = saveVersion(history, "v2");
    history = saveVersion(history, "v3");
    const back = rollbackVersion(history);
    expect(back?.source).toBe("v2");
    const back2 = rollbackVersion(back?.history ?? history);
    expect(back2?.source).toBe("v1");
    expect(rollbackVersion(back2?.history ?? history)).toBeNull();
    expect(canRollback(back2?.history ?? history)).toBe(false);
  });

  it("publish gate passes only on clean compile + verify PASS + no failures", () => {
    expect(publishGate({ diagnostics: [], verifyOk: true, issues: [] }).ok).toBe(true);

    const compileFail = publishGate({
      diagnostics: [{ severity: "error", code: "KL3001", message: "boom" }],
      verifyOk: true,
      issues: [],
    });
    expect(compileFail.ok).toBe(false);
    expect(compileFail.reasons[0]).toContain("KL3001");

    expect(publishGate({ diagnostics: [], verifyOk: false, issues: [] }).ok).toBe(false);
    expect(publishGate({ diagnostics: [], verifyOk: null, issues: [] }).ok).toBe(false);

    const contrastFail = publishGate({
      diagnostics: [],
      verifyOk: true,
      issues: [{ level: "fail", field: "color", message: "Contrast 1.6:1" }],
    });
    expect(contrastFail.ok).toBe(false);
  });

  it("warnings publish but are named", () => {
    const gate = publishGate({
      diagnostics: [{ severity: "warning", code: "KL3051", message: "contrast" }],
      verifyOk: true,
      issues: [{ level: "warn", field: "padding", message: "off scale" }],
    });
    expect(gate.ok).toBe(true);
    expect(gate.warnings).toHaveLength(2);
  });

  it("publish marks the version only when the gate passes", () => {
    let history = saveVersion(createVersionHistory(), "v1");
    const blocked = publishVersion(history, "v2", {
      ok: false,
      reasons: ["nope"],
      warnings: [],
    });
    expect(blocked.published).toBe(false);
    expect(blocked.history).toBe(history);
    expect(blocked.history.publishedId).toBeNull();

    const done = publishVersion(history, "v2", { ok: true, reasons: [], warnings: [] });
    expect(done.published).toBe(true);
    history = done.history;
    expect(history.publishedId).toBe(history.currentId);
    expect(history.versions.at(-1)?.source).toBe("v2");
    expect(history.versions.at(-1)?.label).toBe("Published");
  });

  it("end to end: a built page passes the gate, a broken one does not", () => {
    let source = addBlock(BASE, "section").source;
    source = addBlock(source, "faq").source;
    const result = compile(source);
    const gate = publishGate({
      diagnostics: result.diagnostics,
      verifyOk: result.html !== null ? verifyDocument(result.html).ok : null,
      issues: listBlocks(source).flatMap((b) =>
        validateBlockProps({
          color: b.style.COLOR,
          background: b.style.BACKGROUND,
          padding: b.style.PADDING,
          align: b.style.ALIGN,
          alt: b.imageAlt ?? undefined,
          hasImage: b.hasImage,
        }),
      ),
    });
    expect(gate.ok).toBe(true);

    const broken = applyBlockProps(source, 1, { color: "#EEEEEE", background: "#FFFFFF" });
    const brokenGate = publishGate({
      diagnostics: compile(broken).diagnostics,
      verifyOk: true,
      issues: listBlocks(broken).flatMap((b) =>
        validateBlockProps({ color: b.style.COLOR, background: b.style.BACKGROUND }),
      ),
    });
    expect(brokenGate.ok).toBe(false);
    expect(brokenGate.reasons.join(" ")).toContain("Contrast");
  });
});

describe("imported MAIN-wrapped pages", () => {
  // The shape an imported design lands in: top bar, HEADER, the
  // content SECTIONs wrapped in a MAIN landmark, FOOTER. Every
  // section must be its own Builder block — not one giant MAIN block.
  const IMPORTED = [
    'PAGE "Imported"',
    "  HEAD",
    '    TITLE "Imported"',
    "  END HEAD",
    "  BODY",
    "    DIV",
    '      BACKGROUND "#0079B8"',
    '      COLOR "#FFFFFF"',
    '      P "Call us"',
    "    END",
    "    HEADER",
    "      NAV",
    '        ARIA "Main"',
    "        LINK",
    '          TEXT "Home"',
    '          URL "index.html"',
    "        END",
    "      END",
    "    END",
    "    MAIN",
    "      SECTION",
    '        BACKGROUND "#0B3D66"',
    '        COLOR "#FFFFFF"',
    '        H1 "Hero heading"',
    '        P "Hero supporting line."',
    "      END SECTION",
    "      SECTION",
    '        H2 "Services"',
    '        P "What we do."',
    "      END SECTION",
    "      SECTION",
    '        H2 "Latest news"',
    '        P "News line."',
    "      END SECTION",
    "    END",
    "    FOOTER",
    '      P "Copyright"',
    "    END",
    "  END BODY",
    "END PAGE",
    "",
  ].join("\n");

  it("lists each MAIN child section as its own block", () => {
    const blocks = listBlocks(IMPORTED);
    expect(blocks.map((b) => b.kind)).toEqual([
      "DIV", "HEADER", "SECTION", "SECTION", "SECTION", "FOOTER",
    ]);
    expect(blocks.map((b) => b.inMain)).toEqual([false, false, true, true, true, false]);
    expect(blocks[2]?.label).toBe("Hero heading");
    expect(blocks[2]?.style.BACKGROUND).toBe("#0B3D66");
    expect(compileErrors(IMPORTED)).toEqual([]);
  });

  it("edits hero text and one section background without touching the rest", () => {
    const hero = listBlocks(IMPORTED)[2];
    const heading = hero?.texts.find((t) => t.text === "Hero heading");
    expect(heading).toBeDefined();
    let source = setSectionText(IMPORTED, 2, heading?.path as string, "Edited hero heading");
    source = applyBlockProps(source, 3, { background: "#FFF3E0" });
    const blocks = listBlocks(source);
    expect(blocks[2]?.label).toBe("Edited hero heading");
    expect(blocks[3]?.style.BACKGROUND).toBe("#FFF3E0");
    expect(blocks[2]?.style.BACKGROUND).toBe("#0B3D66");
    expect(blocks[4]?.style.BACKGROUND).toBeUndefined();
    // The colour went on the section, not on MAIN itself.
    expect(source).not.toMatch(/MAIN\s*\n\s*BACKGROUND/);
    expect(compileErrors(source)).toEqual([]);
  });

  it("moves, duplicates and removes sections inside MAIN", () => {
    const moved = moveBlock(IMPORTED, 4, 2);
    expect(listBlocks(moved).map((b) => b.label)).toEqual([
      "Call us", "Home", "Latest news", "Hero heading", "Services", "Copyright",
    ]);
    expect(listBlocks(moved).every((b, i) => b.inMain === (i >= 2 && i <= 4))).toBe(true);

    const duplicated = duplicateBlock(IMPORTED, 3);
    expect(listBlocks(duplicated)).toHaveLength(7);
    expect(listBlocks(duplicated)[4]?.label).toBe("Services");
    expect(listBlocks(duplicated)[4]?.inMain).toBe(true);

    const removed = removeBlock(IMPORTED, 3);
    expect(listBlocks(removed).map((b) => b.label)).not.toContain("Services");
    expect(compileErrors(removed)).toEqual([]);
  });

  it("a palette block dropped before the FOOTER joins MAIN", () => {
    const footerIndex = listBlocks(IMPORTED).length - 1;
    const { source, index } = addBlock(IMPORTED, "heading", footerIndex);
    const blocks = listBlocks(source);
    expect(index).toBe(footerIndex);
    expect(blocks[index]?.label).toContain("Your heading here");
    expect(blocks[index]?.inMain).toBe(true);
    expect(blocks.at(-1)?.kind).toBe("FOOTER");
    expect(compileErrors(source)).toEqual([]);
  });

  it("landmarks never land inside MAIN when dragged into its range", () => {
    const moved = moveBlock(IMPORTED, 1, 4); // HEADER dragged deep into MAIN
    const blocks = listBlocks(moved);
    const header = blocks.find((b) => b.kind === "HEADER");
    expect(header?.inMain).toBe(false);
    expect(blocks[4]?.kind).toBe("HEADER");
    // In the source it sits at BODY level, after MAIN, before FOOTER.
    expect(moved.indexOf("HEADER")).toBeGreaterThan(moved.indexOf("MAIN"));
    expect(moved.indexOf("HEADER")).toBeLessThan(moved.indexOf("FOOTER"));
    expect(compileErrors(moved)).toEqual([]);
  });
});

describe("background-image sections and the publish gate", () => {
  it("white text over a background image does not false-fail contrast", () => {
    // Imported hero shape: COLOR #FFFFFF, BACKGROUNDIMAGE + OVERLAY,
    // no flat BACKGROUND. Defaulting the missing background to white
    // measured 1:1 and blocked publish on an unedited imported page.
    const issues = validateBlockProps({
      color: "#FFFFFF",
      background: undefined,
      backgroundImage: true,
    });
    expect(issues).toEqual([]);
    // Without the flag the same pair still fails, as it should.
    const flat = validateBlockProps({ color: "#FFFFFF", background: undefined });
    expect(flat.some((i) => i.level === "fail")).toBe(true);
  });
});
