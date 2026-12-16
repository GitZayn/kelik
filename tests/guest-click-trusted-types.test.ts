/**
 * Live app bug 2026-12-15: decision loop saw the YouTube
 * search box in the snapshot but click failed in the Electron
 * guest. Root cause: YouTube Trusted Types CSP blocks
 * innerHTML; kelikEnsureCursor threw before el.click().
 * Also: framesInSubtree is a property, merge re-id broke the
 * frame registry lookup, alternate route downgraded play-song
 * to open-website (learning label), Google Images opened
 * google.com, and a fetch abort claimed "local app not
 * connected".
 */
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alternatePlanFor } from "../src/agent/learning.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { buildClickByIdScript, buildTypeByIdScript, mergeSnapshots } =
  require("../desktop/click-finder.cjs");

describe("guest click under Trusted Types", () => {
  it("click/type scripts never use innerHTML (cursor is DOM-built)", () => {
    expect(buildClickByIdScript("e3")).not.toContain("innerHTML");
    expect(buildTypeByIdScript("e3", "Odnogo song", {}))
      .not.toContain("innerHTML");
    expect(buildClickByIdScript("e3")).toContain("createElementNS");
  });
  it("extension + main guest cursor scripts avoid innerHTML", () => {
    const ext = readFileSync("extension/content.js", "utf8");
    const main = readFileSync("desktop/main.cjs", "utf8");
    expect(ext).not.toContain("cursorEl.innerHTML");
    expect(main).not.toContain("c.innerHTML");
    expect(main).not.toContain("framesInSubtree()");
  });
  it("mergeSnapshots keeps sourceId + frameIndex for routing", () => {
    const merged = mergeSnapshots([
      { url: "https://www.youtube.com/", title: "YouTube", text: "",
        elements: [{ id: "e3", role: "combobox", name: "Search" }] },
      { url: "about:blank", title: "", text: "",
        elements: [{ id: "e1", role: "button", name: "FrameBtn" }] },
    ], 80);
    expect(merged.elements[0]).toMatchObject(
      { id: "e1", sourceId: "e3", frameIndex: 0 });
    expect(merged.elements[1]).toMatchObject(
      { id: "e2", sourceId: "e1", frameIndex: 1 });
  });
});

describe("learning label + routes", () => {
  it("play-song alternate is YouTube search, never open-website", () => {
    const alt = alternatePlanFor({ kind: "play-song",
      request: "Open YouTube and play Odnogo song",
      target: "Odnogo", summary: "" });
    expect(alt?.kind).toBe("search-web");
    expect(alt?.request).toContain("youtube");
  });
  it("search-web has no open-only downgrade alternate", () => {
    expect(alternatePlanFor({ kind: "search-web",
      request: "search best hotel", target: "best hotel",
      summary: "" })).toBeNull();
  });
  it("Google Images opens images.google.com, not google.com", () => {
    for (const cmd of ["Open Google Images", "google images kholo"]) {
      const p = parseVoiceIntent(cmd);
      expect(p.kind).toBe("open-website");
      expect(p.target).toContain("images.google.com");
    }
    expect(parseVoiceIntent("Open Google").target)
      .toBe("https://www.google.com");
  });
});

describe("results-page hang + search button + duplicates", () => {
  it("sponsored listing on results is not a playing ad; watch ad still waits", () => {
    const { unexpectedScreenDecision, bestVideoElement } =
      require("../desktop/step-browser.cjs");
    const resultsSnap = {
      url: "https://www.youtube.com/results?search_query=Odnogo+song",
      title: "Odnogo song - YouTube", text: "Sponsored Odnogo song",
      elements: [{ id: "e9", role: "link", name: "Одного - Tatiana Kurtukova",
        href: "https://www.youtube.com/watch?v=x" }] };
    expect(unexpectedScreenDecision(resultsSnap, { waits: 0 })).toBeNull();
    expect(bestVideoElement(resultsSnap, "Odnogo song")?.id).toBe("e9");
    const watchAd = unexpectedScreenDecision({
      url: "https://www.youtube.com/watch?v=x", title: "Ad - YouTube",
      text: "Sponsored Skip Ad", elements: [] }, { waits: 0 });
    expect(["click", "wait"]).toContain(watchAd?.type);
  });
  it("google search button never picks Search for Images", () => {
    const src = readFileSync("desktop/step-browser.cjs", "utf8");
    expect(src).toContain("findSearchButton");
    expect(src).toMatch(/search \(for\|by\)/);
  });
  it("duplicate bubbles deduped by message id desktop+web", () => {
    const desk = readFileSync("src/agent/voice-interface.ts", "utf8");
    expect(desk).toContain("renderedMsgIds");
    expect(desk).toContain("turnId");
    // Sibling website repo absent in CI: skip web half there.
    if (existsSync("../zarvik/site-v2/keep/agent.html")) {
      const web = readFileSync("../zarvik/site-v2/keep/agent.html", "utf8");
      expect(web).toContain("renderedMsgIds");
      expect(web).toContain("pushHistory");
    }
  });
});
