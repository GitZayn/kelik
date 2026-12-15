/**
 * Desktop voice + Settings real fix (3.20.35):
 * - Voice not hearing: Electron's browser speech has no service
 *   behind it, so the desktop app now listens with Windows'
 *   built-in recognizer (System.Speech) via /api/listen.
 * - Settings opened VS Code: the menu opened the raw JSON file.
 *   Settings now open as a graphical page inside Kelik.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

import { listenOnce, windowsListenScript } from "../src/agent/listen.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { normalizeSettings } from "../src/agent/settings.js";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

describe("Windows native listening", () => {
  it("uses the built-in Windows recognizer with culture fallback", () => {
    const script = windowsListenScript("en-US");
    expect(script).toContain("System.Speech");
    expect(script).toContain("DictationGrammar");
    expect(script).toContain("InstalledRecognizers");
    expect(script).toContain("SetInputToDefaultAudioDevice");
    expect(script).toContain("KELIK_TEXT:");
  });

  it("returns the transcript from PowerShell", async () => {
    const result = await listenOnce({
      platform: "win32",
      execFileImpl: (_file, _args, _opts, cb) => cb(null, "KELIK_TEXT:open Chrome\n", ""),
    });
    expect(result).toEqual({ ok: true, text: "open Chrome", engine: "windows-native" });
  });

  it("explains no-speech and microphone blocks in plain English", async () => {
    const quiet = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_ERROR:no-speech\n", ""),
    });
    expect(quiet.ok).toBe(false);
    expect(quiet.error).toContain("did not hear");
    const blocked = await listenOnce({
      platform: "win32",
      execFileImpl: (_f, _a, _o, cb) => cb(null, "KELIK_ERROR:No audio input device\n", ""),
    });
    expect(blocked.error).toContain("Privacy and security");
  });

  it("reports unavailable off Windows so the page falls back", async () => {
    const result = await listenOnce({ platform: "linux" });
    expect(result.unavailable).toBe(true);
  });
});

describe("Settings page inside Kelik", () => {
  it("has all ten sections and the model picker", () => {
    const html = settingsHtml("3.20.35");
    for (const section of ["Voice", "Permissions", "Language", "Theme", "Model",
      "Shortcut", "Privacy", "Backup", "History", "Account"]) {
      expect(html).toContain(`<h2>${section}</h2>`);
    }
    expect(html).toContain("Kelik Mini (free, offline, built in)");
    expect(html).toContain("API key reference name");
    expect(html).toContain("never sent to Kelik");
    expect(html).toContain('id="apiKey"');
    expect(html).toContain('type="password"');
    expect(html).toContain("Save settings");
    expect(html).toContain('href="/"');
  });

  it("desktop menu opens Settings inside Kelik, never the JSON file", () => {
    const main = read("desktop/main.cjs");
    expect(main).toContain('label: "Settings", click: showSettings');
    expect(main).toContain('localUrl + "settings"');
    expect(main).not.toContain("shell.openPath(f)");
    expect(main).not.toContain("openPath(settingsFile");
  });

  it("voice page links Settings and listens natively first", () => {
    const html = voiceInterfaceHtml("3.20.35");
    expect(html).toContain('href="/settings"');
    expect(html).toContain('fetch("/api/listen"');
    expect(html).toContain("no speech service");
    expect(html).toContain('fetch("/api/settings")');
  });

  it("desktop server serves settings + listen routes", async () => {
    const require = createRequire(import.meta.url);
    const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs") as {
      createKelikDesktopServer: (v: unknown, ver: string, cb: unknown, opts: unknown) => import("node:http").Server;
      listenLocal: (s: import("node:http").Server) => Promise<string>;
    };
    const { createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard, conversationalReply } =
      await import("../src/agent/voice-interface.js");
    let stored = normalizeSettings(null);
    const server = createKelikDesktopServer(
      { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard },
      "3.20.35",
      undefined,
      {
        settingsHtml,
        settings: {
          load: () => stored,
          save: (next: unknown) => { stored = normalizeSettings(next); return stored; },
        },
        listen: async () => ({ ok: true, text: "open Chrome", engine: "windows-native" }),
      },
    );
    const base = await listenLocal(server);
    try {
      const page = await (await fetch(`${base}settings`)).text();
      expect(page).toContain("Kelik Settings");
      expect(page).toContain("<h2>Model</h2>");
      const saved = await (await fetch(`${base}api/settings`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...stored, theme: "light", model: { provider: "openai", name: "gpt-x", apiKeyReference: "OPENAI_API_KEY" } }),
      })).json() as { theme: string; model: { provider: string } };
      expect(saved.theme).toBe("light");
      expect(saved.model.provider).toBe("openai");
      const heard = await (await fetch(`${base}api/listen`, { method: "POST", body: "{}" })).json() as { text: string };
      expect(heard.text).toBe("open Chrome");
      // No executor wired: approval must say so, never "I will do it now" + silence.
      await fetch(`${base}api/voice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "delete the file old.pdf" }) });
      const denied = await (await fetch(`${base}api/voice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: "once" }) })).json() as { reply: string; execution: { ok: boolean } };
      expect(denied.execution.ok).toBe(false);
      expect(denied.reply).toContain("That didn't work"); expect(denied.reply).not.toContain("I could not do that");
    } finally {
      server.close();
    }
  });

  it("approved action runs and the reply reports the real result", async () => {
    const require = createRequire(import.meta.url);
    const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs") as {
      createKelikDesktopServer: (v: unknown, ver: string, cb: unknown, opts: unknown) => import("node:http").Server;
      listenLocal: (s: import("node:http").Server) => Promise<string>;
    };
    const { createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard, conversationalReply } =
      await import("../src/agent/voice-interface.js");
    const ran: string[] = [];
    const server = createKelikDesktopServer(
      { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard, conversationalReply },
      "3.20.37",
      async (plan: { kind: string }) => { ran.push(plan.kind); return { ok: true, message: "Opening Chrome." }; },
      {},
    );
    const base = await listenLocal(server);
    try {
      const done = await (await fetch(`${base}api/voice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "open Chrome" }) })).json() as { reply: string; needsPermission: boolean; execution: { ok: boolean } };
      expect(done.needsPermission).toBe(false);
      expect(ran).toEqual(["open-app"]);
      expect(done.execution.ok).toBe(true);
      expect(done.reply).not.toMatch(/^Opening/);
      expect(done.reply.toLowerCase()).toContain("chrome");
    } finally {
      server.close();
    }
  });
});
