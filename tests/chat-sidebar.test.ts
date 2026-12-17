import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";

// Chat history sidebar (Zain 2026-12-15): hamburger opens a
// sidebar listing all chats on desktop and web.
describe("chat history sidebar", () => {
  const desktop = voiceInterfaceHtml("test");

  it("desktop: hamburger button opens sidebar with all chats, new chat and delete", () => {
    expect(desktop).toContain('id="chatsBtn"');
    expect(desktop).toContain('aria-label="Open chat history"');
    expect(desktop).toContain('aria-controls="chatSidebar"');
    expect(desktop).toContain('<aside id="chatSidebar"');
    expect(desktop).toContain("Side chats"); // Design D label
    expect(desktop).toContain("+ New chat");
    expect(desktop).toContain('id="chatList"');
    expect(desktop).toContain('del.textContent="Delete"');
    expect(desktop).toContain("Saved on this PC only.");
    // No old inline panel left behind.
    expect(desktop).not.toContain("chatsPanel");
  });

  it("desktop: current chat highlighted, sidebar closes on open/new/Escape/scrim", () => {
    expect(desktop).toContain('currentChatId===c.id?" current":""');
    expect(desktop).toContain(".chat-row.current");
    expect(desktop).toContain("closeSidebar();statusEl.textContent=\"Chat opened.");
    expect(desktop).toContain("closeSidebar();statusEl.textContent=\"New chat.");
    expect(desktop).toContain('e.key==="Escape"');
    expect(desktop).toContain('getElementById("sidebarScrim").addEventListener("click",closeSidebar)');
  });

  it("desktop: pushes content and message bar on wide screens, overlays on mobile", () => {
    expect(desktop).toContain("@media (min-width:900px)");
    expect(desktop).toContain("body.sidebar-open{padding-left:336px}");
    expect(desktop).toContain("body.sidebar-open form{left:320px}");
    expect(desktop).toContain("width:min(320px,86vw)");
    expect(desktop).toContain("transform:translateX(-105%)");
  });

  it("web agent: hamburger sidebar with multi-chat storage, open/new/delete/current", () => {
    const webPath = join(process.cwd(), "..", "zarvik", "site-v2", "keep", "agent.html");
    if (!existsSync(webPath)) return; // sibling website repo absent in CI
    const web = readFileSync(webPath, "utf8");
    if (!web.trim()) return;
    expect(web).toContain('id="chatsBtn"');
    expect(web).toContain('aria-label="Open chat history"');
    expect(web).toContain('<aside id="chatSidebar"');
    expect(web).toContain("Side chats"); // Design D label
    expect(web).toContain("+ New chat");
    expect(web).toContain("kelik-web-chats");
    expect(web).toContain("function openChat(id)");
    expect(web).toContain("function deleteChat(id)");
    expect(web).toContain("function startNewChat()");
    expect(web).toContain('c.id===currentChatId?" current":""');
    expect(web).toContain("body.sidebar-open .bar{left:320px}");
    expect(web).toContain("Saved in this browser only.");
    // Old single history migrates instead of being lost.
    expect(web).toContain('localStorage.getItem("kelik-web-history")');
  });
});
