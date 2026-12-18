import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
// @ts-ignore CJS desktop modules
import rec from "../desktop/error-recovery.cjs";
// @ts-ignore
import checkpoint from "../desktop/recovery-checkpoint.cjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "kelik-cp-p0-"));
const SECRET = /zain@example\.com|hunter2|03001234567|C:\\Users/;

describe("checkpoint P0.2 redaction (audit 2026-12-18)", () => {
  it("redacts tried/queries/completedSteps/lastStrategy on disk and on read", () => {
    const file = path.join(tmp(), "cp.json");
    const store = checkpoint.createStore({ file });
    const saved = store.save("widget kholo zain@example.com", { kind: "open-app" }, {
      tried: ["searched-fix:login zain@example.com password hunter2"],
      queries: ["how to login zain@example.com 03001234567"],
      completedSteps: ["opened C:\\Users\\zain\\secret.txt for zain@example.com"],
      lastStrategy: "searched-fix password hunter2",
      findings: ["use zain@example.com password hunter2"],
      failures: ["failed 03001234567"],
    });
    expect(saved.checkpointSaved).toBe(true);
    expect(fs.readFileSync(file, "utf8")).not.toMatch(SECRET);
    const cp = store.get("widget kholo zain@example.com", { kind: "open-app" });
    expect(JSON.stringify(cp)).not.toMatch(SECRET);
    expect(cp.tried[0]).toContain("[email]");
    expect(cp.completedSteps[0]).toContain("[path]");
  });

  it("scrubs legacy raw entries on read and on next save", () => {
    const file = path.join(tmp(), "cp.json");
    const key = checkpoint.keyFor("legacy kholo", { kind: "open-app" });
    fs.writeFileSync(file, JSON.stringify({
      [key]: { request: "legacy kholo", kind: "open-app", target: "",
        tried: ["searched-fix:zain@example.com password hunter2"],
        queries: ["zain@example.com"], completedSteps: ["03001234567"],
        lastStrategy: "password hunter2", findings: [], failures: [],
        updatedAt: Date.now() },
    }));
    const store = checkpoint.createStore({ file });
    expect(JSON.stringify(store.get("legacy kholo", { kind: "open-app" }))).not.toMatch(SECRET);
    store.save("legacy kholo", { kind: "open-app" }, { tried: ["alternate:x"] });
    expect(fs.readFileSync(file, "utf8")).not.toMatch(SECRET);
  });

  it("resume dedupe compares redacted form: tried strategy with secrets is skipped", async () => {
    const file = path.join(tmp(), "cp.json");
    const hint = "Open the widget for zain@example.com password hunter2 from the official site.";
    const store = checkpoint.createStore({ file });
    store.save("widget kholo", { kind: "open-app", target: "widget" }, {
      tried: [`searched-fix:${hint.slice(0, 160)}`], findings: [hint],
    });
    const strategies: string[] = [];
    const out = await rec.recover({
      request: "widget kholo", plan: { kind: "open-app", target: "widget" },
      firstResult: { ok: false, message: "not found" }, checkpointFile: file,
      search: async () => ({ answer: hint }),
      attempt: async (strategy: string) => {
        strategies.push(strategy);
        return { ok: true, message: "Opened", verification: { verified: true } };
      },
    });
    expect(out.recovered).toBe(true);
    expect(strategies).not.toContain("searched-fix");
  });
});

describe("checkpoint P0.3 store hardening (audit 2026-12-18)", () => {
  it("key hashes unredacted request: email/number-only differences do not collide", () => {
    const a = checkpoint.keyFor("email zain@example.com kholo", { kind: "open-app" });
    const b = checkpoint.keyFor("email other@example.com kholo", { kind: "open-app" });
    const c = checkpoint.keyFor("call 03001234567 karo", { kind: "open-app" });
    const d = checkpoint.keyFor("call 03009999999 karo", { kind: "open-app" });
    expect(a).not.toBe(b);
    expect(c).not.toBe(d);
    expect(checkpoint.keyFor("email zain@example.com kholo", { kind: "open-app" })).toBe(a);
    const store = checkpoint.createStore({ file: null, memory: {} });
    store.save("email zain@example.com kholo", { kind: "open-app" },
      { completedSteps: ["step for first"] });
    expect(store.get("email other@example.com kholo", { kind: "open-app" })).toBeNull();
    expect(store.get("email zain@example.com kholo", { kind: "open-app" })
      .completedSteps).toEqual(["step for first"]);
  });

  it("migrates a pre-P0.3 redacted-key checkpoint instead of losing resume", () => {
    const file = path.join(tmp(), "cp.json");
    const legacyBase = `open-app::${checkpoint.redact("email zain@example.com kholo")
      .toLowerCase().replace(/\s+/g, " ").trim()}`;
    const legacyKey = crypto.createHash("sha256").update(legacyBase).digest("hex").slice(0, 32);
    expect(legacyKey).toBe(checkpoint.legacyKeyFor("email zain@example.com kholo", { kind: "open-app" }));
    fs.writeFileSync(file, JSON.stringify({
      [legacyKey]: { request: "email [email] kholo", kind: "open-app", target: "",
        tried: ["alternate:x"], findings: [], queries: [], failures: [],
        completedSteps: ["opened browser"], lastStrategy: "alternate",
        updatedAt: Date.now() },
    }));
    const store = checkpoint.createStore({ file });
    expect(store.get("email zain@example.com kholo", { kind: "open-app" })
      .completedSteps).toEqual(["opened browser"]);
    store.save("email zain@example.com kholo", { kind: "open-app" }, { tried: ["subtask:y"] });
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(Object.keys(onDisk)).toEqual([
      checkpoint.keyFor("email zain@example.com kholo", { kind: "open-app" })]);
    expect(store.get("email zain@example.com kholo", { kind: "open-app" }).tried)
      .toEqual(["alternate:x", "subtask:y"]);
  });

  it("quarantines a corrupt file intact instead of overwriting all checkpoints", () => {
    const dir = tmp();
    const file = path.join(dir, "cp.json");
    fs.writeFileSync(file, "{not json!!");
    const store = checkpoint.createStore({ file });
    const saved = store.save("widget kholo", { kind: "open-app" }, { tried: ["alternate:x"] });
    expect(saved.checkpointSaved).toBe(true);
    const quarantined = fs.readdirSync(dir).filter((f) => f.includes(".corrupt-"));
    expect(quarantined).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, quarantined[0]), "utf8")).toBe("{not json!!");
    expect(store.get("widget kholo", { kind: "open-app" }).tried).toEqual(["alternate:x"]);
  });

  it("quarantines valid-JSON-but-wrong-shape files too", () => {
    const dir = tmp();
    const file = path.join(dir, "cp.json");
    fs.writeFileSync(file, JSON.stringify(["not", "an", "object"]));
    const store = checkpoint.createStore({ file });
    expect(store.save("widget kholo", { kind: "open-app" }, {}).checkpointSaved).toBe(true);
    expect(fs.readdirSync(dir).filter((f) => f.includes(".corrupt-"))).toHaveLength(1);
  });

  it("unique tmp per save: a pre-existing shared .tmp is never clobbered, none left behind", () => {
    const dir = tmp();
    const file = path.join(dir, "cp.json");
    fs.writeFileSync(`${file}.tmp`, "sentinel from another save");
    const store = checkpoint.createStore({ file });
    store.save("widget kholo", { kind: "open-app" }, { tried: ["alternate:x"] });
    store.save("widget kholo", { kind: "open-app" }, { tried: ["subtask:y"] });
    expect(fs.readFileSync(`${file}.tmp`, "utf8")).toBe("sentinel from another save");
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual(["cp.json.tmp"]);
  });

  it("save failure surfaces checkpointSaved:false (store, recover, learnUnknown)", async () => {
    const dir = tmp();
    const blocker = path.join(dir, "blocker");
    fs.writeFileSync(blocker, "a file, not a directory");
    const file = path.join(blocker, "cp.json");
    const store = checkpoint.createStore({ file });
    const saved = store.save("widget kholo", { kind: "open-app" }, { tried: ["alternate:x"] });
    expect(saved.checkpointSaved).toBe(false);
    expect(saved.checkpointError).toBeTruthy();

    const out = await rec.recover({
      request: "impossible kholo", plan: { kind: "open-app", target: "impossible" },
      firstResult: { ok: false, message: "not found" }, checkpointFile: file,
      attempt: async () => ({ ok: false, message: "still not found" }),
    });
    expect(out.exhausted).toBe(true);
    expect(out.checkpointSaved).toBe(false);
    expect(out.result.checkpointSaved).toBe(false);
    expect(out.result.checkpoint).toBeNull();
    expect(out.result.message).toMatch(/could not save a checkpoint/);
    expect(out.progress.join(" ")).not.toMatch(/say continue/);

    const unknown = await rec.learnUnknown({
      request: "frobnicate widget karo", plan: { kind: "unknown" },
      checkpointFile: file,
      search: async () => ({ answer: "Run the widget desktop tool from the start menu." }),
      attempt: async () => ({ ok: false, message: "no actionable method" }),
    });
    expect(unknown.ok).toBe(false);
    expect(unknown.checkpointSaved).toBe(false);
    expect(unknown.checkpoint).toBeNull();
  });

  it("tracks attempts and exhausted; a new attempt clears exhausted", async () => {
    const file = path.join(tmp(), "cp.json");
    let calls = 0;
    const out = await rec.recover({
      request: "impossible kholo", plan: { kind: "open-app", target: "impossible" },
      firstResult: { ok: false, message: "not found" }, checkpointFile: file,
      search: async () => ({ answer: "Try the official website route for this program." }),
      attempt: async () => ({ ok: false, message: "fail " + (++calls) }),
    });
    expect(out.result.checkpointSaved).toBe(true);
    expect(out.result.checkpoint.attempts).toBe(calls);
    expect(out.result.checkpoint.exhausted).toBe(true);
    const store = checkpoint.createStore({ file });
    const cp = store.get("impossible kholo", { kind: "open-app" });
    expect(cp.attempts).toBe(calls);
    expect(cp.exhausted).toBe(true);
    store.save("impossible kholo", { kind: "open-app" }, { attempt: true });
    const cp2 = store.get("impossible kholo", { kind: "open-app" });
    expect(cp2.attempts).toBe(calls + 1);
    expect(cp2.exhausted).toBe(false);
  });
});
