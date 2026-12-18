import { describe, expect, it } from "vitest";
// @ts-ignore CJS desktop module
import outcome from "../desktop/outcome-planner.cjs";
const { analyzeGoal, chooseNextStep, runOutcomeLoop } = outcome as any;

describe("outcome planner: next step from goal + observed state", () => {
  it("open-only result is not done when goal also says play", () => {
    const d = chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { ok: true, verified: true, url: "https://youtube.com", message: "Opened youtube.com" },
      history: [{ kind: "open-website", target: "youtube" }] });
    expect(d.action).toBe("next"); expect(d.plan.kind).toBe("play-song");
  });
  it("search results -> click matching result, not stop", () => {
    const d = chooseNextStep({ goal: "search Pasoori and play it",
      observation: { ok: true, verified: true, url: "https://youtube.com/results?search_query=Pasoori", text: "search results" },
      history: [{ kind: "search-web", target: "Pasoori" }] });
    expect(d.action).toBe("next"); expect(d.plan.kind).toBe("mouse");
  });
  it("page open + tell me -> read page, homepage answer not done", () => {
    const d = chooseNextStep({ goal: "Open Vercel and tell me deployment status",
      observation: { ok: true, verified: true, url: "https://vercel.com", message: "More: Pricing About Us Anything else?" },
      history: [{ kind: "open-website", target: "vercel" }] });
    expect(d.action).toBe("next");
  });
  it("not-found -> scroll/search varied try, then ask", () => {
    const goal = "Open GitHub and click Releases";
    const d1 = chooseNextStep({ goal, observation: { ok: false, message: "button not found" }, history: [{ kind: "mouse", target: "click Releases" }] });
    expect(d1.action).toBe("next");
    // Persistent: keyboard + backend routes still remain after mouse tries.
    const d2 = chooseNextStep({ goal, observation: { ok: false, message: "button not found" },
      history: [{ kind: "mouse", target: "click Releases" }, { kind: "mouse", target: `scroll and search page then ${goal}` }] });
    expect(d2.action).toBe("next");
    expect(d2.plan.kind).toBe("keyboard");
    const d3 = chooseNextStep({ goal, observation: { ok: false, message: "button not found" },
      history: [
        { kind: "mouse", target: `scroll and search page then ${goal}` },
        { kind: "keyboard", target: goal },
        { kind: "search-web", target: goal },
        { kind: "mouse", target: `re-read screen buttons then ${goal}` },
      ] });
    expect(d3.action).toBe("ask");
  });
  it("login/captcha/permission stop for user, never guess", () => {
    for (const obs of [{ text: "Sign in password" }, { text: "captcha verify you are human" }, { needsPermission: true }]) {
      expect(chooseNextStep({ goal: "Open Gmail and check mail", observation: obs, history: [] }).action).toBe("ask");
    }
  });
  it("verified outcome is done; partial online half continues", () => {
    expect(chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { ok: true, verified: true, playing: true, url: "https://youtube.com/watch", evidence: "playing verified" },
      history: [{ kind: "play-song", target: "Pasoori" }] }).action).toBe("done");
    const d = chooseNextStep({ goal: "Check Wi-Fi channel and search online if crowded",
      observation: { ok: false, partial: true, message: "channel 1, online half missing" },
      history: [{ kind: "pc-terminal", target: "wifi" }] });
    expect(d.action).toBe("next"); expect(d.plan.kind).toBe("search-web");
  });
  it("loop: open -> observe -> play -> verify -> done (out-of-box)", async () => {
    const calls: string[] = [];
    const r = await runOutcomeLoop({ goal: "Open Spotify and play Jhol",
      initialPlan: { kind: "open-website", target: "spotify" },
      execute: async (p: any) => { calls.push(p.kind);
        return p.kind === "open-website"
          ? { ok: true, message: "Opened spotify", url: "https://open.spotify.com", verification: { verified: true, evidence: "opened" } }
          : { ok: true, message: "Playing Jhol", playing: true, url: "https://open.spotify.com/track", verification: { verified: true, evidence: "playing verified" } }; } });
    expect(calls).toEqual(["open-website", "play-song"]);
    expect(r.ok).toBe(true); expect(r.outcomeComplete).toBe(true); expect(r.outcomeSteps.length).toBe(2);
  });
  it("loop: unknown task learns/observes first, partial never claimed done", async () => {
    const r = await runOutcomeLoop({ goal: "mera PC theek karo aur batao",
      initialPlan: { kind: "pc-terminal", target: "check" },
      execute: async () => ({ ok: false, partial: true, message: "aadha hua", verification: { verified: false, evidence: "partial" } }) });
    expect(r.ok).toBe(false); expect(r.outcomeComplete).toBe(false);
  });
  it("loop: irreversible never repeated, stop honoured", async () => {
    let n = 0;
    const r = await runOutcomeLoop({ goal: "Open Gmail and send the email",
      initialPlan: { kind: "gmail-compose", target: "send email" },
      execute: async () => { n++; return { ok: true, message: "draft ready", url: "https://mail.google.com", verification: { verified: true, evidence: "opened" } }; } });
    expect(n).toBeLessThanOrEqual(2); expect(r.outcomeComplete).not.toBe(true);
    const s = await runOutcomeLoop({ goal: "Open YouTube and play Pasoori",
      initialPlan: { kind: "open-website", target: "youtube" }, isStopped: () => true,
      execute: async () => { throw new Error("must not run"); } });
    expect(s.stopped).toBe(true);
  });
  it("CapCut unknown app: open -> learn UI -> project -> videos -> observe each step", async () => {
    const goal = "CapCut open karo, project edit karo, videos folder se video lagao";
    const first = chooseNextStep({ goal, observation: {}, history: [] });
    // initial plan in loop is open-app; UI buttons then drive steps
    const screens = [
      { buttons: ["New project", "Recent projects", "Templates"], text: "CapCut home" },
      { buttons: ["Videos", "Audio", "Text", "Export"], text: "editor timeline" },
      { buttons: ["Import video", "Folder"], text: "media panel" },
    ];
    let i = 0; const calls: string[] = [];
    const r = await runOutcomeLoop({ goal, initialPlan: { kind: "open-app", target: "CapCut" },
      execute: async (p: any) => { calls.push(`${p.kind}:${p.target}`);
        return { ok: true, message: "step done", verification: { verified: true, evidence: "opened clicked changed" } }; },
      observe: async () => screens[Math.min(i++, screens.length - 1)] && { ok: true, verified: true,
        ...screens[Math.min(i - 1, screens.length - 1)], message: "opened", evidence: "opened clicked" } });
    expect(calls[0]).toContain("open-app");
    expect(calls.join(" ")).toMatch(/project/i);
    expect(r.outcomeSteps.length).toBeGreaterThanOrEqual(2);
    void first;
  });
  it("loop: a throwing step is an honest partial, never a dead end or raw error", async () => {
    let n = 0;
    const r = await runOutcomeLoop({ goal: "Open Spotify and play Jhol",
      initialPlan: { kind: "open-website", target: "spotify" },
      execute: async () => { n++;
        if (n === 1) return { ok: true, message: "Opened spotify", url: "https://open.spotify.com",
          verification: { verified: true, evidence: "opened" } };
        throw new Error("boom C:\\Users\\zain\\secret.txt password=hunter2"); } });
    expect(r.ok).toBe(false); expect(r.partial).toBe(true);
    expect(r.outcomeComplete).toBe(false);
    expect(r.verification.verified).toBe(false);
    expect(r.outcomeSteps.length).toBe(2);
    expect(r.outcomeSteps[1].threw).toBe(true);
    // Finished step is named so recovery never repeats it.
    expect(r.completedSteps).toEqual(["open-website:spotify"]);
    // Raw error (path/secret) never reaches the user message.
    expect(r.message).not.toMatch(/hunter2|secret\.txt|boom/);
    expect(r.message).toMatch(/Partly done/);
    // Throw on the first step: nothing done, still structured.
    const first = await runOutcomeLoop({ goal: "Open Spotify and play Jhol",
      initialPlan: { kind: "open-website", target: "spotify" },
      execute: async () => { throw new Error("boom"); } });
    expect(first.ok).toBe(false); expect(first.partial).toBe(false);
    expect(first.completedSteps).toEqual([]);
    // Observe throwing after a good step keeps that step's record.
    const obs = await runOutcomeLoop({ goal: "Open Spotify and play Jhol",
      initialPlan: { kind: "open-website", target: "spotify" },
      execute: async () => ({ ok: true, message: "Opened spotify",
        verification: { verified: true, evidence: "opened" } }),
      observe: async () => { throw new Error("snapshot boom"); } });
    expect(obs.ok).toBe(false); expect(obs.partial).toBe(true);
    expect(obs.completedSteps).toEqual(["open-website:spotify"]);
    expect(obs.message).not.toMatch(/boom/);
  });
  it("analyzeGoal criteria from intent, Roman Urdu clauses", () => {
    const a = analyzeGoal("YouTube kholo phir Pasoori chalao aur title batao");
    expect(a.multiStep).toBe(true);
    expect(a.criteria.map((c: any) => c.id)).toContain("playing");
  });
});
