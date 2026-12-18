import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain CJS module
import { createPcSession } from "../desktop/pc-session.cjs";
// @ts-expect-error plain CJS module
import { pillLabel, pillShowsStop, buildOverlayHtml } from "../desktop/overlay.cjs";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("persistent PC session (Zain: ek kam kar k access chor deta hai)", () => {
  it("finishing a task returns to Ready, session/access held, next task reuses it", async () => {
    const s = createPcSession();
    const first = await s.enqueue("Open Notepad", async () => ({ ok: true }));
    expect(first.ok).toBe(true);
    expect(s.state()).toBe("ready"); // not off — access held
    expect(s.pillState()).toEqual({ mode: "ready", step: "Type a command" });
    const id = s.status().sessionId;
    await s.enqueue("Mute YouTube", async () => ({ ok: true }));
    expect(s.status().sessionId).toBe(id); // same session
    expect(s.status().tasksDone).toBe(2);
    expect(s.state()).toBe("ready");
  });

  it("tasks queue in order, one at a time; pill shows queued count", async () => {
    const s = createPcSession();
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const a = s.enqueue("First", async () => { order.push("a-start"); await gate; order.push("a-end"); });
    const b = s.enqueue("Second", async () => { order.push("b"); });
    await tick();
    expect(order).toEqual(["a-start"]); // b held, not interleaved/lost
    expect(s.pillState().step).toContain("1 queued");
    release();
    await Promise.all([a, b]);
    expect(order).toEqual(["a-start", "a-end", "b"]);
    expect(s.state()).toBe("ready");
  });

  it("Stop cancels only that queued task; session and queue continue", async () => {
    const s = createPcSession();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const ran: string[] = [];
    const a = s.enqueue("First", async () => { await gate; ran.push("a"); }, { clientTaskId: "t1" });
    const b = s.enqueue("Second", async () => { ran.push("b"); }, { clientTaskId: "t2" });
    const c = s.enqueue("Third", async () => { ran.push("c"); }, { clientTaskId: "t3" });
    await tick();
    s.stopTask({ clientTaskId: "t2" });
    release();
    const results = await Promise.all([a, b, c]);
    expect(results[1].cancelled).toBe(true);
    expect(ran).toEqual(["a", "c"]);
    expect(s.state()).toBe("ready");
  });

  it("takeover pauses with queue held; give-back resumes same session", async () => {
    const s = createPcSession();
    s.ensure();
    s.takeover();
    let ran = false;
    const p = s.enqueue("Queued", async () => { ran = true; });
    await tick();
    expect(ran).toBe(false);
    expect(s.pillState()).toMatchObject({ mode: "paused", step: "You have control" });
    s.giveBack();
    await p;
    expect(ran).toBe(true);
    expect(s.state()).toBe("ready");
  });

  it("connection lost -> reconnecting pill, queue held, reconnect resumes it", async () => {
    let up = false;
    const s = createPcSession({
      check: async () => up,
      sleep: async () => { up = true; },
      reconnectDelayMs: 1,
    });
    s.ensure();
    const reconnecting = s.connectionLost("Chrome disconnected");
    expect(s.state()).toBe("reconnecting");
    expect(s.pillState()).toMatchObject({ mode: "paused", step: "Reconnecting…" });
    let ran = false;
    const p = s.enqueue("After reconnect", async () => { ran = true; return { ok: true }; });
    expect(await reconnecting).toBe(true);
    await p;
    expect(ran).toBe(true);
    expect(s.status().reconnects).toBe(1);
    expect(s.state()).toBe("ready");
  });

  it("reconnect exhausting attempts stays paused honestly, queue not discarded", async () => {
    const s = createPcSession({
      check: async () => false, sleep: async () => {}, reconnectDelayMs: 1,
      maxReconnectAttempts: 2,
    });
    s.ensure();
    expect(await s.connectionLost("gone")).toBe(false);
    expect(s.state()).toBe("paused");
    const p = s.enqueue("Held", async () => ({ ok: true }));
    await tick();
    expect(s.status().queueLength).toBe(1); // held, not lost
    s.giveBack();
    await p;
    expect(s.state()).toBe("ready");
  });

  it("ready pill: English label, Type offered, no Stop pretending a task", () => {
    expect(pillLabel({ mode: "ready", step: "Type a command" })).toBe("Ready · Type a command");
    expect(pillShowsStop({ mode: "ready" })).toBe(false);
    const html = buildOverlayHtml({ mode: "ready", step: "Type a command" });
    expect(html).toContain("Ready · Type a command");
    expect(html).toContain("kelik-overlay://type");
    expect(html).not.toContain(">Stop<");
  });

  it("main wiring: session held after task, pill commands queued, takeover synced", () => {
    const main = readFileSync(join(process.cwd(), "desktop", "main.cjs"), "utf8");
    expect(main).toContain('require("./pc-session.cjs")');
    expect(main).toContain("pcSession.enqueue(");
    expect(main).toContain("overlayShow(pcSession.pillState())");
    expect(main).toContain("pcSession.connectionLost(");
    expect(main).toContain("pcSession.takeover()");
    expect(main).toContain("pcSession.giveBack()");
    const pkg = readFileSync(join(process.cwd(), "desktop", "package.json"), "utf8");
    expect(pkg).toContain('"pc-session.cjs"');
  });
});
