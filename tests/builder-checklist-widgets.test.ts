/**
 * Builder checklist widgets (docs/BUILDER-CHECKLIST.md): popup,
 * icon-box, counter, progress-bar, price-list, call-to-action,
 * animated-headline, share-buttons and login-form.
 *
 * Each block is built only from language constructs that already
 * exist (MODAL + ONCLICK OPEN, COUNTER, EFFECT REVEAL WORDS,
 * ONCLICK SHARE, FORM) or plain styled containers (progress bar,
 * price list). Honest limits are pinned in the descriptions: the
 * popup opens on click or automatic triggers, the animated headline reveals words
 * but does not rotate them, and the login form posts to the
 * owner's own endpoint — the page does not check passwords.
 * Placeholders invent no prices or facts.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  BLOCK_PALETTE,
  addBlock,
  builderBlock,
  listBlocks,
} from "../src/builder/kelik-builder.js";
import { blankPageSource } from "../src/builder/studio-core.js";

const NEW_IDS = [
  "popup",
  "icon-box",
  "counter",
  "progress-bar",
  "price-list",
  "call-to-action",
  "animated-headline",
  "share-buttons",
  "login-form",
] as const;

const BASE = blankPageSource("Builder Checklist Widgets Test");

function diagnosticsFor(id: string) {
  const { source } = addBlock(BASE, id);
  return { source, diagnostics: compile(source).diagnostics };
}

describe("builder checklist widgets", () => {
  it("offers every added block exactly once", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    for (const id of NEW_IDS) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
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

  it("each block adds no warnings of its own", () => {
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
      expect(warnings, id).toEqual([]);
    }
  });

  it("no placeholder invents a price", () => {
    for (const id of NEW_IDS) {
      expect(builderBlock(id).source, id).not.toMatch(/[£$€]\s?\d/);
    }
    // The price list says so in words instead of showing a figure.
    expect(builderBlock("price-list").source).toContain("Your price");
    // Counter figures are labelled as placeholders to replace.
    expect(builderBlock("counter").source).toContain("Replace with your real total");
    expect(builderBlock("counter").description).toMatch(/real numbers/i);
  });

  it("every image carries alt text", () => {
    for (const id of NEW_IDS) {
      const { source } = builderBlock(id);
      const images = source.match(/^\s*IMAGE$/gm)?.length ?? 0;
      const alts = source.match(/^\s*ALT "[^"]+"$/gm)?.length ?? 0;
      expect(alts, id).toBe(images);
    }
    const { source } = addBlock(BASE, "icon-box");
    const added = listBlocks(source).at(-1);
    expect(added?.hasImage).toBe(true);
    expect(added?.imageAlt?.trim()).not.toBe("");
  });

  it("uses the language construct each block is named for", () => {
    const expected: Record<string, string[]> = {
      popup: ['ONCLICK "OPEN popup"', 'MODAL "popup"', "TITLE", "CLOSE"],
      "icon-box": ["COLUMNS", "IMAGE", "ALT", "H3"],
      counter: ['COUNTER "100"', "LABEL", "SUFFIX"],
      "progress-bar": ['WIDTH "75%"', 'TEXT "75%"', 'WIDTH "40%"', 'TEXT "40%"'],
      "price-list": ['JUSTIFY "space-between"', "BORDERBOTTOM", "Your price"],
      "call-to-action": ["EFFECT GRADIENT", "H2", "Get started"],
      "animated-headline": ["EFFECT REVEAL WORDS", "H2"],
      "share-buttons": ['ONCLICK "SHARE"', "mailto:?", "https://wa.me/?text="],
      "login-form": ["FORM", 'TYPE "EMAIL"', 'TYPE "PASSWORD"', 'ACTION "SUBMIT_FORM"'],
    };
    for (const [id, needles] of Object.entries(expected)) {
      for (const needle of needles) {
        expect(builderBlock(id).source, `${id} should contain ${needle}`).toContain(needle);
      }
    }
  });

  it("descriptions state the honest limits", () => {
    // Popup: click plus automatic triggers with frequency rules.
    expect(builderBlock("popup").description).toMatch(/automatic triggers/i);
    expect(builderBlock("popup").description).toMatch(/exit intent/i);
    // Animated headline: word reveal, not rotating words.
    expect(builderBlock("animated-headline").description).toMatch(/do not rotate/i);
    // Login form: posts to the owner's endpoint; no password check here.
    expect(builderBlock("login-form").description).toMatch(/your own sign-in endpoint/i);
    expect(builderBlock("login-form").description).toMatch(/does not check passwords/i);
    expect(builderBlock("login-form").source).toContain("https://example.com/api/login");
  });

  it("popup renders a dialog wired to its trigger button", () => {
    const { source } = addBlock(BASE, "popup");
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("<dialog");
    expect(result.html).toContain("Popup heading");
    expect(result.html).toContain("Open popup");
  });

  it("counter and progress percentages render as static text", () => {
    const counter = compile(addBlock(BASE, "counter").source);
    expect(counter.html).toContain("100");
    expect(counter.html).toContain("Replace with your real total");
    const progress = compile(addBlock(BASE, "progress-bar").source);
    expect(progress.html).toContain("75%");
    expect(progress.html).toContain("40%");
  });
});
