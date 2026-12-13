/**
 * Builder canvas (both Studios): the page must show at its true
 * device width (1280/768/390) scaled to fit the canvas — full
 * width visible, never squashed into the centre column or
 * clipped at the edges — with zoom controls (fit / − / + / 100%)
 * and a scrolling canvas wrap when zoomed past fit.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const editorJs = readFileSync("editor/ui/admin.js", "utf8");
const editorCss = readFileSync("editor/ui/admin.css", "utf8");
const hostedJs = readFileSync("studio/app.js", "utf8");
const hostedCss = readFileSync("studio/studio.css", "utf8");

describe("editor Studio builder canvas", () => {
  it("keeps true device widths and scales to fit by default", () => {
    expect(editorJs).toContain('device === "tablet" ? "768px"');
    expect(editorJs).toContain('"390px"');
    expect(editorJs).toContain('"1280px"');
    expect(editorJs).toContain('var canvasZoom = "fit"');
    expect(editorJs).toContain("function layoutCanvas()");
    expect(editorJs).toContain('preview.style.transform = "scale(" + canvasScale + ")"');
    expect(editorJs).toContain('preview.style.maxWidth = "none"');
    // Device switches reset to fit so the whole width shows.
    expect(editorJs).toContain('device = "desktop"; canvasZoom = "fit"');
    expect(editorJs).toContain('device = "phone"; canvasZoom = "fit"');
  });

  it("has zoom controls: out, fit label, in, 100%", () => {
    expect(editorJs).toContain('"Canvas zoom"');
    expect(editorJs).toContain("stepCanvasZoom(-1)");
    expect(editorJs).toContain("stepCanvasZoom(1)");
    expect(editorJs).toContain('canvasZoom = canvasZoom === "fit" ? 1 : "fit"');
    expect(editorJs).toContain('text: "100%"');
  });

  it("canvas wrap scrolls and fills the available height", () => {
    expect(editorCss).toContain(".builder-canvas-stage { position: relative; }");
    expect(editorCss).toMatch(/\.builder-canvas-wrap \{[^}]*overflow: auto/);
    expect(editorCss).toMatch(/\.builder-canvas-wrap \{[^}]*height: calc\(100dvh - 330px\)/);
    expect(editorCss).toMatch(/\.builder-canvas \.builder-preview \{[^}]*max-width: none/);
    expect(editorCss).toMatch(/\.builder-canvas \.builder-preview \{[^}]*transform-origin: 0 0/);
  });

  it("drop-line maths accounts for the canvas scale", () => {
    expect(editorJs).toContain("(clientY - rect.top) / canvasScale");
    expect(editorJs).toContain("spot.lineY * canvasScale");
  });
});

describe("hosted Studio builder canvas", () => {
  it("keeps true device widths and scales to fit by default", () => {
    expect(hostedJs).toContain("const CANVAS_WIDTHS = { desktop: 1280, tablet: 768, mobile: 390 }");
    expect(hostedJs).toContain('let canvasZoom = "fit"');
    expect(hostedJs).toContain("function layoutCanvas()");
    expect(hostedJs).toContain("els.preview.style.transform = `scale(${canvasScale})`");
    expect(hostedJs).toContain('els.preview.style.maxWidth = "none"');
    expect(hostedJs).toContain('canvasZoom = "fit"; // whole page width visible');
  });

  it("has zoom controls: out, fit label, in, 100%", () => {
    expect(hostedJs).toContain('data-zoom="out"');
    expect(hostedJs).toContain('data-zoom="fit"');
    expect(hostedJs).toContain('data-zoom="in"');
    expect(hostedJs).toContain('data-zoom="100"');
  });

  it("canvas wrap scrolls, fills the panel, and never flex-clips", () => {
    expect(hostedCss).toContain(".canvas-stage { position: relative; }");
    expect(hostedCss).toMatch(/\.preview-wrap \{[^}]*overflow: auto/);
    expect(hostedCss).toMatch(/\.preview-wrap \{[^}]*flex: 1/);
    expect(hostedCss).not.toContain("justify-content: center; padding: 16px");
    expect(hostedCss).not.toContain('.preview-wrap[data-bp="tablet"] iframe { width: 768px; max-width: 100%; }');
    expect(hostedCss).toMatch(/\.preview-wrap iframe \{[^}]*max-width: none/);
    expect(hostedCss).toMatch(/\.preview-wrap iframe \{[^}]*transform-origin: 0 0/);
  });
});
