import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  answerVoicePermission, conversationalReply, createVoiceSession, handleVoiceUtterance, pendingPermissionCard,
  isEverydayCommand, isHowToQuestion, isNegatedCommand, parseSearchBoxCommand,
  parseVoiceIntent, parseWindowsSearchQuery, voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";
import { correctHeardCommand } from "../src/agent/heard.js";
import { ChatHistoryStore } from "../src/agent/chat-history.js";
import { runWithAlternateRetry, shouldRetryAlternate } from "../src/agent/learning.js";

const require = createRequire(import.meta.url);
const { createTaskManager } = require("../desktop/task-manager.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const { createKelikDesktopServer, listenLocal } = require("../desktop/server.cjs");
// Use the TS source, never dist/: CI runs npm test before
// npm run build, and the tracked dist/ can lag src/ — the
// server then ran a stale voice module and "pay the
// electricity bill" lost its permission card (line 275).
const voiceMod = {
  voiceInterfaceHtml, createVoiceSession, handleVoiceUtterance,
  answerVoicePermission, pendingPermissionCard, isEverydayCommand,
  conversationalReply, runWithAlternateRetry,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("misroutes: pay / play / how-to / negation / search box", () => {
  it("pay is never heard-corrected into play", () => {
    expect(correctHeardCommand("pay the electricity bill")).toContain("pay");
    expect(correctHeardCommand("enter pasoori in the search box")).toContain("enter");
    const p = parseVoiceIntent("pay the electricity bill");
    expect(p.kind).toBe("make-payment");
    expect(parseVoiceIntent("bill bharo").kind).toBe("make-payment");
    expect(parseVoiceIntent("play pasoori").kind).toBe("play-song");
  });

  it("pay permission is deterministic: card every time, fixed clock", () => {
    // No server, no wall clock, no corpus/Mini routing: a
    // command-shaped payment always asks permission first.
    for (const text of [
      "pay the electricity bill",
      "bill bharo",
      "mera bill pay karo",
      "payment kar do",
      "buy this",
    ]) {
      const p = parseVoiceIntent(text);
      expect(p.kind, text).toBe("make-payment");
      expect(p.scope, text).toBe("payments.make");
      for (let i = 0; i < 3; i += 1) {
        const turn = handleVoiceUtterance(createVoiceSession(), text, 1_700_000_000_000);
        expect(turn.needsPermission, text).toBe(true);
        expect(turn.readyToRun, text).toBe(false);
        expect(turn.plan.kind, text).toBe("make-payment");
      }
    }
    // A bare payment noun is a question, not a payment command.
    expect(parseVoiceIntent("payment gateway kya hai").kind).not.toBe("make-payment");
  });

  it("how-to about pay/play is a question, never the action", () => {
    for (const text of [
      "how to pay electricity bill online",
      "how do I pay my bill",
      "payment kaise karun",
      "buy kaise karte hain",
      "can you tell me how to pay",
      "explain how payment works",
      "how to play pasoori on youtube",
      "pasoori kaise chalate hain",
      "tell me how to play guitar",
    ]) {
      expect(isHowToQuestion(text), text).toBe(true);
      expect(parseVoiceIntent(text).kind, text).toBe("question");
      // Never sent to a model brain that might perform it.
      expect(isEverydayCommand(text), text).toBe(true);
    }
    // Explicit command first keeps its route.
    expect(parseVoiceIntent("search how to pay bill").kind).toBe("search-web");
  });

  it("negation never runs the action it mentions", () => {
    for (const text of [
      "do not play pasoori",
      "don't play pasoori",
      "never play that song",
      "mat chalao pasoori",
      "pasoori mat chalao",
      "song mat lagao",
      "gaana mat chalao",
      "do not pay the bill",
      "payment mat karo",
      "don't buy this",
      "pasoori search mat karo",
    ]) {
      expect(isNegatedCommand(text), text).toBe(true);
      const p = parseVoiceIntent(text);
      expect(p.kind, text).not.toBe("play-song");
      expect(p.kind, text).not.toBe("make-payment");
      expect(p.kind, text).not.toBe("search-web");
      expect(p.scope, text).toBeUndefined();
      expect(isEverydayCommand(text), text).toBe(true);
    }
  });

  it("search box typing is a page search with the query only", () => {
    for (const [text, q] of [
      ["search box mein pasoori likho", "pasoori"],
      ["type pasoori in the search box", "pasoori"],
      ["search box me pasoori type karo", "pasoori"],
      ["pasoori search box mein likho", "pasoori"],
      ["write pasoori in search box", "pasoori"],
      ["search box mein likho pasoori", "pasoori"],
      ["put pasoori in the search box", "pasoori"],
      ["enter pasoori in the search box", "pasoori"],
      ["youtube search box mein pasoori likho", "pasoori"],
    ] as const) {
      const p = parseVoiceIntent(text);
      expect(p.kind, text).toBe("search-web");
      expect(p.target?.toLowerCase(), text).toBe(q);
      expect(parseWindowsSearchQuery(text), text).toBeNull();
    }
    expect(parseSearchBoxCommand("click the search box")?.kind).toBe("mouse");
    expect(parseVoiceIntent("search box par click karo").kind).toBe("mouse");
    // Explicit Windows/taskbar search still routes to Windows.
    expect(parseVoiceIntent("search windows in search bar").kind).toBe("windows-search");
    expect(parseVoiceIntent("search paint in windows search bar").target).toBe("paint");
    expect(parseWindowsSearchQuery("search pasoori in your browser")).toBeNull();
  });
});

describe("duplicate timeout action guard", () => {
  it("alternate retry never runs past a timeout or cancel", async () => {
    const plan: any = { kind: "play-song", request: "play pasoori", target: "pasoori" };
    expect(shouldRetryAlternate(plan, { ok: false, timedOut: true } as any)).toBe(false);
    expect(shouldRetryAlternate(plan, { ok: false, cancelled: true } as any)).toBe(false);
    let runs = 0;
    const out = await runWithAlternateRetry(plan, async () => {
      runs += 1;
      return { ok: false, timedOut: true, message: "timed out" };
    });
    expect(runs).toBe(1);
    expect(out.retried).toBe(false);
  });

  it("extension command timeout is marked timedOut; cancel drops queued + waiting", async () => {
    const bridge = createExtensionBridge({});
    await bridge.listen(0);
    const port = bridge.server.address().port;
    const base = `http://127.0.0.1:${port}`;
    try {
      const { code } = bridge.startPairing();
      const pair = await fetch(`${base}/pair`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      }).then((r) => r.json());
      const auth = { authorization: `Bearer ${pair.token}` };
      // Queued (no poller): cancelTask resolves it cancelled.
      const queued = bridge.command({ type: "click", label: "Subscribe", taskId: 41 }, 5000);
      expect(bridge.cancelTask(41)).toBe(1);
      expect((await queued).cancelled).toBe(true);
      // Waiting (polled, no result): abort signal settles it now.
      const tasks = createTaskManager();
      const task = tasks.begin("click subscribe", "chat-1");
      const waiting = bridge.command(
        { type: "click", label: "Subscribe", taskId: task.id, __signal: task.signal }, 5000);
      const poll = fetch(`${base}/next`, { headers: auth }).then((r) => r.json());
      const sent = await poll;
      expect(sent.command.type).toBe("click");
      tasks.cancel(task.id, "stop");
      expect((await waiting).cancelled).toBe(true);
      // Timeout: flagged so no caller retries the same click.
      const timed = await bridge.command({ type: "click", label: "X", taskId: 99 }, 30);
      expect(timed.timedOut).toBe(true);
    } finally {
      bridge.server.close();
    }
  });
});

function chatsStore() {
  return new ChatHistoryStore(join(mkdtempSync(join(tmpdir(), "kelik-stop-")), "chats.json"));
}

describe("stop cancels running task; per-chat session/history", () => {
  it("stop silences speech, cancels only that chat's task, duplicate blocked", async () => {
    const chats = chatsStore();
    const chatA = chats.create();
    const chatB = chats.create();
    chats.append(chatA.id, "mera naam A hai", "Theek hai A.");
    let speechStops = 0;
    const started: string[] = [];
    const server = createKelikDesktopServer(
      {
        voiceInterfaceHtml: voiceMod.voiceInterfaceHtml,
        createVoiceSession: voiceMod.createVoiceSession,
        handleVoiceUtterance: voiceMod.handleVoiceUtterance,
        answerVoicePermission: voiceMod.answerVoicePermission,
        pendingPermissionCard: voiceMod.pendingPermissionCard,
        isEverydayCommand: voiceMod.isEverydayCommand,
        conversationalReply: voiceMod.conversationalReply,
        runWithAlternateRetry: voiceMod.runWithAlternateRetry,
      },
      "3.20.63",
      async (plan: any) => {
        started.push(plan.request);
        for (let i = 0; i < 100; i += 1) {
          if (plan.__task.cancelled()) return plan.__task.result();
          await sleep(10);
        }
        return { ok: true, message: `done: ${plan.request}` };
      },
      { chats, stopSpeak: () => { speechStops += 1; return true; } },
    );
    const url = (await listenLocal(server)).replace(/\/$/, "");
    const post = (path: string, body: any) => fetch(url + path, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());
    try {
      const pA = post("/api/voice", { text: "open youtube", chatId: chatA.id });
      await sleep(60);
      // Same command again in the same chat: duplicate, not run twice.
      const dup = await post("/api/voice", { text: "open youtube", chatId: chatA.id });
      expect(dup.duplicate).toBe(true);
      // Same words in another chat are that chat's own task.
      const pB = post("/api/voice", { text: "open facebook", chatId: chatB.id });
      await sleep(60);
      const stopped = await post("/api/task/stop", { chatId: chatA.id });
      expect(stopped.stopped).toBe(true);
      expect(stopped.speechStopped).toBe(true);
      expect(speechStops).toBeGreaterThanOrEqual(1);
      const [rA, rB] = await Promise.all([pA, pB]);
      expect(rA.cancelled).toBe(true);
      expect(rA.chatId).toBe(chatA.id);
      expect(rB.cancelled).toBeFalsy();
      expect(rB.chatId).toBe(chatB.id);
      expect(started.filter((x) => x.toLowerCase() === "open youtube")).toHaveLength(1);
      // History stayed per chat.
      expect(chats.get(chatA.id)?.turns.map((t) => t.text)).toContain("mera naam A hai");
      expect(chats.get(chatB.id)?.turns.map((t) => t.text)).not.toContain("mera naam A hai");
      // No chatId = new chat, never merged into the most recent.
      const fresh = await post("/api/voice", { text: "hello kelik" });
      expect(fresh.chatId).toBeTruthy();
      expect(fresh.chatId).not.toBe(chatA.id);
      expect(fresh.chatId).not.toBe(chatB.id);
    } finally {
      server.close();
    }
  });

  it("permission pending in one chat is not answered from another", async () => {
    const chats = chatsStore();
    const chatA = chats.create();
    const chatB = chats.create();
    let executions = 0;
    const server = createKelikDesktopServer(
      {
        voiceInterfaceHtml: voiceMod.voiceInterfaceHtml,
        createVoiceSession: voiceMod.createVoiceSession,
        handleVoiceUtterance: voiceMod.handleVoiceUtterance,
        answerVoicePermission: voiceMod.answerVoicePermission,
        pendingPermissionCard: voiceMod.pendingPermissionCard,
        isEverydayCommand: voiceMod.isEverydayCommand,
        conversationalReply: voiceMod.conversationalReply,
        runWithAlternateRetry: voiceMod.runWithAlternateRetry,
      },
      "3.20.63",
      async () => { executions += 1; return { ok: true, message: "paid" }; },
      { chats },
    );
    const url = (await listenLocal(server)).replace(/\/$/, "");
    const post = (body: any) => fetch(url + "/api/voice", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());
    try {
      const ask = await post({ text: "pay the electricity bill", chatId: chatA.id });
      expect(ask.needsPermission).toBe(true);
      expect(ask.plan.kind).toBe("make-payment");
      // "Allow" in chat B must not approve chat A's payment.
      const wrong = await post({ answer: "once", chatId: chatB.id });
      expect(wrong.readyToRun).toBeFalsy();
      expect(executions).toBe(0);
      // Deny in chat A resolves A's pending question, still no run.
      const deny = await post({ answer: "deny", chatId: chatA.id });
      expect(deny.readyToRun).toBeFalsy();
      expect(executions).toBe(0);
    } finally {
      server.close();
    }
  }, 30000);

  it("client stop aborts fetch + speech and replies stay in their chat", () => {
    const html = voiceInterfaceHtml("3.20.63");
    expect(html).toContain("function stopLatestTask()");
    expect(html).toContain("entry.userStopped=true");
    expect(html).toContain("e.kelikStopped");
    expect(html).toContain("speakController.abort()");
    expect(html).toContain("speechSynthesis.cancel()");
    expect(html).toContain("var sentChatId=currentChatId");
    expect(html).toContain("currentChatId!==sentChatId");
    expect(html).toContain("timedOutKeys");
  });
});
