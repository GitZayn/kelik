import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { createTaskManager } = require("../desktop/task-manager.cjs");
const stepBrowser = require("../desktop/step-browser.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
const { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard } =
  require("../dist/agent/voice-interface.js");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("parallel tasks, separate tabs (Zain loop fix)", () => {
  it("two tasks run parallel; cancelling one never touches the other", async () => {
    const tasks = createTaskManager();
    const a = tasks.begin("play pasoori");
    const b = tasks.begin("search weather");
    expect(b.id).toBeGreaterThan(a.id);
    expect(a.cancelled()).toBe(false); // new task does NOT cancel old
    expect(tasks.status().map((t: any) => t.id)).toEqual([a.id, b.id]);

    tasks.cancel(a.id, "stop");
    expect(a.cancelled()).toBe(true);
    expect(b.cancelled()).toBe(false);
    expect(tasks.status().find((t: any) => t.id === b.id).cancelled).toBe(false);
  });

  it("persistent retry stops for its own cancelled task only", async () => {
    const tasks = createTaskManager();
    const a = tasks.begin("task a");
    const b = tasks.begin("task b");
    let aAttempts = 0;
    const aRun = stepBrowser.playSongStepByStep(
      { signal: a.signal, settleMs: 1,
        open: async () => { aAttempts += 1; await sleep(20); return { ok: false, error: "no" }; },
        snapshot: async () => null, narrate: () => {} },
      "Pasoori",
    );
    await sleep(30);
    tasks.cancel(a.id, "stop");
    const aOut = await aRun;
    expect(aOut.cancelled).toBe(true);
    expect(b.cancelled()).toBe(false);
    expect(aAttempts).toBeLessThanOrEqual(2); // no 4x retry loop after cancel
  });

  it("bridge: each task opens its own fresh tab, commands carry taskId", async () => {
    const sent: any[] = [];
    const bridge = createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd);
        if (cmd.type === "open-url") return { ok: true, cursorShown: true };
        if (cmd.type === "read-page")
          return { ok: true, page: { url: "https://www.youtube.com/", title: "YouTube", fingerprint: "x", elements: [] } };
        return { ok: true };
      },
    });
    const tasks = createTaskManager();
    const a = tasks.begin("open youtube");
    const b = tasks.begin("open youtube again");
    const [ra, rb] = await Promise.all([
      bridge.routePlan({ kind: "open-website", target: "youtube.com", request: "open youtube", __task: a }, {}, {}),
      bridge.routePlan({ kind: "open-website", target: "youtube.com", request: "open youtube", __task: b }, {}, {}),
    ]);
    expect(ra.ok).toBe(true);
    expect(rb.ok).toBe(true);
    const opens = sent.filter((c) => c.type === "open-url");
    expect(opens).toHaveLength(2);
    // Both fresh tabs (old tab never reused/navigated), distinct taskIds
    expect(opens.every((c) => c.freshTab === true)).toBe(true);
    expect(new Set(opens.map((c) => c.taskId))).toEqual(new Set([a.id, b.id]));
    // Reads are scoped to each task's own tab too
    const reads = sent.filter((c) => c.type === "read-page");
    expect(reads.every((c) => typeof c.taskId === "number")).toBe(true);
  });

  it("server sequence: two commands parallel, stop one, other completes", async () => {
    const started: string[] = [];
    const server = createKelikDesktopServer(
      { voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance, answerVoicePermission, pendingPermissionCard },
      "3.20.61",
      async (plan: any) => {
        started.push(plan.request);
        // Long task: waits until cancelled or 400ms, checking its own signal
        for (let i = 0; i < 40; i += 1) {
          if (plan.__task.cancelled()) return plan.__task.result();
          await sleep(10);
        }
        return { ok: true, message: `done: ${plan.request}` };
      },
      {},
    );
    const url = await listenLocal(server);
    try {
      const post = (path: string, body: any) => fetch(url.replace(/\/$/, "") + path, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      }).then((r) => r.json());
      const p1 = post("/api/voice", { text: "open youtube" });
      await sleep(60);
      const p2 = post("/api/voice", { text: "open facebook" });
      await sleep(60);
      // Both running in parallel, neither queued behind the other
      const status = await fetch(url.replace(/\/$/, "") + "/api/task/status").then((r) => r.json());
      expect(status.tasks.length).toBeGreaterThanOrEqual(2);
      const firstId = Math.min(...status.tasks.map((t: any) => t.id));
      const stopped = await post("/api/task/stop", { taskId: firstId });
      expect(stopped.stopped).toBe(true);
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.cancelled).toBe(true);
      expect(r2.cancelled).toBeFalsy();
      expect(started.map((x) => x.toLowerCase())).toContain("open youtube");
      expect(started).toContain("open facebook");
    } finally {
      server.close();
    }
  });

  it("extension binds taskId to its own tab; mirror switch steals nothing", () => {
    const bg = readFileSync(join(process.cwd(), "extension/background.js"), "utf8");
    expect(bg).toContain("const taskTabs = new Map()");
    expect(bg).toContain("bindTaskTab(command.taskId, tab.id)");
    expect(bg).toContain("freshTaskTab");
    // Mirror selection must not overwrite the working tab
    expect(bg).not.toContain("mirrorTabId = tab.id; kelikTabId = tab.id");
    const html = voiceInterfaceHtml("3.20.61");
    expect(html).toContain('id="stopTaskStack"');
    expect(html).toContain('className="stopTaskBtn"');
    expect(html).toContain("/api/task/stop");
  });
});

describe("Chrome connection stability (drop/connect loop fix)", () => {
  it("single poller, heartbeat keeps status connected, disconnect is honest", async () => {
    const bridge = createExtensionBridge({});
    await bridge.listen(0);
    const port = bridge.server.address().port;
    const base = `http://127.0.0.1:${port}`;
    try {
      const { code } = bridge.startPairing();
      const pair = await fetch(`${base}/pair`, { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) }).then((r) => r.json());
      expect(pair.ok).toBe(true);
      const auth = { authorization: `Bearer ${pair.token}`, "x-kelik-extension-version": "1.6.0" };
      // Heartbeat ping -> connected, and stays connected
      await fetch(`${base}/ping`, { headers: auth });
      expect(bridge.status().connected).toBe(true);
      expect(bridge.status().state).toBe("connected");
      // Two competing long-polls: first is replaced, second gets the command
      const poll1 = fetch(`${base}/next`, { headers: auth }).then((r) => r.json());
      await sleep(50);
      const poll2 = fetch(`${base}/next`, { headers: auth }).then((r) => r.json());
      const r1 = await poll1;
      expect(r1.replaced).toBe(true);
      const cmdPromise = bridge.command({ type: "read-page", taskId: 7 }, 5000);
      const r2 = await poll2;
      expect(r2.command.type).toBe("read-page");
      expect(r2.command.taskId).toBe(7);
      await fetch(`${base}/result`, { method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ id: r2.id, result: { ok: true, page: { url: "https://x.test/" } } }) });
      expect((await cmdPromise).ok).toBe(true);
      expect(bridge.status().connected).toBe(true);
      // Disconnect: status honest, old token rejected
      bridge.disconnect();
      expect(bridge.status().connected).toBe(false);
      const after = await fetch(`${base}/ping`, { headers: auth });
      expect(after.status).toBe(401);
    } finally {
      bridge.server.close();
    }
  });

  it("extension: single poll loop, heartbeat, backoff, single mirror socket", () => {
    const bg = readFileSync(join(process.cwd(), "extension/background.js"), "utf8");
    expect(bg).toContain("if (polling) return; // single socket, always");
    expect(bg).not.toContain("polling = false; pollLoop()");
    expect(bg).toContain("startHeartbeat");
    expect(bg).toContain("backoffMs = Math.min(backoffMs * 2, 30000)");
    expect(bg).toContain("mirrorWsConnecting");
  });
});

describe("checkpoint resume + stuck back route", () => {
  it("retry resumes failed step only; back route used; completed steps kept", async () => {
    let backs = 0;
    const adapter: any = {
      settleMs: 1,
      checkpoint: { opened: true, typed: true, searched: true },
      snapshot: async () => ({ url: "https://www.youtube.com/results?search_query=pasoori", title: "pasoori - YouTube", elements: [], text: "" }),
      back: async () => { backs += 1; return { ok: true }; },
      scroll: async () => ({ ok: true }),
      narrate: () => {},
    };
    const run = {
      settle: async () => adapter.snapshot(),
      snapshot: async () => adapter.snapshot(),
      decide: async () => {},
      narrate: async () => {},
      click: async () => ({ clicked: true }),
      type: async () => ({ typed: true, verified: true }),
      steps: [],
    };
    let calls = 0;
    const decide = (_snap: any, ctx: any) => {
      calls += 1;
      // Completed steps must still be checkpointed on every retry
      expect(ctx.typed).toBe(true);
      expect(ctx.searched).toBe(true);
      if (calls <= 3) return { type: "fail", reason: "result not visible yet", message: "stuck" };
      return { type: "done", message: "resumed and done" };
    };
    const out = await stepBrowser.runDecisionLoop(run, adapter, decide, { maxSteps: 20 });
    expect(out.ok).toBe(true);
    expect(backs).toBeGreaterThanOrEqual(1); // stuck -> Back/alternate, then resume
    expect(adapter.checkpoint.typed).toBe(true);
    expect(adapter.checkpoint.searched).toBe(true);
  });
});
