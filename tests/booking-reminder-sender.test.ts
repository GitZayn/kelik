import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_REMINDER_CONFIG,
  dueReminders,
  parseReminderConfig,
  reminderEndpointProblem,
  reminderPayload,
  sendBookingReminders,
  sendDueReminders,
  validateReminderConfig,
  type Booking,
  type ReminderFetch,
} from "../src/studio/booking.js";

const ENDPOINT = "https://hooks.example.co.uk/kelik-reminders";
const NOW = new Date("2026-12-20T08:30:00"); // both default reminders due

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: "bk-1",
    serviceId: "lesson",
    serviceName: "Driving lesson",
    date: "2026-12-20",
    start: "10:00",
    end: "11:00",
    customerName: "Sam",
    email: "sam@example.co.uk",
    phone: "+44 7700 900123",
    notes: "",
    status: "confirmed",
    createdAt: "2026-12-13T10:00:00.000Z",
    reference: "BK-TEST1",
    ...overrides,
  };
}

const noSleep = async () => {};

describe("booking reminder sender (owner endpoint)", () => {
  it("never sends without an owner endpoint", async () => {
    const fetchFn = vi.fn<ReminderFetch>(async () => ({ status: 200 }));
    const bookings = [booking()];
    const outcome = await sendBookingReminders(bookings, DEFAULT_REMINDER_CONFIG, {
      now: NOW, fetchFn, sleep: noSleep,
    });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(outcome.sent).toBe(0);
    expect(outcome.skipped).toBe(2);
    expect(outcome.results.every((r) => r.status === "skipped" && r.attempts === 0)).toBe(true);
    expect(outcome.results[0]?.error).toMatch(/No reminder endpoint is configured/);
    expect(outcome.bookings).toBe(bookings);
    expect(outcome.bookings[0]?.remindersSent).toBeUndefined();
  });

  it("refuses non-https, credentialed and private endpoints without sending", async () => {
    for (const endpoint of [
      "http://hooks.example.co.uk/x",
      "https://user:secret@hooks.example.co.uk/x",
      "https://localhost:8443/x",
      "https://192.168.1.10/x",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/x",
      "not a url",
    ]) {
      expect(reminderEndpointProblem(endpoint), endpoint).not.toBeNull();
      const fetchFn = vi.fn<ReminderFetch>(async () => ({ status: 200 }));
      const outcome = await sendDueReminders([booking()], dueReminders([booking()], NOW), {
        endpoint, fetchFn, sleep: noSleep,
      });
      expect(fetchFn, endpoint).not.toHaveBeenCalled();
      expect(outcome.skipped).toBe(2);
    }
    expect(reminderEndpointProblem(ENDPOINT)).toBeNull();
    expect(validateReminderConfig({ ...DEFAULT_REMINDER_CONFIG, endpoint: "http://x.example" }).join(" "))
      .toMatch(/https/);
    expect(validateReminderConfig({ ...DEFAULT_REMINDER_CONFIG, endpoint: ENDPOINT })).toEqual([]);
    expect(parseReminderConfig({ enabled: true, rules: [], endpoint: `  ${ENDPOINT}  ` }).endpoint)
      .toBe(ENDPOINT);
  });

  it("POSTs each due reminder and marks sent only on 2xx", async () => {
    const calls: { url: string; init: Parameters<ReminderFetch>[1] }[] = [];
    const fetchFn: ReminderFetch = async (url, init) => {
      calls.push({ url, init });
      return { status: 204 };
    };
    const outcome = await sendBookingReminders(
      [booking()],
      { ...DEFAULT_REMINDER_CONFIG, endpoint: ENDPOINT },
      { now: NOW, fetchFn, sleep: noSleep, settings: { businessName: "City Driving", timezone: "Europe/London" } },
    );
    expect(outcome.sent).toBe(2);
    expect(outcome.failed).toBe(0);
    expect(outcome.bookings[0]?.remindersSent).toEqual(["24h-email", "2h-whatsapp"]);
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.url === ENDPOINT && c.init.method === "POST")).toBe(true);

    const email = JSON.parse(calls[0]?.init.body ?? "{}") as Record<string, any>;
    expect(email).toMatchObject({
      type: "kelik.booking.reminder",
      channel: "email",
      to: "sam@example.co.uk",
      idempotencyKey: "bk-1:24h-email",
    });
    expect(email.subject).toContain("Reminder: Driving lesson");
    expect(email.text).toContain("BK-TEST1");
    expect(email.booking).toMatchObject({ reference: "BK-TEST1", date: "2026-12-20", start: "10:00" });
    expect(calls[0]?.init.headers["idempotency-key"]).toBe("bk-1:24h-email");
    expect(calls[0]?.init.headers["content-type"]).toBe("application/json");

    const whatsapp = JSON.parse(calls[1]?.init.body ?? "{}") as Record<string, any>;
    expect(whatsapp).toMatchObject({ channel: "whatsapp", to: "+44 7700 900123" });
    expect(whatsapp.whatsappUrl).toMatch(/^https:\/\/wa\.me\/447700900123\?text=/);
    expect(whatsapp.subject).toBeUndefined();
  });

  it("does not mark sent on failure, and keeps the reminder queued", async () => {
    const fetchFn: ReminderFetch = async () => ({ status: 400 });
    const outcome = await sendBookingReminders(
      [booking()],
      { ...DEFAULT_REMINDER_CONFIG, endpoint: ENDPOINT },
      { now: NOW, fetchFn, sleep: noSleep },
    );
    expect(outcome.sent).toBe(0);
    expect(outcome.failed).toBe(2);
    // 4xx (other than 429) is not retried.
    expect(outcome.results.every((r) => r.attempts === 1 && r.httpStatus === 400)).toBe(true);
    expect(outcome.bookings[0]?.remindersSent).toBeUndefined();
    expect(dueReminders(outcome.bookings, NOW)).toHaveLength(2);
  });

  it("retries 5xx and network errors with exponential backoff, then marks sent", async () => {
    const delays: number[] = [];
    let calls = 0;
    const fetchFn: ReminderFetch = async () => {
      calls += 1;
      if (calls === 1) return { status: 503 };
      if (calls === 2) throw new Error("socket reset");
      return { status: 200 };
    };
    const due = dueReminders([booking()], NOW).slice(0, 1);
    const outcome = await sendDueReminders([booking()], due, {
      endpoint: ENDPOINT,
      fetchFn,
      baseDelayMs: 100,
      sleep: async (ms) => { delays.push(ms); },
    });
    expect(outcome.sent).toBe(1);
    expect(outcome.results[0]).toMatchObject({ status: "sent", attempts: 3, httpStatus: 200 });
    expect(delays).toEqual([100, 200]);
    expect(outcome.bookings[0]?.remindersSent).toEqual(["24h-email"]);
  });

  it("honours Retry-After on 429 and gives up after maxAttempts", async () => {
    const delays: number[] = [];
    const fetchFn: ReminderFetch = async () => ({
      status: 429,
      headers: { get: (name: string) => (name === "retry-after" ? "2" : null) },
    });
    const due = dueReminders([booking()], NOW).slice(0, 1);
    const outcome = await sendDueReminders([booking()], due, {
      endpoint: ENDPOINT,
      fetchFn,
      maxAttempts: 2,
      baseDelayMs: 100,
      sleep: async (ms) => { delays.push(ms); },
    });
    expect(outcome.failed).toBe(1);
    expect(outcome.results[0]).toMatchObject({ status: "failed", attempts: 2, httpStatus: 429 });
    expect(delays).toEqual([2000]);
    expect(outcome.bookings[0]?.remindersSent).toBeUndefined();
  });

  it("one failure does not stop the rest of the queue", async () => {
    let calls = 0;
    const fetchFn: ReminderFetch = async () => {
      calls += 1;
      return { status: calls === 1 ? 500 : 200 };
    };
    const outcome = await sendBookingReminders(
      [booking()],
      { ...DEFAULT_REMINDER_CONFIG, endpoint: ENDPOINT },
      { now: NOW, fetchFn, sleep: noSleep, maxAttempts: 1 },
    );
    expect(outcome.sent).toBe(1);
    expect(outcome.failed).toBe(1);
    expect(outcome.bookings[0]?.remindersSent).toEqual(["2h-whatsapp"]);
  });

  it("never re-sends a reminder already marked sent", async () => {
    const fetchFn = vi.fn<ReminderFetch>(async () => ({ status: 200 }));
    const staleQueue = dueReminders([booking()], NOW);
    const alreadySent = [booking({ remindersSent: ["24h-email", "2h-whatsapp"] })];
    const outcome = await sendDueReminders(alreadySent, staleQueue, {
      endpoint: ENDPOINT, fetchFn, sleep: noSleep,
    });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(outcome.skipped).toBe(2);
    expect(outcome.results[0]?.error).toMatch(/already marked sent/);
  });

  it("payload carries no card-shaped fields and a stable idempotency key", () => {
    const due = dueReminders([booking()], NOW)[0];
    if (!due) throw new Error("expected a due reminder");
    const payload = reminderPayload(due);
    expect(JSON.stringify(payload)).not.toMatch(/card|cvv|iban/i);
    expect(reminderPayload(due).idempotencyKey).toBe(payload.idempotencyKey);
  });
});

describe("booking reminder sender (editor API op)", () => {
  it("booking-reminders-send posts to the saved endpoint and persists sent marks", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-reminders-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "demo", entry: "src/index.kelik", outDir: "dist", target: "html",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }, null, 2));
    writeFileSync(path.join(dir, "src", "index.kelik"),
      "PAGE \"Home\"\nHEAD\n    TITLE \"Demo — Home\"\n    DESCRIPTION \"Demo site.\"\nEND HEAD\nBODY\n    MAIN\n        SECTION\n            H1 \"Demo\"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n");

    const calls: string[] = [];
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site", siteId: "demo",
      storeFor: (id) => (id === "demo" ? store : null),
      listSites: () => [{ id: "demo", name: "Demo" }],
      authStore: store,
      fetchFn: (async (url: string) => {
        if (url === ENDPOINT) calls.push(url);
        return { status: 200, headers: { get: () => null } };
      }) as never,
    });
    const req = (method: string, pathName: string, body?: unknown, headers: Record<string, string> = {}): ApiRequest =>
      ({ method, path: pathName, headers, body, secure: false, host: "localhost:4317" });
    const setup = await api.handle(req("POST", "/api/auth/setup", {
      username: "owner", password: "velvet compass harvest 42",
      database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
    }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, pathName: string, body?: unknown) =>
      req(method, pathName, body, { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" });
    const json = (res: { json?: unknown }) => res.json as Record<string, any>;
    const op = (body: Record<string, unknown>) =>
      api.handle(authed("POST", "/api/site/demo/parity/op", body)).then(json);

    // Appointment two hours from now: the 24h email reminder is due.
    const start = new Date(Date.now() + 2 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const date = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
    const time = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
    await op({
      op: "booking-add",
      booking: {
        serviceId: "lesson", serviceName: "Driving lesson", date, start: time, end: time,
        customerName: "Sam", email: "sam@example.co.uk", phone: "", status: "confirmed",
        reference: "BK-API1",
      },
    });

    // No endpoint saved yet: nothing is sent.
    const skipped = await op({ op: "booking-reminders-send" });
    expect(skipped.reminders).toMatchObject({ sent: 0, failed: 0, skipped: 1 });
    expect(calls).toEqual([]);

    await op({
      op: "booking-config",
      config: {
        enabled: true,
        endpoint: ENDPOINT,
        rules: [{ id: "24h-email", hoursBefore: 24, channel: "email", enabled: true }],
      },
    });
    const sent = await op({ op: "booking-reminders-send" });
    expect(sent.reminders).toMatchObject({ sent: 1, failed: 0, skipped: 0 });
    expect(calls).toEqual([ENDPOINT]);
    expect(sent.booking.bookings[0].remindersSent).toEqual(["24h-email"]);

    // Second run: already marked sent, so no duplicate POST.
    const again = await op({ op: "booking-reminders-send" });
    expect(again.reminders).toMatchObject({ sent: 0, skipped: 0 });
    expect(calls).toEqual([ENDPOINT]);
  });
});
