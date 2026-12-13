/**
 * Studio growth screens: SEO (titles/meta/OG/sitemap/robots/
 * schema/checks), booking (services/availability/calendar/
 * confirmation, no card data), form builder depth (field types/
 * conditional/multi-step/spam/inbox), content REST API (auth,
 * read/write, docs) and site health (SSL/domain/DB/backup/
 * version/security, English alerts, honest unknowns).
 * Pure models in src/studio/{seo,booking,form-builder,
 * content-api,site-health}.ts, wired as Studio tabs.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  applySeoToSource, buildRobotsTxt, buildSitemap, fillCanonicals,
  pageSeo, seoFiles, seoReport, type SeoPageInput,
} from "../src/studio/seo.js";
import {
  BOOKING_DEFAULTS, assertNoCardData, availableSlots, bookingCalendar,
  bookingConfirmation, bookingFormSource, bookingIcs, createBooking,
  setBookingStatus, upcomingBookings, validateBookingSettings,
  type BookingSettings,
} from "../src/studio/booking.js";
import {
  formDefToSource, insertFormIntoPage, spamCheck, submissionToEnquiry,
  validateFormDef, validateSubmission, type FormDef,
} from "../src/studio/form-builder.js";
import {
  contentApiDocs, contentStoreFromPages, createApiKey,
  handleContentApiRequest, revokeApiKey, sha256Hex,
} from "../src/studio/content-api.js";
import {
  countSecretsInSource, siteHealth, type SiteHealthFacts,
} from "../src/studio/site-health.js";

const app = readFileSync(new URL("../studio/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../studio/index.html", import.meta.url), "utf8");
const screens = readFileSync(new URL("../studio/parity-screens.js", import.meta.url), "utf8");

/* ---------------- SEO ---------------- */

const HOME = `PAGE "Home"
  HEAD
    TITLE "Bloom & Co. Florist | Flowers in Leeds"
    DESCRIPTION "Fresh bouquets, wedding flowers and weekly subscriptions from Bloom & Co. Florist in Leeds. Same-day local delivery."
    CANONICAL "https://bloom.example.co.uk/"
    OGIMAGE "https://bloom.example.co.uk/share.jpg"
  END HEAD
  BUSINESS
    NAME "Bloom & Co. Florist"
    TYPE "Store"
    PHONE "+441234567890"
  END BUSINESS
  BODY
    MAIN
      H1 "Flowers that say it properly"
      IMAGE
        SOURCE "bouquet.jpg"
        ALT "A hand-tied bouquet"
      END IMAGE
    END MAIN
  END BODY
END PAGE
`;

const BARE = `PAGE "Contact"
  BODY
    MAIN
      H1 "Contact"
      H1 "Again"
    END MAIN
  END BODY
END PAGE
`;

const seoPages: SeoPageInput[] = [
  { name: "Home", path: "index.html", source: HOME },
  { name: "Contact", path: "contact.html", source: BARE },
];

describe("SEO screen model", () => {
  it("reads title/meta/canonical/OG/schema per page", () => {
    const info = pageSeo(seoPages[0] as SeoPageInput);
    expect(info.title).toContain("Florist");
    expect(info.canonical).toBe("https://bloom.example.co.uk/");
    expect(info.ogImage).toContain("share.jpg");
    expect(info.schema).toEqual({ type: "Store", name: "Bloom & Co. Florist" });
    expect(info.h1Count).toBe(1);
    expect(info.imagesMissingAlt).toBe(0);
  });

  it("checks flag missing title/description/canonical and double H1, pass good pages", () => {
    const report = seoReport(seoPages, "https://bloom.example.co.uk");
    const contact = report.checks.filter((c) => c.page === "Contact");
    expect(contact.find((c) => c.id === "title")?.level).toBe("fail");
    expect(contact.find((c) => c.id === "description")?.level).toBe("fail");
    expect(contact.find((c) => c.id === "canonical")?.level).toBe("warn");
    expect(contact.find((c) => c.id === "h1")?.level).toBe("warn");
    const home = report.checks.filter((c) => c.page === "Home");
    expect(home.every((c) => c.level === "pass")).toBe(true);
    expect(report.score).toBeGreaterThan(50);
    expect(report.score).toBeLessThan(100);
  });

  it("duplicate titles/descriptions and noindex are called out", () => {
    const dup: SeoPageInput[] = [
      { name: "A", path: "a.html", source: HOME },
      { name: "B", path: "b.html", source: HOME.replace('PAGE "Home"', 'PAGE "B"') },
    ];
    const report = seoReport(dup);
    expect(report.checks.some((c) => c.id === "title-duplicate" && c.level === "warn")).toBe(true);
    const hidden = applySeoToSource(HOME, { robots: "noindex,follow" });
    expect(pageSeo({ name: "H", path: "index.html", source: hidden }).noindex).toBe(true);
    expect(seoReport([{ name: "H", path: "index.html", source: hidden }]).checks
      .find((c) => c.id === "robots")?.level).toBe("warn");
  });

  it("editing writes HEAD lines the compiler turns into OG tags", () => {
    const edited = applySeoToSource(BARE, {
      title: "Contact | Bloom & Co. Florist",
      description: "Send Bloom & Co. Florist an enquiry about bouquets, weddings and subscriptions in Leeds today.",
      canonical: "https://bloom.example.co.uk/contact.html",
      ogImage: "https://bloom.example.co.uk/share.jpg",
    });
    const result = compile(edited);
    expect(result.output).toContain('rel="canonical"');
    expect(result.output).toContain('property="og:title"');
    expect(result.output).toContain('property="og:image"');
    expect(() => applySeoToSource(BARE, { canonical: "bloom.example.co.uk" })).toThrow(/https/);
    expect(() => applySeoToSource(BARE, { robots: "sometimes" })).toThrow(/Robots/);
    const cleared = applySeoToSource(edited, { canonical: "" });
    expect(pageSeo({ name: "C", path: "contact.html", source: cleared }).canonical).toBe("");
  });

  it("fillCanonicals + sitemap/robots honour noindex and need a real origin", () => {
    const filled = fillCanonicals(seoPages, "https://bloom.example.co.uk");
    expect(pageSeo(filled[1] as SeoPageInput).canonical)
      .toBe("https://bloom.example.co.uk/contact.html");
    const hidden = applySeoToSource(BARE, { robots: "noindex,nofollow" });
    const sitemap = buildSitemap(
      [seoPages[0] as SeoPageInput, { name: "Contact", path: "contact.html", source: hidden }],
      "https://bloom.example.co.uk",
    );
    expect(sitemap).toContain("<loc>https://bloom.example.co.uk/</loc>");
    expect(sitemap).not.toContain("contact.html");
    expect(buildRobotsTxt("https://bloom.example.co.uk", ["/thank-you"]))
      .toContain("Sitemap: https://bloom.example.co.uk/sitemap.xml");
    expect(buildRobotsTxt("https://bloom.example.co.uk", ["thank-you"])).toContain("Disallow: /thank-you");
    expect(Object.keys(seoFiles(seoPages, "https://bloom.example.co.uk")).sort())
      .toEqual(["robots.txt", "sitemap.xml"]);
    expect(() => buildSitemap([{ name: "X", path: "x.html", source: BARE }])).toThrow(/No sitemap/);
  });
});

/* ---------------- Booking ---------------- */

const settings: BookingSettings = {
  ...BOOKING_DEFAULTS,
  businessName: "Bloom & Co. Florist",
  services: [{
    id: "consult", name: "Wedding consultation", durationMinutes: 60,
    bufferMinutes: 15, priceLabel: "£45", capacity: 1,
    description: "", active: true,
  }],
  windows: [{ weekday: 1, start: "09:00", end: "12:00" }], // Mondays
  blackoutDates: ["2026-12-28"],
  minNoticeHours: 2,
  maxAdvanceDays: 60,
};
// 2026-12-21 is a Monday; "now" is the Friday before.
const NOW = new Date("2026-12-18T10:00:00");

describe("booking system", () => {
  it("validates services, windows and blackouts", () => {
    expect(validateBookingSettings(settings)).toEqual([]);
    const bad = { ...settings, windows: [{ weekday: 1, start: "12:00", end: "09:00" }] };
    expect(validateBookingSettings(bad).join(" ")).toMatch(/ends before it starts/);
  });

  it("generates slots inside availability with duration+buffer steps", () => {
    const slots = availableSlots(settings, [], "consult", "2026-12-21", NOW);
    expect(slots.map((s) => s.start)).toEqual(["09:00", "10:15"]);
    expect(slots[0]?.end).toBe("10:00");
    // Tuesday: no window. Blackout Monday: nothing.
    expect(availableSlots(settings, [], "consult", "2026-12-22", NOW)).toEqual([]);
    expect(availableSlots(settings, [], "consult", "2026-12-28", NOW)).toEqual([]);
    // Minimum notice: same-day inside 2 hours is refused.
    expect(availableSlots(settings, [], "consult", "2026-12-21", new Date("2026-12-21T07:30:00"))
      .map((s) => s.start)).toEqual(["10:15"]);
  });

  it("books, blocks double-booking at capacity, confirms and cancels", () => {
    const booking = createBooking(settings, [], {
      serviceId: "consult", date: "2026-12-21", start: "09:00",
      customerName: "Priya Shah", email: "priya@example.co.uk",
    }, { now: NOW });
    expect(booking.status).toBe("pending");
    expect(booking.reference).toMatch(/^BK-/);
    expect(availableSlots(settings, [booking], "consult", "2026-12-21", NOW)
      .map((s) => s.start)).toEqual(["10:15"]);
    expect(() => createBooking(settings, [booking], {
      serviceId: "consult", date: "2026-12-21", start: "09:00",
      customerName: "Tom Reed", email: "tom@example.co.uk",
    }, { now: NOW })).toThrow(/no longer available/);

    const confirmed = setBookingStatus([booking], booking.id, "confirmed");
    const mail = bookingConfirmation(settings, confirmed[0] as never);
    expect(mail.subject).toContain(booking.reference);
    expect(mail.text).toContain("is confirmed");
    const ics = bookingIcs(settings, confirmed[0] as never);
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("DTSTART;TZID=Europe/London:20261221T090000");
    expect(upcomingBookings(confirmed, "2026-12-20")).toHaveLength(1);
    const cancelled = setBookingStatus(confirmed, booking.id, "cancelled");
    expect(upcomingBookings(cancelled, "2026-12-20")).toHaveLength(0);
    // Cancelled slot frees up again.
    expect(availableSlots(settings, cancelled, "consult", "2026-12-21", NOW)).toHaveLength(2);
  });

  it("capacity > 1 shares slots (classes/tables)", () => {
    const classSettings: BookingSettings = {
      ...settings,
      services: [{ ...(settings.services[0] as object), capacity: 2 } as never],
    };
    const one = createBooking(classSettings, [], {
      serviceId: "consult", date: "2026-12-21", start: "09:00",
      customerName: "A", email: "a@example.co.uk",
    }, { now: NOW });
    const slots = availableSlots(classSettings, [one], "consult", "2026-12-21", NOW);
    expect(slots.find((s) => s.start === "09:00")?.placesLeft).toBe(1);
  });

  it("never collects card data", () => {
    expect(() => assertNoCardData({ cardNumber: "4242" })).toThrow(/never collect card/);
    expect(() => createBooking(settings, [], {
      serviceId: "consult", date: "2026-12-21", start: "09:00",
      customerName: "A", email: "a@example.co.uk",
      notes: "my card is 4242 4242 4242 4242",
    }, { now: NOW })).toThrow(/card/);
    const source = bookingFormSource(settings, "https://bloom.example.co.uk/api/bookings");
    expect(source).toContain("no card details are ever asked for");
    expect(source.toLowerCase()).not.toContain("card number");
    const page = compile(`PAGE "Book"\n  HEAD\n    TITLE "Book"\n  END HEAD\n  BODY\n    MAIN\n      H1 "Book"\n${source.split("\n").map((l) => `      ${l}`).join("\n")}\n    END MAIN\n  END BODY\nEND PAGE\n`);
    expect(page.output).toContain("Wedding consultation (60 min, £45)");
  });

  it("calendar marks blackouts and slot counts", () => {
    const cells = bookingCalendar(settings, [], "consult", 2026, 12, NOW);
    expect(cells).toHaveLength(42);
    expect(cells.find((c) => c.date === "2026-12-21")?.slots).toBe(2);
    expect(cells.find((c) => c.date === "2026-12-28")?.blackout).toBe(true);
  });
});

/* ---------------- Form builder ---------------- */

const formDef: FormDef = {
  title: "Wedding enquiry",
  action: "https://bloom.example.co.uk/api/enquiries",
  fields: [
    { name: "Name", type: "text", required: true, step: "About you" },
    { name: "Email", type: "email", required: true, step: "About you" },
    { name: "Event type", type: "select", required: true, options: ["Wedding", "Party", "Corporate"], step: "Your event" },
    { name: "Venue", type: "text", required: true, step: "Your event",
      showIf: { field: "Event type", operator: "EQUALS", value: "Wedding" } },
    { name: "Extras", type: "pills", required: false, options: ["Bouquets", "Buttonholes", "Arch"], step: "Your event" },
    { name: "Date", type: "date", required: false, step: "Your event" },
  ],
  submitLabel: "Send enquiry",
};

describe("form builder depth", () => {
  it("validates field types, options, steps and conditions", () => {
    expect(validateFormDef(formDef)).toEqual([]);
    expect(validateFormDef({ ...formDef, fields: [
      { name: "Pick", type: "select", required: true, options: ["Only"] },
    ] }).join(" ")).toMatch(/at least two choices/);
    expect(validateFormDef({ ...formDef, fields: [
      { name: "A", type: "text", required: true },
      { name: "a", type: "text", required: false },
    ] }).join(" ")).toMatch(/unique/);
    expect(validateFormDef({ ...formDef, action: "http://evil.example/post" }).join(" "))
      .toMatch(/https/);
  });

  it("compiles multi-step + conditional fields to real FORM source that builds", () => {
    const source = formDefToSource(formDef);
    expect(source).toContain('FORM "Wedding enquiry" STEPS');
    expect(source).toContain('STEP "About you"');
    expect(source).toContain('SHOWIF "Event type EQUALS Wedding"');
    expect(source).toContain('TYPE "PILLS"');
    const page = insertFormIntoPage(HOME, formDef);
    const result = compile(page);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.output).toContain("Wedding enquiry");
  });

  it("single-step forms stay simple; honeypot ships via the compiler", () => {
    const source = formDefToSource({
      title: "Contact", action: "web3forms", key: "test-key-123",
      fields: [{ name: "Email", type: "email", required: true }],
    });
    expect(source).not.toContain("STEPS");
    const page = insertFormIntoPage(HOME, {
      title: "Contact", action: "web3forms", key: "test-key-123",
      fields: [{ name: "Email", type: "email", required: true }],
    });
    expect(compile(page).output).toContain("botcheck");
  });

  it("submission validation drops hidden conditional fields", () => {
    const party = validateSubmission(formDef, {
      Name: "Tom", Email: "tom@example.co.uk", "Event type": "Party", Venue: "Should drop",
    });
    expect(party.ok).toBe(true);
    expect(party.values.Venue).toBeUndefined();
    const wedding = validateSubmission(formDef, {
      Name: "Priya", Email: "not-an-email", "Event type": "Wedding",
    });
    expect(wedding.ok).toBe(false);
    expect(wedding.errors.Email).toMatch(/valid email/);
    expect(wedding.errors.Venue).toMatch(/required/);
  });

  it("spam screening: honeypot, links, pitches, speed", () => {
    expect(spamCheck({}, { honeypotFilled: true }).verdict).toBe("spam");
    expect(spamCheck({ Message: "see https://a.example https://b.example https://c.example" }).verdict)
      .toBe("review");
    expect(spamCheck({ Message: "We offer seo services and backlinks https://a.example https://b.example" }).verdict)
      .toBe("spam");
    expect(spamCheck({ Message: "Hello, do you deliver on Sunday?" }, { fillSeconds: 45 }).verdict)
      .toBe("clean");
  });

  it("accepted submissions land in the inbox shape; spam is dropped", () => {
    const good = validateSubmission(formDef, {
      Name: "Priya Shah", Email: "priya@example.co.uk",
      "Event type": "Wedding", Venue: "Leeds Town Hall",
    });
    const enquiry = submissionToEnquiry(formDef, good, "2026-12-18T10:00:00Z");
    expect(enquiry.name).toBe("Priya Shah");
    expect(enquiry.email).toBe("priya@example.co.uk");
    expect(enquiry.form).toBe("Wedding enquiry");
    expect(enquiry.status).toBe("new");
    const spammy = validateSubmission(formDef, {
      Name: "Bot", Email: "bot@example.co.uk", "Event type": "Party",
    }, { honeypotFilled: true });
    expect(() => submissionToEnquiry(formDef, spammy)).toThrow(/spam/);
  });
});

/* ---------------- Content REST API ---------------- */

describe("content REST API", () => {
  it("sha256 matches the known vector; keys are hashed at rest", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const { key, record } = createApiKey("Mobile app", ["content:read"], "2026-12-18T10:00:00Z");
    expect(key).toMatch(/^kelik_[0-9a-f]{48}$/);
    expect(record.hash).toBe(sha256Hex(key));
    expect(JSON.stringify(record)).not.toContain(key);
    expect(record.prefix).toBe(key.slice(0, 12));
  });

  it("auth: no key 401, read key cannot write or see drafts, write key full CRUD", () => {
    const read = createApiKey("Reader", ["content:read"]);
    const write = createApiKey("Editor", ["content:read", "content:write"]);
    let keys = [read.record, write.record];
    let store = contentStoreFromPages([{ name: "Home", path: "index.html" }], "2026-12-18T10:00:00Z");
    const call = (method: string, path: string, key?: string, body?: unknown, query?: Record<string, string>) => {
      const res = handleContentApiRequest(store, keys, {
        method, path, body, query,
        headers: key ? { authorization: `Bearer ${key}` } : {},
      }, "2026-12-18T11:00:00Z");
      store = res.store;
      keys = res.keys;
      return res;
    };

    expect(call("GET", "/pages").status).toBe(401);
    expect(call("GET", "/pages", "kelik_wrong").status).toBe(401);
    const index = call("GET", "/", read.key);
    expect(index.status).toBe(200);
    expect(JSON.stringify(index.body)).toContain("pages");

    const created = call("POST", "/posts", write.key, {
      title: "Spring opening hours", fields: { body: "We open at 9am." },
    });
    expect(created.status).toBe(201);
    expect(JSON.stringify(created.body)).toContain("spring-opening-hours");
    // Draft hidden from read keys, visible to write keys.
    expect(call("GET", "/posts/spring-opening-hours", read.key).status).toBe(404);
    expect(call("GET", "/posts", read.key).body).toMatchObject({ total: 0 });
    expect(call("POST", "/posts", read.key, { title: "Nope" }).status).toBe(403);
    expect(call("GET", "/posts?status=draft", read.key, undefined, { status: "draft" }).status).toBe(403);

    const published = call("PUT", "/posts/spring-opening-hours", write.key, { status: "published" });
    expect(published.status).toBe(200);
    const listed = call("GET", "/posts", read.key, undefined, { q: "spring" });
    expect(listed.body).toMatchObject({ total: 1 });
    expect(listed.headers.ETag).toBeTruthy();
    expect(call("POST", "/posts", write.key, { title: "Spring opening hours" }).status).toBe(409);
    expect(call("POST", "/posts", write.key, {}).status).toBe(422);
    expect(call("DELETE", "/posts/spring-opening-hours", write.key).status).toBe(200);
    expect(call("GET", "/posts/spring-opening-hours", write.key).status).toBe(404);

    // Last-used stamped; revoked keys stop working.
    expect(keys.find((k) => k.id === read.record.id)?.lastUsedAt).toBe("2026-12-18T11:00:00Z");
    keys = revokeApiKey(keys, read.record.id);
    expect(call("GET", "/pages", read.key).status).toBe(401);
  });

  it("docs cover auth, endpoints, errors and the hosting note", () => {
    const docs = contentApiDocs("https://bloom.example.co.uk/api/content");
    expect(docs).toContain("Authorization: Bearer");
    expect(docs).toContain("content:write");
    expect(docs).toContain("DELETE");
    expect(docs).toContain("never holds your keys");
    expect(docs.toLowerCase()).not.toContain("wordpress");
  });
});

/* ---------------- Site health ---------------- */

const healthy: SiteHealthFacts = {
  domain: "bloom.example.co.uk",
  httpsOk: true,
  sslExpiresAt: "2027-06-01",
  wwwRedirectOk: true,
  databaseKind: "postgres",
  databaseLastOkAt: "2026-12-17T10:00:00Z",
  lastBackupAt: "2026-12-17T10:00:00Z",
  currentVersion: "3.20.9",
  latestVersion: "3.20.9",
  compileErrors: 0,
  unconnectedForms: 0,
  seoGaps: 0,
  sitemapReady: true,
  secretsInSource: 0,
  accountsWithoutMfa: 0,
};
const HEALTH_NOW = new Date("2026-12-18T10:00:00Z");

describe("site health screen", () => {
  it("healthy facts pass with a full score and no alerts", () => {
    const report = siteHealth(healthy, HEALTH_NOW);
    expect(report.score).toBe(100);
    expect(report.alerts).toEqual([]);
    expect(report.summary).toContain("healthy");
    const groups = new Set(report.checks.map((c) => c.group));
    expect(groups).toEqual(new Set(["SSL & domain", "Database", "Backups", "Version", "Security", "Content"]));
  });

  it("expired SSL, no backup and secrets are English fail alerts with fixes", () => {
    const report = siteHealth({
      ...healthy,
      sslExpiresAt: "2026-12-01",
      lastBackupAt: null,
      secretsInSource: 1,
      httpsOk: false,
    }, HEALTH_NOW);
    const titles = report.alerts.map((a) => a.title);
    expect(titles).toContain("SSL certificate has expired");
    expect(titles).toContain("No backup recorded");
    expect(titles).toContain("Secret found in page source");
    expect(report.alerts.every((a) => a.fix.length > 10)).toBe(true);
    expect(report.summary).toMatch(/need attention now/);
  });

  it("unknowns are honest: excluded from score, never passed", () => {
    const report = siteHealth({
      ...healthy,
      httpsOk: null, sslExpiresAt: null, latestVersion: null,
      databaseLastOkAt: null, accountsWithoutMfa: null,
    }, HEALTH_NOW);
    expect(report.counts.unknown).toBeGreaterThanOrEqual(4);
    expect(report.checks.filter((c) => c.level === "unknown")
      .every((c) => c.fix.length > 10)).toBe(true);
    expect(report.summary).toContain("unknown");
  });

  it("update available, old backup, local DB and SEO gaps warn", () => {
    const report = siteHealth({
      ...healthy,
      latestVersion: "3.21.0",
      lastBackupAt: "2026-10-01T10:00:00Z",
      databaseKind: "local",
      seoGaps: 2,
      unconnectedForms: 1,
    }, HEALTH_NOW);
    const titles = report.alerts.map((a) => a.title);
    expect(titles).toContain("Kelik update available");
    expect(titles).toContain("Backup is old");
    expect(titles).toContain("Database is local to this device");
    expect(titles).toContain("Search gaps on pages");
    expect(titles).toContain("Forms that cannot deliver");
  });

  it("secret scanner finds planted keys, ignores normal source", () => {
    expect(countSecretsInSource([HOME])).toBe(0);
    expect(countSecretsInSource(['KEY "sk_live_1234567890abcdef"'])).toBe(1);
  });
});

/* ---------------- Studio wiring ---------------- */

describe("Studio wiring", () => {
  it("all five screens are tabs in Studio, rendered from the pure models", () => {
    for (const tab of ["seo", "booking", "forms", "api", "health"]) {
      expect(html).toContain(`data-tab="${tab}"`);
      expect(html).toContain(`id="tab-${tab}"`);
    }
    expect(app).toContain("parity-screens.js");
    expect(screens).toContain("seoReport");
    expect(screens).toContain("availableSlots");
    expect(screens).toContain("formDefToSource");
    expect(screens).toContain("handleContentApiRequest");
    expect(screens).toContain("siteHealth");
    // Honest local-mode labelling + no card data in booking UI.
    expect(screens).toContain("local mode");
    expect(screens.toLowerCase()).toContain("never asks for card details");
    // Public copy names no competitor.
    expect(screens.toLowerCase()).not.toContain("wordpress");
    expect(html.toLowerCase()).not.toContain("wordpress");
  });
});
