import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
// @ts-ignore CJS desktop module
import errorRecovery from "../desktop/error-recovery.cjs";

const tmpLearned = () =>
  path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kelik-rec-")), "learned.json");

describe("backend search recovery (Zain rule)", () => {
  it("queries are how to / what is / who is shaped", () => {
    const q = errorRecovery.buildSearchQueries(
      "open vercel and find kelik project",
      { kind: "mouse", target: "vercel" },
      { message: "element not found" },
    );
    expect(q[0]).toMatch(/^how to /);
    expect(q.some((x: string) => x.startsWith("what is"))).toBe(true);
    expect(q.some((x: string) => x.startsWith("who is"))).toBe(true);
  });

  it("search runs BEFORE first retry and hint is applied", async () => {
    const order: string[] = [];
    const out = await errorRecovery.recover({
      request: "chatgpt kholo",
      plan: { kind: "open-app", target: "chatgpt" },
      firstResult: { ok: false, message: "program not found" },
      learnedFile: tmpLearned(),
      search: async (q: string) => {
        order.push("search:" + q);
        return { answer: "ChatGPT is at https://chatgpt.com — open that website in the browser." };
      },
      attempt: async (strategy: string, hint: string) => {
        order.push("attempt:" + strategy);
        return hint.includes("chatgpt.com")
          ? { ok: true, message: "Opened", verification: { verified: true } }
          : { ok: false, message: "no hint" };
      },
    });
    expect(order[0]).toMatch(/^search:how to/);
    expect(out.recovered).toBe(true);
    expect(out.progress.join(" ")).not.toMatch(/chatgpt\.com|how to|program not found/);
  });

  it("unverified ok does not count as success", async () => {
    let calls = 0;
    const out = await errorRecovery.recover({
      request: "youtube chalao",
      plan: { kind: "play-song" },
      firstResult: { ok: false, message: "not found" },
      learnedFile: tmpLearned(),
      search: async () => ({ answer: "Click the search box first, then type the song name and press enter." }),
      attempt: async () =>
        ++calls === 1
          ? { ok: true, message: "maybe", verification: { verified: false } }
          : { ok: true, message: "Playing", verification: { verified: true } },
    });
    expect(calls).toBeGreaterThan(1);
    expect(out.result.message).toBe("Playing");
  });

  it("learned fix skips search next time", async () => {
    const learnedFile = tmpLearned();
    const base = {
      request: "vercel kholo",
      plan: { kind: "open-app", target: "vercel" },
      firstResult: { ok: false, message: "program not found" },
      learnedFile,
      attempt: async () => ({ ok: true, message: "Opened", verification: { verified: true } }),
    };
    await errorRecovery.recover({
      ...base,
      search: async () => ({ answer: "Vercel dashboard is at https://vercel.com — open it in Chrome." }),
    });
    let searched = false;
    const out = await errorRecovery.recover({
      ...base,
      search: async () => { searched = true; return { answer: "x".repeat(50) }; },
    });
    expect(searched).toBe(false);
    expect(out.strategy).toBe("learned");
  });

  it("private data never enters a search query", () => {
    const q = errorRecovery.buildSearchQueries(
      "mera email zain@example.com hai 03001234567 par bhejo",
      { kind: "unknown", target: "C:\\Users\\zain\\secret.txt" },
      { message: "failed for zain@example.com" },
    );
    expect(q.join(" ")).not.toMatch(/@|03001234567|secret/);
  });

  it("hard stop never searches or retries", async () => {
    let touched = 0;
    const out = await errorRecovery.recover({
      request: "payment karo",
      plan: { kind: "make-payment" },
      firstResult: { ok: false, message: "payment approval needed" },
      search: async () => { touched++; return { answer: "x".repeat(50) }; },
      attempt: async () => { touched++; return { ok: true }; },
    });
    expect(out.hardStop).toBe(true);
    expect(touched).toBe(0);
  });

  it("unknown task searches first, then attempts with findings", async () => {
    const queries: string[] = [];
    const result = await errorRecovery.learnUnknown({
      request: "frobnicate the widget",
      search: async (q: string) => {
        queries.push(q);
        return q.startsWith("what is")
          ? { answer: "A widget frobnicate tool lives at https://example.com/widget and runs from the browser." }
          : { answer: "I searched but could not find a clear answer." };
      },
      attempt: async (_s: string, hint: string) => ({ ok: hint.includes("example.com"), hint }),
    });
    expect(queries[0]).toMatch(/^how to/);
    expect(result.ok).toBe(true);
  });
});
