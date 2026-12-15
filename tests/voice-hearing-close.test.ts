/**
 * Hearing accuracy + close-app (3.20.39).
 * Zain: "kam kar raha hai sun nhi raha", "bolo kuch sunta kuch
 * hai", and "close Chrome" must work.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import {
  chooseBestTranscript,
  listenOnce,
  normalizeHeardText,
  windowsListenScript,
} from "../src/agent/listen.js";
import {
  createVoiceSession,
  handleVoiceUtterance,
  parseVoiceIntent,
  voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs") as {
  executePlan: (
    plan: { kind: string; request: string; target?: string },
    deps: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
};

describe("Windows hearing accuracy", () => {
  it("loads a Kelik command grammar, not dictation alone", () => {
    const script = windowsListenScript("en-US");
    expect(script).toContain("Kelik commands");
    expect(script).toContain("'close chrome'");
    expect(script).toContain("'kelik'");
    expect(script).toContain("AppendDictation");
    expect(script).toContain("CFGConfidenceRejectionThreshold");
    expect(script).toContain("KELIK_ALT:");
    expect(script).toContain("Alternates");
    expect(script).toContain("en-GB");
  });

  it("picks the alternate that is a Kelik command, not the top guess", () => {
    const best = chooseBestTranscript([
      { text: "clothes crome", confidence: 0.62 },
      { text: "kelic close chrome", confidence: 0.41 },
    ]);
    expect(best?.text).toBe("Kelik close Chrome"); // addressed alternate wins over corrected mangle
  });

  it("normalises common mis-hearings", () => {
    expect(normalizeHeardText("ke lick close crome")).toBe("Kelik close Chrome");
    expect(normalizeHeardText("open you tube")).toBe("open YouTube");
    expect(normalizeHeardText("play Pasoori")).toBe("play Pasoori");
  });

  it("listenOnce returns the best alternate with confidence", async () => {
    const result = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) =>
        cb(null, "KELIK_ALT:0.62:clothes crome\nKELIK_ALT:0.41:kelik close chrome\nKELIK_TEXT:clothes crome\n", ""),
    });
    expect(result.ok).toBe(true);
    expect(result.text).toBe("Kelik close Chrome"); // addressed alternate beats corrected mangle
    expect(result.confidence).toBe(0.41);
  });

  it("very low confidence noise is not treated as a command", async () => {
    const result = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_ALT:0.05:banana hammock\n", ""),
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("did not hear");
  });

  it("voice page accepts wake-word mis-hearings and alternates", () => {
    const html = voiceInterfaceHtml("3.20.39");
    expect(html).toContain("kelic|kelick");
    expect(html).toContain("maxAlternatives=5");
  });
});

describe("close Chrome command", () => {
  it("parses close / shut / band karo as close-app, no permission", () => {
    for (const said of ["close Chrome", "Kelik, close Google Chrome", "shut Chrome", "Chrome band karo", "stop Chrome"]) {
      const plan = parseVoiceIntent(said);
      expect(plan.kind, said).toBe("close-app");
      expect(plan.target?.toLowerCase(), said).toContain("chrome");
    }
    const turn = handleVoiceUtterance(createVoiceSession(), "close Chrome");
    expect(turn.needsPermission).toBe(false);
    expect(turn.readyToRun).toBe(true);
    // Plain "stop" still just stops Kelik.
    expect(parseVoiceIntent("stop").kind).toBe("stop");
  });

  it("closes Chrome gracefully on Windows (taskkill, no force)", async () => {
    const ran: string[] = [];
    const d = {
      platform: "win32",
      execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
        ran.push(`${file} ${args.join(" ")}`);
        cb(null, "SUCCESS", "");
      },
    };
    const done = await executePlan({ kind: "close-app", request: "close Chrome", target: "Chrome" }, d);
    expect(done.ok).toBe(true);
    expect(done.message).toBe("Chrome is closed.");
    expect(ran).toEqual(["taskkill /IM chrome.exe"]);
    expect(ran.join(" ")).not.toContain("/F");
  });

  it("says plainly when Chrome was not running", async () => {
    const d = {
      platform: "win32",
      execFile: (_f: string, _a: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) =>
        cb(new Error("exit 128"), "", "ERROR: The process \"chrome.exe\" not found."),
    };
    const done = await executePlan({ kind: "close-app", request: "close Chrome", target: "Chrome" }, d);
    expect(done.message).toContain("was not running");
  });
});

import { exportSettings, mergeSettingsSave, normalizeSettings, redactSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

describe("API key saved in Settings (local only)", () => {
  it("saves the key locally, redacts it from the API, keeps it out of backups", () => {
    const saved = normalizeSettings({ model: { provider: "google", name: "gemini", apiKey: "test-key-1234567890" } });
    expect(saved.model.apiKey).toBe("test-key-1234567890");
    const shown = redactSettings(saved);
    expect(shown.model.apiKey).toBeUndefined();
    expect(shown.model.apiKeySaved).toBe(true);
    expect(shown.model.apiKeyHint).toBe("••••7890");
    expect(exportSettings(saved)).not.toContain("test-key-1234567890");
    // Blank field keeps the saved key; __REMOVE__ deletes it.
    expect(mergeSettingsSave(saved, { model: { provider: "google" } }).model.apiKey).toBe("test-key-1234567890");
    expect(mergeSettingsSave(saved, { model: { apiKey: "__REMOVE__" } }).model.apiKey).toBeUndefined();
    const html = settingsHtml("3.20.39");
    expect(html).toContain('id="apiKey"');
    expect(html).toContain("Groq (free API key available)");
  });
});

describe("mouse control", () => {
  it("clicks, double-clicks, scrolls and moves on Windows", async () => {
    const run = async (request: string) => {
      const ran: string[] = [];
      const r = await executePlan({ kind: "mouse", request, target: request }, {
        platform: "win32",
        execFile: (_f: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
          ran.push(args.join(" ")); cb(null, "", "");
        },
      });
      const script = ran.map((line) => {
        const m = /-EncodedCommand\s+(\S+)/.exec(line);
        return m ? Buffer.from(m[1] as string, "base64").toString("utf16le") : line;
      }).join(" ");
      return { r, script };
    };
    expect((await run("click")).r.message).toContain("Clicked");
    const dbl = await run("double click");
    expect(dbl.r.message).toContain("Double-clicked");
    expect(dbl.script.match(/mouse_event\(0x0002/g)).toHaveLength(2);
    expect((await run("scroll down")).r.message).toBe("Scrolled down a bit.");
    const move = await run("move the mouse to the centre");
    expect(move.r.message).toContain("centre");
    expect(move.script).toContain("SetCursorPos");
    expect(parseVoiceIntent("scroll down").kind).toBe("mouse");
    expect(parseVoiceIntent("move the mouse to the centre").kind).toBe("mouse");
  });
});

describe("hearing never dies (3.20.40)", () => {
  it("retries plain dictation when the command grammar fails", async () => {
    let calls = 0;
    const result = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, args, _o, cb) => {
        calls += 1;
        // Script travels base64-encoded, never as raw -Command.
        expect(args).toContain("-EncodedCommand");
        if (calls === 1) cb(null, "KELIK_ERROR:grammar rejected\n", "");
        else cb(null, "KELIK_TEXT:close Chrome\n", "");
      },
    });
    expect(calls).toBe(2);
    expect(result.ok).toBe(true);
    expect(result.text).toBe("close Chrome");
    expect(windowsListenScript("en-US", "simple")).not.toContain("Kelik commands");
    expect(windowsListenScript("en-US", "simple")).toContain("DictationGrammar");
  });

  it("does not retry on plain no-speech, and shows the real Windows reason when both fail", async () => {
    let calls = 0;
    const quiet = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => { calls += 1; cb(null, "KELIK_ERROR:no-speech\n", ""); },
    });
    expect(calls).toBe(1);
    expect(quiet.ok).toBe(false);
    const broken = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_ERROR:No audio input device found\n", ""),
    });
    expect(broken.ok).toBe(false);
    expect(broken.error).toContain("Windows said: No audio input device found");
  });

  it("voice page shows what it heard, accepts any speech during a call with no wake word, and keeps listening after an error", () => {
    const html = voiceInterfaceHtml("3.20.40");
    expect(html).toContain('heardEl.textContent="You said: "+text');
    expect(html).not.toContain("wakeWord");
    expect(html).not.toContain("Not dispatched: no wake word");
    expect(html).toContain("everything heard during the call is for Kelik");
    expect(html).toContain("Kelik keeps trying");
    expect(html).not.toContain("if(out.blocked){continuous=false");
  });
});
