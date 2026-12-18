import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
// @ts-ignore CJS desktop modules
import rec from "../desktop/error-recovery.cjs";
// @ts-ignore
import checkpoint from "../desktop/recovery-checkpoint.cjs";
// @ts-ignore
import outcome from "../desktop/outcome-planner.cjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "kelik-persist-"));

describe("persistent recovery (Zain: kuch nhi kar pata to har man leta hai)", () => {
  it("collects multiple backend methods and tries each, not first-only", async () => {
    const tried: string[] = [];
    const out = await rec.recover({
      request: "widget kholo", plan: { kind: "open-app", target: "widget" },
      firstResult: { ok: false, message: "not found" },
      checkpointFile: path.join(tmp(), "cp.json"),
      search: async (q: string) => ({
        answer: q.startsWith("how to")
          ? "First method: open the widget from its desktop shortcut and wait."
          : q.startsWith("what is")
            ? "Second method: the widget official site is https://example.com/widget open it."
            : "Third method: use the widget web app from the browser home page.",
      }),
      attempt: async (strategy: string, hint: string) => {
        tried.push(strategy);
        return hint.includes("example.com")
          ? { ok: true, message: "Opened", verification: { verified: true } }
          : { ok: false, message: "still not found " + strategy };
      },
    });
    expect(out.recovered).toBe(true);
    expect(tried.length).toBeGreaterThan(1);
    expect(tried[0]).toBe("searched-fix");
  });

  it("identical failure does not end recovery; varied strategies continue", async () => {
    const strategies: string[] = [];
    const out = await rec.recover({
      request: "thing kholo", plan: { kind: "open-app", target: "thing" },
      firstResult: { ok: false, message: "same failure" },
      checkpointFile: path.join(tmp(), "cp.json"),
      search: async () => ({ answer: "Open the thing from the official website in the browser." }),
      attempt: async (strategy: string) => {
        strategies.push(strategy);
        return strategy === "official-route"
          ? { ok: true, message: "Opened", verification: { verified: true } }
          : { ok: false, message: "same failure" };
      },
    });
    expect(out.recovered).toBe(true);
    expect(strategies).toContain("alternate");
    expect(strategies).toContain("observe-replan");
    expect(strategies).toContain("official-route");
  });

  it("asks only after exhausting safe strategies and saves a checkpoint", async () => {
    const file = path.join(tmp(), "cp.json");
    let calls = 0;
    const out = await rec.recover({
      request: "impossible kholo", plan: { kind: "open-app", target: "impossible" },
      firstResult: { ok: false, message: "not found" }, checkpointFile: file,
      search: async () => ({ answer: "Try the official website route for this program." }),
      attempt: async () => ({ ok: false, message: "fail " + (++calls) }),
    });
    expect(calls).toBeGreaterThanOrEqual(5);
    expect(out.exhausted).toBe(true);
    expect(out.result.askUser).toBe(true);
    expect(out.result.checkpointSaved).toBe(true);
    expect(out.result.message).toMatch(/safe tareeke|safe ways/);
    const store = checkpoint.createStore({ file });
    const cp = store.get("impossible kholo", { kind: "open-app" });
    expect(cp.tried.length).toBe(calls);
  });

  it("checkpoint resume skips tried strategies, never restarts from step one", async () => {
    const file = path.join(tmp(), "cp.json");
    const store = checkpoint.createStore({ file });
    store.save("resume kholo", { kind: "open-app", target: "resume" }, {
      tried: ["searched-fix:Open the resume thing from the official website route."],
      findings: ["Open the resume thing from the official website route."],
      completedSteps: ["opened browser"],
    });
    const strategies: string[] = [];
    const out = await rec.recover({
      request: "resume kholo", plan: { kind: "open-app", target: "resume" },
      firstResult: { ok: false, message: "not found" }, checkpointFile: file,
      search: async () => ({ answer: "Open the resume thing from the official website route." }),
      attempt: async (strategy: string, _h: string, ctx: any) => {
        strategies.push(strategy);
        expect(ctx.completedSteps).toContain("opened browser");
        return { ok: true, message: "Opened", verification: { verified: true } };
      },
    });
    expect(out.recovered).toBe(true);
    expect(strategies[0]).not.toBe("searched-fix");
    // Success clears the checkpoint.
    expect(store.get("resume kholo", { kind: "open-app" })).toBeNull();
  });

  it("checkpoint redacts private data and expires", () => {
    let now = 1000;
    const store = checkpoint.createStore({ file: null, memory: {}, now: () => now, ttlMs: 100 });
    store.save("email zain@example.com password hunter2 kholo", { kind: "open-app" },
      { failures: ["failed C:\\Users\\zain\\secret.txt 03001234567"] });
    const cp = store.get("email zain@example.com password hunter2 kholo", { kind: "open-app" });
    expect(JSON.stringify(cp)).not.toMatch(/zain@example|hunter2|secret|03001234567/);
    now += 101;
    expect(store.get("email zain@example.com password hunter2 kholo", { kind: "open-app" })).toBeNull();
  });

  it("learnUnknown tries every searched method before asking", async () => {
    const tried: string[] = [];
    const result = await rec.learnUnknown({
      request: "frobnicate widget karo", plan: { kind: "unknown" },
      checkpointFile: path.join(tmp(), "cp.json"),
      search: async (q: string) => ({
        answer: q.startsWith("how to")
          ? "Method one: run the widget desktop tool from the start menu."
          : "Method two: the widget tool is at https://example.com/widget in browser.",
      }),
      attempt: async (strategy: string, hint: string) => {
        tried.push(strategy);
        return hint.includes("example.com")
          ? { ok: true, message: "Done", verification: { verified: true } }
          : { ok: false, message: "no actionable method" };
      },
    });
    expect(result.ok).toBe(true);
    expect(tried.length).toBeGreaterThan(1);
  });

  it("outcome planner exhausts scroll/keyboard/backend/re-observe before ask", () => {
    const goal = "click Export button";
    const history: any[] = [];
    const actions: string[] = [];
    for (let i = 0; i < 6; i++) {
      const d = outcome.chooseNextStep({
        goal, history,
        observation: { ok: false, verified: false, message: "Export button not found" },
      });
      actions.push(d.action + ":" + (d.plan ? d.plan.kind : ""));
      if (d.action !== "next") break;
      history.push({ kind: d.plan.kind, target: d.plan.target, request: goal });
    }
    expect(actions.join(" ")).toMatch(/mouse/);
    expect(actions.join(" ")).toMatch(/keyboard/);
    expect(actions.join(" ")).toMatch(/search-web/);
    expect(actions[actions.length - 1]).toMatch(/^ask/);
  });

  it("server wiring: persistent cap and varied strategy plans", () => {
    const server = fs.readFileSync(path.join(__dirname, "..", "desktop", "server.cjs"), "utf8");
    expect(server).toContain("MAX_RECOVERY_STRATEGIES");
    expect(server).toContain('"observe-replan"');
    expect(server).toContain('"keyboard-find"');
    expect(server).toContain('"official-route"');
    const pkg = fs.readFileSync(path.join(__dirname, "..", "desktop", "package.json"), "utf8");
    expect(pkg).toContain("recovery-checkpoint.cjs");
  });
});
