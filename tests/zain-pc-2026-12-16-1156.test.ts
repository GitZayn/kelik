import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { cleanSearchQuery, parseCombinedPlayQuery, parseVoiceIntent } from "../src/agent/voice-interface.js";
const require = createRequire(import.meta.url);
const { cleanQuery, combinedPlayQuery } = require("../desktop/execute.cjs");
const { cleanCombinedQuery, combinedPlayQuery: bridgeCombined } = require("../desktop/extension-bridge.cjs");
const { cleanSongQuery, songSteps, skipAdStepByStep, playSongStepByStep } = require("../desktop/step-browser.cjs");

describe("Zain PC 3.20.55: search fragment leak", () => {
  const cmds = [
    "open youtube in kelik browser and play odnogo song",
    "open youtube in kelik and play odnogo song",
    "open youtube in chrome and play odnogo song",
    "open youtube and play odnogo song",
    "youtube kholo kelik browser mein aur odnogo song chalao",
  ];
  it.each(cmds)("%s -> odnogo everywhere", (cmd) => {
    expect(cleanSearchQuery(cmd).toLowerCase()).toBe("odnogo");
    expect(cleanQuery(cmd).toLowerCase()).toBe("odnogo");
    expect(cleanCombinedQuery(cmd).toLowerCase()).toBe("odnogo");
    expect(cleanSongQuery(cmd).toLowerCase()).toBe("odnogo");
    expect(parseCombinedPlayQuery(cmd)?.toLowerCase()).toBe("odnogo");
    expect(combinedPlayQuery(cmd)?.toLowerCase()).toBe("odnogo");
    expect(bridgeCombined(cmd)?.toLowerCase()).toBe("odnogo");
    expect(songSteps(cmd)[3].text).toBe("odnogo song");
  });
});

describe("skip ad command", () => {
  it.each(["skip ad", "skip add", "ad skip karo"])("%s routes mouse skip ad", (cmd) => {
    const plan: any = parseVoiceIntent(cmd);
    expect(plan.kind).toBe("mouse");
    expect(plan.target).toBe("skip ad");
  });
  it("clicks Skip then verifies playing", async () => {
    let stage = 0;
    const adapter = {
      settleMs: 1,
      snapshot: async () => stage === 0
        ? { url: "https://www.youtube.com/watch?v=x", title: "Ad", text: "Sponsored Skip ad",
            elements: [{ id: "e1", role: "button", name: "Skip ad" }], video: { paused: false } }
        : { url: "https://www.youtube.com/watch?v=x", title: "Odnogo", text: "Odnogo",
            elements: [{ id: "e2", role: "button", name: "Pause" }], video: { paused: false } },
      clickElement: async () => { stage = 1; return { clicked: true, verified: true }; },
      clickLabel: async () => { stage = 1; return { clicked: true, verified: true }; },
    };
    const r = await skipAdStepByStep(adapter);
    expect(r.ok).toBe(true);
  });
  it("recovers Something went wrong by reload + play verify", async () => {
    let stage = 0; let reloads = 0;
    const adapter = {
      settleMs: 1,
      reload: async () => { reloads++; stage = 1; return { ok: true }; },
      snapshot: async () => stage === 0
        ? { url: "https://www.youtube.com/watch?v=x", title: "Odnogo - YouTube",
            text: "Something went wrong. Refresh or try again later.", elements: [], video: { paused: true } }
        : { url: "https://www.youtube.com/watch?v=x", title: "Odnogo - YouTube", text: "Odnogo",
            elements: [{ id: "e2", role: "button", name: "Pause" }], video: { paused: false } },
      clickElement: async () => ({ clicked: true, verified: true }),
      clickLabel: async () => ({ clicked: true, verified: true }),
    };
    const r = await skipAdStepByStep(adapter);
    expect(reloads).toBeGreaterThan(0);
    expect(r.ok).toBe(true);
  });
});

describe("fill variants + auto destination + current tab", () => {
  it.each(["type in kelik browser email", "type in facebook email box email",
    "email box mein email likho", "fill email"])("%s -> fill-form", (cmd) => {
    expect((parseVoiceIntent(cmd) as any).kind).toBe("fill-form");
  });
  it("explicit kelik browser honoured, google auto chrome, plain unstamped", () => {
    expect((parseVoiceIntent("type in kelik browser email") as any).destination).toBe("kelik-browser");
    expect((parseVoiceIntent("open gmail and sign in") as any).destination).toBe("chrome");
    expect((parseVoiceIntent("play odnogo song") as any).destination).toBeUndefined();
  });
  it("play on current YouTube tab does not reopen", async () => {
    let opens = 0; let stage = 0;
    const adapter = { settleMs: 1,
      open: async () => { opens++; return { ok: true }; },
      snapshot: async () => stage === 0
        ? { url: "https://www.youtube.com/", title: "YouTube", text: "Search",
            elements: [{ id: "e1", role: "searchbox", name: "Search", value: "" }] }
        : { url: "https://www.youtube.com/watch?v=x", title: "Odnogo - YouTube", text: "Odnogo",
            elements: [{ id: "e2", role: "button", name: "Pause" }],
            video: { paused: false, currentTime: stage } },
      clickElement: async () => { stage++; return { clicked: true, verified: true }; },
      clickLabel: async () => { stage++; return { clicked: true, verified: true }; },
      typeElement: async () => { stage = 2; return { typed: true, verified: true, valueMatches: true }; },
    };
    // snapshot sequence is loose; main assertion: no open call
    await playSongStepByStep(adapter, "odnogo").catch(() => null);
    expect(opens).toBe(0);
  });
});
