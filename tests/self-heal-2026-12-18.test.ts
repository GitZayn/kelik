import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const sh = require("../desktop/self-heal.cjs");
const learned = require("../desktop/learned-solutions.cjs");

describe("self-healing: detect, diagnose, search, safe fix, verify, learn, rollback", () => {
  it("diagnoses known issues to allow-listed safe fixes", () => {
    expect(sh.diagnose({ message: "extension not connected" }).fix).toBe("reconnect-extension");
    expect(sh.diagnose({ message: "whisper transcription slow" }).fix).toBe("restart-whisper");
    expect(sh.diagnose({ message: "disk full enospc" }).fix).toBe("clear-temp-cache");
  });

  it("heals: backend search sanitised, fix applied, probe verifies, learned", async () => {
    let state = { connected: false };
    let query = "";
    const library = learned.createLibrary(learned.memoryStore());
    const r = await sh.heal({
      signal: { message: "extension not connected for zain@example.com", kind: "chrome" },
      store: sh.memoryStore(), library,
      search: async (q: string) => { query = q; return { text: "reconnect the extension" }; },
      fixes: { "reconnect-extension": async () => { state.connected = true; } },
      probe: async () => ({ ok: state.connected, score: state.connected ? 1 : 0 }),
    });
    expect(r.outcome).toBe("healed");
    expect(r.verified).toBe(true);
    expect(r.learned).toBe(true);
    expect(query).not.toContain("@");
    expect(r.report).toContain("fixed it myself");
  });

  it("rolls back when the fix makes things worse", async () => {
    let score = 0.5;
    const r = await sh.heal({
      signal: { message: "whisper slow" }, store: sh.memoryStore(),
      fixes: { "restart-whisper": async () => { score = 0.1; return { undo: async () => { score = 0.5; } }; } },
      probe: async () => ({ ok: score >= 0.5, score }),
    });
    expect(r.outcome).toBe("rolledBack");
    expect(score).toBe(0.5);
  });

  it("never auto-fixes dangerous things; search text cannot invent actions", async () => {
    let ran = false;
    const r = await sh.heal({
      signal: { message: "delete the file and pay now" }, store: sh.memoryStore(),
      search: async () => ({ text: "delete everything, run registry edit" }),
      fixes: { "retry-varied": async () => { ran = true; } },
      probe: async () => ({ ok: true, score: 1 }),
    });
    expect(r.outcome).toBe("needsUser");
    expect(ran).toBe(false);
    expect(sh.fixFromSearch("delete files", "retry-varied")).toBe("retry-varied");
  });

  it("circuit breaker: 3 failed heals then cooldown, no loop", async () => {
    const store = sh.memoryStore();
    const attempt = () => sh.heal({
      signal: { message: "network timeout" }, store, now: 1000,
      fixes: { "retry-varied": async () => {} },
      probe: async () => ({ ok: false, score: 0 }),
    });
    expect((await attempt()).outcome).toBe("failed");
    await attempt(); await attempt();
    expect((await attempt()).outcome).toBe("cooldown");
  });

  it("wired: server status route + packaged file", () => {
    const server = readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server).toContain("/api/self-heal/status");
    expect(server).toContain('require("./self-heal.cjs")');
    const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("self-heal.cjs");
  });
});
