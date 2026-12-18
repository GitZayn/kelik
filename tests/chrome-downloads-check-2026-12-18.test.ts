import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error plain CJS desktop module
import bridgePkg from "../desktop/extension-bridge.cjs";
// @ts-expect-error plain CJS desktop module
import executePkg from "../desktop/execute.cjs";
import { routeDecision } from "../src/agent/decision-router";
import { parseVoiceIntent } from "../src/agent/voice-interface";

// Zain PC 3.20.78 screenshot: "check what is on downloading
// in chrome" -> "Let me look that up for you — I'm not
// opening Chrome." A web lookup for the user's OWN Chrome
// downloads. Now: chrome-downloads plan -> extension
// downloads-state (chrome.downloads, 1.6.14) -> real list
// with percent; old extension / not connected = honest
// reload message, noRetry, never a web search instead.
const PROMPT = "check what is on downloading in chrome";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("chrome downloads check (Zain PC 3.20.78)", () => {
  it("exact prompt routes to Chrome downloads, never question/web lookup", () => {
    expect(routeDecision(PROMPT).surface).toBe("chrome");
    const plan = parseVoiceIntent(PROMPT);
    expect(plan.kind).toBe("chrome-downloads");
    expect(plan.destination).toBe("chrome");
    expect(plan.summary).toBe("Checking your Chrome downloads for you.");
    expect(plan.summary).not.toMatch(/look that up|not opening Chrome/i);
  });

  it("paraphrases check downloads; how-to and download-this stay out", () => {
    for (const q of [
      "what is downloading in my chrome",
      "show my chrome downloads",
      "mere chrome mein kya download ho raha hai",
      "chrome downloads kholo",
      "is anything downloading in chrome",
    ]) {
      expect(parseVoiceIntent(q).kind, q).toBe("chrome-downloads");
      expect(routeDecision(q).surface, q).toBe("chrome");
    }
    expect(parseVoiceIntent("how do I download a file in chrome").kind)
      .not.toBe("chrome-downloads");
    expect(parseVoiceIntent("download this file in chrome").kind)
      .not.toBe("chrome-downloads");
  });

  it("formatter: in-progress with percent, honest empty + recent", () => {
    const { formatChromeDownloads } = bridgePkg;
    const active = formatChromeDownloads([
      { name: "Kelik-Setup.exe", state: "in_progress", paused: false,
        bytesReceived: 45 * 1024 * 1024, totalBytes: 100 * 1024 * 1024 },
      { name: "photo.jpg", state: "complete", totalBytes: 2 * 1024 * 1024 },
    ]);
    expect(active).toContain("Downloading now in your Chrome:");
    expect(active).toContain("Kelik-Setup.exe — 45%");
    expect(active).toContain("photo.jpg — done");
    const idle = formatChromeDownloads([
      { name: "old.zip", state: "interrupted", totalBytes: 0 },
    ]);
    expect(idle).toContain("Nothing is downloading in your Chrome right now.");
    expect(idle).toContain("old.zip — interrupted");
    expect(formatChromeDownloads([]))
      .toContain("Nothing is downloading in your Chrome right now.");
  });

  it("bridge routePlan reads downloads-state; old extension honest noRetry", async () => {
    const plan = parseVoiceIntent(PROMPT);
    const okBridge = bridgePkg.createExtensionBridge({
      sendCommand: async (cmd: { type: string }) => {
        expect(cmd.type).toBe("downloads-state");
        return { ok: true, downloads: [
          { name: "video.mp4", state: "in_progress", paused: true,
            bytesReceived: 10, totalBytes: 40 },
        ] };
      },
    });
    const ok = await okBridge.routePlan(plan);
    expect(ok.ok).toBe(true);
    expect(ok.message).toContain("video.mp4 — 25%");
    expect(ok.message).toContain("(paused)");
    expect(ok.verification.verified).toBe(true);

    const oldBridge = bridgePkg.createExtensionBridge({
      sendCommand: async () => ({ ok: false, error: "Unknown Kelik command" }),
    });
    const old = await oldBridge.routePlan(plan);
    expect(old.ok).toBe(false);
    expect(old.noRetry).toBe(true);
    expect(old.message).toMatch(/Reload on Kelik \(1\.6\.14\)/);
    expect(old.message).toMatch(/did not search the web/i);
  });

  it("executor fallback (extension off): honest, noRetry, no web lookup", async () => {
    const plan = parseVoiceIntent(PROMPT);
    const r = await executePkg.executePlan(plan, {});
    expect(r.ok).toBe(false);
    expect(r.noRetry).toBe(true);
    expect(r.message).toMatch(/extension is not connected/i);
    expect(r.message).toMatch(/did not search the web/i);
  });

  it("extension 1.6.14 carries downloads permission + command, mirror synced", () => {
    const manifest = JSON.parse(read("../extension/manifest.json"));
    expect(manifest.version).toBe("1.6.14");
    expect(manifest.permissions).toContain("downloads");
    const bg = read("../extension/background.js");
    expect(bg).toContain('"downloads-state"');
    expect(bg).toContain("chrome.downloads.search");
    expect(read("../desktop/extension-bridge.cjs")).toContain('"1.6.14"');
    expect(read("../desktop/voice-interface.js"))
      .toBe(read("../src/agent/voice-interface.ts"));
  });
});
