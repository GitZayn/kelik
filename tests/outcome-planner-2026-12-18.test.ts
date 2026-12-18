import { describe, expect, it } from "vitest";
// @ts-ignore CJS desktop module
import outcome from "../desktop/outcome-planner.cjs";
const { analyzeGoal, chooseNextStep, runOutcomeLoop, criterionMet } = outcome as any;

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

  // Audit P1-5: verification honesty — typed evidence, intended
  // host/app, unverified playing never counts, prose never counts.
  it("playing: unverified flag/prose never counts; typed playback does", () => {
    expect(criterionMet({ id: "playing" }, { ok: true, verified: false, playing: true, message: "playing" })).toBe(false);
    expect(criterionMet({ id: "playing" }, { ok: true, verified: true, message: "playing chal raha hai" })).toBe(false);
    expect(criterionMet({ id: "playing" }, { ok: true, verified: false, currentTime: 12, paused: false })).toBe(true);
    expect(criterionMet({ id: "playing" }, { ok: true, verified: true, playing: true, currentTime: 12, paused: true })).toBe(false);
    const d = chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { ok: true, verified: false, playing: true, url: "https://youtube.com/watch", message: "playing" },
      history: [{ kind: "play-song", target: "Pasoori" }] });
    expect(d.action).not.toBe("done");
  });
  it("opened: must match intended host/app, lookalike host fails", () => {
    const crit = analyzeGoal("Open YouTube and play Pasoori").criteria.find((c: any) => c.id === "opened");
    expect(crit.host).toBe("youtube.com");
    expect(criterionMet(crit, { ok: true, verified: true, url: "https://www.youtube.com/watch", message: "Opened" })).toBe(true);
    expect(criterionMet(crit, { ok: true, verified: true, url: "https://evil-youtube.com/watch", message: "Opened YouTube" })).toBe(false);
    expect(criterionMet(crit, { ok: true, verified: true, url: "https://example.com", message: "Opened" })).toBe(false);
    expect(criterionMet({ id: "opened", app: "CapCut" }, { verified: true, title: "CapCut - Home" })).toBe(true);
    expect(criterionMet({ id: "opened", app: "CapCut" }, { verified: true, title: "Notepad", message: "Opened CapCut" })).toBe(false);
    // Wrong page already tried -> ask, never play on the wrong site.
    const d = chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { ok: true, verified: true, url: "https://example.com", message: "Opened, playing" },
      history: [{ kind: "open-website", target: "youtube" }] });
    expect(d.action).toBe("ask"); expect(d.question).toMatch(/youtube\.com/);
    // Wrong page, opening not yet tried -> open the intended site.
    const fresh = chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { ok: true, verified: true, url: "https://example.com", message: "Opened" }, history: [] });
    expect(fresh.action).toBe("next"); expect(fresh.plan.kind).toBe("open-website");
    expect(fresh.plan.target).toBe("youtube.com");
  });
  it("typed checkers: sent/created/clicked prose fails, typed evidence passes", () => {
    expect(criterionMet({ id: "sent" }, { ok: true, verified: true, message: "sent, confirmation, bhej diya" })).toBe(false);
    expect(criterionMet({ id: "sent" }, { sent: [{ to: "Ali", text: "hi" }] })).toBe(true);
    expect(criterionMet({ id: "sent" }, { confirmation: "Message sent to Ali" })).toBe(true);
    expect(criterionMet({ id: "created" }, { ok: true, verified: true, message: "created, ready, website bana diya" })).toBe(false);
    expect(criterionMet({ id: "clicked" }, { ok: true, verified: true, message: "clicked, changed" })).toBe(false);
    expect(criterionMet({ id: "clicked" }, { ok: true, verified: true, screenChanged: true })).toBe(true);
    expect(criterionMet({ id: "downloaded" }, { ok: true, verified: true, message: "downloaded 5 MB, file exists" })).toBe(false);
  });
  // Audit P1-7: blocked exits become ask with one concrete question.
  it("dead ends ask one concrete question instead of blocked", () => {
    const cases = [
      // Step ok, criteria remain, no safe next step inferred.
      chooseNextStep({ goal: "Open YouTube and download the video",
        observation: { ok: true, verified: true, url: "https://youtube.com/watch", message: "Opened" },
        history: [{ kind: "open-website", target: "youtube" }] }),
      // Step already tried and honestly failed.
      chooseNextStep({ goal: "Open Vercel and tell me deployment status",
        observation: { ok: false, message: "status not readable, not claiming it done" },
        history: [{ kind: "read-page", target: "vercel" }] }),
      // Nothing inferable from the observed state.
      chooseNextStep({ goal: "Open YouTube and play Pasoori",
        observation: { ok: false, message: "something odd" },
        history: [{ kind: "open-website", target: "youtube" }] }),
    ];
    for (const d of cases) {
      expect(d.action).toBe("ask");
      expect(typeof d.question).toBe("string");
      expect(d.question.split("?").length).toBe(2); // exactly one question
      expect(d.plan).toBeUndefined();
    }
    expect(cases[0].question).toMatch(/downloaded/);
    // User-stop stays blocked: asking after Stop would nag.
    expect(chooseNextStep({ goal: "Open YouTube and play Pasoori",
      observation: { stopped: true }, history: [] }).action).toBe("blocked");
  });
  it("loop: ask exit surfaces the question and finished steps", async () => {
    const r = await runOutcomeLoop({ goal: "Open YouTube and download the video",
      initialPlan: { kind: "open-website", target: "youtube" },
      execute: async () => ({ ok: true, message: "Opened YouTube", url: "https://youtube.com/watch",
        verification: { verified: true, evidence: "opened" } }) });
    expect(r.ok).toBe(false); expect(r.askUser).toBe(true);
    expect(r.question).toMatch(/downloaded/);
    expect(r.message).toContain(r.question);
    expect(r.completedSteps).toEqual(["open-website:youtube"]);
  });
  // Audit P1-8: GUARDED wired — planner stops for guarded steps.
  it("guarded button/click proposals stop for approval in the planner", () => {
    const btn = chooseNextStep({ goal: "send email to Ali and tell me",
      observation: { ok: true, verified: true, buttons: ["Send email", "Cancel"], text: "compose" },
      history: [{ kind: "gmail-compose", target: "draft" }] });
    expect(btn.action).toBe("ask"); expect(btn.needsPermission).toBe(true);
    expect(btn.question).toMatch(/Send email/); expect(btn.plan).toBeUndefined();
    const click = chooseNextStep({ goal: "Open Gmail and click Send",
      observation: { ok: true, verified: true, url: "https://mail.google.com/mail", message: "Opened Gmail" },
      history: [{ kind: "open-website", target: "gmail" }] });
    expect(click.action).toBe("ask"); expect(click.needsPermission).toBe(true);
    expect(click.question).toMatch(/Send/);
    // A safe named click is still proposed as a next step.
    const safe = chooseNextStep({ goal: "Open GitHub and click Settings",
      observation: { ok: true, verified: true, url: "https://github.com", message: "Opened" },
      history: [{ kind: "open-website", target: "github" }] });
    expect(safe.action).toBe("next"); expect(safe.plan.target).toBe("click Settings");
  });
});
