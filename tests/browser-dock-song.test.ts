import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { bestVideoElement, titleScore } = require("../desktop/step-browser.cjs");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

const resultsSnap = { url: "https://www.youtube.com/results", title: "results", text: "",
  elements: [
    { id: "e1", tag: "a", role: "link", name: "Phonics Song for Kids - ABC", text: "Phonics Song for Kids - ABC" },
    { id: "e2", tag: "a", role: "link", name: "Pasoori - Ali Sethi x Shae Gill (Official Audio)", text: "Pasoori - Ali Sethi x Shae Gill (Official Audio)" },
  ] };

describe("song title verify (step-by-step result click)", () => {
  it("rejects kids phonics, picks matching title", () => {
    const pick = bestVideoElement(resultsSnap, "Pasoori");
    expect(pick.id).toBe("e2");
    expect(pick.name).toContain("Pasoori");
  });
  it("no title match returns null (honest stop, no wrong click)", () => {
    expect(bestVideoElement(resultsSnap, "Tum Hi Ho")).toBeNull();
  });
  it("kids song allowed when asked", () => {
    expect(bestVideoElement(resultsSnap, "phonics song kids")?.id).toBe("e1");
    expect(titleScore("Home", "home song")).toBe(-1);
  });
});

describe("browser panel dock", () => {
  it("panel never covers settings/chat, reflows on navigation", () => {
    // Stable size: one fraction on every page (Settings no
    // longer shrinks the panel), chat keeps >=360px.
    expect(main).toContain("Math.min(browserPanelWidth, 0.58)");
    expect(main).toContain("w - 360");
    expect(main).not.toContain("0.42)");
    expect(main).toContain('webContents.on("did-finish-load", () => layoutBrowserPanel())');
    expect(main).toContain("--kelik-panel-w");
  });
});
