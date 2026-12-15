import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChatHistoryStore } from "../src/agent/chat-history.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

function store() {
  return new ChatHistoryStore(join(mkdtempSync(join(tmpdir(), "kelik-chats-")), "kelik-chats.json"));
}

describe("chat history (local PC only)", () => {
  it("creates, lists, opens, appends and deletes chats, persisted to disk", () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-chats-")), "kelik-chats.json");
    const s = new ChatHistoryStore(file);
    const c = s.append(null, "open tiktok", "TikTok khol diya hai.");
    expect(c.title).toBe("open tiktok");
    s.append(c.id, "aur phir?", "Phir video chalegi.");
    const fresh = new ChatHistoryStore(file);
    expect(fresh.list()).toHaveLength(1);
    expect(fresh.get(c.id)?.turns).toHaveLength(4);
    const empty = fresh.create();
    expect(fresh.list()[0].id).toBe(empty.id);
    expect(fresh.delete(c.id)).toBe(true);
    expect(fresh.get(c.id)).toBeNull();
    expect(fresh.delete("missing")).toBe(false);
  });

  it("server routes list/new/open/delete and voice turns are saved", async () => {
    const chats = store();
    const voice = {
      voiceInterfaceHtml: () => voiceInterfaceHtml("test"),
      createVoiceSession: () => ({}),
      handleVoiceUtterance: (_s: any, text: string) => ({
        session: {}, reply: "Ji, ho gaya.", needsPermission: false, readyToRun: false,
        plan: { kind: "conversation_chat", request: text, summary: "Ji" },
      }),
      answerVoicePermission: () => ({}),
      pendingPermissionCard: () => null,
      isEverydayCommand: () => true,
    };
    const server = serverMod.createKelikDesktopServer(voice, "test", null, { chats });
    const url: string = await serverMod.listenLocal(server);
    try {
      const turn = await (await fetch(url + "api/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "salam kelik" }) })).json();
      expect(turn.chatId).toBeTruthy();
      const list = await (await fetch(url + "api/chats")).json();
      expect(list.chats[0].title).toBe("salam kelik");
      const opened = await (await fetch(url + "api/chats/" + turn.chatId)).json();
      expect(opened.chat.turns).toHaveLength(2);
      const created = await (await fetch(url + "api/chats", { method: "POST", body: "{}" })).json();
      expect(created.chat.title).toBe("New chat");
      const del = await (await fetch(url + "api/chats/" + turn.chatId, { method: "DELETE" })).json();
      expect(del.ok).toBe(true);
    } finally { server.close(); }
  });

  it("voice page has Chats panel, New chat and delete", () => {
    const html = voiceInterfaceHtml("test");
    expect(html).toContain("chatsBtn");
    expect(html).toContain("New chat");
    expect(html).toContain("Saved on this PC only");
    expect(html).toContain("/api/chats/");
  });
});
