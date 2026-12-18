/**
 * Kelik 3.20.43 — Zain on 3.20.42: "nhi sun raha sahi",
 * "mouse nhi chala rhaa", garbage transcript ("Open Nolan",
 * "Galileo and loan") answered every time, "open paint" ->
 * spawn mspaint.exe ENOENT, hosted MCP kelik_generate+zip hung
 * 12+ minutes, and "model ko or bhi upgrade karo".
 * Whisper hearing engine, noise gate, encoded PowerShell mouse,
 * shell-start Store apps, MCP timeout, Kelik Mini v3.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  WHISPER_ENGINE, WHISPER_DOWNLOAD_MB, WHISPER_PROMPT,
  engineStatus, installWhisperEngine, parseWhisperOutput,
  transcribeWav, whisperPaths,
} from "../src/agent/whisper.js";
import { correctHeardCommand } from "../src/agent/heard.js";
import {
  createVoiceSession, handleVoiceUtterance, parseVoiceIntent,
  voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";
import {
  KELIK_MINI_INTENTS, KELIK_MINI_META, extractKelikSlots,
  predictKelikIntent,
} from "../src/agent/kelik-mini.js";
import { callTool } from "../src/mcp/tools.js";

const requireHere = createRequire(import.meta.url);
const { APPS, psEncoded } = requireHere("../desktop/execute.cjs") as {
  APPS: Record<string, Record<string, unknown>>;
  psEncoded: (script: string) => string;
};

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("Whisper hearing engine spec (pinned, verified downloads)", () => {
  it("pins official whisper.cpp + base.en quantized model with hashes", () => {
    expect(WHISPER_ENGINE.binaryUrl).toContain("github.com/ggml-org/whisper.cpp/releases/download/b5907/");
    expect(WHISPER_ENGINE.binaryBytes).toBe(9_168_428);
    expect(WHISPER_ENGINE.binarySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(WHISPER_ENGINE.modelUrl).toContain("huggingface.co/ggerganov/whisper.cpp");
    expect(WHISPER_ENGINE.modelFile).toBe("ggml-base.en-q5_1.bin");
    expect(WHISPER_ENGINE.modelBytes).toBe(59_721_011);
    expect(WHISPER_ENGINE.modelSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(WHISPER_DOWNLOAD_MB).toBe(69);
    expect(WHISPER_PROMPT).toContain("Pasoori");
    expect(WHISPER_PROMPT).toContain("Chrome band karo");
  });

  it("engineStatus: unavailable off Windows, not installed on fresh Windows dir", () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-whisper-"));
    expect(engineStatus(dir, "linux").available).toBe(false);
    const fresh = engineStatus(dir, "win32");
    expect(fresh.available).toBe(true);
    expect(fresh.installed).toBe(false);
    expect(fresh.detail).toContain("69 MB");
  });

  it("installs with fake fetch: verifies size+hash, unpacks, then installed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-whisper-"));
    const zipBytes = Buffer.from("fake-zip-bytes");
    const modelBytes = Buffer.from("fake-model-bytes-1234567890");
    const spec = {
      ...WHISPER_ENGINE,
      binaryBytes: zipBytes.length, binarySha256: sha(zipBytes),
      modelBytes: modelBytes.length, modelSha256: sha(modelBytes),
    };
    const fetchImpl = async (url: string) => {
      const bytes = url === spec.binaryUrl ? zipBytes : modelBytes;
      return {
        ok: true, status: 200,
        headers: { get: () => String(bytes.length) },
        body: null,
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      };
    };
    const execImpl = (_f: string, _a: string[], _o: unknown, cb: (e: Error | null, s: string, s2: string) => void) => {
      const paths = whisperPaths(dir);
      mkdirSync(join(paths.engineDir, "Release"), { recursive: true });
      writeFileSync(paths.exe, "exe");
      cb(null, "", "");
    };
    const seen: number[] = [];
    const status = await installWhisperEngine(dir, {
      platform: "win32", fetchImpl: fetchImpl as never,
      execImpl: execImpl as never, spec,
      onProgress: (p) => seen.push(p.percent),
    });
    expect(status.installed).toBe(true);
    expect(seen[seen.length - 1]).toBe(100);
    expect(engineStatus(dir, "win32", spec).installed).toBe(true);
  });

  it("refuses a download whose hash does not match", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-whisper-"));
    const bad = Buffer.from("tampered");
    const spec = {
      ...WHISPER_ENGINE,
      binaryBytes: bad.length, binarySha256: "0".repeat(64),
      modelBytes: bad.length, modelSha256: sha(bad),
    };
    const fetchImpl = async () => ({
      ok: true, status: 200, headers: { get: () => null }, body: null,
      arrayBuffer: async () => bad.buffer.slice(bad.byteOffset, bad.byteOffset + bad.length),
    });
    await expect(installWhisperEngine(dir, {
      platform: "win32", fetchImpl: fetchImpl as never, spec,
    })).rejects.toThrow(/safety hash/);
  });

  it("transcribeWav parses output and corrects Open Nolan -> Open Notepad", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-whisper-"));
    const paths = whisperPaths(dir);
    mkdirSync(join(paths.engineDir, "Release"), { recursive: true });
    writeFileSync(paths.exe, "exe");
    // Sparse file at the exact model size: writing 59 MB of zeros
    // per run leaked into /tmp (tmpfs) until it filled and this
    // test failed with ENOSPC. Size check still sees modelBytes.
    writeFileSync(paths.model, "");
    truncateSync(paths.model, WHISPER_ENGINE.modelBytes);
    const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(100)]);
    const execImpl = (_f: string, args: string[], _o: unknown, cb: (e: Error | null, s: string, s2: string) => void) => {
      expect(args).toContain("--prompt");
      cb(null, "[00:00:00.000 --> 00:00:01.000]  Open Nolan\n", "");
    };
    const out = await transcribeWav(dir, wav, { platform: "win32", execImpl: execImpl as never });
    expect(out.ok).toBe(true);
    expect(out.text).toBe("Open Notepad");
    expect(parseWhisperOutput("[BLANK_AUDIO]\n")).toBe("");
  });
});

describe("noise gate + mis-hearing correction", () => {
  it.each([
    ["Open Nolan", "Open Notepad"],
    ["open note land", "open Notepad"],
    ["open paint three d", "open Paint 3D"],
  ])("corrects %s -> %s", (heard, want) => {
    expect(correctHeardCommand(heard)).toBe(want);
  });

  it("voice page: version+engine line, test buttons, mic capture, noise gate", () => {
    const html = voiceInterfaceHtml("3.20.43");
    expect(html).toContain("Kelik 3.20.43");
    expect(html).toContain("Listening engine:");
    expect(html).toContain("Test my microphone");
    expect(html).toContain("Test mouse");
    expect(html).toContain("getUserMedia");
    expect(html).toContain("/api/transcribe");
    expect(html).toContain("noiseFloor"); // noise gate logic, label removed in clean UI
    expect(html).toContain("noiseSuppression:true");
  });
});

describe("mouse + Store app launching (Windows path)", () => {
  it("psEncoded round-trips UTF-16LE base64", () => {
    const script = "$x = 'a\"b'; [System.Windows.Forms.Cursor]::Position";
    expect(Buffer.from(psEncoded(script), "base64").toString("utf16le")).toBe(script);
  });

  it("mouse/keyboard PowerShell uses EncodedCommand, never plain -Command", () => {
    const src = readFileSync(new URL("../desktop/execute.cjs", import.meta.url), "utf8");
    expect(src).toContain("-EncodedCommand");
    expect(src).toContain("Mouse test done");
    expect(src).not.toMatch(/powershell\.exe", \["-NoProfile"[^\]]*"-Command"/);
  });

  it("Paint/Paint 3D/Notepad/Calculator launch via Windows shell start", () => {
    const win = APPS.win32 as Record<string, [string, string[]]>;
    expect(win.paint).toEqual(["cmd.exe", ["/c", "start", "", "ms-paint:"]]);
    expect(win["paint 3d"]).toEqual(["cmd.exe", ["/c", "start", "", "ms-paint:"]]);
    expect(win.notepad?.[1]).toContain("notepad");
    expect(win.calculator?.[1]).toContain("calculator:");
  });

  it("test mouse is an everyday mouse plan, ready with no permission card", () => {
    expect(parseVoiceIntent("test mouse").kind).toBe("mouse");
    const turn = handleVoiceUtterance(createVoiceSession(), "Kelik, test mouse");
    expect(turn.plan.kind).toBe("mouse");
    expect(turn.needsPermission).toBe(false);
    expect(turn.readyToRun).toBe(true);
  });
});

describe("packaged resources guard", () => {
  it("desktop package ships whisper.js beside the other agent modules", () => {
    const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")) as {
      build: { files: (string | { filter?: string[] })[] };
    };
    const filters = pkg.build.files.flatMap((r) => (typeof r === "string" ? [] : r.filter ?? []));
    for (const f of ["whisper.js", "heard.js", "speak.js", "kelik-mini.js", "kelik-mini-weights.js"]) {
      expect(filters.some((x) => x.includes(f) || x === "**/*.js"), f).toBe(true);
    }
    expect(existsSync(new URL("../dist/agent/whisper.js", import.meta.url))).toBe(true);
  });

  it("desktop server + main wire engine routes", () => {
    const server = readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
    for (const route of ["/api/engine", "/api/engine/install", "/api/transcribe"]) {
      expect(server).toContain(route);
    }
    expect(main).toContain("whisper");
  });
});

describe("MCP generate+zip returns quickly; timeout is honest", () => {
  it("tiny cafe brief with zip:true returns a ZIP attachment fast", async () => {
    const started = Date.now();
    const result = await callTool("kelik_generate", {
      brief: { businessName: "Tiny Test Cafe", businessType: "cafe" },
      zip: true,
    });
    expect(Date.now() - started).toBeLessThan(20_000);
    const text = JSON.stringify(result);
    expect(text).toContain("tiny-test-cafe");
    expect(text).toContain("application/zip");
  }, 30_000);

  it("a tool that overruns returns timedOut instead of hanging", async () => {
    const result = await callTool("kelik_generate", {
      brief: { businessName: "Tiny Test Cafe", businessType: "cafe" },
      zip: true,
    }, 1);
    expect(JSON.stringify(result)).toContain("timedOut");
  });
});

describe("Kelik Mini v6 (model upgraded again)", () => {
  it("is v6.8: 46 intents, honest held-out (2026-12-17)", () => {
    expect(KELIK_MINI_META.version).toBe("6.8.0");
    expect(KELIK_MINI_INTENTS.length).toBe(46);
    expect(KELIK_MINI_META.datasetExamples).toBe(34_584);
    expect(KELIK_MINI_META.parameters).toBe(1_208_814);
    expect(KELIK_MINI_META.testAccuracy).toBeGreaterThan(0.9);
    expect(KELIK_MINI_META.testAccuracy).toBeLessThanOrEqual(1);
  });

  it.each([
    ["open paint 3d", "open_app"],
    ["test mouse", "test_mouse"],
    ["mic test karo", "test_microphone"],
    ["owner on a lan has leased", "unknown_noise"],
    ["galileo and loan", "unknown_noise"],
    ["mouse nhi chala raha", "fix_problem"],
    ["model ko or bhi upgrade karo", "settings"],
    ["chrome band karo", "close_app"],
    ["pasoori chalao", "play_music"],
    ["screenshot lo", "take_screenshot"],
    ["network par kon hai", "network_devices"],
    ["zara calculator khol do", "open_app"],
    ["kindly shut the browser please", "close_app"],
    ["ek driving school ki website bana do", "create_website"],
  ])("predicts %s -> %s", (text, intent) => {
    expect(predictKelikIntent(text).intent).toBe(intent);
  });

  it("slots include Paint 3D and mouse place", () => {
    expect(extractKelikSlots("open paint 3d", "open_app").app).toBe("paint 3d");
    expect(extractKelikSlots("move mouse to top left", "mouse_control").place).toBe("top left");
  });
});

import { testModelApi } from "../src/agent/brain.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { kelikBrowserHtml, normalizeBrowserUrl } from "../src/agent/browser-page.js";
import { defaultSettings, normalizeSettings } from "../src/agent/settings.js";

describe("Settings Test API button", () => {
  const withKey = (provider: string) => {
    const s = defaultSettings();
    s.model = { provider, name: "", apiKey: "test-key-1234567890abcd" };
    return s;
  };
  it("no provider -> plain no-provider result, no call", async () => {
    const r = await testModelApi(defaultSettings());
    expect(r.status).toBe("no-provider");
    expect(r.ok).toBe(false);
  });
  it("provider without key -> no-key", async () => {
    const s = defaultSettings(); s.model = { provider: "groq", name: "" };
    expect((await testModelApi(s)).status).toBe("no-key");
  });
  it("working key -> working, masked hint only, never raw key", async () => {
    const fetchImpl = async () => ({
      ok: true, status: 200,
      json: async () => ({ choices: [{ message: { content: "OK" } }] }),
      text: async () => "",
    });
    const r = await testModelApi(withKey("groq"), { fetchImpl: fetchImpl as never });
    expect(r.status).toBe("working");
    expect(r.keyHint).toBe("••••abcd");
    expect(JSON.stringify(r)).not.toContain("test-key-1234567890abcd");
    expect(r.ms).toBeGreaterThanOrEqual(0);
  });
  it.each([[401, "wrong-key"], [403, "wrong-key"], [429, "quota"], [404, "error"]])(
    "HTTP %s -> %s", async (status, want) => {
      const fetchImpl = async () => ({
        ok: false, status, json: async () => ({}), text: async () => "detail",
      });
      expect((await testModelApi(withKey("openai"), { fetchImpl: fetchImpl as never })).status).toBe(want);
    });
  it("network failure -> network", async () => {
    const fetchImpl = async () => { throw new Error("fetch failed"); };
    expect((await testModelApi(withKey("gemini"), { fetchImpl: fetchImpl as never })).status).toBe("network");
  });
  it("settings page has Test API + secure entry card + Browser choice", () => {
    const html = settingsHtml("3.20.43");
    expect(html).toContain("Test API");
    expect(html).toContain("Secure entry card");
    expect(html).toContain("never shown back");
    expect(html).toContain("Kelik Browser (inside Kelik)");
    expect(html).toContain("/api/settings/test-api");
  });
});

describe("Kelik Browser + Kelik cursor + secure card", () => {
  it("normalizeBrowserUrl: site, url, search", () => {
    // Step-by-step rule: direct navigation only opens the
    // named site's home page; search words open Google home.
    expect(normalizeBrowserUrl("youtube.com")).toBe("https://youtube.com/");
    expect(normalizeBrowserUrl("https://example.com/x")).toBe("https://example.com/");
    expect(normalizeBrowserUrl("best driving school")).toBe("https://www.google.com/");
  });
  it("browser page: address bar, back/forward/reload, own cursor, stop, honest tabs", () => {
    const html = kelikBrowserHtml("3.20.43", "youtube.com");
    for (const t of ["Kelik Browser 3.20.43", 'id="addr"', 'id="back"', 'id="fwd"',
      'id="reload"', "Take control", "Give control to Kelik", "kelikCursor", "Tabs are next",
      "never stores passwords", "without moving your real mouse"]) {
      expect(html).toContain(t);
    }
  });
  it("settings browser choice defaults to Kelik Browser and validates", () => {
    expect(defaultSettings().browser).toBe("kelik");
    expect(normalizeSettings({ browser: "chrome" }).browser).toBe("chrome");
    expect(normalizeSettings({ browser: "nonsense" }).browser).toBe("kelik");
  });
  it("voice page has secure entry card that never sends the value", () => {
    const html = voiceInterfaceHtml("3.20.43");
    expect(html).toContain("Secure entry");
    // Secure-card flow (Zain 2026-12-16): user types in card,
    // Kelik fills highlighted field, never stores/logs/chat.
    expect(html).toContain("you type it yourself");
    expect(html).toContain("never stored, logged or shown in chat");
    expect(html).toContain("OK — fill password");
    expect(html).not.toContain("secureInput\").value})");
  });
  it("packaged resources include browser-page.js; main routes + safeStorage", () => {
    const pkg = readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8");
    expect(pkg).toContain("**/*.js");
    const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
    for (const t of ["openKelikBrowser", "openUrlRouted", "webviewTag", "safeStorage",
      "apiKeyEnc", "kelik-cursor", "__kelikStop", "browserPage"]) {
      expect(main).toContain(t);
    }
  });
});

import { answerFromWeb, isKnowledgeQuestion, parseDuckResults } from "../src/agent/web-answer.js";
import { applyLearned, deleteLearned, learnCorrection, parseCorrection } from "../src/agent/learning.js";

describe("web answers when Kelik has no answer", () => {
  it("routes clear questions, not PC commands", () => {
    expect(isKnowledgeQuestion("Kelik, what is the capital of Pakistan?")).toBe(true);
    expect(isKnowledgeQuestion("Pakistan ka capital kya hai")).toBe(true);
    expect(isKnowledgeQuestion("open Chrome")).toBe(false);
    expect(isKnowledgeQuestion("play Pasoori")).toBe(false);
  });
  it("parses DuckDuckGo Lite results and answers with source", async () => {
    const html = `<a class='result-link' href='//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FIslamabad'>Islamabad</a>
      <td class='result-snippet'>Islamabad is the capital city of Pakistan, located in the north of the country.</td>`;
    expect(parseDuckResults(html)[0]?.url).toBe("https://en.wikipedia.org/wiki/Islamabad");
    const fetchImpl = async () => ({ ok: true, status: 200, text: async () => html, json: async () => ({}) });
    const r = await answerFromWeb("what is the capital of Pakistan", { fetchImpl: fetchImpl as never });
    expect(r.ok).toBe(true);
    expect(r.answer).toContain("capital city of Pakistan");
    expect(r.answer).toContain("Source:");
  });
  it("honest not-found when search fails", async () => {
    const fetchImpl = async () => { throw new Error("offline"); };
    const r = await answerFromWeb("what is xyzzy", { fetchImpl: fetchImpl as never });
    expect(r.ok).toBe(false);
    expect(r.answer).toContain("could not find a clear answer");
  });
});

describe("local learning (this PC only)", () => {
  it("parses Roman Urdu and English corrections", () => {
    expect(parseCorrection("nahi, mera matlab open Notepad")).toBe("open Notepad");
    expect(parseCorrection("no, I meant close Chrome")).toBe("close Chrome");
    expect(parseCorrection("open Chrome")).toBeNull();
  });
  it("learns, applies next time, deletes", () => {
    let list = learnCorrection([], "Open Nolan", "open Notepad", 1);
    expect(applyLearned("open nolan", list)).toBe("open Notepad");
    list = deleteLearned(list, "open nolan");
    expect(applyLearned("open nolan", list)).toBe("open nolan");
  });
  it("correction turn learns and runs the meant command", () => {
    let session = createVoiceSession();
    const first = handleVoiceUtterance(session, "Kelik, open Nolan");
    session = first.session;
    const second = handleVoiceUtterance(session, "nahi, mera matlab open Notepad");
    expect(second.learnedCorrection).toEqual({ heard: "Kelik, open Nolan", meant: "open Notepad" });
    expect(second.reply).toContain("Got it — I learned that."); // English reply to Roman Urdu correction
    expect(second.plan.kind).toBe("open-app");
  });
  it("settings shows learning toggle + honest wording", () => {
    const html = settingsHtml("3.20.43");
    expect(html).toContain("Kelik learns my words on this computer");
    expect(html).toContain("Share learning signals");
    expect(html).toContain("off by default");
    expect(html).toContain("Private chat");
    expect(html).toContain("learnedList");
  });
});

import { addScreenNote, isReplayRequest, isSensitiveTitle } from "../src/agent/learning.js";

describe("learn from my screen (opt-in, off by default)", () => {
  it("default off; sensitive pages never noted", () => {
    expect(defaultSettings().screenLearning.enabled).toBe(false);
    expect(isSensitiveTitle("Sign in - Google")).toBe(true);
    expect(isSensitiveTitle("Checkout payment")).toBe(true);
    expect(addScreenNote([], "my password is x", "Login page")).toHaveLength(0);
    expect(addScreenNote([], "open Chrome", "YouTube")).toHaveLength(1);
  });
  it("replay phrase in Roman Urdu and English", () => {
    expect(isReplayRequest("Kelik, jo kal kiya tha wahi karo")).toBe(true);
    expect(isReplayRequest("do what I did yesterday")).toBe(true);
    expect(isReplayRequest("open Chrome")).toBe(false);
  });
  it("settings + voice UI: toggle, indicator, delete-all, privacy wording", () => {
    const settings = settingsHtml("3.20.43");
    expect(settings).toContain("Learn from my screen (off by default)");
    expect(settings).toContain("Delete all screen notes");
    expect(settings).toContain("Nothing is sent to Kelik servers");
    // Learning details live in Settings only (Zain 2026-12-16):
    // chat page carries no learning bar/button.
    const voice = voiceInterfaceHtml("3.20.43");
    expect(voice).not.toContain("Kelik is learning from your whole screen");
    expect(voice).not.toContain("screenLearnStop");
    expect(settings).toContain("screenLearningEnabled");
  });
});
