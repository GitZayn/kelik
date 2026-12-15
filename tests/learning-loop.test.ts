import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS worker
import { handle } from "../cloud/accounts/src/index.js";
import {
  buildCorrectionSignal, buildOutcomeSignal, decideModelShip,
  isRetrainDue, sanitizeLearningText,
} from "../src/agent/learning-loop.js";
import { defaultSettings, normalizeSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { kelikMiniActiveVersion, predictKelikIntent, setKelikMiniWeights } from "../src/agent/kelik-mini.js";

describe("central learning loop: consent + privacy", () => {
  it("sharing is off by default and explicit in Settings", () => {
    expect(defaultSettings().learning.shareSignals).toBe(false);
    expect(normalizeSettings({ learning: { shareSignals: true } }).learning.shareSignals).toBe(true);
    expect(normalizeSettings({ learning: {} }).learning.shareSignals).toBe(false);
    const html = settingsHtml("test");
    expect(html).toContain("Share learning signals");
    expect(html).toContain("Private chat");
    expect(html).toContain("never sent");
  });

  it("no consent -> no signal; correction -> labelled signal", () => {
    expect(buildCorrectionSignal("open nolan", "open notepad", false)).toBeNull();
    const sig = buildCorrectionSignal("open nolan", "open notepad", true);
    expect(sig?.kind).toBe("correction");
    expect(sig?.intent).toBe("open_app");
    expect(sig?.meant).toBe("open notepad");
  });

  it("private chat / talk kinds and failures never become signals", () => {
    for (const kind of ["conversation", "question", "greeting", "unknown", "agent", "help"]) {
      expect(buildOutcomeSignal("yar aj thak gaya hun", kind, true, true)).toBeNull();
    }
    expect(buildOutcomeSignal("open chrome", "open-app", false, true)).toBeNull();
    expect(buildOutcomeSignal("open chrome", "open-app", true, false)).toBeNull();
    const sig = buildOutcomeSignal("open chrome", "open-app", true, true);
    expect(sig).toMatchObject({ kind: "outcome", intent: "open_app", ok: true });
    expect(JSON.stringify(sig)).not.toContain("reply");
  });

  it("sensitive text is rejected client-side", () => {
    expect(sanitizeLearningText("my password is hunter2")).toBeNull();
    expect(sanitizeLearningText("email me at a@example.com")).toBeNull();
    expect(sanitizeLearningText("call 07700 900461 please")).toBeNull();
    expect(sanitizeLearningText("open https://example.com")).toBeNull();
    expect(buildOutcomeSignal("type my otp 123456", "keyboard", true, true)).toBeNull();
  });

  it("ship gate: only better ships", () => {
    const base = { testAccuracy: 0.96, externalAccuracy: 0.78, centralHeldoutAccuracy: 0.70 };
    expect(decideModelShip({ ...base, centralHeldoutAccuracy: 0.75 }, base).ship).toBe(true);
    expect(decideModelShip({ ...base, centralHeldoutAccuracy: 0.70 }, base).ship).toBe(false);
    expect(decideModelShip({ ...base, centralHeldoutAccuracy: 0.69 }, base).ship).toBe(false);
    expect(decideModelShip({ ...base, centralHeldoutAccuracy: 0.90, externalAccuracy: 0.70 }, base).ship).toBe(false);
    expect(decideModelShip({ ...base, centralHeldoutAccuracy: null }, base).ship).toBe(false);
  });

  it("retrain due: enough signals or weekly", () => {
    const now = 10 * 24 * 3600 * 1000;
    expect(isRetrainDue(now, 50, now)).toBe(true);
    expect(isRetrainDue(0, 10, now)).toBe(true);
    expect(isRetrainDue(now, 10, now)).toBe(false);
    expect(isRetrainDue(0, 3, now)).toBe(false);
  });

  it("online weights swap validates shape and keeps bundled on bad artifact", () => {
    const before = kelikMiniActiveVersion();
    expect(setKelikMiniWeights({ version: "9.9.9" } as never)).toBe(false);
    expect(kelikMiniActiveVersion()).toBe(before);
    expect(predictKelikIntent("open chrome").intent).toBe("open_app");
  });
});

function mockDb() {
  const users: any[] = [], sessions: any[] = [], consent: any[] = [],
    signals: any[] = [], releases: any[] = [], runs: any[] = [];
  return {
    users, sessions, consent, signals, releases, runs,
    prepare(sql: string) {
      let args: any[] = [];
      return {
        bind(...a: any[]) { args = a; return this; },
        async first() {
          if (sql.includes("FROM users WHERE email")) return users.find((u) => u.email === args[0]) ?? null;
          if (sql.includes("FROM users WHERE id")) return users.find((u) => u.id === args[0]) ?? null;
          if (sql.includes("FROM sessions")) {
            const s = sessions.find((x) => x.token_hash === args[0] && x.expires_at > args[1]);
            if (!s) return null;
            const u = users.find((x) => x.id === s.user_id);
            return { id: u.id, email: u.email, display_name: u.display_name };
          }
          if (sql.includes("FROM learning_consent")) return consent.find((c) => c.user_id === args[0]) ?? null;
          if (sql.includes("FROM model_releases WHERE status = 'shipped' ORDER")) {
            return releases.filter((r) => r.status === "shipped").at(-1) ?? null;
          }
          if (sql.includes("FROM model_releases WHERE version")) {
            return releases.find((r) => r.version === args[0] && r.status === "shipped") ?? null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM learning_signals")) return { results: signals.slice(0, args[0]) };
          return { results: [] };
        },
        async run() {
          if (sql.startsWith("INSERT INTO users")) users.push({ id: args[0], email: args[1], display_name: args[2], password_hash: args[3], password_salt: args[4], created_at: args[5] });
          else if (sql.startsWith("INSERT INTO sessions")) sessions.push({ token_hash: args[0], user_id: args[1], expires_at: args[2] });
          else if (sql.startsWith("INSERT INTO learning_consent")) {
            const row = consent.find((c) => c.user_id === args[0]);
            if (row) { row.enabled = args[1]; } else consent.push({ user_id: args[0], enabled: args[1] });
          } else if (sql.startsWith("DELETE FROM learning_signals")) {
            for (let i = signals.length - 1; i >= 0; i -= 1) if (signals[i].user_id === args[0]) signals.splice(i, 1);
          } else if (sql.startsWith("INSERT OR IGNORE INTO learning_signals")) {
            if (signals.some((s) => s.user_id === args[1] && s.dedupe_hash === args[7])) return { meta: { changes: 0 } };
            signals.push({ id: args[0], user_id: args[1], kind: args[2], text: args[3], meant: args[4], intent: args[5], model_version: args[6], dedupe_hash: args[7], created_at: args[8] });
            return { meta: { changes: 1 } };
          } else if (sql.startsWith("INSERT OR REPLACE INTO model_releases")) {
            releases.push({ version: args[0], artifact_key: args[1], sha256: args[2], bytes: args[3], metrics_json: args[4], status: args[5], created_at: args[6], shipped_at: args[7] });
          } else if (sql.startsWith("INSERT INTO training_runs")) runs.push({ decision: args[4], reason: args[5] });
          return { success: true, meta: { changes: 1 } };
        },
      };
    },
  };
}
const req = (path: string, body?: unknown, token?: string, method?: string) => new Request("https://accounts.test" + path, {
  method: method ?? (body === undefined ? "GET" : "POST"),
  headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

describe("central dataset on Cloudflare (worker)", () => {
  it("signals need login + consent; withdraw deletes; dedupe + sensitive rejected", async () => {
    const DB = mockDb(); const env = { DB, LEARNING_ADMIN_TOKEN: "admin-token-1234567890" };
    const up = await handle(req("/signup", { email: "a@example.com", password: "correct horse battery" }), env);
    const { token } = await up.json();
    const sig = { kind: "correction", text: "open nolan", meant: "open notepad", intent: "open_app", ok: true };
    expect((await handle(req("/learning/signals", { signals: [sig] }), env)).status).toBe(401);
    expect((await handle(req("/learning/signals", { signals: [sig] }, token), env)).status).toBe(403);
    await handle(req("/learning/consent", { enabled: true, consentVersion: 1 }, token), env);
    const bad = { kind: "outcome", text: "my password is x", intent: "keyboard_type", ok: true };
    const res = await handle(req("/learning/signals", { signals: [sig, sig, bad] }, token), env);
    expect((await res.json()).accepted).toBe(1);
    expect(DB.signals).toHaveLength(1);
    // Trainer reads with admin token only.
    expect((await handle(req("/admin/learning/signals"), env)).status).toBe(401);
    const admin = await handle(req("/admin/learning/signals", undefined, "admin-token-1234567890"), env);
    expect((await admin.json()).signals).toHaveLength(1);
    // Withdraw consent deletes shared signals.
    await handle(req("/learning/consent", { enabled: false }, token), env);
    expect(DB.signals).toHaveLength(0);
  });

  it("model latest honest 404, then only better candidate ships", async () => {
    const DB = mockDb();
    const store = new Map<string, unknown>();
    const env = { DB, LEARNING_ADMIN_TOKEN: "admin-token-1234567890",
      MODELS: { async put(k: string, v: unknown) { store.set(k, v); },
                async get(k: string) { return store.has(k) ? { body: store.get(k) } : null; } } };
    expect((await handle(req("/model/latest"), env)).status).toBe(404);
    const admin = "admin-token-1234567890";
    const put = await handle(new Request("https://accounts.test/admin/model/artifact/6.2.1", {
      method: "PUT", headers: { authorization: `Bearer ${admin}` }, body: "{}",
    }), env);
    const uploaded = await put.json();
    const baseline = { testAccuracy: 0.96, externalAccuracy: 0.78, centralHeldoutAccuracy: 0.70 };
    const worse = await handle(req("/admin/model/releases", {
      version: "6.2.1", sha256: uploaded.sha256, bytes: uploaded.bytes,
      metrics: { ...baseline, centralHeldoutAccuracy: 0.65 }, baseline, signalsUsed: 60,
    }, admin), env);
    expect((await worse.json()).status).toBe("rejected");
    expect((await handle(req("/model/latest"), env)).status).toBe(404);
    const better = await handle(req("/admin/model/releases", {
      version: "6.2.1", sha256: uploaded.sha256, bytes: uploaded.bytes,
      metrics: { ...baseline, centralHeldoutAccuracy: 0.80 }, baseline, signalsUsed: 60,
    }, admin), env);
    expect(better.status).toBe(201);
    const latest = await (await handle(req("/model/latest"), env)).json();
    expect(latest.version).toBe("6.2.1");
    expect(latest.url).toContain("/model/artifact/6.2.1");
    expect(DB.runs.map((r: any) => r.decision)).toEqual(["rejected", "shipped"]);
  });
});
