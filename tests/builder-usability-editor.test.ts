/**
 * Builder usability (editor UI): drag a palette block onto the
 * canvas with a drop line, a selected-section toolbar above the
 * canvas, a prominent Replace photo card, an empty-page start
 * card wired to the real describe-page / import-url ops, theme
 * cards with structure summary + preview-before-apply, and a
 * tablet preview width. Static checks over the
 * shipped editor assets — the ops themselves are covered by the
 * builder op tests; this pins the wiring ordinary users touch.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const JS = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../editor/ui/admin.css", import.meta.url), "utf8");

describe("builder usability editor wiring", () => {
  it("admin.js parses clean (no unescaped-quote white page)", () => {
    expect(() => new Script(JS)).not.toThrow();
  });

  it("palette tiles drag onto the canvas and tap-to-add still works", () => {
    expect(JS).toContain('draggable: "true"');
    expect(JS).toContain('tile.addEventListener("dragstart"');
    expect(JS).toContain('tile.addEventListener("dragend"');
    // Shield over the iframe so dragover/drop reach the editor page.
    expect(JS).toContain("builder-drop-shield");
    expect(JS).toContain('canvasWrap.addEventListener("dragover"');
    expect(JS).toContain('canvasWrap.addEventListener("drop"');
    expect(JS).toContain("builder-drop-line");
    expect(JS).toContain("dropIndexFor");
    // Drop inserts at the pointed index through the existing add op.
    expect(JS).toContain('op({ op: "add", blockId: b.id, to: index }');
    expect(JS).toContain("addPaletteBlock(b, selected >= 0 ? selected + 1 : data.blocks.length)");
    expect(CSS).toContain(".builder-drop-line");
    expect(CSS).toContain(".builder-drop-shield");
  });

  it("selected section gets a toolbar above the canvas", () => {
    expect(JS).toContain("builder-section-bar");
    for (const label of ["Add above", "Add below", "Duplicate", "Move up", "Move down", "Delete"]) {
      expect(JS, label).toContain(`sectionButton("${label}"`);
    }
    expect(JS).toContain('op({ op: "duplicate", index: selected }');
    expect(JS).toContain('op({ op: "move", index: from, to: from - 1 }');
    expect(JS).toContain('op({ op: "move", index: from, to: from + 1 }');
    expect(JS).toContain('op({ op: "remove", index: selected }');
    // Section bar sits in the canvas card, before the preview wrap.
    const barAt = JS.indexOf("sectionBar,\n          startHolder,\n          canvasWrap,");
    expect(barAt).toBeGreaterThan(-1);
    expect(CSS).toContain(".builder-section-bar");
  });

  it("clicking a photo leads with Replace photo (media, upload, URL)", () => {
    expect(JS).toContain("builder-replace-photo");
    expect(JS).toContain('text: "Replace photo"');
    expect(JS).toContain("mediaPicker(function (m) { replaceWith(m.path); })");
    expect(JS).toContain('siteApi("/media/upload"');
    expect(JS).toContain('"Upload a new photo", uploadInput');
    expect(JS).toContain('text: "Use this photo"');
    expect(JS).toContain("#prop:SOURCE$");
    expect(CSS).toContain(".builder-replace-photo");
  });

  it("empty page describe + import call the real builder ops", () => {
    expect(JS).toContain("builder-start-card");
    expect(JS).toContain('text: "Describe your business"');
    expect(JS).toContain('text: "Import a website"');
    expect(JS).toContain("if (data.blocks.length) return;");
    expect(CSS).toContain(".builder-start-card");
    expect(CSS).toContain(".builder-start-note");
    // The honest-not-built placeholder is gone: both options POST
    // builder/op (op() adds the file) with the backend's fields.
    expect(JS).not.toContain("is not built yet");
    const start = JS.slice(JS.indexOf("function drawStartCard"), JS.indexOf("function drawTools"));
    expect(start).toContain('{ op: "describe-page", description: desc.value.trim() }');
    expect(start).toContain('{ op: "import-url", url: value }');
    // Describe builds THIS page now — no detour to a new website.
    expect(start).not.toContain('state.view = "create"');
    expect(start).not.toContain("creates a new website");
    // Busy state while the op runs, inputs locked with it.
    expect(start).toContain("setBusy(true, btn, busyText)");
    expect(start).toContain("descBtn.disabled = busy");
  });

  it("simple-start KE-RISK previews, then resends riskConfirmed", () => {
    const start = JS.slice(JS.indexOf("function drawStartCard"), JS.indexOf("function drawTools"));
    expect(start).toContain('r.code === "KE-RISK"');
    // Preview shown before anything is replaced, warnings included.
    expect(start).toContain("Preview ready");
    expect(start).toContain("previewLines(r.fill)");
    expect(start).toContain("showFillWarnings(r.fill, note)");
    // English risk confirm carrying the server's own message;
    // confirming resends the same op confirmed, cancelling is
    // the modal's safe default and writes nothing.
    expect(start).toContain("riskConfirm({");
    expect(start).toContain("risks: [r.message ||");
    expect(start).toContain("Risk warning: this replaces the page's current content");
    expect(start).toContain("Object.assign({}, body, { riskConfirmed: true })");
  });

  it("simple-start shows KE-IMPORT verbatim and fill.warnings", () => {
    const start = JS.slice(JS.indexOf("function drawStartCard"), JS.indexOf("function drawTools"));
    // Server error shown exactly as written, next to the form —
    // op() stays quiet so it is not duplicated or reworded.
    expect(start).toContain("KE-IMPORT");
    expect(start).toContain("{ quietError: true }");
    expect(start).toContain('alertBox("bad",\n              (r && (r.error || r.message))');
    expect(JS).toContain("!(opts && opts.quietError)");
    // fill.warnings surface on success too, under the success
    // message (the start card itself redraws away).
    expect(start).toContain("fill.warnings");
    expect(start).toContain('alertBox("warn", warning)');
    expect(start).toContain("showFillWarnings(r.fill, msg)");
  });

  it("theme cards show API structure and preview before apply", () => {
    // Structure summary comes from API data only.
    expect(JS).toContain("function structureLines(source)");
    expect(JS).toContain("source.structureSummary");
    expect(JS).toContain("var st = source.structure;");
    expect(JS).toContain("st.homepageSections");
    expect(JS).toContain("structureNode(preset)");
    expect(CSS).toContain(".theme-structure");
    // Preview button opens a full-size preview; applying from
    // the card or the preview still goes through the existing
    // English risk confirmation before any apply POST.
    expect(JS).toContain('text: "Preview"');
    expect(JS).toContain("function previewTheme(preset, isCurrent)");
    expect(JS).toContain('"/themes/preview/" + encodeURIComponent(preset.id)');
    expect(JS).toContain("theme-frame-large");
    expect(CSS).toContain(".theme-preview-large");
    const themes = JS.slice(JS.indexOf("function renderThemes"), JS.indexOf("/* ---------- Builder"));
    expect(themes).toContain("riskConfirm({");
    expect(themes).toContain("body.riskConfirmed = true;");
    expect(themes).toContain('siteApi("/themes/apply"');
    // Imported themes get the same structure summary by their preview.
    expect(JS).toContain("structureNode(r.manifest ? { structure: r.manifest.structure } : null)");
  });

  it("tablet preview width sits between computer and phone", () => {
    expect(JS).toContain('text: "Tablet"');
    expect(JS).toContain('device === "tablet" ? "768px"');
    expect(JS).toContain("[desktopBtn, tabletBtn, phoneBtn]");
    expect(JS).toContain('["desktop", "tablet", "phone"]');
  });

  it("public copy names no competitor", () => {
    for (const name of ["WordPress", "Elementor", "Wix", "Squarespace", "Webflow", "Gutenberg"]) {
      expect(JS, name).not.toContain(name);
      expect(CSS, name).not.toContain(name);
    }
  });
});
