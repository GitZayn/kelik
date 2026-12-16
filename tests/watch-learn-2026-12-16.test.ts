import { describe, expect, it } from "vitest";
import {
  describeLearned, ingestFrame, isKeyframe, isWatchLearnCommand,
  startWatching, stopWatching, toReplayPlan, toSkillExample,
  watchStats, WATCH_LIMITS, type WatchFrame,
} from "../src/agent/watch-learn.js";

const yt = (at: number, extra: Partial<WatchFrame> = {}): WatchFrame => ({
  at, url: "https://www.youtube.com/", title: "YouTube",
  elements: [
    { id: "e1", role: "textbox", name: "Search", value: "" },
    { id: "e2", role: "button", name: "Search", x: 600, y: 80 },
  ],
  ...extra,
});

describe("watch → learn → show realtime (Zain 2026-12-16)", () => {
  it("never watches without consent, and says so plainly", () => {
    const { session, event } = startWatching({ consent: false, at: 0 });
    expect(session.watching).toBe(false);
    expect(event.narration).toMatch(/only watch when you say so/i);
    expect(ingestFrame(session, yt(100))).toEqual([]);
    expect(session.steps).toHaveLength(0);
  });

  it("shows each step at the same time it is learned, list growing live", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    const e1 = ingestFrame(session, yt(0));
    expect(e1[0].type).toBe("step-learned");
    expect(e1[0].narration).toMatch(/Learned step 1: opened YouTube/);
    expect(e1[0].learnedSoFar).toHaveLength(1);

    // Typing across many frames = ONE step, updated live.
    const typed = (at: number, value: string) => ingestFrame(session, yt(at, {
      elements: [
        { id: "e1", role: "textbox", name: "Search", value },
        { id: "e2", role: "button", name: "Search", x: 600, y: 80 },
      ],
    }));
    const t1 = typed(500, "jho");
    expect(t1[0].type).toBe("step-learned");
    expect(t1[0].narration).toContain('"jho"');
    const t2 = typed(800, "jhol song");
    expect(t2[0].type).toBe("step-updated");
    expect(t2[0].narration).toContain('"jhol song"');
    expect(session.steps).toHaveLength(2);

    // Click Search -> results page: click step carries the evidence.
    const click = ingestFrame(session, {
      at: 1400, url: "https://www.youtube.com/results?search_query=jhol+song",
      title: "jhol song - YouTube",
      cursor: { x: 600, y: 80 },
      elements: [{ id: "e9", role: "link", name: "Jhol | Coke Studio", x: 300, y: 300 }],
    });
    // previous frame cursor was not on the button, so this is a bare
    // navigation OR click inference — either way a step shows NOW.
    expect(click.length).toBeGreaterThan(0);
    expect(click[click.length - 1].learnedSoFar.length).toBe(session.steps.length);
    expect(describeLearned(session)).toMatch(/Watching — learned so far:/);
    expect(describeLearned(session)).toContain('typed "jhol song" into "Search"');
  });

  it("click inferred from element state flip, with evidence", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    ingestFrame(session, yt(0));
    const ev = ingestFrame(session, yt(600, {
      elements: [
        { id: "e1", role: "textbox", name: "Search", value: "" },
        { id: "e2", role: "button", name: "Search", state: "pressed", x: 600, y: 80 },
      ],
    }));
    expect(ev[0].step?.action).toBe("click");
    expect(ev[0].step?.target).toBe("Search");
    expect(ev[0].step?.evidence).toMatch(/now pressed/);
  });

  it("motion frames are dropped and counted, not stored or shown", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    ingestFrame(session, yt(0, { cursor: { x: 10, y: 10 } }));
    for (let i = 1; i <= 24; i++) {
      const ev = ingestFrame(session, yt(i * 40, { cursor: { x: 10 + i * 5, y: 10 } }));
      expect(ev).toEqual([]);
    }
    const stats = watchStats(session);
    expect(stats.framesSeen).toBe(25);
    expect(stats.framesDropped).toBe(24);
    expect(stats.stepsLearned).toBe(1);
    expect(isKeyframe(yt(0), yt(40, { cursor: { x: 99, y: 99 } }), 0)).toBe(false);
  });

  it("passwords/codes are learned as hidden — value never anywhere", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    ingestFrame(session, {
      at: 0, url: "https://www.facebook.com/", title: "Facebook",
      elements: [{ role: "textbox", name: "Password", value: "", inputType: "password" }],
    });
    const ev = ingestFrame(session, {
      at: 700, url: "https://www.facebook.com/", title: "Facebook",
      elements: [{ role: "textbox", name: "Password", value: "hunter2secret", inputType: "password" }],
    });
    expect(ev[0].step?.value).toBe("[hidden]");
    expect(JSON.stringify(session.steps)).not.toContain("hunter2secret");
    expect(ev[0].narration).not.toContain("hunter2secret");
    expect(describeLearned(session)).not.toContain("hunter2secret");
    const plan = toReplayPlan(session);
    expect(plan[1].value).toBeUndefined();
    expect(plan[1].verify).toMatch(/Secure card/);
    expect(plan[1].needsApproval).toBe(true);
  });

  it("unexplained screen change is uncertain, never an invented step", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    ingestFrame(session, yt(0));
    const ev = ingestFrame(session, yt(900, { changedRatio: 0.6 }));
    expect(ev[0].type).toBe("uncertain");
    expect(ev[0].narration).toMatch(/will not guess/);
    expect(session.steps).toHaveLength(1);
    expect(watchStats(session).uncertain).toBe(1);
  });

  it("risky learned steps keep approval on replay; plan verifies each step", () => {
    const { session } = startWatching({ consent: true, at: 0 });
    ingestFrame(session, {
      at: 0, url: "https://www.facebook.com/", title: "Facebook",
      elements: [{ role: "button", name: "Post", x: 500, y: 400 }],
    });
    ingestFrame(session, {
      at: 800, url: "https://www.facebook.com/", title: "Facebook",
      elements: [{ role: "button", name: "Post", state: "pressed", x: 500, y: 400 }],
    });
    const plan = toReplayPlan(session);
    expect(plan[1].needsApproval).toBe(true);
    expect(plan.every((s) => s.verify.length > 0)).toBe(true);
    const ex = toSkillExample(session, "facebook post karna");
    expect(ex.output).toContain("click Post");
    expect(ex.output).toContain("verify:");
  });

  it("Roman Urdu narration + stop gives the full list at once", () => {
    const { session, event } = startWatching({ consent: true, lang: "roman-urdu", at: 0 });
    expect(event.narration).toMatch(/Dekh raha hun/);
    ingestFrame(session, yt(0));
    const stopped = stopWatching(session, 5000);
    expect(stopped.type).toBe("stopped");
    expect(stopped.narration).toMatch(/Kul 1 step seekhe/);
    expect(stopped.learnedSoFar).toHaveLength(1);
    // After stop, frames teach nothing.
    expect(ingestFrame(session, yt(6000, { title: "Other" }))).toEqual([]);
    expect(describeLearned(session)).toMatch(/Ye seekha tha:/);
  });

  it("command detection + honest limits (not nanosecond, no raw storage)", () => {
    expect(isWatchLearnCommand("watch me and learn")).toBe(true);
    expect(isWatchLearnCommand("mujhe dekho aur seekho")).toBe(true);
    expect(isWatchLearnCommand("open youtube")).toBe(false);
    expect(WATCH_LIMITS.join(" ")).toMatch(/not every nanosecond/);
    expect(WATCH_LIMITS.join(" ")).toMatch(/never stored/);
  });
});
