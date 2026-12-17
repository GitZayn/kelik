import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// Zain PC 2026-12-16 17:27 "kuch bhi nhi fix howa": the live
// 3.20.63 installers were built from the old tag, before the
// ad/Jhol/Facebook fixes. 3.20.64 bundles everything from
// current code; these guards keep the fixes in the bundle.
describe("3.20.71 bundle guards (was 3.20.65, bumped 2026-12-17)", () => {
  it("ad-skip recovery never scrolls the page", () => {
    const s = read("../desktop/step-browser.cjs");
    expect(s).toContain("opts.noScroll");
    expect(s).toContain('noScroll: true });');
  });
  it("extension click-by-label never scroll-hunts skip/search", () => {
    const s = read("../extension/content.js");
    expect(s).toContain("const noHunt = /skip|search/i");
    expect(s).not.toContain('behavior: "smooth"');
  });
  it("versions bundled together", () => {
    expect(read("../package.json")).toContain('"version": "3.20.71"');
    expect(read("../desktop/package.json")).toContain('"version": "3.20.71"');
    expect(read("../extension/manifest.json")).toContain('"version": "1.6.5"');
  });
});
