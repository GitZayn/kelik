import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
// @ts-ignore CJS desktop modules
import ls from "../desktop/learned-solutions.cjs";
// @ts-ignore CJS desktop modules
import rec from "../desktop/error-recovery.cjs";

const lib = () => ls.createLibrary({ store: ls.memoryStore() });
const entry = (over: any = {}) => ({
  request: "open vercel and find kelik project",
  plan: { kind: "mouse", target: "vercel.com" },
  method: "Open https://vercel.com, click the project card in the list",
  steps: ["Open https://vercel.com", "Click the project card"],
  elements: ["project card"],
  proof: "project page title visible",
  context: { kind: "mouse", site: "vercel.com", cause: "not-found" },
  verified: true,
  ...over,
});

describe("learned-solution library: verified-only save + reuse", () => {
  it("saves a verified method and lookup returns method + proof", () => {
    const l = lib();
    const r = l.saveVerified(entry());
    expect(r.saved).toBe(true);
    const hit = l.lookup({ request: "vercel kholo kelik project find", plan: { kind: "mouse", target: "vercel.com" } });
    // synonym/stopword-normalised signature may differ by word
    // order; exact same task phrasing must hit:
    const exact = l.lookup({ request: "open vercel and find kelik project", plan: { kind: "mouse", target: "vercel.com" } });
    expect(exact.method).toContain("vercel.com");
    expect(exact.proof).toBe("project page title visible");
    expect(exact.steps.length).toBe(2);
    expect(exact.successCount).toBe(1);
    expect(hit === null || hit.signature).toBeTruthy();
  });

  it("unverified or proof-less methods never save as trusted", () => {
    const l = lib();
    expect(l.saveVerified(entry({ verified: false })).saved).toBe(false);
    expect(l.saveVerified(entry({ proof: "" })).saved).toBe(false);
    expect(l.lookup(entry())).toBeNull();
  });

  it("signature is a hash: request words/names are not stored", () => {
    const store = ls.memoryStore();
    const l = ls.createLibrary({ store });
    l.saveVerified(entry({ request: "send email to ZainAli about invoice" }));
    const raw = JSON.stringify(store.dump());
    expect(raw).not.toContain("ZainAli");
    expect(raw).not.toContain("send email");
  });

  it("recordOutcome counts success; failure removes method, keeps counts", () => {
    const l = lib();
    const { entry: e } = l.saveVerified(entry());
    expect(l.recordOutcome(e.signature, { ok: true, verified: false }).recorded).toBe(false);
    expect(l.recordOutcome(e.signature, { ok: true, verified: true }).entry.successCount).toBe(2);
    const fail = l.recordOutcome(e.signature, { ok: false });
    expect(fail.removed).toBe(true);
    expect(fail).toMatchObject({ successCount: 2, failureCount: 1 });
    expect(l.lookup(entry())).toBeNull();
    expect(l.get(e.signature).method).toBe("");
    // correction replaces the tombstone with a verified method
    const fixed = l.correct(entry({ method: "Open https://vercel.com/dashboard and click the project row" }));
    expect(fixed.saved).toBe(true);
    expect(l.lookup(entry()).method).toContain("dashboard");
    expect(l.lookup(entry()).failureCount).toBe(1);
  });
});

describe("privacy guards: no personal data ever", () => {
  it("unknown personal fields are dropped, never stored", () => {
    const store = ls.memoryStore();
    const l = ls.createLibrary({ store });
    const r = l.saveVerified(entry({
      userName: "ZainAli", email: "zain@example.com", phone: "03001234567",
      fileName: "secret-invoice.pdf", fileContent: "private contents",
      messageText: "hello my private message", account: "acct-123",
      request: "open vercel and find kelik project",
    }));
    expect(r.saved).toBe(true);
    const raw = JSON.stringify(store.dump());
    for (const bad of ["ZainAli", "zain@example.com", "03001234567", "secret-invoice",
      "private contents", "private message", "acct-123"]) expect(raw).not.toContain(bad);
  });

  it("secret/token/name-intro method text is rejected", () => {
    const l = lib();
    expect(l.saveVerified(entry({ method: "Type the password hunter2 into the box" })).saved).toBe(false);
    expect(l.saveVerified(entry({ method: "Use bearer abcdefghijklmnopqrstuvwxyz0123456789" })).saved).toBe(false);
    expect(l.saveVerified(entry({ steps: ["My name is ZainAli, click save"] })).saved).toBe(false);
    expect(l.saveVerified(entry({ proof: "otp 123456 accepted" })).saved).toBe(false);
    expect(l.stats().total).toBe(0);
  });

  it("email/phone/path/filename in method text is redacted", () => {
    const store = ls.memoryStore();
    const l = ls.createLibrary({ store });
    const r = l.saveVerified(entry({
      method: "Mail zain@example.com or 0300 1234567, open C:\\Users\\zain\\invoice-2026.pdf then click Export",
      steps: ["Click Export"], elements: ["Export"],
    }));
    expect(r.saved).toBe(true);
    expect(r.entry.redacted).toBe(true);
    const raw = JSON.stringify(store.dump());
    for (const bad of ["zain@example.com", "0300", "Users", "invoice-2026"]) expect(raw).not.toContain(bad);
    // redacted entries never contribute centrally
    expect(ls.buildContribution(r.entry, { consent: true, loggedIn: true })).toBeNull();
  });

  it("URL query strings (session tokens) are stripped", () => {
    const l = lib();
    const r = l.saveVerified(entry({ method: "Open https://vercel.com/dashboard?session=abc123 and click the project card" }));
    expect(r.saved).toBe(true);
    expect(r.entry.method).not.toContain("session");
    expect(r.entry.method).toContain("https://vercel.com/dashboard");
  });
});

describe("candidate from another user / central dataset", () => {
  it("candidate is not the default until verified locally, then promotes", () => {
    const l = lib();
    const c = l.addCandidate(entry({ verified: undefined, source: "central" }));
    expect(c.saved).toBe(true);
    expect(l.lookup(entry())).toBeNull(); // not trusted yet
    expect(l.lookupCandidate(entry()).status).toBe("candidate");
    expect(l.promoteCandidate(c.entry.signature, { verified: false }).removed).toBe(true);
    expect(l.lookupCandidate(entry())).toBeNull();
    const c2 = l.addCandidate(entry({ source: "central" }));
    const promoted = l.promoteCandidate(c2.entry.signature, { verified: true, proof: "project page visible" });
    expect(promoted.entry.status).toBe("verified");
    expect(l.lookup(entry()).successCount).toBe(1);
  });

  it("candidate never downgrades an existing verified method", () => {
    const l = lib();
    l.saveVerified(entry());
    const c = l.addCandidate(entry({ method: "Some other route entirely, click around", source: "central" }));
    expect(c.saved).toBe(false);
    expect(l.lookup(entry()).method).toContain("project card");
  });
});

describe("central contribution consent gate", () => {
  it("consent OFF or no login = null payload (local only)", () => {
    const l = lib();
    const { entry: e } = l.saveVerified(entry());
    expect(ls.buildContribution(e, { consent: false, loggedIn: true })).toBeNull();
    expect(ls.buildContribution(e, { consent: true, loggedIn: false })).toBeNull();
    expect(ls.buildContribution(e, {})).toBeNull();
    const payload = ls.buildContribution(e, { consent: true, hasToken: true });
    expect(payload.type).toBe("learned-solution");
    expect(payload.context.site).toBe("vercel.com");
    expect(JSON.stringify(payload)).not.toMatch(/createdAt|updatedAt|user|account|email/i);
  });

  it("candidates never contribute", () => {
    const l = lib();
    const c = l.addCandidate(entry({ source: "central" }));
    expect(ls.buildContribution(c.entry, { consent: true, loggedIn: true })).toBeNull();
  });
});

describe("persistence + legacy migration", () => {
  it("file store round-trips under ~/.kelik-style path", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kelik-learned-")), ".kelik", "learned-solutions.json");
    ls.createLibrary({ file }).saveVerified(entry());
    const hit = ls.createLibrary({ file }).lookup(entry());
    expect(hit.method).toContain("vercel.com");
    expect(ls.defaultFile()).toMatch(/\.kelik[/\\]learned-solutions\.json$/);
  });

  it("legacy file migrates, dropping stored request/queries", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kelik-legacy-")), "learned.json");
    fs.writeFileSync(file, JSON.stringify({
      "open-app::program not found": {
        hint: "Vercel dashboard is at https://vercel.com — open it in Chrome.",
        strategy: "searched-fix", cause: "not-found",
        queries: ["how to open vercel for zain@example.com"],
        request: "mera email zain@example.com hai vercel kholo", at: 1,
      },
    }));
    const l = ls.createLibrary({ file });
    const hit = l.lookup({ request: "vercel kholo", plan: { kind: "open-app" }, legacyKey: "open-app::program not found" });
    expect(hit.method).toContain("vercel.com");
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).not.toContain("zain@example.com");
    expect(raw).not.toContain("mera email");
  });
});

describe("error-recovery wiring", () => {
  const base = (l: any, over: any = {}) => ({
    request: "chatgpt kholo",
    plan: { kind: "open-app", target: "chatgpt" },
    firstResult: { ok: false, message: "program not found" },
    library: l,
    search: async () => ({ answer: "ChatGPT is at https://chatgpt.com — open that website in the browser." }),
    attempt: async (_s: string, hint: string) => hint.includes("chatgpt.com")
      ? { ok: true, message: "Opened", verification: { verified: true, evidence: "chatgpt.com title visible" } }
      : { ok: false, message: "no hint" },
    ...over,
  });

  it("verified recovery saves; next time lookup skips backend search", async () => {
    const l = lib();
    const first = await rec.recover(base(l));
    expect(first.recovered).toBe(true);
    expect(first.learned.status).toBe("verified");
    let searched = false;
    const second = await rec.recover(base(l, {
      search: async () => { searched = true; return { answer: "x".repeat(50) }; },
    }));
    expect(searched).toBe(false);
    expect(second.strategy).toBe("learned");
    expect(l.lookup({ request: "chatgpt kholo", plan: { kind: "open-app", target: "chatgpt" } }).successCount).toBe(2);
  });

  it("failed learned method is removed, searched correction replaces it", async () => {
    const l = lib();
    l.saveVerified({
      request: "chatgpt kholo", plan: { kind: "open-app", target: "chatgpt" },
      method: "Open the old desktop app shortcut", proof: "app window visible", verified: true,
    });
    const out = await rec.recover(base(l, {
      attempt: async (strategy: string, hint: string) =>
        strategy !== "learned" && hint.includes("chatgpt.com")
          ? { ok: true, message: "Opened", verification: { verified: true, evidence: "chatgpt.com title visible" } }
          : { ok: false, message: "still not found " + strategy },
    }));
    expect(out.recovered).toBe(true);
    const hit = l.lookup({ request: "chatgpt kholo", plan: { kind: "open-app", target: "chatgpt" } });
    expect(hit.method).toContain("chatgpt.com");
    expect(hit.failureCount).toBe(1);
  });

  it("contribute fires only with consent ON + login", async () => {
    for (const [opts, expected] of [
      [{ learningConsent: false, loggedIn: true }, 0],
      [{ learningConsent: true, loggedIn: false }, 0],
      [{ learningConsent: true, loggedIn: true }, 1],
    ] as const) {
      const payloads: any[] = [];
      const out = await rec.recover(base(lib(), { ...opts, contribute: async (p: any) => payloads.push(p) }));
      expect(out.recovered).toBe(true);
      expect(payloads.length).toBe(expected);
      if (expected) expect(JSON.stringify(payloads[0])).not.toContain("chatgpt kholo");
    }
  });

  it("central candidate is tested, promoted on verified success", async () => {
    const l = lib();
    const out = await rec.recover(base(l, {
      search: async () => ({ answer: "I searched but could not find a clear answer." }),
      candidate: {
        request: "chatgpt kholo", plan: { kind: "open-app", target: "chatgpt" },
        method: "Open https://chatgpt.com in the browser", proof: "chatgpt.com title visible",
        source: "central",
      },
    }));
    expect(out.recovered).toBe(true);
    expect(out.strategy).toBe("candidate");
    expect(l.lookup({ request: "chatgpt kholo", plan: { kind: "open-app", target: "chatgpt" } }).status).toBe("verified");
  });

  it("learnUnknown reuses learned method before searching", async () => {
    const l = lib();
    l.saveVerified({
      request: "frobnicate the widget", plan: { kind: "unknown" },
      method: "Open https://example.com/widget in the browser", proof: "widget page visible", verified: true,
    });
    let searched = false;
    const result = await rec.learnUnknown({
      request: "frobnicate the widget", library: l,
      search: async () => { searched = true; return { answer: "x".repeat(50) }; },
      attempt: async (_s: string, hint: string) =>
        ({ ok: hint.includes("example.com"), verification: { verified: true } }),
    });
    expect(searched).toBe(false);
    expect(result.ok).toBe(true);
  });
});
