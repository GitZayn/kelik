import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { voiceInterfaceHtml, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { isConversationTalk } from "../src/agent/conversation.js";
import {
  defaultLongMemory, editLongMemoryItem, extractDurableFacts,
  longMemoryContext, normalizeLongMemory, recallDurableMemory,
} from "../src/agent/long-memory.js";
import { settingsHtml } from "../src/agent/settings-page.js";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("final audit: design dark/light, mascot centre, hamburger, full-width fixed", () => {
  const html = voiceInterfaceHtml("3.20.71");
  it("mascot is inside the centred pill in first paint, version bar shown", () => {
    const pill = html.indexOf('id="kelikPill"');
    const mascot = html.indexOf('id="mascot"');
    expect(pill).toBeGreaterThan(-1);
    expect(mascot).toBeGreaterThan(pill);
    expect(html).toContain('id="versionBar">Kelik version 3.20.71');
    expect(html.match(/id="mascot"/g)).toHaveLength(1);
  });
  it("topbar (hamburger + pill + call) is fixed and full width", () => {
    expect(html).toContain(".topbar{position:fixed;top:0;left:0;right:var(--kelik-panel-w,0px)");
    expect(html).toContain("body.sidebar-open .topbar{left:330px}");
    expect(html).toContain("#kelikPill{margin-top:44px;justify-self:center}");
    expect(html).toContain('id="chatsBtn" type="button" aria-label="Open chat history"');
  });
  it("scrollbars + color-scheme match dark and light", () => {
    expect(html).toContain("scrollbar-color:#3a3a3e #000");
    expect(html).toContain("body.light *{scrollbar-color:#d8b98f #fff6ea}");
    expect(html).toContain("body.light ::-webkit-scrollbar-thumb{background:#d8b98f");
    expect(html).toContain(":root{color-scheme:dark}");
    expect(html).toContain("body.light{color-scheme:light}");
    expect(settingsHtml("3.20.71")).toContain("scrollbar-color:#d8b98f #fff6ea");
    expect(settingsHtml("3.20.71")).toContain('id="versionBar">Kelik version 3.20.71');
  });
  it("light gaps fixed (step log, sidebar labels, secure input)", () => {
    expect(html).toContain("body.light #stepLog{background:#fffdf8");
    expect(html).toContain("body.light .side-note,body.light .sideLabel{color:#6f7d72}");
    expect(html).toContain('body:not(.light) #secureInput{background:#26262a!important');
  });
  it("desktop window: version title, dark frame, theme IPC", () => {
    const main = read("desktop/main.cjs");
    expect(main).toContain("title: `Kelik ${kelikVersion()}`");
    expect(main).toContain('backgroundColor: "#000000"');
    expect(main).toContain('ipcMain.on("kelik:theme"');
    expect(main).toContain("nativeTheme.themeSource");
    expect(read("desktop/preload.cjs")).toContain('setTheme:');
    expect(html).toContain("window.kelikDesktop.setTheme(t)");
  });
});

describe("final audit: chat smalltalk vs action priority", () => {
  it("greeting + action executes, never a greeting reply", () => {
    for (const p of ["hello, open calculator", "thanks, make a website for a bakery",
      "hi play pasoori", "shukriya, email bhej do", "hello search hotels in Lahore"]) {
      expect(isConversationTalk(p), p).toBe(false);
      expect(parseVoiceIntent(p).kind, p).not.toBe("conversation");
    }
  });
  it("pure small talk and joke still talk", () => {
    expect(isConversationTalk("hello, how are you")).toBe(true);
    expect(isConversationTalk("joke sunao")).toBe(true);
    expect(isConversationTalk("thanks for opening it")).toBe(true);
    expect(parseVoiceIntent("joke sunao").kind).toBe("conversation");
  });
});

describe("final audit: voice call latency / no cutoff", () => {
  const html = voiceInterfaceHtml("3.20.71");
  it("240ms silence (realtime endpoint), pre-roll, partial guard, echo flag per utterance", () => {
    expect(html).toContain("silenceMs>endpointMs()");
    expect(html).not.toContain("silenceMs>750");
    expect(html).toContain("preChunks.push(new Float32Array(input))");
    expect(html).toContain("partialBusy");
    expect(html).toContain("transcribeUtterance(chunks,rate,during)");
    expect(html).toContain("engineKnownInstalled");
  });
  it("library: blob URLs never persisted, chat harvest throttled", () => {
    expect(html).toContain('if(src.indexOf("blob:")!==0)persist(it)');
    expect(html).toContain("lastHarvestAt<60000");
  });
});

describe("final audit: long-term memory guards", () => {
  it("edit cannot save a secret", () => {
    const s = { consent: true, items: [{ id: "a", kind: "fact" as const, text: "User's name is Zain", at: 1 }] };
    const r = editLongMemoryItem(s, "a", { text: "my password is hunter2" });
    expect(r.edited).toBe(false);
    expect(r.state.items[0].text).toContain("Zain");
  });
  it("normalize keeps newest 500, context capped", () => {
    const items = Array.from({ length: 600 }, (_, i) => ({ id: `m${i}`, kind: "fact", text: `fact ${i}`, at: i }));
    const n = normalizeLongMemory({ consent: true, items });
    expect(n.items).toHaveLength(500);
    expect(n.items[499].text).toBe("fact 599");
    expect(longMemoryContext(n).length).toBeLessThanOrEqual(4000);
  });
  it("false facts do not extract; preference stops before action clause", () => {
    expect(extractDurableFacts("call me when you are free")).toHaveLength(0);
    expect(extractDurableFacts("i run a fever")).toHaveLength(0);
    expect(extractDurableFacts("i like dark design and open youtube")[0].value).toBe("dark design");
  });
  it("forget it + action is not a memory delete", () => {
    const s = { consent: true, items: [{ id: "a", kind: "fact" as const, text: "User's name is Zain", at: 1, key: "name" }] };
    expect(recallDurableMemory(s, "forget it, open youtube")).toBeNull();
    expect(recallDurableMemory(defaultLongMemory(), "mera naam kya hai")?.reply).toContain("You have not told me your name yet");
  });
});
