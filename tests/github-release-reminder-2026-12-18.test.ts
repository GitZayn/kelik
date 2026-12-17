/**
 * Zain PC 2026-12-18:
 * 1) "Open GitHub, open the kelik repository, open the latest
 *    release, and tell me the version and what files are
 *    attached" answered GitHub homepage text, repo/release
 *    never opened, skill saved wrongly.
 * 2) 2-minute reminder set but notification never delivered.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

process.env.KELIK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-gh-rem-"));
const require = createRequire(import.meta.url);
const { executePlan, wantsLatestRelease, extractReleaseInfo } =
  require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const assistant = require("../desktop/assistant-features.cjs");

const PROMPT =
  "Open GitHub, open the kelik repository, open the latest release, and tell me the version and what files are attached";
const RELEASE_PAGE = {
  url: "https://github.com/GitZayn/kelik/releases/tag/v3.20.72",
  title: "Release Kelik 3.20.72 · GitZayn/kelik",
  text: "GitZayn kelik Code Releases Latest Kelik 3.20.72 v3.20.72 Assets Kelik-Setup-3.20.72.exe kelik-3.20.72.vsix Source code (zip) Source code (tar.gz)",
};

describe("github latest release multi-step", () => {
  it("helpers read version + assets, homepage text is not a release", () => {
    expect(wantsLatestRelease(PROMPT)).toBe(true);
    const info = extractReleaseInfo(RELEASE_PAGE);
    expect(info.version).toBe("v3.20.72");
    expect(info.assets).toContain("Kelik-Setup-3.20.72.exe");
    expect(info.assets).toContain("kelik-3.20.72.vsix");
    expect(extractReleaseInfo({ url: "https://github.com", text: "Change is constant" }).assets)
      .toEqual([]);
  });

  it("executor: repo -> Releases -> version + files verified", async () => {
    let stage = "home";
    const clicks: string[] = [];
    const r = await executePlan(
      { kind: "mouse", request: PROMPT, target: "click kelik", scope: "pc.mouse" },
      { stepSettleMs: 0, openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({}),
          snapshot: async () => stage === "release" ? RELEASE_PAGE
            : stage === "repo"
              ? { url: "https://github.com/GitZayn/kelik", title: "GitZayn/kelik",
                  text: "kelik Code Issues Releases v3.20.72" }
              : { url: "https://github.com", title: "GitHub",
                  text: "Change is constant kelik" },
          clickText: async (label: string) => {
            clicks.push(label);
            if (label === "kelik") stage = "repo";
            if (label === "Releases") stage = "release";
            return { clicked: true, verified: true, found: true };
          },
        } });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/v3\.20\.72/);
    expect(r.message).toMatch(/Kelik-Setup-3\.20\.72\.exe/);
    expect(r.verification.verified).toBe(true);
    expect(clicks).toContain("Releases");
  });

  it("executor: repo never opens = honest not-done, no homepage answer", async () => {
    const r = await executePlan(
      { kind: "mouse", request: PROMPT, target: "click kelik", scope: "pc.mouse" },
      { stepSettleMs: 0, openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({}),
          snapshot: async () => ({ url: "https://github.com", title: "GitHub",
            text: "Change is constant. GitHub keeps you ahead." }),
          clickText: async () => ({ clicked: false, verified: false, found: false }),
          typeInSearch: async () => ({ typed: true, verified: true }),
        } });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/not claiming it done/);
    expect(r.message).not.toMatch(/Change is constant/);
    expect(r.verification.verified).toBe(false);
  });

  it("chrome route: search fallback opens repo, release verified", async () => {
    let stage = "home";
    const bridge = createExtensionBridge({ sendCommand: async (wire: any) => {
      if (wire.type === "read-page")
        return { ok: true, page: stage === "release" ? RELEASE_PAGE
          : stage === "repo"
            ? { url: "https://github.com/GitZayn/kelik", title: "GitZayn/kelik",
                text: "kelik Code Releases v3.20.72" }
            : { url: "https://github.com", title: "GitHub", text: "Change is constant" } };
      if (wire.type === "open-url") return { ok: true, page: { url: "https://github.com" } };
      if (wire.type === "type") { stage = "searched"; return { ok: true, typed: true }; }
      if (wire.type === "click" && wire.label === "kelik" && stage === "searched") {
        stage = "repo"; return { ok: true, clicked: true, verified: true };
      }
      if (wire.type === "click" && wire.label === "Releases") {
        stage = "release"; return { ok: true, clicked: true, verified: true };
      }
      if (wire.type === "scroll") return { ok: true };
      return { ok: false, error: "not found" };
    }});
    const r = await bridge.routePlan(
      { kind: "open-website", request: PROMPT, target: "https://github.com" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/v3\.20\.72/);
    expect(r.message).toMatch(/kelik-3\.20\.72\.vsix/);
    expect(r.verification.verified).toBe(true);
  });

  it("server: unverified tail task never saves a skill / recovery cannot fake it", () => {
    const server = fs.readFileSync(path.join(__dirname, "..", "desktop/server.cjs"), "utf8");
    expect(server).toContain("deployment|latest release");
    expect(server).toContain("verification.verified === false");
  });
});

describe("reminder delivery", () => {
  it("due reminder becomes pending, ack delivers once, overdue flagged", async () => {
    const r = await assistant.handleCommand("2 minute baad yaad dilao ke paani peena hai");
    expect(r.reply).toContain("paani peena hai");
    // Simulate time passing beyond due (app closed -> overdue).
    const due = assistant.dueSchedules(Date.now() + 10 * 60 * 1000);
    expect(due.some((s: any) => s.task === "paani peena hai")).toBe(true);
    const pending = assistant.pendingNotifications()
      .filter((n: any) => n.task === "paani peena hai");
    expect(pending.length).toBe(1);
    expect(pending[0].overdue).toBe(true);
    expect(assistant.ackNotifications([pending[0].id])).toBe(1);
    expect(assistant.pendingNotifications()
      .some((n: any) => n.task === "paani peena hai")).toBe(false);
    // Second tick does not re-deliver a once reminder.
    assistant.dueSchedules(Date.now() + 20 * 60 * 1000);
    expect(assistant.pendingNotifications()
      .some((n: any) => n.task === "paani peena hai")).toBe(false);
  });

  it("server tick + API + UI poll + host sound/notification wired", () => {
    const server = fs.readFileSync(path.join(__dirname, "..", "desktop/server.cjs"), "utf8");
    expect(server).toContain("tickReminders");
    expect(server).toContain("/api/notifications");
    expect(server).toContain("options.onReminder");
    const main = fs.readFileSync(path.join(__dirname, "..", "desktop/main.cjs"), "utf8");
    expect(main).toContain("onReminder:");
    expect(main).toContain("shell.beep()");
    const ui = fs.readFileSync(path.join(__dirname, "..", "src/agent/voice-interface.ts"), "utf8");
    expect(ui).toContain("pollReminders");
    expect(ui).toContain("reminderBeep");
    expect(ui).toContain("/api/notifications/ack");
  });
});
