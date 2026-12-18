import { describe, expect, it } from "vitest";
import * as voice from "../src/agent/voice-interface.js";
import { durableMemoryReply } from "../src/agent/knowledge-routing.js";
import {
  applyDurableFacts, defaultLongMemory, extractDurableFacts,
  normalizeLongMemory, recallDurableMemory,
} from "../src/agent/long-memory.js";
import { defaultSettings } from "../src/agent/settings.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

describe("durable long-term memory", () => {
  it("name told once is recalled in a new session (state round-trip)", () => {
    const told = durableMemoryReply(defaultLongMemory(), "mera naam Zain hai", 1000);
    expect(told.reply).toContain("Remembered: your name, Zain");
    expect(told.nextState?.consent).toBe(true);
    // One week later, brand-new chat: only the saved local state survives.
    const restored = normalizeLongMemory(JSON.parse(JSON.stringify(told.nextState)));
    const asked = durableMemoryReply(restored, "mera naam kya hai", 1000 + 7 * 86400000);
    expect(asked.reply).toContain("Zain");
  });

  it("correction replaces the old name, never piles up", () => {
    const a = applyDurableFacts(defaultLongMemory(), "my name is Zain", 1);
    const b = applyDurableFacts(a.state, "mera naam Ahmed hai", 2);
    expect(b.state.items.filter((i) => i.key === "name")).toHaveLength(1);
    expect(recallDurableMemory(b.state, "what is my name")?.reply).toContain("Ahmed");
    expect(recallDurableMemory(b.state, "what is my name")?.reply).not.toContain("Zain");
  });

  it("business, preference and decision extract; questions do not", () => {
    const facts = extractDurableFacts("mera business Zee Developers hai");
    expect(facts[0]).toMatchObject({ key: "business", value: "Zee Developers" });
    expect(extractDurableFacts("mujhe dark design pasand hai")[0].kind).toBe("preference");
    expect(extractDurableFacts("we decided to launch on Friday")[0].kind).toBe("fact");
    expect(extractDurableFacts("mera naam kya hai?")).toHaveLength(0);
    expect(extractDurableFacts("website banao driving school ki")).toHaveLength(0);
  });

  it("secrets are never extracted or remembered", () => {
    expect(extractDurableFacts("mera naam Zain hai, password hunter2 hai")).toHaveLength(0);
    expect(extractDurableFacts("my api key is abc")).toHaveLength(0);
    const r = durableMemoryReply(defaultLongMemory(), "mera naam Zain hai");
    expect(JSON.stringify(r.nextState)).not.toContain("password");
  });

  it("forget deletes; list shows what is remembered", () => {
    const a = applyDurableFacts(defaultLongMemory(), "mera naam Zain hai", 1);
    expect(durableMemoryReply(a.state, "kya yaad hai").reply).toContain("Zain");
    const gone = durableMemoryReply(a.state, "mera naam bhool jao");
    expect(gone.nextState?.items).toHaveLength(0);
    expect(durableMemoryReply(gone.nextState!, "mera naam kya hai").reply).toContain("You have not told me your name yet");
  });

  it("desktop server: tell name, new chat recalls, delete works", async () => {
    let current: any = { ...defaultSettings(), longMemory: { consent: false, items: [] } };
    const settings = { load: () => current, save: (next: any) => { current = next; return next; } };
    const server = serverMod.createKelikDesktopServer(voice, "test", null, { settings });
    const url: string = await serverMod.listenLocal(server);
    const post = async (text: string) => (await fetch(url + "api/voice", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    })).json();
    try {
      const told = await post("mera naam Zain hai");
      expect(told.reply).toContain("Remembered: your name, Zain");
      expect(current.longMemory.items[0].text).toContain("Zain");
      const asked = await post("mera naam kya hai"); // no chatId: new chat
      expect(asked.reply).toContain("Zain");
      await post("mera naam bhool jao");
      expect(current.longMemory.items).toHaveLength(0);
    } finally { server.close(); }
  });
});
