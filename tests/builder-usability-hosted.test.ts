/**
 * Hosted Builder usability: the familiar drag-drop page-builder
 * moves an ordinary user expects, in plain English with no
 * competitor names in public copy.
 *
 * 1. Drag a palette block onto the live canvas with a visible drop
 *    line; click-to-add stays.
 * 2. Canvas section overlay handles on hover/selection: label
 *    chip, add section above/below, duplicate, delete, move
 *    up/down — wired to the same host.applyEdit / lib ops as the
 *    block list (one home per action, no second model).
 * 3. Click a photo in the canvas to select it; Block settings
 *    shows a prominent Replace photo panel (host upload when the
 *    shell provides one, otherwise photo link + pick from project).
 * 4. Inline text editing stays single-click select, double-click
 *    edit, with an in-canvas hint after selecting words.
 * 5. Empty page shows a simple start card on the canvas: describe
 *    your business / import from a website URL. The hosted shell
 *    provides the callbacks and runs them locally (no server):
 *    describe builds sections from the owner's words, import
 *    fetches directly and honestly reports the usual browser
 *    block with a paste-the-HTML fallback.
 * 6. Hosted theme gallery stays in sync with src/studio/themes.ts
 *    (structure/fonts/colours), cards show each layout, preview
 *    comes before apply with an English risk confirm, and content
 *    is preserved. Photo upload stores a project asset locally.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  addBlock,
  duplicateBlock,
  listBlocks,
  moveBlock,
  removeBlock,
} from "../src/builder/kelik-builder.js";
import { blankPageSource, setSectionText } from "../src/builder/studio-core.js";
import { THEME_PRESETS } from "../src/studio/themes.js";

const builder = readFileSync("studio/builder.js", "utf8");
const builderCss = readFileSync("studio/builder.css", "utf8");
const app = readFileSync("studio/app.js", "utf8");

describe("hosted Builder usability — copy rules", () => {
  it("names no competitor in Builder copy or styles", () => {
    for (const source of [builder, builderCss]) {
      expect(source).not.toMatch(/elementor|wordpress|gutenberg|wix|squarespace|webflow|divi/i);
    }
  });

  it("uses no emoji icons in the new canvas chrome", () => {
    expect(builder).toContain("kelik-canvas-bar");
    expect(builder).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });
});

describe("drag palette block onto the live canvas", () => {
  it("keeps click-to-add and adds a canvas drop line", () => {
    expect(builder).toContain("Drag a block onto the page where you want it");
    expect(builder).toContain("click a palette block to add it after the selected block");
    expect(builder).toContain('btn.addEventListener("click"');
    expect(builder).toContain("kelik-drop-line");
    expect(builder).toContain("Add ${def ? def.name : \"block\"} here");
    expect(builder).toContain('doc.addEventListener("dragover"');
    expect(builder).toContain('doc.addEventListener("drop"');
    expect(builder).toContain("insertAt(blockId, at)");
  });

  it("inserts at the dropped position, above and below", () => {
    const base = addBlock(blankPageSource("Drop Test"), "heading").source;
    const count = listBlocks(base).length;
    const above = addBlock(base, "text", 0).source;
    const below = addBlock(base, "text", count).source;
    expect(listBlocks(above)).toHaveLength(count + 1);
    expect(listBlocks(above)[0].label).not.toContain("heading");
    expect(listBlocks(below)[count].label).not.toContain("heading");
    expect(listBlocks(below)[count - 1].label).toContain("heading");
    expect(compile(above).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("canvas section overlay handles", () => {
  it("shows a label chip plus add/move/duplicate/delete on hover and selection", () => {
    expect(builder).toContain("kelik-canvas-chip");
    for (const act of ["add-above", "add-below", "up", "down", "dup", "del"]) {
      expect(builder).toContain(`btn("${act}"`);
    }
    expect(builder).toContain("Add a section above this block");
    expect(builder).toContain("Add a section below this block");
    expect(builder).toContain("Delete this block (Undo brings it back)");
    expect(builder).toContain("hoverIndex");
    expect(builder).toContain("isSelected || hoverIndex === i");
  });

  it("wires handles to the existing block actions, not a second model", () => {
    expect(builder).toContain("blockAction(actBtn.dataset.canvasAct, i)");
    expect(builder).toContain('action === "add-above"');
    expect(builder).toContain('insertAt("section", index)');
    expect(builder).toContain('insertAt("section", index + 1)');
  });

  it("move/duplicate/delete behind the handles behave", () => {
    let source = addBlock(blankPageSource("Handles Test"), "heading").source;
    source = addBlock(source, "text").source;
    const count = listBlocks(source).length;
    const last = count - 1;
    const moved = moveBlock(source, last, 0);
    expect(listBlocks(moved)[0].label).toBe(listBlocks(source)[last].label);
    const duped = duplicateBlock(source, 0);
    expect(listBlocks(duped)).toHaveLength(count + 1);
    const removed = removeBlock(duped, 0);
    expect(listBlocks(removed)).toHaveLength(count);
  });
});

describe("click a photo, replace it from Block settings", () => {
  it("matches canvas images by src so the click selects the photo", () => {
    expect(builder).toContain('(cand.getAttribute("src") ?? "") === label');
    expect(builder).toContain("Click to select this photo");
    expect(builder).toContain("Photo selected \\u2014 use Replace photo in Block settings");
  });

  it("shows one prominent Replace photo panel, no duplicate Source field", () => {
    expect(builder).toContain("Replace photo");
    expect(builder).toContain("data-replace-photo-url");
    expect(builder).toContain("Use this photo");
    expect(builder).toContain("data-replace-photo-pick");
    expect(builder).toContain("Or pick a photo in this project");
    // The generic text list drops SOURCE when the panel owns it.
    expect(builder).toContain('!(photo && t.path.endsWith("#prop:SOURCE"))');
    // File picker only when the shell really provides an upload.
    expect(builder).toContain('typeof host.uploadPhoto === "function"');
    expect(builder).toContain("Choose from your computer");
    expect(builderCss).toContain(".replace-photo");
  });

  it("replacing the photo source compiles clean", () => {
    const source = addBlock(blankPageSource("Photo Test"), "image").source;
    const block = listBlocks(source).find((b) =>
      b.texts.some((t) => t.path.endsWith("#prop:SOURCE")));
    expect(block).toBeTruthy();
    const photoPath = block!.texts.find((t) => t.path.endsWith("#prop:SOURCE"))?.path;
    expect(photoPath).toBeTruthy();
    const next = setSectionText(source, block!.index, photoPath!, "https://example.com/new-photo.jpg");
    expect(next).toContain("https://example.com/new-photo.jpg");
    expect(compile(next).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("inline text editing discoverability", () => {
  it("keeps single-click select and double-click edit, with a hint", () => {
    expect(builder).toContain("Double-click to edit these words");
    expect(builder).toContain("kelik-edit-hint");
    expect(builder).toContain('el.addEventListener("dblclick"');
    expect(builder).toContain("applyInlineTextEdit");
    expect(builder).toContain("double-click words to edit them");
  });
});

describe("empty-canvas start card", () => {
  it("offers describe-your-business and import-from-URL on the canvas", () => {
    expect(builder).toContain("data-kelik-start-card");
    expect(builder).toContain("Describe your business");
    expect(builder).toContain("Build from my description");
    expect(builder).toContain("Import from a website URL");
    expect(builder).toContain("Import this website");
    expect(builder).toContain("Add a heading to start");
  });

  it("uses host callbacks when present, otherwise stays honest", () => {
    expect(builder).toContain('typeof host.startFromDescription === "function"');
    expect(builder).toContain('typeof host.importFromUrl === "function"');
    expect(builder).toContain("kelik-builder-start-");
    expect(builder).toContain("nothing was imported");
    expect(builder).toContain("Importing another website is not available in this hosted copy yet");
    // Description routes to the shell's existing brief form.
    expect(builder).toContain('document.querySelector("#briefBtn")');
  });

  it("accepts a palette drop on the empty page", () => {
    expect(builder).toContain("kelik-start-drop");
    expect(builder).toContain("insertAt(blockId, 0)");
  });
});

describe("hosted theme gallery syncs with themes.ts", () => {
  it("embeds the exact presets: structure, fonts, colours, tracking", () => {
    const match = /const THEME_PRESETS = (\[[\s\S]*?\]);\n\n\/\*\* Structure/.exec(app);
    expect(match).toBeTruthy();
    expect(JSON.parse(match![1])).toEqual(JSON.parse(JSON.stringify(THEME_PRESETS)));
  });

  it("cards show distinct layout, header, sections and typography", () => {
    expect(app).toContain("themeMockHtml");
    expect(app).toContain("theme-mock-header");
    expect(app).toContain("st.homepageSections.map");
    expect(app).toContain("themeFontName(preset.fonts.heading)");
    expect(app).toContain("themeMediaBackground(preset)");
    // Bundled artwork on every card + installed into the project on apply.
    expect(app).toContain("./themes/${preset.id}-hero.svg");
    expect(app).toContain("./themes/${preset.id}-detail.svg");
    expect(app).toContain("installThemeArtwork(preset)");
    expect(builderCss).toContain(".theme-mock");
    expect(builderCss).toContain(".theme-mock-img");
    expect(builderCss).toContain(".theme-preview-panel");
    // Internal structure ids are build data: never rendered as text.
    for (const leak of ["esc(st.header.style)", "esc(st.hero.type)", "esc(st.shop.layout)",
      "esc(st.blog.layout)", "esc(st.footer.style)", "esc(st.image.treatment)", "<li>${esc(sec)}</li>"]) {
      expect(app, leak).not.toContain(leak);
    }
    expect(app).toContain("themeSectionLabel(sec)");
  });

  it("previews before apply, with English risk confirm and content note", () => {
    expect(app).toContain('data-preview-theme="${preset.id}"');
    expect(app).toContain("Preview on my page");
    expect(app).toContain("previewThemeOnPage");
    expect(app).toContain("nothing saved yet");
    expect(app).toContain("Risk warning: applying");
    expect(app).toContain("other pages are never reordered");
    expect(app).toContain("Content preserved:");
    expect(app).toContain("applyThemePresetConfirmed");
    expect(app).toContain("riskConfirm(`Apply the \"${preset.name}\" theme?`");
  });

  it("apply rewrites the full STYLE personality, never the content", () => {
    expect(app).toContain('FONT "${preset.fonts.heading}"');
    expect(app).toContain('FONT "${preset.fonts.body}"');
    expect(app).toContain("themeChromeColours(preset)");
    expect(app).toContain("st.typography.headingTransform");
    expect(app).toContain("themeOnBrand(preset)");
    // No first-family truncation of the font stack.
    expect(app).not.toContain('preset.fonts.body.split(",")[0]');
  });
});

describe("hosted shell provides the Builder callbacks locally", () => {
  it("wires upload, describe, URL import and paste-HTML import", () => {
    expect(app).toContain("uploadPhoto: (file) => uploadPhotoToProject(file)");
    expect(app).toContain("startFromDescription: (text) => startPageFromDescription(text)");
    expect(app).toContain("importFromUrl: (url) => importPageFromUrl(url)");
    expect(app).toContain("importFromHtml: (html, url) => importPageFromHtml(html, url)");
    expect(builder).toContain('typeof host.importFromHtml === "function"');
    expect(builder).toContain("Or paste the page HTML");
    expect(builder).toContain("Import pasted HTML");
    expect(builder).toContain("data-start-status");
  });

  it("describe builds sections from the owner's words only", () => {
    expect(app).toContain("function startPageFromDescription");
    expect(app).toContain("describedFacts");
    expect(app).toContain("Built ${sections.length} section");
    expect(app).toContain("No services were named");
    expect(app).toContain("fillCurrentPage");
    // Existing chrome/shop/form survive a fill.
    expect(app).toContain('extractBodyBlock(source, "SHOP")');
    expect(app).toContain('extractBodyBlock(source, "HEADER")');
  });

  it("URL import fetches directly and reports the browser block honestly", () => {
    expect(app).toContain("await fetch(url.href");
    expect(app).toContain("most websites block other websites from reading them");
    expect(app).toContain("Nothing was imported");
    expect(app).toContain("new DOMParser()");
    expect(builder).toContain("scripts and styling never carry over");
    expect(builder).toContain("this hosted copy has no server");
  });

  it("photo upload stores a project asset, exported as a real file", () => {
    expect(app).toContain("async function uploadPhotoToProject");
    expect(app).toContain("assets/${base}.${ext}");
    expect(app).toContain("kept in this browser copy and included when you export");
    expect(app).toContain('encoding: "base64"');
    expect(app).toContain("previewHtmlWithAssets");
    expect(app).toContain("storage is full");
    expect(builder).toContain("kept as a project asset in this browser copy");
  });
});
