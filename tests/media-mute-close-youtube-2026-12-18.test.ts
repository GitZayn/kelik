/**
 * Zain PC 2026-12-18: "mere chrome main youtube py song chal
 * raha hai wo mute kardo" -> "I couldn't do that just now";
 * "youtube band kardo" -> same step tried 3x, screen unchanged.
 * Root causes: no mute/pause intent (fell into play/conversation),
 * and "band kardo" (one word) never matched close rules.
 * Fix: media-control intent first, extension tab mute/pause with
 * real state verification, close-tab verified gone, no skill on fail.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const { createSkills, memoryStore } = require("../desktop/skills.cjs");

const MUTE = "mere chrome main youtube py song chal raha hai wo mute kardo";

describe("intent: mute / pause / close youtube (Roman Urdu)", () => {
  it("exact mute prompt is media mouse, never play-song", () => {
    const p = parseVoiceIntent(MUTE);
    expect(p.kind).toBe("mouse");
    expect(p.kind).not.toBe("play-song");
  });
  it("youtube band kardo (one word) is close-app youtube", () => {
    const p = parseVoiceIntent("youtube band kardo");
    expect(p.kind).toBe("close-app");
    expect(String(p.target).toLowerCase()).toContain("youtube");
  });
  it("youtube tab band karo / pause variants", () => {
    expect(parseVoiceIntent("youtube tab band karo").kind).toBe("close-app");
    expect(parseVoiceIntent("youtube pause kardo").kind).toBe("mouse");
    expect(parseVoiceIntent("song rok do").kind).toBe("mouse");
    expect(parseVoiceIntent("awaz band karo youtube ki").kind).toBe("mouse");
  });
  it("play still plays", () => {
    expect(parseVoiceIntent("youtube par pasoori chalao").kind).toBe("play-song");
  });
});

describe("chrome route: media-control verified, no reopen", () => {
  function fakeBridge(mediaReply: any) {
    const commands: any[] = [];
    const sendCommand = async (wire: any) => {
      commands.push(wire);
      if (wire.type === "media-control") return mediaReply;
      if (wire.type === "close-tab")
        return { ok: true, closed: true, message: "Closed the youtube.com tab only" };
      return { ok: false, error: "unexpected " + wire.type };
    };
    return { bridge: createExtensionBridge({ sendCommand }), commands };
  }
  it("mute: sends media-control mute youtube.com, verified done", async () => {
    const { bridge, commands } = fakeBridge(
      { ok: true, verified: true, muted: true, message: "Muted — verified muted.", evidence: "mutedInfo.muted=true" });
    const r = await bridge.routePlan(
      { kind: "mouse", request: MUTE, target: MUTE }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.verification.verified).toBe(true);
    expect(commands).toEqual([expect.objectContaining(
      { type: "media-control", action: "mute", host: "youtube.com" })]);
    expect(commands.some((c: any) => c.type === "open-url")).toBe(false);
  });
  it("pause: verified paused", async () => {
    const { bridge, commands } = fakeBridge(
      { ok: true, verified: true, paused: true, message: "Paused — verified paused.", evidence: "video paused=true" });
    const r = await bridge.routePlan(
      { kind: "mouse", request: "youtube pause kardo", target: "youtube pause kardo" }, {}, {});
    expect(r.ok).toBe(true);
    expect(commands[0]).toEqual(expect.objectContaining(
      { type: "media-control", action: "pause", host: "youtube.com" }));
  });
  it("unverified mute is honest fail, never done", async () => {
    const { bridge } = fakeBridge(
      { ok: false, verified: false, message: "No youtube.com tab is playing", evidence: "no tab" });
    const r = await bridge.routePlan(
      { kind: "mouse", request: MUTE, target: MUTE }, {}, {});
    expect(r.ok).toBe(false);
    expect(r.verification.verified).toBe(false);
  });
  it("youtube band kardo closes only youtube tab", async () => {
    const { bridge, commands } = fakeBridge(null);
    const r = await bridge.routePlan(
      { kind: "close-app", request: "youtube band kardo", target: "youtube" }, {}, {});
    expect(r.ok).toBe(true);
    expect(commands[0]).toEqual(expect.objectContaining(
      { type: "close-tab", host: "youtube.com" }));
  });
});

describe("kelik browser route + no skill on fail", () => {
  it("mute verifies video.muted", async () => {
    const r = await executePlan(
      { kind: "mouse", request: MUTE, target: MUTE, scope: "browser.use" },
      { browserPage: { evaluate: async (s: string) => {
          expect(s).toContain("v.muted = true");
          return { found: true, muted: true, paused: false, url: "https://youtube.com/watch?v=x" };
        } } });
    expect(r.ok).toBe(true);
    expect(r.verification.verified).toBe(true);
  });
  it("no video = fail, and skill save refuses it", async () => {
    const r = await executePlan(
      { kind: "mouse", request: MUTE, target: MUTE, scope: "browser.use" },
      { browserPage: { evaluate: async () => ({ found: false, url: "https://youtube.com/" }) } });
    expect(r.ok).toBe(false);
    const skills = createSkills({ store: memoryStore() });
    const sv = skills.saveFromVerifiedTask({
      request: MUTE, plan: { kind: "mouse", target: MUTE },
      execution: { ok: r.ok, verified: false, message: r.message } });
    expect(sv.saved).toBe(false);
    expect(skills.list()).toHaveLength(0);
  });
});

describe("extension code carries the verified paths", () => {
  const bg = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
  const content = readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
  const manifest = JSON.parse(readFileSync(
    new URL("../extension/manifest.json", import.meta.url), "utf8"));
  it("background mutes tab + verifies mutedInfo, pause via content", () => {
    expect(bg).toContain('command.type === "media-control"');
    expect(bg).toContain("mutedInfo");
    expect(bg).toContain("t.audible");
    expect(content).toContain('case "media-control"');
    expect(content).toContain("v.pause()");
  });
  it("close-tab verifies tab gone; extension bumped for reload", () => {
    expect(bg).toContain("stillThere");
    expect(manifest.version).toBe("1.6.13");
  });
});

describe("system volume (Roman Urdu, verified level)", () => {
  const pc = require("../desktop/pc-terminal.cjs");
  it("intent: bare awaz kam/zyada/mute = pc-terminal, youtube mute stays tab", () => {
    expect(parseVoiceIntent("awaz kam karo").kind).toBe("pc-terminal");
    expect(parseVoiceIntent("pc ki awaz zyada karo").kind).toBe("pc-terminal");
    expect(parseVoiceIntent("volume down karo").kind).toBe("pc-terminal");
    expect(parseVoiceIntent("awaz mute karo pc ki").kind).toBe("pc-terminal");
    expect(parseVoiceIntent("volume 40 percent karo").kind).toBe("pc-terminal");
    expect(parseVoiceIntent(MUTE).kind).toBe("mouse");
  });
  it("classify actions", () => {
    expect(pc.volumeActionFrom("awaz kam karo")).toEqual({ action: "down" });
    expect(pc.volumeActionFrom("volume up")).toEqual({ action: "up" });
    expect(pc.volumeActionFrom("pc mute karo awaz")).toEqual({ action: "mute" });
    expect(pc.volumeActionFrom("volume 40 percent karo"))
      .toEqual({ action: "set", percent: 40 });
    expect(pc.volumeActionFrom("youtube ki awaz band karo")).toBeNull();
    expect(pc.classifyPcTask("awaz kam karo").op).toBe("system-volume");
  });
  it("windows run verifies before -> after level", async () => {
    const execFile = (file: string, args: string[], opts: any, cb: any) => {
      expect(file).toBe("powershell.exe");
      expect(args.join(" ")).toContain("IAudioEndpointVolume");
      cb(null, "VOLUME before=60 after=50 mutedBefore=False mutedAfter=False", "");
    };
    const r = await pc.runPcTask("awaz kam karo",
      { platform: "win32", execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("60%");
    expect(r.message).toContain("50%");
    expect(r.verification.verified).toBe(true);
  });
  it("no level read = honest fail, no skill", async () => {
    const execFile = (f: string, a: string[], o: any, cb: any) =>
      cb(new Error("no audio"), "", "no audio device");
    const r = await pc.runPcTask("volume zyada karo",
      { platform: "win32", execFile });
    expect(r.ok).toBe(false);
    expect(r.verification.verified).toBe(false);
  });
});
