import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { parseVoiceIntent, handleVoiceUtterance, createVoiceSession } from "../src/agent/voice-interface";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");
const { combinedActionPlan } = require("../desktop/execute.cjs");

function fakeAdapter(opts: { approve?: boolean } = {}) {
  const state = { stage: "home", typed: "", posted: false };
  const snap = () => {
    if (state.posted) return { url: "https://www.facebook.com/", title: "Facebook",
      text: `Zee Hi its kelik here Just now`, elements: [
        { id: "e1", role: "button", name: "What's on your mind, Zee?" }] };
    if (state.stage === "composer") return { url: "https://www.facebook.com/", title: "Facebook",
      text: "Create post", elements: [
        { id: "e2", role: "textbox", name: "What's on your mind, Zee?", value: state.typed },
        { id: "e3", role: "button", name: "Post" }] };
    return { url: "https://www.facebook.com/", title: "Facebook",
      text: "What's on your mind, Zee?", elements: [
        { id: "e1", role: "button", name: "What's on your mind, Zee?" }] };
  };
  return {
    state, settleMs: 1,
    open: async () => ({ ok: true }),
    snapshot: async () => snap(),
    clickElement: async (id: string) => {
      if (id === "e1") state.stage = "composer";
      if (id === "e3") state.posted = true;
      return { clicked: true, verified: true, cursorMoved: true };
    },
    clickLabel: async () => ({ clicked: false }),
    typeElement: async (_id: string, text: string) => {
      state.typed = text;
      return { typed: true, verified: true, valueMatches: true, cursorMoved: true };
    },
    askApproval: async () => opts.approve !== false,
    narrate: () => {},
  };
}

describe("facebook post + read page (Zain PC 2026-12-16)", () => {
  it("plans post with quoted text, never open-only", () => {
    const p = parseVoiceIntent('post on facebook "Hi its kelik here"');
    expect(p.kind).toBe("facebook-post");
    expect(JSON.parse(p.target || "{}").text).toBe("Hi its kelik here");
    const p2 = parseVoiceIntent('open facebook and post "Hi its kelik here"');
    expect(p2.kind).toBe("facebook-post");
    const c = combinedActionPlan({ kind: "open-website", request: 'open facebook and post "Hi its kelik here"', target: "https://www.facebook.com" });
    expect(c.kind).toBe("facebook-post");
    expect(JSON.parse(c.target).text).toBe("Hi its kelik here");
  });

  it("plans read that page", () => {
    expect(parseVoiceIntent("read that page").kind).toBe("read-page");
    expect(parseVoiceIntent("page parho").kind).toBe("read-page");
  });

  it("flow: composer click, type, approval, post, verify", async () => {
    const a = fakeAdapter();
    const r = await step.facebookPostStepByStep(a, { text: "Hi its kelik here" });
    expect(r.ok).toBe(true);
    expect(a.state.posted).toBe(true);
    expect(r.message).toMatch(/Posted on Facebook/);
  });

  it("stops before Post without approval", async () => {
    const a = fakeAdapter({ approve: false });
    const r = await step.facebookPostStepByStep(a, { text: "Hi its kelik here" });
    expect(r.stoppedBeforeSend).toBe(true);
    expect(a.state.posted).toBe(false);
  });

  it("read page reports title and text", async () => {
    const a = fakeAdapter();
    const r = await step.readPageStepByStep(a);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Facebook/);
  });

  it("context: 'i see facebook page' continues the post task", () => {
    let session = createVoiceSession();
    const t1 = handleVoiceUtterance(session, 'post on facebook "Hi its kelik here"');
    session = t1.session;
    const t2 = handleVoiceUtterance(session, "i see facebook page");
    expect(t2.plan.kind).toBe("facebook-post");
    expect(t2.readyToRun).toBe(true);
  });
});
