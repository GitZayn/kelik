import { describe, expect, it } from "vitest";
import {
  buildLearningChatTurns, deletePendingLearningChats, flushLearningChatQueue,
  maskLearningChatText, nextLearningChatBatch, queueLearningChatTurns,
  setChatLearningConsent, MAX_QUEUE_TURNS, type LearningChatTurn,
} from "../src/agent/learning-chats.js";
import { defaultSettings, exportSettings, importSettings, normalizeSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

describe("chat learning consent: default off, plain wording", () => {
  it("shareChats is off by default and only explicit true turns it on", () => {
    expect(defaultSettings().learning.shareChats).toBe(false);
    expect(normalizeSettings({ learning: {} }).learning.shareChats).toBe(false);
    expect(normalizeSettings({ learning: { shareChats: "yes" } }).learning.shareChats).toBe(false);
    expect(normalizeSettings({ learning: { shareChats: true } }).learning.shareChats).toBe(true);
  });

  it("consent never travels in a settings backup or restore", () => {
    const s = defaultSettings();
    s.learning.shareChats = true;
    expect(exportSettings(s)).not.toContain('"shareChats": true');
    expect(importSettings(exportSettings(s)).learning.shareChats).toBe(false);
    expect(importSettings(JSON.stringify({ learning: { shareChats: true } })).learning.shareChats).toBe(false);
  });

  it("settings page shows the toggle, wording and delete button", () => {
    const html = settingsHtml("test");
    expect(html).toContain("Share my chats to help train Kelik (off by default)");
    expect(html).toContain("trained from it every Thursday");
    expect(html).toContain("never kept longer than 14 days");
    expect(html).toContain("Delete my pending chats");
    expect(html).toContain("If this is off, your chats stay on this device and nothing is sent.");
  });
});

describe("masking before upload", () => {
  it("masks emails, phones, cards, OTPs and passwords", () => {
    expect(maskLearningChatText("email me at zain.ali+test@example.co.uk please"))
      .toBe("email me at [email] please");
    expect(maskLearningChatText("call +92 315 3289571 or 07482 795329"))
      .toBe("call [phone] or [phone]");
    expect(maskLearningChatText("mera number 0315 3289571 hai"))
      .toBe("mera number [phone] hai");
    expect(maskLearningChatText("card 4242 4242 4242 4242 use karo"))
      .toBe("card [card] use karo");
    expect(maskLearningChatText("my otp is 482910")).toBe("my otp [masked]");
    expect(maskLearningChatText("verification code: 731205"))
      .toBe("verification code [masked]");
    expect(maskLearningChatText("code 482910 aya hai")).toBe("code [code] aya hai");
    expect(maskLearningChatText("mera password hunter2 hai"))
      .toBe("mera password [masked] hai");
    expect(maskLearningChatText("my password is correcthorsebattery"))
      .toBe("my password [masked]");
    expect(maskLearningChatText("api key = abc123def456")).toBe("api key [masked]");
    expect(maskLearningChatText("Authorization: Bearer abcdef1234567890"))
      .toContain("Bearer [token]");
  });

  it("leaves normal Roman Urdu and everyday numbers untouched", () => {
    const urdu = "yar meri bakery ke liye website banao, aur kal subah 9 baje yaad dila dena";
    expect(maskLearningChatText(urdu)).toBe(urdu);
    expect(maskLearningChatText("password bhool gaya hun, reset kar do"))
      .toBe("password bhool gaya hun, reset kar do");
    expect(maskLearningChatText("232 crore ki deal hui, 3 websites chahiye 2026 mein"))
      .toBe("232 crore ki deal hui, 3 websites chahiye 2026 mein");
    expect(maskLearningChatText("open chrome and play a song")).toBe("open chrome and play a song");
  });
});

describe("turn building + queue caps", () => {
  const raw = [
    { role: "user", text: "mera email a@example.com hai, website banao", intent: "create_website", outcome: "" },
    { role: "assistant", text: "Theek hai, bana raha hun", intent: "create_website", outcome: "done" },
    { role: "system", text: "secret system prompt" },
    { role: "user", text: 42 },
    { role: "tool", text: "tool output" },
  ];

  it("no consent = no turns, ever", () => {
    expect(buildLearningChatTurns(raw, false)).toEqual([]);
  });

  it("only masked user/assistant text turns survive", () => {
    const turns = buildLearningChatTurns(raw, true);
    expect(turns).toHaveLength(2);
    expect(turns[0].text).toBe("mera email [email] hai, website banao");
    expect(turns[1]).toMatchObject({ role: "assistant", outcome: "done" });
    expect(JSON.stringify(turns)).not.toContain("secret system prompt");
  });

  it("queue and batch are capped", () => {
    const many: LearningChatTurn[] = Array.from({ length: 300 }, (_, i) => ({
      role: "user", text: `turn ${i} ${"x".repeat(900)}`, intent: "", outcome: "", createdAt: 1,
    }));
    const queue = queueLearningChatTurns([], many);
    expect(queue).toHaveLength(MAX_QUEUE_TURNS);
    const batch = nextLearningChatBatch(queue);
    expect(batch.length).toBeLessThanOrEqual(50);
    expect(JSON.stringify({ chats: batch }).length).toBeLessThanOrEqual(32768 + 1024);
  });
});

describe("upload client: consent + login gates, defensive failures", () => {
  const turns = buildLearningChatTurns([{ role: "user", text: "website banao" }], true);
  const fakeFetch = (status: number, seen: { url: string; method: string; body: string }[]) =>
    (async (url: string, init: { method: string; body?: string }) => {
      seen.push({ url: String(url), method: init.method, body: init.body ?? "" });
      return { ok: status >= 200 && status < 300, status, json: async () => ({}) };
    }) as never;

  it("no consent or no login = nothing sent, queue kept", async () => {
    const seen: { url: string; method: string; body: string }[] = [];
    expect((await flushLearningChatQueue(turns, false, "tok", {}, "", fakeFetch(200, seen))).sent).toBe(0);
    expect((await flushLearningChatQueue(turns, true, "", {}, "", fakeFetch(200, seen))).sent).toBe(0);
    expect(seen).toHaveLength(0);
  });

  it("404 (backend not built yet) queues for retry, never throws", async () => {
    const seen: { url: string; method: string; body: string }[] = [];
    const r = await flushLearningChatQueue(turns, true, "tok", {}, "", fakeFetch(404, seen));
    expect(r.sent).toBe(0);
    expect(r.remaining).toEqual(turns);
    expect(seen[0].url).toBe("https://kelik-accounts.pages.dev/learning/chats");
    expect(JSON.parse(seen[0].body)).toEqual({ chats: turns });
  });

  it("403 (consent off server-side) drops the queue, never retries", async () => {
    const seen: { url: string; method: string; body: string }[] = [];
    const r = await flushLearningChatQueue(turns, true, "tok", {}, "", fakeFetch(403, seen));
    expect(r.sent).toBe(0);
    expect(r.remaining).toEqual([]);
  });

  it("success drains the queue; consent/delete hit the contract routes", async () => {
    const seen: { url: string; method: string; body: string }[] = [];
    const r = await flushLearningChatQueue(turns, true, "tok", {}, "", fakeFetch(200, seen));
    expect(r.sent).toBe(1);
    expect(r.remaining).toEqual([]);
    await setChatLearningConsent(true, "tok", {}, "", fakeFetch(200, seen));
    expect(seen.at(-1)).toMatchObject({ method: "PUT", body: JSON.stringify({ chatEnabled: true }) });
    expect(seen.at(-1)?.url).toContain("/learning/consent");
    await deletePendingLearningChats("tok", {}, "", fakeFetch(200, seen));
    expect(seen.at(-1)).toMatchObject({ method: "DELETE" });
    expect(seen.at(-1)?.url).toContain("/learning/chats");
  });
});
