import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const overlay = require("../desktop/overlay.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Kelik icon = mascot head (Zain 2026-12-18)", () => {
  it("pill shows inline mascot icon in every mode, no image file", () => {
    for (const mode of ["listening", "working", "paused"]) {
      const html = overlay.buildOverlayHtml({ mode, step: "x", taskId: 1 });
      expect(html).toContain('class="mascot"');
      expect(html).toContain('aria-label="Kelik"');
      expect(html).toContain("#ff7a59"); // headphones
      expect(html).not.toContain("<img");
      expect(html).not.toContain("head.png");
    }
  });
  it("header + call: centred mascot, no man avatar, listening rings", () => {
    for (const p of ["../src/agent/voice-interface.ts", "../desktop/voice-interface.js"]) {
      const s = read(p);
      expect(s).not.toContain("kelikAvatar");
      expect(s).toContain('id="mascot" data-state="idle"');
      expect(s).toContain('#mascot[data-state="listening"] .rings');
      expect(s).toContain('id="callTopBtn"');
    }
  });
  it("main.cjs passes no avatar image to the pill (packaged-safe)", () => {
    const main = read("../desktop/main.cjs");
    expect(main).not.toContain("avatar/head.png");
    expect(main).not.toContain("mascotUrl");
  });
});
