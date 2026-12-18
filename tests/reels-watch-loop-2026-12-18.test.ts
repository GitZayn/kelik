/**
 * Zain PC 3.20.76, TikTok Explore open in Kelik Browser:
 * "now show me reels until i stop you scroll after one video
 * ends" -> "There, I clicked where your mouse pointer is".
 * Root cause: no continuous watch loop existed; "scroll" fell
 * through to the generic PC pointer click.
 * Fix: reels-watch intent first, watch loop that advances only
 * when a video ends (ended / end reached / loop wrap), verifies
 * a different video, runs until per-task Stop — Kelik Browser
 * and Chrome (extension reels-* commands, 1.6.14).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { parseVoiceIntent, isReelsWatchRequest } from "../src/agent/voice-interface.js";
import { routeDecision } from "../src/agent/decision-router.js";

const require = createRequire(import.meta.url);
const reels = require("../desktop/reels-watch.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");

const EXACT = "now show me reels until i stop you scroll after one video ends";
const state = (key: string, over: any = {}) => ({
  found: true, feed: true, grid: false, key, currentTime: 1,
  duration: 10, paused: false, ended: false, url: "https://www.tiktok.com/foryou",
  ...over,
});

describe("intent: reels watch loop, never generic click", () => {
  it("exact Zain prompt is reels-watch mouse, browser scope", () => {
    const p = parseVoiceIntent(EXACT);
    expect(p.kind).toBe("mouse");
    expect(p.target).toBe("reels-watch");
    expect(p.scope).toBe("browser.use");
    expect(p.summary).toContain("until you press Stop");
  });
  it("variants name the site", () => {
    expect(parseVoiceIntent("show me tiktok reels until I stop").target)
      .toBe("reels-watch tiktok");
    expect(parseVoiceIntent("keep scrolling reels after each video ends").target)
      .toBe("reels-watch");
    expect(parseVoiceIntent("open tiktok and show reels until I stop you").target)
      .toBe("reels-watch tiktok");
    expect(parseVoiceIntent("instagram reels dikhao jab tak main na rokun").target)
      .toBe("reels-watch instagram");
  });
  it("plain open/scroll/question are not the loop", () => {
    expect(isReelsWatchRequest("open tiktok")).toBe(false);
    expect(isReelsWatchRequest("scroll down")).toBe(false);
    expect(isReelsWatchRequest("how do reels work")).toBe(false);
    expect(parseVoiceIntent("open tiktok").kind).toBe("open-website");
  });
  it("route: Kelik Browser, Chrome only when named", () => {
    expect(routeDecision(EXACT).surface).toBe("kelik-browser");
    expect(routeDecision("show reels in my chrome until I stop").surface).toBe("chrome");
  });
});

describe("watch loop logic", () => {
  it("grid -> open feed -> end -> verified next -> loop wrap -> Stop", async () => {
    const seq: any[] = [
      { found: true, grid: true, feed: false, key: "g", url: "https://www.tiktok.com/explore" },
      state("a", { currentTime: 9.9 }),
      state("b", { currentTime: 9.5 }),
      state("b", { currentTime: 0.2 }), // seamless loop wrap
    ];
    let stop = false;
    let opens = 0;
    const nextAttempts: number[] = [];
    const r = await reels.runReelsWatchLoop({
      getState: async () => seq.shift() || state("c"),
      openFeed: async () => { opens += 1; return { ok: true }; },
      next: async (attempt: number) => {
        nextAttempts.push(attempt);
        return attempt === 0 && nextAttempts.length === 1
          ? { ok: true, route: "next-button", state: state("b") }
          : { ok: true, route: "arrow-down", state: state("c") };
      },
      play: async () => ({ ok: true }),
      isStopped: () => stop,
      sleep: async () => {},
      pollMs: 1,
      onProgress: ({ watched }: any) => { if (watched >= 2) stop = true; },
    });
    expect(opens).toBe(1);
    expect(r.stopped).toBe(true);
    expect(r.watched).toBe(2);
    expect(r.advanced).toBe(2);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("2 reels");
    expect(r.message).not.toContain("mouse pointer");
  });
  it("advance that never changes the video is honest fail", async () => {
    const r = await reels.runReelsWatchLoop({
      getState: async () => state("a", { ended: true, currentTime: 10 }),
      openFeed: async () => ({ ok: true }),
      next: async (attempt: number) => ({
        ok: true, route: ["next-button", "arrow-down", "feed-scroll", "wheel"][attempt],
        state: state("a", { currentTime: 0 }),
      }),
      play: async () => ({ ok: true }),
      isStopped: () => false,
      sleep: async () => {},
      pollMs: 1,
    });
    expect(r.ok).toBe(false);
    expect(r.noRetry).toBe(true);
    expect(r.message).toContain("did not change the video");
  });
  it("paused reel gets play(), Stop ends before any scroll", async () => {
    let plays = 0;
    let polls = 0;
    const r = await reels.runReelsWatchLoop({
      getState: async () => { polls += 1; return state("a", { paused: true }); },
      openFeed: async () => ({ ok: true }),
      next: async () => { throw new Error("must not advance a paused reel"); },
      play: async () => { plays += 1; return { ok: true }; },
      isStopped: () => polls > 6,
      sleep: async () => {},
      pollMs: 1,
    });
    expect(plays).toBeGreaterThan(0);
    expect(r.stopped).toBe(true);
    expect(r.watched).toBe(0);
  });
  it("videoEnded: ended, end reached, wrap; mid-video is not ended", () => {
    expect(reels.videoEnded(state("a", { ended: true }), null)).toBe(true);
    expect(reels.videoEnded(state("a", { currentTime: 9.8 }), null)).toBe(true);
    expect(reels.videoEnded(state("a", { currentTime: 0.2 }),
      state("a", { currentTime: 9.5 }))).toBe(true);
    expect(reels.videoEnded(state("a", { currentTime: 5 }),
      state("a", { currentTime: 4 }))).toBe(false);
  });
});

describe("Kelik Browser execution (screenshot surface)", () => {
  it("exact prompt runs the loop on the open TikTok page", async () => {
    const seq: any[] = [
      { found: true, grid: true, feed: false, key: "g", url: "https://www.tiktok.com/explore" },
      state("a", { currentTime: 10, ended: true }),
    ];
    const scripts: string[] = [];
    const r = await executePlan(
      { kind: "mouse", request: EXACT, target: "reels-watch", scope: "browser.use" },
      {
        reelsMaxVideos: 1, reelsPollMs: 1, reelsSleep: async () => {},
        browserPage: {
          snapshot: async () => ({ url: "https://www.tiktok.com/explore", title: "Explore" }),
          ensureOpen: async () => ({ open: true, url: "https://www.tiktok.com/explore" }),
          evaluate: async (script: string) => {
            scripts.push(script);
            if (script.includes("kelikReelsOpenFirst")) return { ok: true, clicked: true };
            if (script.includes("kelikReelsNext"))
              return { ok: true, route: "arrow-down", state: state("b") };
            if (script.includes("kelikReelsPlay")) return { ok: true };
            return seq.shift() || state("b");
          },
        },
      });
    expect(r.ok).toBe(true);
    expect(r.watched).toBe(1);
    expect(r.message).toContain("1 reel");
    expect(r.message).not.toContain("mouse pointer");
    expect(scripts.some((s) => s.includes("__kelikEnsureCursor"))).toBe(true);
  });
});

describe("Chrome execution via extension commands", () => {
  it("loop drives reels-state/open/next in the Kelik tab", async () => {
    const commands: any[] = [];
    const seq: any[] = [
      { found: true, grid: true, feed: false, key: "g", url: "https://www.tiktok.com/explore" },
      state("a", { currentTime: 10, ended: true }),
    ];
    const sendCommand = async (wire: any) => {
      commands.push(wire);
      if (wire.type === "read-page")
        return { ok: true, page: { url: "https://www.tiktok.com/explore", title: "Explore" } };
      if (wire.type === "open-url") return { ok: true };
      if (wire.type === "reels-state") return { ok: true, state: seq.shift() || state("b") };
      if (wire.type === "reels-open") return { ok: true, clicked: true };
      if (wire.type === "reels-next")
        return { ok: true, route: "arrow-down", state: state("b") };
      if (wire.type === "reels-play") return { ok: true };
      return { ok: false, error: "unexpected " + wire.type };
    };
    const bridge = createExtensionBridge({ sendCommand });
    const r = await bridge.routePlan(
      { kind: "mouse", request: "show tiktok reels in my chrome until I stop",
        target: "reels-watch tiktok" },
      {}, { reelsMaxVideos: 1, reelsPollMs: 1, reelsSleep: async () => {} });
    expect(r.ok).toBe(true);
    expect(r.watched).toBe(1);
    expect(r.message).toContain("in your Chrome");
    expect(commands.map((c) => c.type)).toContain("reels-next");
  });
});

describe("page-side state script (fake DOM)", () => {
  it("grid of small videos vs one feed video", () => {
    const mkVideo = (w: number, h: number, top: number, src: string, over: any = {}) => ({
      currentSrc: src, src, currentTime: 3, duration: 12, paused: false,
      ended: false, loop: true, readyState: 4,
      getBoundingClientRect: () => ({ width: w, height: h, top, left: 100,
        bottom: top + h, right: 100 + w }),
      closest: () => null, ...over,
    });
    const run = (videos: any[], pathname: string) => {
      const ctx: any = {
        innerWidth: 1000, innerHeight: 800,
        location: { href: "https://www.tiktok.com" + pathname,
          hostname: "www.tiktok.com", pathname },
        document: { title: "TikTok",
          querySelectorAll: (sel: string) => (sel === "video" ? videos : []) },
        console,
      };
      ctx.window = ctx;
      return vm.runInNewContext(reels.buildReelsStateScript(), ctx);
    };
    const grid = run([0, 1, 2, 3].map((i) =>
      mkVideo(200, 300, 50, `https://cdn.example/v${i}.mp4?sig=secret`)), "/explore");
    expect(grid.grid).toBe(true);
    expect(grid.key).not.toContain("secret");
    const feed = run([mkVideo(450, 760, 20, "https://cdn.example/a.mp4?sig=x")], "/foryou");
    expect(feed.grid).toBe(false);
    expect(feed.feed).toBe(true);
    expect(feed.currentTime).toBe(3);
  });
});

describe("packaged + extension pins", () => {
  it("reels-watch packaged, extension 1.6.14 carries reels commands", () => {
    const pkg = JSON.parse(readFileSync(
      new URL("../desktop/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("reels-watch.cjs");
    const manifest = JSON.parse(readFileSync(
      new URL("../extension/manifest.json", import.meta.url), "utf8"));
    expect(manifest.version).toBe("1.6.14");
    const content = readFileSync(
      new URL("../extension/content.js", import.meta.url), "utf8");
    for (const c of ["reels-state", "reels-open", "reels-next", "reels-play"])
      expect(content).toContain(`case "${c}"`);
    const server = readFileSync(
      new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server).toContain("isReelsWatch");
  });
});
