/**
 * Kelik 3.20.42 — Zain on 3.20.40: "sun rha hai kar nhi raha
 * reply bhi nhi dy raha clear bhi nhi sunta kaho kuch sunta
 * kuch hai free model ko upgrade karna".
 * Hearing correction, always-reply, execute-without-key,
 * clarification flow, Kelik Mini v2 intents/slots.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

import { chooseBestTranscript, correctHeardCommand, KELIK_COMMAND_PHRASES } from "../src/agent/listen.js";
import { speakOnce, windowsSpeakScript } from "../src/agent/speak.js";
import { extractKelikSlots, KELIK_MINI_INTENTS, predictKelikIntent } from "../src/agent/kelik-mini.js";
import {
  createVoiceSession, handleVoiceUtterance, isEverydayCommand,
  parseVoiceIntent, voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";

const requireHere = createRequire(import.meta.url);
const { executePlan } = requireHere("../desktop/execute.cjs") as {
  executePlan: (plan: unknown, deps: Record<string, unknown>) => Promise<{ ok: boolean; message: string }>;
};
const { createKelikDesktopServer } = requireHere("../desktop/server.cjs") as {
  createKelikDesktopServer: (...args: unknown[]) => import("node:http").Server;
};

describe("hearing correction (kaho kuch sunta kuch hai)", () => {
  it.each([
    ["clothes crome", "close Chrome"],
    ["ke lick close crome", "Kelik close Chrome"],
    ["place pasoori", "play Pasoori"],
    ["pasori chalao", "Pasoori chalao"],
    ["o pen notepad", "open Notepad"],
    ["move the mouth to the centre", "move the mouse to the centre"],
    ["double clock", "double click"],
    ["scrolls down", "scroll down"],
    ["church for cricket", "search for cricket"],
    ["you tube kholo", "YouTube kholo"],
  ])("corrects %s -> %s", (heard, want) => {
    expect(correctHeardCommand(heard)).toBe(want);
  });

  it("picks the command alternate over a higher-confidence mangle", () => {
    const best = chooseBestTranscript([
      { text: "clothes chrome", confidence: 0.8 },
      { text: "kelik close chrome", confidence: 0.4 },
    ]);
    expect(best?.text).toBe("Kelik close Chrome");
  });

  it("command grammar covers apps, mouse, keyboard, Roman Urdu", () => {
    for (const p of ["close chrome", "chrome band karo", "play pasoori", "click karo", "open notepad and type hello", "settings kholo"])
      expect(KELIK_COMMAND_PHRASES).toContain(p);
    expect(KELIK_COMMAND_PHRASES.length).toBeGreaterThan(100);
  });
});

describe("execute without a model key (kar nhi raha)", () => {
  it.each([
    ["close Chrome", "close-app"], ["play Pasoori", "play-song"],
    ["open Notepad and type hello", "open-and-type"],
    ["notepad kholo hello likho", "open-and-type"],
    ["chrome band karo", "close-app"], ["pasoori chalao", "play-song"],
    ["move the mouse to the centre and click", "mouse"],
    ["type hello", "keyboard"], ["search karo cricket score", "search-web"],
    ["hello", "conversation"], ["salam kelik", "conversation"],
  ])("%s is an everyday %s, ready to run, no permission card", (text, kind) => {
    expect(isEverydayCommand(text)).toBe(true);
    const turn = handleVoiceUtterance(createVoiceSession(), text);
    expect(turn.plan.kind).toBe(kind);
    expect(turn.needsPermission).toBe(false);
    expect(turn.reply.length).toBeGreaterThan(5);
    // Scope lock lifted 2026-12-17 (terminal-backed PC agent):
    // PC-app/keyboard kinds run like browser kinds now.
    if (kind !== "conversation") expect(turn.readyToRun).toBe(true);
    expect(turn.reply).not.toMatch(/next update/i);
  });

  it("open-and-type (Notepad) runs on PC since scope lock lifted 2026-12-17 (executor)", async () => {
    const calls: string[] = [];
    const result = await executePlan(
      { kind: "open-and-type", target: "notepad|hello", request: "open notepad and type hello" },
      {
        platform: "win32", typeDelayMs: 1,
        spawn: (_f: string, _a: string[]) => {
          calls.push("spawn");
          const { EventEmitter } = requireHere("node:events");
          const child = new EventEmitter(); child.unref = () => {};
          queueMicrotask(() => child.emit("spawn"));
          return child;
        },
        execFile: (file: string, args: string[], _o: unknown, cb: (e: null, o: string, s: string) => void) => {
          calls.push(`${file} ${args.join(" ")}`); cb(null, "", "");
        },
        openExternal: async () => {},
      },
    );
    expect(result.message).not.toMatch(/next update/i);
    expect(calls.length).toBeGreaterThan(0); // terminal-backed launch attempted
  });

  it("never types passwords", async () => {
    const result = await executePlan(
      { kind: "keyboard", target: "my password is secret", request: "type my password" },
      { platform: "win32" },
    );
    expect(result.ok).toBe(false);
    // Passwords are never typed, scope lock or not.
    expect(result.message).toMatch(/never type/i);
  });
});

describe("always reply (reply bhi nhi dy raha)", () => {
  it("every utterance gets a spoken-ready reply, even unknown", () => {
    for (const text of ["hello", "blah blah nonsense", "close Chrome", "what can you do", "zxqw"]) {
      const turn = handleVoiceUtterance(createVoiceSession(), text);
      expect(turn.reply.length).toBeGreaterThan(10);
    }
    const unknown = handleVoiceUtterance(createVoiceSession(), "blah blah nonsense");
    expect(unknown.reply).toContain("blah blah nonsense"); expect(unknown.reply).toContain("didn't quite understand"); expect(unknown.reply).not.toContain("Bas bata do"); // English in, English out
  });

  it("page speaks via Windows SAPI when browser voices are empty, and queues instead of dropping", () => {
    const html = voiceInterfaceHtml("3.20.42");
    expect(html).toContain("/api/speak");
    expect(html).toContain("speakNative");
    expect(html).toContain("queuedHeard");
    expect(html).toContain("noiseFloor"); // noise gate logic; label removed in clean UI
  });

  it("SAPI script speaks the exact reply text (base64, quoting-proof)", async () => {
    expect(windowsSpeakScript("Done. Closed Chrome.")).toContain("SpeechSynthesizer");
    const spoken = await speakOnce("Done.", {
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_SPOKEN\n", ""),
    });
    expect(spoken.ok).toBe(true);
    const unavailable = await speakOnce("Done.", { platform: "linux" });
    expect(unavailable.unavailable).toBe(true);
  });

  it("desktop server answers /api/speak and everyday commands skip the model brain", async () => {
    let brainCalls = 0;
    const voice = await import("../src/agent/voice-interface.js");
    const server = createKelikDesktopServer(voice, "3.20.42",
      async () => ({ ok: true, message: "Closed Chrome." }),
      {
        speak: async (text: string) => ({ ok: true, engine: "windows-sapi", text }),
        runAgent: async () => { brainCalls++; return { handled: true, ok: true, message: "brain", steps: [] }; },
      });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    try {
      const speak = await (await fetch(`http://127.0.0.1:${port}/api/speak`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "Done." }),
      })).json() as { ok: boolean };
      expect(speak.ok).toBe(true);
      const turn = await (await fetch(`http://127.0.0.1:${port}/api/voice`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "close Chrome" }),
      })).json() as { reply: string };
      expect(turn.reply).toMatch(/Chrome is closed|Closed Chrome/); expect(turn.reply).not.toContain("Done.");
      expect(brainCalls).toBe(0);
    } finally { server.close(); }
  });
});

describe("clarification flow (never silence)", () => {
  it("unsure speech asks did-you-mean, yes executes, no asks again", () => {
    // Force a low-confidence Mini plan via a vague command.
    const vague = parseVoiceIntent("chrome");
    expect(["open-app", "close-app", "unknown", "conversation"]).toContain(vague.kind);
    let session = createVoiceSession();
    session.pendingClarification = {
      heard: "crome",
      plan: parseVoiceIntent("close Chrome"),
    };
    const yes = handleVoiceUtterance(session, "yes");
    expect(yes.readyToRun).toBe(true);
    expect(yes.reply).toContain("Okay");
    session = createVoiceSession();
    session.pendingClarification = { heard: "crome", plan: parseVoiceIntent("close Chrome") };
    const no = handleVoiceUtterance(session, "no");
    expect(no.readyToRun).toBe(false);
    expect(no.reply).toContain("I heard");
  });
});

describe("Kelik Mini v3 (was v2 in 3.20.42)", () => {
  it("46 intents (Mini 6.8 robot intents, 2026-12-17), slots extracted", () => {
    expect(KELIK_MINI_INTENTS.length).toBe(46);
    expect(extractKelikSlots("close chrome", "close_app").app).toBe("chrome");
    expect(extractKelikSlots("play pasoori", "play_music").song).toBe("Pasoori");
    expect(extractKelikSlots("search karo cricket score", "search_web").query).toBe("cricket score");
    expect(extractKelikSlots("create a website for my driving school", "create_website").websiteType).toContain("driving school");
    expect(extractKelikSlots("notepad kholo hello likho", "keyboard_type").textToType).toBe("hello");
  });

  it.each([
    ["chrome band kar do zara", "close_app"],
    ["koi acha gaana chalao", "play_music"],
    ["mouse ko centre mein le ja kar click karo", "mouse_control"],
    ["notepad khol kar hello likh do", "open_and_type"],
    ["cricket ka score search karo", "search_web"],
    ["sunna band kar do", "stop_listening"],
    ["meri bakery ki website bana do", "create_website"],
    ["salam kelik kese ho", "greeting_help"],
  ])("unseen paraphrase: %s -> %s", (text, intent) => {
    const r = predictKelikIntent(text);
    expect(r.intent).toBe(intent);
    expect(r.unknown).toBe(false);
  });

  it("unknown asks clarification instead of guessing", () => {
    const r = predictKelikIntent("zxqw vbnm kjhg");
    expect(r.unknown).toBe(true);
    expect(r.needsClarification).toBe(true);
    expect(r.clarification).toContain("I heard");
  });
});

describe("packaged desktop resources", () => {
  it("installer ships every module the voice page imports", async () => {
    const fs = await import("node:fs");
    const pkg = JSON.parse(fs.readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
    // ALL of dist ships recursively (kelik/dist, **/*.js) — the old
    // per-file agent allow-list missed modules and the installed
    // app could not start. Full packaged-tree proof lives in
    // tests/desktop-packaged-files.test.ts; here just pin the shape
    // that covers every voice module.
    const entry = pkg.build.files.find(
      (e: unknown) => typeof e !== "string" && (e as { to?: string }).to === "kelik/dist",
    );
    expect(entry.from).toBe("../dist");
    expect(entry.filter).toContain("**/*.js");
    for (const m of ["voice-interface.js", "heard.js", "speak.js", "kelik-mini.js", "kelik-mini-weights.js", "listen.js", "brain.js"])
      expect(fs.existsSync(new URL(`../dist/agent/${m}`, import.meta.url)), m).toBe(true);
  });
});
