import { describe, expect, it } from "vitest";
import {
  certificateCoversHost,
  isPrivateHost,
  probeTls,
  tlsProbeToHealthFacts,
  type ProbeSocket,
} from "../src/studio/host-probe.js";
import {
  htmlToBody,
  migrationPlanSummary,
  parseHtmlPages,
  parseWxr,
} from "../src/studio/migration-import.js";
import { createHostedContentApiHandler } from "../src/studio/hosted-content-api.js";
import { createApiKey, type ContentStore } from "../src/studio/content-api.js";
import {
  applyPaymentWebhook,
  bookingPaymentPlan,
  buildPaymentRedirect,
  formPaymentPlan,
  markPaidManually,
  markSentToProvider,
  noteReturnFromProvider,
  validatePaymentLink,
  type PaymentLinkConfig,
} from "../src/studio/payments.js";
import type { Booking, BookingService } from "../src/studio/booking.js";

const NOW = new Date("2026-12-13T00:00:00Z");

function fakeSocket(cert: Record<string, unknown>, authorized = true): ProbeSocket {
  const listeners: Record<string, ((err?: Error) => void)[]> = {};
  const socket: ProbeSocket = {
    on(event, listener) {
      (listeners[event] ??= []).push(listener);
      if (event === "secureConnect") queueMicrotask(() => listener());
      return socket;
    },
    getPeerCertificate: () => cert as never,
    authorized,
    authorizationError: authorized ? null : new Error("self signed certificate"),
    getProtocol: () => "TLSv1.3",
    destroy: () => {},
  };
  return socket;
}

const goodCert = {
  subject: { CN: "example.co.uk" },
  issuer: { O: "Let's Encrypt" },
  valid_from: "Nov 1 00:00:00 2026 GMT",
  valid_to: "Mar 1 00:00:00 2027 GMT",
  subjectaltname: "DNS:example.co.uk, DNS:www.example.co.uk",
  fingerprint256: "AA:BB",
};

describe("live TLS probing", () => {
  it("passes a valid cert and maps to health facts", async () => {
    const result = await probeTls("example.co.uk", { now: NOW, connectImpl: () => fakeSocket(goodCert) });
    expect(result.status).toBe("pass");
    expect(result.certificate?.issuer).toBe("Let's Encrypt");
    expect(result.protocol).toBe("TLSv1.3");
    expect(tlsProbeToHealthFacts(result).httpsOk).toBe(true);
    expect(tlsProbeToHealthFacts(result).sslExpiresAt).toContain("2027-03-01");
  });

  it("fails expired / wrong-host / untrusted certs as measured facts", async () => {
    const expired = await probeTls("example.co.uk", {
      now: NOW, connectImpl: () => fakeSocket({ ...goodCert, valid_to: "Nov 1 00:00:00 2026 GMT" }),
    });
    expect(expired.status).toBe("fail");
    expect(expired.detail).toMatch(/expired/);
    const wrongHost = await probeTls("example.co.uk", {
      now: NOW, connectImpl: () => fakeSocket({ ...goodCert, subjectaltname: "DNS:other.co.uk" }),
    });
    expect(wrongHost.status).toBe("fail");
    expect(wrongHost.detail).toMatch(/not for example\.co\.uk/);
    const untrusted = await probeTls("example.co.uk", {
      now: NOW, connectImpl: () => fakeSocket(goodCert, false),
    });
    expect(untrusted.status).toBe("fail");
    expect(untrusted.detail).toMatch(/did not validate/);
  });

  it("warns when expiring within 21 days", async () => {
    const result = await probeTls("example.co.uk", {
      now: NOW, connectImpl: () => fakeSocket({ ...goodCert, valid_to: "Dec 25 00:00:00 2026 GMT" }),
    });
    expect(result.status).toBe("warn");
    expect(result.certificate?.daysToExpiry).toBe(12);
  });

  it("connection failure is honest unknown, never fail", async () => {
    const failing = (): ProbeSocket => {
      const listeners: Record<string, ((err?: Error) => void)[]> = {};
      const socket: ProbeSocket = {
        on(event, listener) {
          (listeners[event] ??= []).push(listener);
          if (event === "error") queueMicrotask(() => listener(new Error("getaddrinfo ENOTFOUND")));
          return socket;
        },
        getPeerCertificate: () => ({}),
        authorized: false, authorizationError: null, getProtocol: () => null, destroy: () => {},
      };
      return socket;
    };
    const result = await probeTls("nope.example.co.uk", { now: NOW, connectImpl: failing });
    expect(result.status).toBe("unknown");
    expect(result.detail).toMatch(/does not prove the site is down/);
    expect(tlsProbeToHealthFacts(result)).toEqual({ httpsOk: null, sslExpiresAt: null });
  });

  it("real handshake to a closed local port reports unknown (allowPrivate)", async () => {
    const result = await probeTls("127.0.0.1", { port: 9, timeoutMs: 3000, allowPrivate: true, now: NOW });
    expect(result.status).toBe("unknown");
  });

  it("refuses private targets by default; wildcard SAN matching", async () => {
    expect(isPrivateHost("192.168.1.1")).toBe(true);
    expect(isPrivateHost("example.co.uk")).toBe(false);
    const refused = await probeTls("192.168.1.1", { now: NOW });
    expect(refused.status).toBe("unknown");
    expect(refused.detail).toMatch(/private/);
    expect(certificateCoversHost(["DNS:*.example.co.uk"], "www.example.co.uk")).toBe(true);
    expect(certificateCoversHost(["DNS:*.example.co.uk"], "a.b.example.co.uk")).toBe(false);
  });
});

const WXR = `<?xml version="1.0"?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/">
<channel><title>Old Site</title>
<item><title>Hello World</title><link>https://old.example.co.uk/2026/hello-world/</link>
<dc:creator>zain</dc:creator>
<content:encoded><![CDATA[<p>Welcome <strong>home</strong>.</p><script>alert(1)</script><p><a href="javascript:alert(1)">bad</a> <a href="https://example.co.uk">good</a></p><img src="https://old.example.co.uk/team.jpg" alt="Team">]]></content:encoded>
<excerpt:encoded><![CDATA[Welcome]]></excerpt:encoded>
<wp:post_name>hello-world</wp:post_name><wp:post_type>post</wp:post_type><wp:status>publish</wp:status>
<wp:post_date_gmt>2026-12-01 10:00:00</wp:post_date_gmt>
<category domain="category" nicename="news">News</category>
<category domain="post_tag" nicename="launch">Launch</category></item>
<item><title>About</title><link>https://old.example.co.uk/about/</link>
<content:encoded><![CDATA[<h2>Us</h2><p>About text.</p>]]></content:encoded>
<wp:post_name>about</wp:post_name><wp:post_type>page</wp:post_type><wp:status>publish</wp:status></item>
<item><title>Secret</title><content:encoded><![CDATA[<p>Hidden</p>]]></content:encoded>
<wp:post_name>secret</wp:post_name><wp:post_type>post</wp:post_type><wp:status>private</wp:status></item>
<item><title>team.jpg</title><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status>
<wp:attachment_url>https://old.example.co.uk/team.jpg</wp:attachment_url></item>
<item><title>Menu</title><wp:post_type>nav_menu_item</wp:post_type><wp:status>publish</wp:status></item>
</channel></rss>`;

describe("migration importer", () => {
  it("parses WXR posts/pages, sanitises HTML, lists media + redirects", () => {
    const imported = parseWxr(WXR, { now: NOW });
    expect(imported.posts.map((p) => p.slug)).toEqual(["hello-world", "secret"]);
    const hello = imported.posts[0]!;
    expect(hello.status).toBe("published");
    expect(hello.categories).toEqual(["News"]);
    expect(hello.tags).toEqual(["Launch"]);
    expect(hello.body).toContain("Welcome home.");
    expect(hello.body).not.toContain("script");
    expect(hello.body).not.toContain("javascript:");
    expect(hello.body).toContain("[good](https://example.co.uk)");
    expect(hello.body).toContain("![Team](https://old.example.co.uk/team.jpg)");
    expect(imported.posts[1]?.status).toBe("draft");
    expect(imported.pages.map((p) => p.slug)).toEqual(["about"]);
    expect(imported.mediaRefs.length).toBeGreaterThanOrEqual(2);
    expect(imported.redirects).toContainEqual({ from: "/2026/hello-world/", to: "/blog/hello-world.html" });
    expect(imported.skipped.map((s) => s.title)).toEqual(["Menu"]);
    const summary = migrationPlanSummary(imported);
    expect(summary.counts.posts).toBe(2);
    expect(summary.riskLines.join(" ")).toMatch(/still point at the old site/);
  });

  it("renames slug collisions against existing content", () => {
    const imported = parseWxr(WXR, { now: NOW, existingSlugs: ["hello-world"] });
    expect(imported.posts[0]?.slug).toBe("hello-world-2");
  });

  it("imports generic HTML as drafts, skips the old home page", () => {
    const imported = parseHtmlPages([
      { filename: "services.html", html: "<html><head><title>Services</title></head><body><main><h1>Our Services</h1><p>We fix things.</p><ul><li>One</li><li>Two</li></ul></main></body></html>" },
      { filename: "index.html", html: "<body><h1>Home</h1><p>Hi</p></body>" },
    ], { now: NOW });
    expect(imported.pages).toHaveLength(1);
    expect(imported.pages[0]).toMatchObject({ slug: "services", title: "Our Services", status: "draft" });
    expect(imported.pages[0]?.body).toContain("- One");
    expect(imported.pages[0]?.body).not.toContain("## Our Services");
    expect(imported.skipped[0]?.reason).toMatch(/home page/);
  });

  it("htmlToBody strips handlers/iframes and keeps safe structure", () => {
    const body = htmlToBody(
      '<p onclick="evil()">Text</p><iframe src="https://evil.example"></iframe><h2>Head</h2><blockquote>Quote</blockquote>',
    );
    expect(body).toBe("Text\n\n## Head\n\n> Quote");
  });
});

describe("hosted content API serving", () => {
  const store = (): ContentStore => ({
    posts: [
      { id: "1", slug: "live", title: "Live", status: "published", fields: {}, createdAt: "2026-01-01", updatedAt: "2026-01-02" },
      { id: "2", slug: "draft", title: "Draft", status: "draft", fields: {}, createdAt: "2026-01-01", updatedAt: "2026-01-02" },
    ],
  });

  it("public read serves published only, with ETag 304 and cache headers", async () => {
    const handler = createHostedContentApiHandler({
      getStore: store, getKeys: () => [], publicRead: true,
    });
    const res = await handler({ method: "GET", url: "https://example.co.uk/api/content/posts" });
    expect(res.status).toBe(200);
    expect(res.bodyText).toContain("Live");
    expect(res.bodyText).not.toContain("Draft");
    expect(res.headers["Cache-Control"]).toMatch(/public/);
    const again = await handler({
      method: "GET", url: "/api/content/posts",
      headers: { "if-none-match": res.headers.ETag as string },
    });
    expect(again.status).toBe(304);
    const draft = await handler({ method: "GET", url: "/api/content/posts/draft" });
    expect(draft.status).toBe(404);
    const write = await handler({ method: "POST", url: "/api/content/posts", bodyText: '{"title":"X"}' });
    expect(write.status).toBe(401);
  });

  it("API-key write persists via callbacks; bad JSON and CORS handled", async () => {
    const { key, record } = createApiKey("App", ["content:write"]);
    let saved: ContentStore | null = null;
    const handler = createHostedContentApiHandler({
      getStore: store, getKeys: () => [record],
      saveStore: (s) => { saved = s; },
      corsOrigins: ["https://example.co.uk"],
    });
    const created = await handler({
      method: "POST", url: "/api/content/posts",
      headers: { authorization: `Bearer ${key}`, origin: "https://example.co.uk" },
      bodyText: '{"title":"New post","status":"published"}',
    });
    expect(created.status).toBe(201);
    expect(created.headers["Access-Control-Allow-Origin"]).toBe("https://example.co.uk");
    expect(saved?.posts.some((p) => p.slug === "new-post")).toBe(true);

    const badJson = await handler({
      method: "POST", url: "/api/content/posts",
      headers: { authorization: `Bearer ${key}` }, bodyText: "{nope",
    });
    expect(badJson.status).toBe(400);
    const preflight = await handler({
      method: "OPTIONS", url: "/api/content/posts",
      headers: { origin: "https://evil.example" },
    });
    expect(preflight.status).toBe(403);
    expect(preflight.headers["Access-Control-Allow-Origin"]).toBeUndefined();
    const outside = await handler({ method: "GET", url: "/api/other/posts" });
    expect(outside.status).toBe(404);
  });

  it("application-password Basic auth maps scopes; read app cannot write", async () => {
    const handler = createHostedContentApiHandler({
      getStore: store, getKeys: () => [],
      verifyAppPassword: (username, password) =>
        username === "zain" && password === "kelik-app-test" ? ["read"] : null,
    });
    const basic = `Basic ${Buffer.from("zain:kelik-app-test").toString("base64")}`;
    const read = await handler({ method: "GET", url: "/api/content/posts", headers: { authorization: basic } });
    expect(read.status).toBe(200);
    expect(read.bodyText).not.toContain("Draft");
    const write = await handler({
      method: "POST", url: "/api/content/posts",
      headers: { authorization: basic }, bodyText: '{"title":"X"}',
    });
    expect(write.status).toBe(403);
    const wrong = await handler({
      method: "GET", url: "/api/content/posts",
      headers: { authorization: `Basic ${Buffer.from("zain:wrong").toString("base64")}` },
    });
    expect(wrong.status).toBe(401);
  });
});

const stripe: PaymentLinkConfig = {
  provider: "stripe", url: "https://buy.stripe.com/test123",
  label: "Pay deposit", amountLabel: "£45",
};
const booking: Booking = {
  id: "bk-1", serviceId: "cut", serviceName: "Haircut", date: "2026-12-20",
  start: "10:00", end: "11:00", customerName: "Sam", email: "sam@example.co.uk",
  phone: "", notes: "", status: "pending", createdAt: "2026-12-13T00:00:00.000Z",
  reference: "BK-ABC12",
};
const service: BookingService = {
  id: "cut", name: "Haircut", durationMinutes: 60, bufferMinutes: 0,
  priceLabel: "£45", capacity: 1, description: "", active: true,
};

describe("provider-hosted payments", () => {
  it("validates provider hosts and https; builds reference redirect", () => {
    expect(validatePaymentLink(stripe)).toEqual([]);
    expect(validatePaymentLink({ ...stripe, url: "https://evil.example/pay" }).join(" "))
      .toMatch(/not Stripe/);
    expect(validatePaymentLink({ ...stripe, url: "http://buy.stripe.com/x" }).join(" "))
      .toMatch(/https/);
    const url = buildPaymentRedirect(stripe, { reference: "BK-ABC12" });
    expect(url).toContain("client_reference_id=BK-ABC12");
    expect(url).not.toContain("sam%40");
  });

  it("booking deposit plan splits amount and balance", () => {
    const plan = bookingPaymentPlan(booking, service, stripe, { depositPercent: 50, now: NOW });
    expect(plan.amountLabel).toBe("£22.50");
    expect(plan.balanceLabel).toBe("£22.50");
    expect(plan.record).toMatchObject({ reference: "BK-ABC12", kind: "booking", status: "pending" });
    expect(plan.instructions.join(" ")).toMatch(/never here/);
  });

  it("return URL never marks paid; webhook does, idempotently", () => {
    const plan = bookingPaymentPlan(booking, service, stripe, { now: NOW });
    const sent = markSentToProvider(plan.record, NOW);
    const returned = noteReturnFromProvider(sent, NOW);
    expect(returned.record.status).toBe("awaiting_payment");
    expect(returned.message).toMatch(/being confirmed/);
    const event = { id: "evt_1", reference: "BK-ABC12", outcome: "paid" as const, providerRef: "pi_123" };
    const applied = applyPaymentWebhook([returned.record], event, NOW);
    expect(applied.applied).toBe(true);
    expect(applied.records[0]).toMatchObject({ status: "paid", confirmedBy: "provider-webhook" });
    const replay = applyPaymentWebhook(applied.records, event, NOW);
    expect(replay.applied).toBe(false);
    expect(replay.message).toMatch(/already applied/);
    const unknown = applyPaymentWebhook(applied.records, { ...event, id: "evt_2", reference: "BK-NOPE" }, NOW);
    expect(unknown.applied).toBe(false);
  });

  it("manual confirmation works; illegal transitions refused", () => {
    const plan = bookingPaymentPlan(booking, service, stripe, { now: NOW });
    const paid = markPaidManually([plan.record], "BK-ABC12", NOW);
    expect(paid[0]).toMatchObject({ status: "paid", confirmedBy: "owner-manual" });
    expect(() => markPaidManually(paid, "BK-ABC12", NOW)).not.toThrow();
    const refunded = applyPaymentWebhook(paid, {
      id: "evt_r", reference: "BK-ABC12", outcome: "refunded", providerRef: "re_1",
    }, NOW);
    expect(refunded.records[0]?.status).toBe("refunded");
    const backToPaid = applyPaymentWebhook(refunded.records, {
      id: "evt_r2", reference: "BK-ABC12", outcome: "paid", providerRef: "pi_2",
    }, NOW);
    expect(backToPaid.applied).toBe(false);
  });

  it("form payments refuse card fields anywhere", () => {
    const form = {
      title: "Order", action: "https://example.co.uk/hook",
      fields: [{ name: "Name", type: "text" as const, required: true }],
    };
    const plan = formPaymentPlan(form, stripe, { reference: "FM-1", now: NOW });
    expect(plan.redirectUrl).toContain("client_reference_id=FM-1");
    expect(() => formPaymentPlan(
      { ...form, fields: [{ name: "card_number", type: "text" as const, required: true }] },
      stripe, { reference: "FM-2" },
    )).toThrow(/never collect card/);
    expect(() => formPaymentPlan(form, stripe, {
      reference: "FM-3", submission: { note: "4242 4242 4242 4242" },
    })).toThrow(/card number/);
  });
});
