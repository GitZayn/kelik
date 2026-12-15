import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loginHtml } from "../src/agent/local-login.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

// 3.20.54 blockers: login screen was a navy card on cream with
// white-on-cream input text and no mascot; Settings alt buttons
// were white on cream; the chat-sidebar button's initial
// aria-label said "Open menu"; the web mascot was small (96px).
describe("3.20.54 redesign C blockers", () => {
  it("login: cream/coral/green, mascot visible, input text visible", () => {
    const html = loginHtml("3.20.54");
    // Mascot present and big.
    expect(html).toContain('class="login-mascot"');
    expect(html).toContain('aria-label="Kelik mascot with headphones"');
    expect(html).toContain(".login-mascot{width:168px;height:168px");
    // Redesign C palette, no leftover navy card.
    expect(html).toContain("background:#fff6ea;color:#17352b");
    expect(html).toContain("background:#fffdf8;border:1px solid #f0ddc2");
    expect(html).toContain("background:#e85d3d");
    expect(html).not.toContain("#121c30");
    expect(html).not.toContain("#e8eefc");
    // Typed text is dark green on cream, never white on cream.
    expect(html).toContain("background:#fff6ea;color:#17352b;font-size:16px");
    expect(html).not.toContain("background:#fff6ea;color:#fff");
    // Ghost/tab buttons readable too.
    expect(html).toContain(".ghost{background:#ffedd6;border:1px solid #f0ddc2;color:#17352b}");
  });

  it("settings: alt button text contrasts with its cream background", () => {
    const html = settingsHtml("3.20.54");
    expect(html).toContain("button.alt{background:#ffedd6;color:#17352b}");
    expect(html).not.toContain("button.alt{background:#ffedd6;color:#fff}");
  });

  it("voice: alt action button and chat-sidebar aria label", () => {
    const html = voiceInterfaceHtml("3.20.54");
    expect(html).toContain("button.act.alt{background:#ffedd6;color:#17352b}");
    expect(html).toContain(
      'id="chatsBtn" type="button" aria-label="Open chat history"',
    );
    expect(html).not.toContain('aria-label="Open menu"');
  });

  it("web agent: header mascot is big (168px, 128px on mobile)", () => {
    for (const rel of [
      ["..", "zarvik", "site-v2", "keep", "agent.html"],
      ["..", "zarvik", "site-v2", "dist", "agent.html"],
    ]) {
      const webPath = join(process.cwd(), ...rel);
      if (!existsSync(webPath)) continue; // sibling website repo absent in CI
      const web = readFileSync(webPath, "utf8");
      expect(web, rel.join("/")).toContain(
        "header img{width:168px;height:168px",
      );
      expect(web, rel.join("/")).toContain(
        "@media(max-width:640px){header img{width:128px;height:128px}}",
      );
      expect(web, rel.join("/")).not.toContain(
        "header img{width:96px;height:96px",
      );
    }
  });
});
