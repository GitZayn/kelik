import { describe, expect, it } from "vitest";
import { cleanSearchQuery, parsePlaceSearchQuery, parseVoiceIntent, planFromMini } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";
import { makeFakeStepPage } from "./helpers/step-page.js";

// Zain PC 3.20.45: "kelik find best hotel" -> Understood:
// play-song, "Did you mean play a song?" Never again.
describe("find best hotel is a web search, never a song", () => {
  it("routes place requests to search-web with query only", () => {
    const p = parseVoiceIntent("find best hotel");
    expect(p.kind).toBe("search-web");
    expect(p.target).toBe("best hotel near me");
    expect(p.summary).toContain("Which city?");
    expect(p.summary).not.toMatch(/song/i);
    expect(parseVoiceIntent("kelik find best hotel").kind).toBe("search-web");
    expect(parseVoiceIntent("find a good restaurant near me").target).toBe("good restaurant near me");
    expect(parseVoiceIntent("best hotel in Lahore").target).toBe("best hotel in Lahore");
    expect(parseVoiceIntent("hotel dhundo").kind).toBe("search-web");
    expect(parseVoiceIntent("acha hotel batao").kind).toBe("search-web");
    expect(parseVoiceIntent("find nearby pharmacy").kind).toBe("search-web");
    expect(parsePlaceSearchQuery("find best hotel")).toBe("best hotel near me");
  });
  it("Mini play_music misread is corrected in planFromMini", () => {
    const p = planFromMini("find best hotel", "play_music", { song: "find best hotel" });
    expect(p?.kind).toBe("search-web");
    expect(p?.target).toBe("best hotel near me");
  });
  it("real songs and other routes unchanged", () => {
    expect(parseVoiceIntent("play pasoori").kind).toBe("play-song");
    expect(parseVoiceIntent("gaana chalao").kind).toBe("play-song");
    expect(parseVoiceIntent("open geo news in youtube").kind).toBe("play-song");
    expect(parseVoiceIntent("create a website for my hotel").kind).toBe("create-website");
    expect(parseVoiceIntent("search windows in search bar").kind).toBe("windows-search");
    expect(cleanSearchQuery("find best hotel")).toBe("best hotel");
  });
  it("executor searches best hotel near me, not the prompt, not YouTube", async () => {
    const fake = makeFakeStepPage();
    const r = await execute.executePlan(
      { kind: "search-web", request: "find best hotel", target: "best hotel near me" },
      { platform: "win32", stepSettleMs: 0, openExternal: fake.openExternal, browserPage: fake.browserPage },
    );
    expect(r.ok).toBe(true);
    // Step-by-step: Google home opened, query typed in its
    // search bar — never a direct results URL.
    expect(fake.opened).toEqual(["https://www.google.com/"]);
    expect(fake.commands).toContainEqual(expect.objectContaining({ type: "type", text: "best hotel near me" }));
    expect(fake.opened[0]).not.toContain("youtube");
    expect(execute.cleanQuery("find best hotel")).toBe("best hotel");
  });
});
