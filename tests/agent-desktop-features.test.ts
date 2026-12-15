import { describe, expect, it } from "vitest";
import { compareVersions, describeDevices, isValidShortcut, mousePlan, notificationFor, parseArpDevices, songPlan, updateCheck } from "../src/agent/desktop-features.js";
import { addHistory, clearHistory, defaultSettings, exportSettings, importSettings, normalizeSettings, updateSettings, SETTINGS_SECTIONS } from "../src/agent/settings.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import { classifyAction } from "../src/agent/permissions.js";

describe("desktop features", () => {
  it("shortcut + notifications + update check (never silent install)", () => {
    expect(isValidShortcut("CmdOrCtrl+Shift+K")).toBe(true);
    expect(isValidShortcut("K")).toBe(false);
    expect(notificationFor("ready").body).toContain("CmdOrCtrl+Shift+K");
    expect(compareVersions("3.20.31", "3.20.30")).toBe(1);
    expect(updateCheck("3.20.30", "3.20.31").available).toBe(true);
    expect(updateCheck("3.20.31", "3.20.31").message).toContain("up to date");
  });
  it("song, mouse, network devices", () => {
    expect(songPlan("play a Pakistani song").url).toBe("https://www.youtube.com/"); // step-by-step: home only, never results URL
    expect(() => mousePlan("click", -1, 5)).toThrow();
    expect(mousePlan("click", 10, 20).scope).toBe("pc.mouse");
    const devices = parseArpDevices("router (192.168.1.1) at aa:bb:cc:dd:ee:ff on en0\n? (192.168.1.5) at incomplete on en0");
    expect(devices).toHaveLength(2);
    expect(devices[0]?.name).toBe("router");
    expect(describeDevices(devices)).toContain("online");
  });
  it("voice + classify understand song and network", () => {
    expect(parseVoiceIntent("Kelik, play a Pakistani song on YouTube").kind).toBe("play-song");
    expect(parseVoiceIntent("what devices are connected to my network").kind).toBe("network-devices");
    expect(classifyAction("play a song on youtube").scope).toBe("browser.use");
  });
});

describe("settings", () => {
  it("all sections, defaults safe, raw API key refused", () => {
    expect(SETTINGS_SECTIONS).toEqual(["Voice", "Permissions", "Language", "Theme", "Model", "Browser", "Connectors", "Learning", "Learn from my screen", "Shortcut", "Privacy", "Backup", "History", "Account", "About"]);
    const s = normalizeSettings({ theme: "light", model: { provider: "x", name: "y", apiKeyReference: "sk-secret123" }, privacy: { telemetry: false }, shortcut: "bad" });
    expect(s.theme).toBe("light");
    expect(s.model.apiKeyReference).toBeUndefined();
    expect(s.privacy.localOnly).toBe(true);
    expect(s.shortcut).toBe("CmdOrCtrl+Shift+K");
    expect(defaultSettings().permissions.askEveryTime).toBe(true);
  });
  it("update, history, backup round-trip", () => {
    let s = updateSettings(defaultSettings(), { language: "ur", account: { name: "Zain", email: "a@b.co" } });
    s = addHistory(s, "play song", "okay");
    expect(s.history).toHaveLength(1);
    expect(importSettings(exportSettings(s)).account.name).toBe("Zain");
    expect(clearHistory(s).history).toHaveLength(0);
  });
});
