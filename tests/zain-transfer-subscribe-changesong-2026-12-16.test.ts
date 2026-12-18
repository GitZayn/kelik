// Zain PC 2026-12-16 evening, Kelik 3.20.64 screenshot:
// 1. "click subscribe" -> repeated-failure advice blocked the
//    first try; second try hit an unbound task tab and said
//    "couldn't read this page".
// 2. "change song" -> searched for a song called "change".
// 3. "orders queue mein phans rahe hain, ek banda slow hai,
//    kya karun?" -> model brain: "could not work out a safe
//    next step" (transfer module never reached).
// 4. "mujhe clients chahiye, plan banao" -> plan corrected to
//    play, became a song.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isEverydayCommand, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { correctHeardCommand } from "../src/agent/heard.js";
import { repeatedFailureAdvice, type CommandNote } from "../src/agent/learning.js";
import { detectTransferDomain, isTransferLearningAsk, transferReply } from "../src/agent/transfer-learning.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const { subscribeStepByStep, nextSongStepByStep } = require("../desktop/step-browser.cjs");

describe("transfer prompt routing (Zain exact prompt)", () => {
  const prompt = "orders queue mein phans rahe hain, ek banda slow hai, kya karun?";
  it("is a transfer ask, business domain (karun != run/sport)", () => {
    expect(isTransferLearningAsk(prompt)).toBe(true);
    expect(detectTransferDomain(prompt).domain).toBe("business");
  });
  it("local reply: bottleneck principle, mapping, steps, break warning", () => {
    const reply = transferReply(prompt)!;
    expect(reply).toContain("bottleneck");
    expect(reply).toContain("narrow");
    expect(reply).toContain("Mapping:");
    expect(reply).toContain("Steps:");
    expect(reply.toLowerCase()).toContain("analogy");
  });
  it("voice route answers locally, everyday (never model brain)", () => {
    const plan = parseVoiceIntent(prompt);
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("bottleneck");
    expect(isEverydayCommand(prompt)).toBe(true);
  });
  it("ordinary browser commands are not stolen", () => {
    expect(parseVoiceIntent("open youtube and play jhol song").kind).toBe("play-song");
    expect(transferReply("click subscribe")).toBeNull();
  });
});

describe("goal plan routing", () => {
  it("plan is never corrected to play", () => {
    expect(correctHeardCommand("mujhe clients chahiye, plan banao")).toContain("plan banao");
  });
  it("clients plan = leads plan steps, not a song, not a plan-banao step", () => {
    const plan = parseVoiceIntent("mujhe clients chahiye, plan banao");
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("Here is the plan");
    expect(plan.summary).toContain("lead");
    expect(plan.summary).not.toMatch(/\d\. plan banao/);
    expect(isEverydayCommand("mujhe clients chahiye, plan banao")).toBe(true);
  });
});

describe("change song = next song on current page", () => {
  it.each(["change song", "next song", "song change karo", "gaana badlo", "dusra gaana chalao"])(
    "%s parses mouse/next song, never play-song", (t) => {
      const plan = parseVoiceIntent(t);
      expect(plan.kind).toBe("mouse");
      expect(plan.target).toBe("next song");
    });
  it("named target still plays that song", () => {
    const plan = parseVoiceIntent("change song to pasoori");
    expect(plan.kind).toBe("play-song");
    expect(String(plan.target).toLowerCase()).toContain("pasoori");
  });

  const el = (name: string, href = "", extra: any = {}) =>
    ({ id: name, name, role: href ? "link" : "button", tag: href ? "a" : "button", href, inViewport: true, ...extra });
  function fakeAdapter(pages: any[], clicks: string[]) {
    let i = 0;
    return {
      settleMs: 1,
      snapshot: async () => pages[Math.min(i, pages.length - 1)],
      clickElement: async (_id: string, label: string) => { clicks.push(label); i++; return { clicked: true, cursorMoved: true, verified: false }; },
      clickLabel: async (label: string) => { clicks.push(label); i++; return { clicked: true, cursorMoved: true, verified: false }; },
      narrate: async () => {}, record: async () => {},
    };
  }
  it("clicks Next, verifies video changed + playing", async () => {
    const clicks: string[] = [];
    const before = { url: "https://www.youtube.com/watch?v=aaa", title: "Song A - YouTube",
      elements: [el("Next"), el("Song B", "https://www.youtube.com/watch?v=bbb")], text: "Song A", video: { paused: false } };
    const after = { url: "https://www.youtube.com/watch?v=bbb", title: "Song B - YouTube",
      elements: [el("Pause")], text: "Song B", video: { paused: false } };
    const out = await nextSongStepByStep(fakeAdapter([before, after], clicks));
    expect(clicks).toEqual(["Next"]);
    expect(out.ok).toBe(true);
    expect(out.message).toContain("Song B");
  });
  it("no Next button: first up-next item, never current/shorts", async () => {
    const clicks: string[] = [];
    const before = { url: "https://www.youtube.com/watch?v=aaa", title: "Song A - YouTube",
      elements: [el("Song A again", "https://www.youtube.com/watch?v=aaa"),
        el("Short clip", "https://www.youtube.com/shorts/xyz"),
        el("Song C title", "https://www.youtube.com/watch?v=ccc")], text: "Song A", video: { paused: false } };
    const after = { url: "https://www.youtube.com/watch?v=ccc", title: "Song C - YouTube",
      elements: [el("Pause")], text: "Song C", video: { paused: false } };
    const out = await nextSongStepByStep(fakeAdapter([before, after], clicks));
    expect(clicks).toEqual(["Song C title"]);
    expect(out.ok).toBe(true);
  });
  it("no page / no next: honest ask, never searches 'change'", async () => {
    const clicks: string[] = [];
    const none = await nextSongStepByStep(fakeAdapter([null], clicks));
    expect(none.ok).toBe(false);
    expect(none.message).toContain("open a song first");
    const google = { url: "https://www.google.com/", title: "Google", elements: [el("Search")], text: "Google" };
    const out = await nextSongStepByStep(fakeAdapter([google], clicks));
    expect(out.ok).toBe(false);
    expect(out.message).toContain("next song's name");
    expect(clicks).toEqual([]);
  });
});

describe("subscribe click", () => {
  const fail = (heard: string): CommandNote =>
    ({ at: Date.now(), heard, understood: "mouse", result: "not done", ok: false });
  it("repeated-failure advice never blocks subscribe/skip/next", () => {
    for (const t of ["click subscribe", "skip ad", "change song"])
      expect(repeatedFailureAdvice([fail(t), fail(t)], t, "mouse")).toBeNull();
    expect(repeatedFailureAdvice([fail("click checkout"), fail("click checkout")], "click checkout", "mouse")).not.toBeNull();
  });
  it("extension binds current-page task to existing Kelik tab", () => {
    const bg = read("../extension/background.js");
    expect(bg).toContain("Current-page follow-up");
    expect(bg).toContain("bindTaskTab(command.taskId, existing.id)");
    expect(bg).toContain("freshTaskTab(command, createUrl)"); // open-first isolation kept
    expect(read("../extension/manifest.json")).toContain('"version": "1.6.14"');
  });
  it("click-finder refuses Subscribed/Unsubscribe for subscribe", () => {
    expect(read("../desktop/click-finder.cjs")).toContain("subscribed|unsubscribe");
  });
  it("already subscribed: no click; subscribe present: click + verify", async () => {
    const el = (name: string) => ({ id: name, name, role: "button", tag: "button", inViewport: true });
    const mk = (pages: any[], clicks: string[]) => {
      let i = 0;
      return { settleMs: 1, snapshot: async () => pages[Math.min(i, pages.length - 1)],
        clickElement: async (_id: string, label: string) => { clicks.push(label); i++; return { clicked: true, cursorMoved: true, verified: true }; },
        clickLabel: async (label: string) => { clicks.push(label); i++; return { clicked: true, cursorMoved: true, verified: true }; },
        narrate: async () => {}, record: async () => {} };
    };
    const clicks1: string[] = [];
    const already = await subscribeStepByStep(mk(
      [{ url: "https://www.youtube.com/watch?v=a", title: "V", elements: [el("Subscribed")], text: "V" }], clicks1));
    expect(already.ok).toBe(true);
    expect(clicks1).toEqual([]);
    const clicks2: string[] = [];
    const out = await subscribeStepByStep(mk([
      { url: "https://www.youtube.com/watch?v=a", title: "V", elements: [el("Subscribe")], text: "V" },
      { url: "https://www.youtube.com/watch?v=a", title: "V", elements: [el("Subscribed")], text: "V" },
    ], clicks2));
    expect(out.ok).toBe(true);
    expect(clicks2).toEqual(["Subscribe"]);
    const none = await subscribeStepByStep(mk([null], []));
    expect(none.ok).toBe(false);
    expect(none.message).toContain("open the video first");
  });
});
