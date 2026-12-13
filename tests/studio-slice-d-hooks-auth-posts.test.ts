import { describe, expect, it } from "vitest";
import { HookRegistry, HOOK_POINTS } from "../src/studio/extension-hooks.js";
import {
  authenticateApplicationPassword,
  createApplicationPassword,
  grantableScopes,
  parseAppPasswordRecords,
  parseBasicAuth,
  publicAppPasswords,
  revokeApplicationPassword,
} from "../src/studio/application-passwords.js";
import type { UserAccount } from "../src/studio/users.js";
import {
  autosaveConflict,
  autosaveDue,
  createAutosave,
  latestAutosave,
  normalisePostFormat,
  parseAutosaves,
  postFormatProblems,
  pruneAutosaves,
  restoreAutosave,
  setPostFormat,
  setSticky,
  stickyFirstOrder,
  type PostWithExtras,
} from "../src/studio/post-autosave.js";

describe("extension hooks", () => {
  it("runs actions in priority order, isolates errors, counts firings", async () => {
    const hooks = new HookRegistry();
    const order: string[] = [];
    hooks.addAction("site.afterPublish", "ext-a", "second", () => { order.push("second"); }, { priority: 20 });
    hooks.addAction("site.afterPublish", "ext-a", "boom", () => { throw new Error("kaboom"); }, { priority: 5 });
    hooks.addAction("site.afterPublish", "ext-b", "first", () => { order.push("first"); }, { priority: 1 });
    const result = await hooks.doAction("site.afterPublish", { pageCount: 3 });
    expect(order).toEqual(["first", "second"]);
    expect(result.handlersRun).toBe(3);
    expect(result.errors).toEqual([
      { hook: "site.afterPublish", extensionId: "ext-a", handlerId: "boom", message: "kaboom" },
    ]);
    expect(hooks.didAction("site.afterPublish")).toBe(1);
    expect(hooks.currentHook()).toBeNull();
  });

  it("filters chain; throwing/undefined handlers keep the previous value", async () => {
    const hooks = new HookRegistry();
    hooks.addFilter<string>("media.altText", "ext-a", "trim", (v) => v.trim());
    hooks.addFilter<string>("media.altText", "ext-a", "boom", () => { throw new Error("no"); });
    hooks.addFilter<string>("media.altText", "ext-b", "noop", () => undefined);
    hooks.addFilter<string>("media.altText", "ext-b", "bang", (v) => `${v}!`);
    const result = await hooks.applyFilters("media.altText", "  Team photo  ", { path: "assets/team.jpg" });
    expect(result.value).toBe("Team photo!");
    expect(result.errors).toHaveLength(1);
  });

  it("refuses unknown hooks, wrong kind and duplicate handlers", () => {
    const hooks = new HookRegistry();
    expect(() => hooks.addAction("nope.nope", "e", "h", () => {})).toThrow(/not a Kelik hook/);
    expect(() => hooks.addAction("media.altText", "e", "h", () => {})).toThrow(/filter hook/);
    hooks.addAction("booking.created", "ext-a", "notify", () => {});
    expect(() => hooks.addAction("booking.created", "ext-a", "notify", () => {})).toThrow(/already has/);
    expect(HOOK_POINTS.length).toBeGreaterThanOrEqual(14);
  });

  it("once handlers fire once; extension removal drops only its handlers", async () => {
    const hooks = new HookRegistry();
    let count = 0;
    hooks.addAction("extension.activated", "ext-a", "once", () => { count += 1; }, { once: true });
    hooks.addAction("extension.activated", "ext-b", "stay", () => { count += 10; });
    await hooks.doAction("extension.activated");
    await hooks.doAction("extension.activated");
    expect(count).toBe(21);
    expect(hooks.removeExtensionHooks("ext-b")).toBe(1);
    expect(hooks.hasHandlers("extension.activated")).toBe(false);
    expect(hooks.listRegistrations()).toEqual([]);
  });
});

const account = (patch: Partial<UserAccount> = {}): UserAccount => ({
  username: "zain", role: "editor", status: "active",
  createdAt: "2026-01-01T00:00:00.000Z", passwordChangedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

describe("application passwords", () => {
  it("creates once-shown hashed password, authenticates, stamps last used", () => {
    const { password, record } = createApplicationPassword(account(), [], {
      name: "Phone app", scopes: ["read", "write"],
    }, new Date("2026-12-13T00:00:00Z"));
    expect(password).toMatch(/^kelik-app-[0-9a-f-]{27}$/);
    expect(record.hash).not.toContain(password);
    expect(publicAppPasswords([record])[0]).not.toHaveProperty("hash");
    const auth = authenticateApplicationPassword([record], account(), password, {
      requiredScope: "write", now: new Date("2026-12-13T01:00:00Z"),
    });
    expect(auth.ok).toBe(true);
    expect(auth.records[0]?.lastUsedAt).toBe("2026-12-13T01:00:00.000Z");
    expect(authenticateApplicationPassword([record], account(), "wrong").ok).toBe(false);
  });

  it("scopes are role-capped and shrink when the role is reduced", () => {
    expect(grantableScopes(account({ role: "subscriber" }))).toEqual(["read"]);
    expect(() => createApplicationPassword(account({ role: "author" }), [], {
      name: "Shop app", scopes: ["shop"],
    })).toThrow(/never do more than its owner/);
    const { password, record } = createApplicationPassword(account(), [], {
      name: "Editor app", scopes: ["publish"],
    });
    const demoted = authenticateApplicationPassword([record], account({ role: "contributor" }), password, {
      requiredScope: "publish",
    });
    expect(demoted.ok).toBe(false);
    expect(demoted.reason).toBe("scope-not-granted");
  });

  it("revoked, expired and disabled accounts cannot authenticate", () => {
    const { password, record } = createApplicationPassword(account(), [], {
      name: "Old app", scopes: ["read"], expiresAt: "2027-01-01T00:00:00.000Z",
    }, new Date("2026-12-13T00:00:00Z"));
    const revoked = revokeApplicationPassword([record], record.id, account());
    expect(authenticateApplicationPassword(revoked, account(), password).reason).toBe("revoked");
    expect(authenticateApplicationPassword([record], account(), password, {
      now: new Date("2027-02-01T00:00:00Z"),
    }).reason).toBe("expired");
    expect(authenticateApplicationPassword([record], account({ status: "disabled" }), password).reason)
      .toBe("account-not-active");
    expect(() => revokeApplicationPassword([record], record.id, account({ username: "other", role: "author" })))
      .toThrow(/only revoke your own/);
  });

  it("parses Basic auth and persisted records", () => {
    const header = `Basic ${Buffer.from("zain:kelik-app-abc").toString("base64")}`;
    expect(parseBasicAuth(header)).toEqual({ username: "zain", password: "kelik-app-abc" });
    expect(parseBasicAuth("Bearer x")).toBeNull();
    const { record } = createApplicationPassword(account(), [], { name: "App", scopes: ["read"] });
    expect(parseAppPasswordRecords([record, { id: "x" }])).toHaveLength(1);
  });
});

const post = (patch: Partial<PostWithExtras> = {}): PostWithExtras => ({
  slug: "hello", title: "Hello", body: "Body", excerpt: "", cover: "", coverAlt: "",
  categories: [], tags: [], author: "Zain", status: "draft", publishAt: null,
  seoTitle: "", seoDescription: "", updatedAt: "2026-12-13T00:00:00.000Z",
  ...patch,
});
const NOW = new Date("2026-12-13T12:00:00Z");

describe("autosave + formats + sticky", () => {
  it("autosave dedupes unchanged content and is due only when dirty+interval", () => {
    const first = createAutosave(post(), "zain", null, NOW)!;
    expect(createAutosave(post(), "zain", first, NOW)).toBeNull();
    expect(createAutosave(post({ body: "Changed" }), "zain", first, NOW)).not.toBeNull();
    expect(autosaveDue(null, true, NOW)).toBe(true);
    expect(autosaveDue(NOW.toISOString(), true, NOW)).toBe(false);
    expect(autosaveDue(null, false, NOW)).toBe(false);
  });

  it("restore applies writing only — never slug/status/schedule", () => {
    const saved = post({ status: "published", publishAt: "2026-12-20T00:00:00.000Z" });
    const autosave = createAutosave(
      post({ title: "New title", status: "draft", publishAt: null }), "zain", null, NOW,
    )!;
    const restored = restoreAutosave(saved, autosave, { now: NOW });
    expect(restored.title).toBe("New title");
    expect(restored.status).toBe("published");
    expect(restored.publishAt).toBe("2026-12-20T00:00:00.000Z");
    expect(restored.slug).toBe("hello");
  });

  it("conflict when the saved post moved on; force overrides", () => {
    const autosave = createAutosave(post({ body: "Mine" }), "zain", null, NOW)!;
    const movedOn = post({ body: "Theirs", updatedAt: "2026-12-13T13:00:00.000Z" });
    expect(autosaveConflict(movedOn, autosave).conflict).toBe(true);
    expect(() => restoreAutosave(movedOn, autosave)).toThrow(/undo that saved work/);
    expect(restoreAutosave(movedOn, autosave, { force: true }).body).toBe("Mine");
  });

  it("prune keeps newest per slug+author and drops stale; parse strips smuggled fields", () => {
    const a = createAutosave(post(), "zain", null, new Date("2026-12-13T10:00:00Z"))!;
    const b = createAutosave(post({ body: "Newer" }), "zain", null, NOW)!;
    const old = createAutosave(post(), "zain", null, new Date("2026-11-01T00:00:00Z"))!;
    expect(pruneAutosaves([a, b, old], NOW)).toEqual([b]);
    expect(latestAutosave([a, b], "hello", "zain")).toBe(b);
    const parsed = parseAutosaves([{ ...b, snapshot: { ...b.snapshot, status: "published", slug: "evil" } }]);
    expect(parsed[0]?.snapshot).not.toHaveProperty("status");
    expect(parsed[0]?.snapshot).not.toHaveProperty("slug");
  });

  it("formats validate their shape; unknown format falls back to standard", () => {
    expect(normalisePostFormat("gallery")).toBe("gallery");
    expect(normalisePostFormat("bogus")).toBe("standard");
    expect(postFormatProblems(post({ format: "link" })).join(" ")).toMatch(/needs a link/);
    expect(postFormatProblems(post({ format: "link", body: "[x](https://example.co.uk)" }))).toEqual([]);
    expect(postFormatProblems(post({ format: "gallery", body: "![a](a.jpg)" })).join(" ")).toMatch(/two images/);
    const formatted = setPostFormat([post()], "hello", "quote");
    expect(formatted[0]?.format).toBe("quote");
  });

  it("sticky pins live posts first and never leaks drafts", () => {
    const posts = [
      post({ slug: "new", status: "published", publishAt: "2026-12-12T00:00:00.000Z" }),
      post({ slug: "pinned", status: "published", publishAt: "2026-11-01T00:00:00.000Z", sticky: true }),
      post({ slug: "secret", status: "draft", sticky: true }),
    ];
    expect(stickyFirstOrder(posts, NOW).map((p) => p.slug)).toEqual(["pinned", "new"]);
    expect(setSticky(posts, "new", true)[0]?.sticky).toBe(true);
    expect(() => setSticky(posts, "missing", true)).toThrow(/not found/);
  });
});
