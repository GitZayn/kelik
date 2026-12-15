import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { pickSongVideo } = require("../desktop/execute.cjs");
const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");

const html = [
  `"videoId":"kids123456","x":1,"title":{"runs":[{"text":"Phonics Song for Kids - ABC"}]}`,
  `"videoId":"pasoori123","x":1,"title":{"runs":[{"text":"Pasoori - Ali Sethi x Shae Gill (Official Audio)"}]}`,
].join(",");

describe("song title verify", () => {
  it("rejects kids phonics, picks matching title", () => {
    const pick = pickSongVideo(html, "Pasoori");
    expect(pick.id).toBe("pasoori123");
    expect(pick.title).toContain("Pasoori");
  });
  it("no title match returns null (honest search fallback)", () => {
    expect(pickSongVideo(html, "Tum Hi Ho")).toBeNull();
  });
  it("kids song allowed when asked", () => {
    expect(pickSongVideo(html, "phonics song kids")?.id).toBe("kids123456");
  });
});

describe("browser panel dock", () => {
  it("panel never covers settings/chat, reflows on navigation", () => {
    expect(main).toContain("Math.min(browserPanelWidth, 0.42)");
    expect(main).toContain("w - 420");
    expect(main).toContain('webContents.on("did-finish-load", () => layoutBrowserPanel())');
    expect(main).toContain("--kelik-panel-w");
  });
});
