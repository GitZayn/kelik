import { describe, expect, it } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { kelikBrowserHtml } from "../src/agent/browser-page.js";
import { studioCreateHtml } from "../src/agent/studio-create-page.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { loginHtml } from "../src/agent/local-login.js";

// Zain PC 2026-12-16: every app button dead + Send landed on a
// blank "Not found". Root cause: a literal newline inside a
// string in the voice page script (join("\n") in the template)
// killed the whole script, so no click handler ever attached
// and the form submitted natively to "/?" which 404'd.
// Guard: every shipped page script must parse, every button
// id must have a handler wired in the same page, and the
// ticker must never block clicks.
const pages: Record<string, string> = {
  voice: voiceInterfaceHtml("3.20.60"),
  browser: kelikBrowserHtml("3.20.60", "google.com"),
  studio: studioCreateHtml("3.20.60", ""),
  settings: settingsHtml("3.20.60"),
  login: loginHtml("3.20.60"),
};

function scripts(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

describe("app buttons work, never blank (Zain PC 2026-12-16)", () => {
  it("every page script parses — no dead buttons from a syntax error", () => {
    for (const [name, html] of Object.entries(pages)) {
      for (const script of scripts(html)) {
        expect(() => new Function(script), `${name} script`).not.toThrow();
      }
    }
  });

  it("voice page wires every button id to a click/submit handler", () => {
    const html = pages.voice;
    const script = scripts(html).join("\n");
    for (const id of [
      "chatsBtn", "closeSidebar", "newChat", "openBrowser",
      "testMic", "testMouse", "testVoice", "mic", "attachBtn",
      "attachRemove", "secureBrowser", "secureClose",
      "imageLightboxClose",
    ]) {
      expect(html, id).toContain(`id="${id}"`);
      expect(script, `${id} handler`).toMatch(
        new RegExp(`(getElementById\\("${id}"\\)|\\b${id})\\.addEventListener\\("click"`),
      );
    }
    // Send: form submit is intercepted, never a native GET to "/?".
    expect(script).toContain('getElementById("typeForm").addEventListener("submit"');
    expect(script).toContain("e.preventDefault()");
    // Permission card buttons.
    expect(script).toContain('querySelectorAll("[data-answer]")');
  });

  it("browser panel wires bar, mirror and lock buttons", () => {
    const script = scripts(pages.browser).join("\n");
    for (const id of ["back", "fwd", "reload", "go", "chromeTab", "controlToggle", "closePanel", "mirrorRepair"]) {
      expect(script, `${id} handler`).toMatch(
        new RegExp(`(getElementById\\("${id}"\\)|\\b${id})\\.addEventListener\\("click"`),
      );
    }
  });

  it("ticker/status never block clicks", () => {
    expect(pages.voice).toContain("#status{pointer-events:none;");
    expect(pages.voice).toContain("#stepLog{pointer-events:none;");
    expect(pages.voice).toContain("#attachPreview{pointer-events:none;");
  });

  it("desktop server falls back home, never blank Not found", async () => {
    const fs = await import("node:fs");
    const server = fs.readFileSync("desktop/server.cjs", "utf8");
    expect(server).toContain("Never blank");
    expect(server).not.toContain('res.end("Not found")');
    expect(server).toContain('req.url.split("?")[0] === "/settings"');
  });

  it("installer packs every desktop module main.cjs requires + all dist pages", async () => {
    const fs = await import("node:fs");
    const pkg = JSON.parse(fs.readFileSync("desktop/package.json", "utf8"));
    const files: string[] = pkg.build.files.filter((f: unknown) => typeof f === "string");
    const main = fs.readFileSync("desktop/main.cjs", "utf8");
    const required = [...main.matchAll(/require\("\.\/([a-z-]+\.cjs)"\)/g)].map((m) => m[1]);
    for (const mod of required) expect(files, mod).toContain(mod);
    // All page modules ship inside dist (voice/browser/studio/settings/login).
    const dist = pkg.build.files.find((f: { to?: string }) => typeof f === "object" && f.to === "kelik/dist");
    expect(dist).toBeTruthy();
    expect(pkg.build.extraResources[0].to).toBe("kelik-extension");
  });
});
