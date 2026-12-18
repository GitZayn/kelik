/**
 * Zain 2026-12-16: Chrome mirror realtime (not ~1fps images),
 * Kelik-group tab strip, input lock both browsers, persistent
 * retry truly (never "say it once more"), create website ->
 * Studio brief form inside Kelik, never browser search.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, afterEach } from "vitest";
import { kelikBrowserHtml } from "../src/agent/browser-page.js";
import { studioCreateHtml } from "../src/agent/studio-create-page.js";
import { createVoiceSession, handleVoiceUtterance, voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");
const bridgePkg = require("../desktop/extension-bridge.cjs");
const root = join(__dirname, "..");
let bridges: any[] = [];
afterEach(() => { for (const b of bridges) b.server.close(); bridges = []; });

describe("realtime mirror + input lock", () => {
  it("extension streams screencast frames, Kelik-group tabs only", () => {
    const bg = readFileSync(join(root, "extension/background.js"), "utf8");
    const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
    expect(manifest.version).toBe("1.6.13");
    expect(manifest.permissions).toContain("debugger");
    expect(bg).toContain("Page.startScreencast");
    expect(bg).toContain("screencastFrameAck");
    expect(bg).toContain("kelikGroupTabs");
    expect(bg).toContain('mode: "fallback"'); // honest 2fps fallback, never fake realtime
    expect(bg).toContain("mirror-input");
  });

  it("panel: canvas live stream, tab strip, fps, lock overlay both browsers", () => {
    const html = kelikBrowserHtml("3.20.58");
    expect(html).toContain('id="mirrorCanvas"');
    expect(html).toContain('id="mirrorTabs"');
    expect(html).toContain("mirror-consumer?ticket=");
    expect(html).toContain("LIVE ");
    expect(html).toContain('id="pageLock"');
    expect(html).toContain('id="mirrorLock"');
    expect(html).toContain("Kelik has control — press <b>Take control</b>");
    expect(html).toContain('id="controlToggle"'); // Take control always visible
    const main = readFileSync(join(root, "desktop/main.cjs"), "utf8");
    expect(main).toContain("before-input-event"); // guest input blocked while Kelik control
  });

  it("bridge relays producer frames to consumer, input locked until Take control", async () => {
    const bridge = bridgePkg.createExtensionBridge({});
    bridges.push(bridge);
    await new Promise<void>((r) => bridge.server.listen(0, "127.0.0.1", r));
    const port = bridge.server.address().port;
    const base = `http://127.0.0.1:${port}`;
    const { code } = bridge.startPairing();
    const pair = await fetch(`${base}/pair`, { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) }).then((r) => r.json());
    // Input lock at bridge level too.
    const locked = await bridge.mirrorInput({ kind: "click", x: 0.5, y: 0.5 });
    expect(locked.locked).toBe(true);
    bridge.setUserControl(true);
    // Consumer with one-time ticket.
    const { ticket } = bridge.mirrorTicket();
    const consumer = new WebSocket(`ws://127.0.0.1:${port}/mirror-consumer?ticket=${ticket}`);
    consumer.binaryType = "arraybuffer";
    const gotFrame = new Promise<ArrayBuffer>((resolve) => {
      consumer.onmessage = (ev: any) => resolve(ev.data);
    });
    await new Promise((r) => { consumer.onopen = r; });
    const producer = new WebSocket(`ws://127.0.0.1:${port}/mirror-producer`);
    await new Promise((r) => { producer.onopen = r; });
    producer.send(JSON.stringify({ token: pair.token }));
    await new Promise((r) => setTimeout(r, 60));
    producer.send(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]).buffer);
    const frame = await gotFrame;
    expect(new Uint8Array(frame)[0]).toBe(0xff);
    expect(bridge.getMirror().streaming).toBe(true);
    producer.close(); consumer.close();
  });
});

describe("persistent retry truly", () => {
  it("play pasoori: open fails twice, Kelik retries itself, then plays", async () => {
    const fake = makeFakeStepPage();
    let opens = 0; const narrated: string[] = [];
    const adapter = {
      settleMs: 0,
      open: async (url: string) => {
        opens += 1;
        if (opens < 3) return { ok: false, error: "couldn't open" };
        await fake.openExternal(url); return { ok: true };
      },
      snapshot: async () => (opens < 3 ? null : fake.page),
      clickElement: async (id: string) => fake.browserPage.clickElement(id),
      clickLabel: async (label: string) => fake.browserPage.clickText(label),
      typeElement: async (id: string, text: string, o: any) => fake.browserPage.typeElement(id, text, o),
      scroll: async () => ({ ok: true, verified: true }),
      reload: async () => ({ ok: true }),
      narrate: (t: string) => narrated.push(t),
    };
    const r = await step.playSongStepByStep(adapter, "Pasoori");
    expect(opens).toBe(3);
    expect(r.ok).toBe(true);
    expect(narrated.join(" ")).toContain("dobara kehne ki zaroorat nahi");
    expect(JSON.stringify(r)).not.toContain("once more");
  });
});

describe("thinking ticker", () => {
  it("status + step ticker fixed bottom above message bar, not hero", () => {
    const html = voiceInterfaceHtml("3.20.58");
    expect(html).toContain("#status{pointer-events:none;position:fixed");
    expect(html).toContain("bottom:74px");
    expect(html).toContain("#stepLog{pointer-events:none;position:fixed");
    expect(html).toContain("bottom:112px");
  });
});

describe("create website -> details in chat, no Studio (Zain 2026-12-16)", () => {
  it("bare create asks brief questions in chat, nothing runs, next answer builds", () => {
    const s0 = createVoiceSession();
    const t1 = handleVoiceUtterance(s0, "create a website");
    expect(t1.reply).toContain("business or website name");
    expect(t1.reply).toContain("no Studio will open");
    expect(t1.plan.kind).toBe("create-website");
    expect(t1.plan.target).toBe("__brief_chat__");
    expect(t1.readyToRun).not.toBe(true);
    const t2 = handleVoiceUtterance(t1.session,
      "Bright Driving School, automatic lessons in Birmingham, booking and prices, phone 07123456789");
    expect(t2.plan.kind).toBe("create-website");
    expect(t2.readyToRun).toBe(true);
    expect(t2.plan.request).toContain("Bright Driving School");
  });

  it("studio page: brief form + live preview, no browser search", () => {
    const html = studioCreateHtml("3.20.58", "");
    expect(html).toContain("Kelik Studio");
    expect(html).toContain('id="preview"');
    expect(html).toContain('id="build"');
    expect(html).toContain("/api/studio/save");
    expect(html).not.toContain("google.com/search");
    const exec = readFileSync(join(root, "desktop/execute.cjs"), "utf8");
    const createCase = exec.slice(exec.indexOf('case "create-website"'), exec.indexOf('case "publish"'));
    expect(createCase).not.toContain("openStudioCreate");
    expect(createCase).not.toContain("openUrl(openExternal");
  });
});
