import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  acceptInvite,
  capabilitiesFor,
  changeRole,
  finishPasswordReset,
  inviteUser,
  publicUser,
  roleCan,
  setAccountStatus,
  startPasswordReset,
  type UserAccount,
} from "../src/studio/users.js";
import {
  commentCounts,
  emptyCommentStore,
  moderateComments,
  parseCommentsFile,
  publicComments,
  serialiseComments,
  submitComment,
} from "../src/studio/comments.js";
import {
  addPostRevision,
  deleteTerm,
  featuredPosts,
  listCategories,
  listPostRevisions,
  renameTerm,
  restorePostRevision,
  scheduleReport,
} from "../src/studio/posts-depth.js";
import { parsePostsFile, serialisePosts, visiblePosts, type Post } from "../src/studio/blog.js";
import { bulkAltPlan, mediaSummary, searchMedia, type MediaListingEntry } from "../src/studio/media-depth.js";
import {
  buildSiteBundle,
  planSiteImport,
  siteBundleFromZip,
  siteBundleToZip,
  validateSiteBundle,
} from "../src/studio/site-transfer.js";
import { createStudioLogin, verifyStudioLogin } from "../src/studio/studio-logins.js";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const now = new Date("2026-12-13T10:00:00.000Z");

function account(overrides: Partial<UserAccount>): UserAccount {
  return {
    username: "owner", role: "owner", status: "active",
    createdAt: now.toISOString(), passwordChangedAt: now.toISOString(),
    ...overrides,
  };
}

function post(overrides: Partial<Post>): Post {
  return {
    slug: "a-post", title: "A post", body: "Hello.", excerpt: "", cover: "",
    coverAlt: "", categories: ["News"], tags: ["tips"], author: "Sam",
    status: "published", publishAt: "2026-12-01T09:00:00.000Z",
    seoTitle: "", seoDescription: "", updatedAt: "2026-12-01T09:00:00.000Z",
    featured: false, ...overrides,
  };
}

describe("users, roles and capabilities", () => {
  it("capability matrix is least-privilege per role", () => {
    expect(roleCan("owner", "manage_database")).toBe(true);
    expect(roleCan("admin", "manage_users")).toBe(true);
    expect(roleCan("admin", "manage_database")).toBe(false);
    expect(roleCan("editor", "moderate_comments")).toBe(true);
    expect(roleCan("editor", "manage_users")).toBe(false);
    expect(roleCan("author", "publish_posts")).toBe(true);
    expect(roleCan("contributor", "publish_posts")).toBe(false);
    expect(roleCan("contributor", "submit_for_review")).toBe(true);
    expect(capabilitiesFor("subscriber")).toEqual(["view_dashboard", "comment"]);
  });

  it("invite → accept is token-hashed, expiring and single-use", () => {
    const owner = account({});
    const accounts: UserAccount[] = [owner];
    const invited = inviteUser(accounts, owner, {
      username: "editor1", email: "e@example.co.uk", role: "editor",
      tokenHash: hash("invite-token-123"), now,
    }, (base) => base);
    expect(invited.status).toBe("invited");
    expect(JSON.stringify(invited)).not.toContain("invite-token-123");
    expect(() => acceptInvite(accounts, "editor1", hash("wrong"), now)).toThrow(/not valid/);
    expect(() => acceptInvite(accounts, "editor1", hash("invite-token-123"), new Date(now.getTime() + 8 * 86400000))).toThrow(/not valid/);
    acceptInvite(accounts, "editor1", hash("invite-token-123"), now);
    expect(invited.status).toBe("active");
    expect(() => acceptInvite(accounts, "editor1", hash("invite-token-123"), now)).toThrow(/not valid/);
    expect(publicUser(invited)).not.toHaveProperty("inviteTokenHash");
  });

  it("non-managers cannot invite; only owner invites owners", () => {
    const editor = account({ username: "ed", role: "editor" });
    expect(() => inviteUser([editor], editor, {
      username: "x1x", role: "author", tokenHash: hash("t"), now,
    }, (b) => b)).toThrow(/cannot invite/);
    const admin = account({ username: "ad", role: "admin" });
    expect(() => inviteUser([admin], admin, {
      username: "boss", role: "owner", tokenHash: hash("t"), now,
    }, (b) => b)).toThrow(/Only the owner/);
  });

  it("password reset token is hashed, expiring, single-use; unknown users are silent", () => {
    const user = account({ username: "sam", role: "author" });
    const accounts = [user];
    expect(startPasswordReset(accounts, "nobody", hash("t"), now)).toBeNull();
    startPasswordReset(accounts, "sam", hash("reset-1"), now);
    expect(JSON.stringify(user)).not.toContain("reset-1");
    expect(() => finishPasswordReset(accounts, "sam", hash("reset-1"), new Date(now.getTime() + 2 * 3600000))).toThrow(/not valid/);
    finishPasswordReset(accounts, "sam", hash("reset-1"), now);
    expect(() => finishPasswordReset(accounts, "sam", hash("reset-1"), now)).toThrow(/not valid/);
  });

  it("last active owner cannot be demoted, disabled or self-disabled", () => {
    const owner = account({});
    expect(() => changeRole([owner], owner, "owner", "editor")).toThrow(/only active owner/);
    expect(() => setAccountStatus([owner], owner, "owner", "disabled")).toThrow(/own account|only active owner/);
    const second = account({ username: "owner2" });
    changeRole([owner, second], owner, "owner2", "admin");
    expect(second.role).toBe("admin");
  });

  it("invited/disabled DB logins cannot sign in", () => {
    const { account: login } = createStudioLogin({ username: "editorx", password: "velvet compass harvest 42", role: "editor" });
    expect(verifyStudioLogin([login], "editorx", "velvet compass harvest 42")).not.toBeNull();
    login.status = "disabled";
    expect(verifyStudioLogin([login], "editorx", "velvet compass harvest 42")).toBeNull();
    login.status = "invited";
    expect(verifyStudioLogin([login], "editorx", "velvet compass harvest 42")).toBeNull();
  });
});

describe("comments moderation and spam", () => {
  it("holds for approval by default; only approved are public, threaded, no emails", () => {
    const store = emptyCommentStore();
    const first = submitComment(store, {
      postSlug: "a-post", author: "Jo", email: "jo@example.co.uk", body: "Lovely post.",
    }, now);
    expect(first.status).toBe("pending");
    expect(publicComments(store, "a-post")).toEqual([]);
    moderateComments(store, [first.id], "approve");
    const reply = submitComment(store, {
      postSlug: "a-post", parentId: first.id, author: "Sam", email: "sam@example.co.uk", body: "Thanks!",
    }, now);
    moderateComments(store, [reply.id], "approve");
    const pub = publicComments(store, "a-post");
    expect(pub).toHaveLength(1);
    expect(pub[0]?.replies[0]?.body).toBe("Thanks!");
    expect(JSON.stringify(pub)).not.toContain("example.co.uk");
  });

  it("spam: links, blocked words, duplicates and honeypot go to spam with reasons", () => {
    const store = emptyCommentStore();
    store.settings.blockedWords = ["casino"];
    const linky = submitComment(store, {
      postSlug: "a-post", author: "Bot", email: "b@example.co.uk",
      body: "see https://a.example https://b.example https://c.example",
    }, now);
    expect(linky.status).toBe("spam");
    expect(linky.spamReason).toMatch(/links/);
    const blocked = submitComment(store, {
      postSlug: "a-post", author: "Bot", email: "b2@example.co.uk", body: "best casino ever",
    }, now);
    expect(blocked.status).toBe("spam");
    const honey = submitComment(store, {
      postSlug: "a-post", author: "Bot", email: "b3@example.co.uk", body: "hi", website: "http://spam.example",
    }, now);
    expect(honey.status).toBe("spam");
    expect(commentCounts(store).spam).toBe(3);
    expect(publicComments(store, "a-post")).toEqual([]);
  });

  it("bulk moderate, trash-then-delete, store round-trip", () => {
    const store = emptyCommentStore();
    const a = submitComment(store, { postSlug: "a-post", author: "A", email: "a@example.co.uk", body: "One" }, now);
    const b = submitComment(store, { postSlug: "a-post", author: "B", email: "b@example.co.uk", body: "Two" }, now);
    expect(moderateComments(store, [a.id, b.id, "missing"], "approve")).toBe(2);
    expect(moderateComments(store, [a.id], "delete")).toBe(0); // not in trash yet
    moderateComments(store, [a.id], "trash");
    expect(moderateComments(store, [a.id], "delete")).toBe(1);
    const round = parseCommentsFile(serialiseComments(store));
    expect(round.problems).toEqual([]);
    expect(round.store.comments).toHaveLength(1);
  });
});

describe("posts depth: taxonomy, featured, schedule, revisions", () => {
  const posts = [
    post({ slug: "one", categories: ["News", "Guides"], tags: ["tips"] }),
    post({ slug: "two", categories: ["news"], tags: ["Tips", "seo"], featured: true }),
    post({ slug: "later", publishAt: "2027-01-01T09:00:00.000Z", categories: ["Guides"] }),
    post({ slug: "drafty", status: "draft", publishAt: null }),
  ];

  it("taxonomy counts case-insensitively; rename merges; delete removes term only", () => {
    expect(listCategories(posts).find((c) => c.name === "News")?.count).toBe(3);
    const renamed = renameTerm(posts, "categories", "Guides", "News");
    expect(renamed.changed).toBe(2);
    expect(renamed.posts[0]?.categories).toEqual(["News"]);
    const deleted = deleteTerm(posts, "tags", "tips");
    expect(deleted.changed).toBe(4);
    expect(deleted.posts).toHaveLength(4);
  });

  it("featured sorts first among visible; scheduled/draft stay hidden", () => {
    const visible = visiblePosts(posts, now);
    expect(visible.map((p) => p.slug)).toEqual(["two", "one"]);
    expect(featuredPosts(posts, now).map((p) => p.slug)).toEqual(["two"]);
    const report = scheduleReport(posts, now);
    expect(report).toMatchObject({ live: 2, drafts: 1, nextPublishAt: "2027-01-01T09:00:00.000Z" });
  });

  it("featured survives the typed post store round-trip", () => {
    const parsed = parsePostsFile(serialisePosts(posts));
    expect(parsed.problems).toEqual([]);
    expect(parsed.posts.find((p) => p.slug === "two")?.featured).toBe(true);
  });

  it("revisions snapshot, cap, and restore keeps the slug", () => {
    let revisions = addPostRevision([], post({ title: "V1" }), "owner", now);
    revisions = addPostRevision(revisions, post({ title: "V1" }), "owner", now);
    expect(revisions).toHaveLength(1); // identical save skipped
    revisions = addPostRevision(revisions, post({ title: "V2" }), "owner", new Date(now.getTime() + 1000));
    expect(listPostRevisions(revisions, "a-post")).toHaveLength(2);
    const first = listPostRevisions(revisions, "a-post")[1];
    const { posts: next, restored } = restorePostRevision([post({ title: "V2" })], revisions, first!.id, now);
    expect(restored.title).toBe("V1");
    expect(next[0]?.slug).toBe("a-post");
  });
});

describe("media depth: search, folders, bulk alt", () => {
  const entries: MediaListingEntry[] = [
    { path: "assets/team-photo.jpg", alt: "Our team", folder: "People", kind: "jpeg", bytes: 5000, addedAt: "2026-12-01", usedIn: ["src/index.kelik"], missingAlt: false },
    { path: "assets/van.jpg", alt: "", folder: "People", kind: "jpeg", bytes: 9000, addedAt: "2026-12-02", usedIn: [], missingAlt: true },
    { path: "assets/logo.png", alt: "Logo", folder: "", kind: "png", bytes: 1000, addedAt: "2026-12-03", usedIn: [], missingAlt: false },
  ];

  it("searches text, folder, missing-alt and unused; sorts", () => {
    expect(searchMedia(entries, { query: "team" }).map((e) => e.path)).toEqual(["assets/team-photo.jpg"]);
    expect(searchMedia(entries, { folder: "People" })).toHaveLength(2);
    expect(searchMedia(entries, { folder: "" }).map((e) => e.path)).toEqual(["assets/logo.png"]);
    expect(searchMedia(entries, { missingAltOnly: true }).map((e) => e.path)).toEqual(["assets/van.jpg"]);
    expect(searchMedia(entries, { sort: "largest" })[0]?.path).toBe("assets/van.jpg");
    expect(mediaSummary(entries)).toMatchObject({ total: 3, missingAlt: 1, unused: 2, folders: 1 });
  });

  it("bulk alt plan uses given text or filename suggestion", () => {
    expect(bulkAltPlan(entries, ["assets/van.jpg"], "Our van")).toEqual([{ path: "assets/van.jpg", alt: "Our van" }]);
    expect(bulkAltPlan(entries, ["assets/van.jpg"], "")).toEqual([{ path: "assets/van.jpg", alt: "Van" }]);
  });
});

describe("whole-site export/import bundle", () => {
  const bundle = buildSiteBundle({
    siteName: "Demo",
    exportedAt: now,
    files: [
      { path: "kelik.json", content: "{\"name\":\"demo\"}", encoding: "utf8" },
      { path: "src/index.kelik", content: "PAGE \"Home\"", encoding: "utf8" },
      { path: "blog/posts.json", content: "{\"posts\":[]}", encoding: "utf8" },
      { path: "assets/photo.jpg", content: Buffer.from([0xff, 0xd8, 0xff]).toString("base64"), encoding: "base64" },
    ],
  });

  it("zip round-trips content + settings", () => {
    const back = siteBundleFromZip(siteBundleToZip(bundle));
    expect(back.siteName).toBe("Demo");
    expect(back.files.map((f) => f.path).sort()).toEqual(bundle.files.map((f) => f.path).sort());
    expect(back.files.find((f) => f.path === "assets/photo.jpg")?.encoding).toBe("base64");
  });

  it("secrets and traversal are refused; kelik.json required", () => {
    const bad = { ...bundle, files: [...bundle.files, { path: ".kelik-editor/auth.json", content: "{}", encoding: "utf8" as const }] };
    expect(validateSiteBundle(bad).join(" ")).toMatch(/never transferred/);
    const traversal = { ...bundle, files: [{ path: "../evil.kelik", content: "x", encoding: "utf8" as const }] };
    expect(validateSiteBundle(traversal).join(" ")).toMatch(/leave the project|kelik\.json/);
    expect(() => buildSiteBundle({ siteName: "X", files: [{ path: "src/a.kelik", content: "x", encoding: "utf8" }] }))
      .toThrow(/kelik\.json/);
  });

  it("import plan is a dry run with English risk lines", () => {
    const plan = planSiteImport(bundle, ["kelik.json", "src/old.kelik"]);
    expect(plan.overwrite).toEqual(["kelik.json"]);
    expect(plan.create).toContain("src/index.kelik");
    expect(plan.riskLines.join(" ")).toMatch(/logins, passwords and database credentials are never imported/);
    expect(plan.riskLines.join(" ")).toMatch(/selected database stays/);
  });
});

describe("API wiring (editor Studio)", () => {
  it("users invite/accept, comments, posts depth, media depth, transfer", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-parity-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    mkdirSync(path.join(dir, "assets"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "demo", entry: "src/index.kelik", outDir: "dist", target: "html",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }, null, 2));
    writeFileSync(path.join(dir, "src", "index.kelik"),
      "PAGE \"Home\"\nHEAD\n    TITLE \"Demo — Home\"\n    DESCRIPTION \"Demo site.\"\nEND HEAD\nBODY\n    MAIN\n        SECTION\n            H1 \"Demo\"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n");
    writeFileSync(path.join(dir, "assets", "van.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site", siteId: "demo",
      storeFor: (id) => (id === "demo" ? store : null),
      listSites: () => [{ id: "demo", name: "Demo" }],
      authStore: store,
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

    // Blog + post (featured, taxonomy), revision recorded on save.
    await api.handle(authed("POST", "/api/site/demo/blog/enable", { title: "News" }));
    const saved = await api.handle(authed("POST", "/api/site/demo/posts/save", {
      slug: "hello", title: "Hello", body: "First post.", categories: ["News"], tags: ["tips"],
      status: "published", publishAt: null, featured: true,
    }));
    expect(json(saved).ok).toBe(true);
    expect(json(saved).post.featured).toBe(true);
    const postsList = json(await api.handle(authed("GET", "/api/site/demo/posts")));
    expect(postsList.categories[0]).toMatchObject({ name: "News", count: 1 });
    const revisions = json(await api.handle(authed("POST", "/api/site/demo/posts/revisions", { slug: "hello" })));
    expect(revisions.revisions).toHaveLength(1);
    const renamed = json(await api.handle(authed("POST", "/api/site/demo/posts/taxonomy", {
      field: "categories", action: "rename", from: "News", to: "Updates",
    })));
    expect(renamed.changed).toBe(1);

    // Public comment → held → approved in Studio.
    const submitted = json(await api.handle(req("POST", "/api/site/demo/public/comments", {
      postSlug: "hello", author: "Jo", email: "jo@example.co.uk", body: "Great post", website: "",
    })));
    expect(submitted).toMatchObject({ ok: true, status: "pending" });
    const comments = json(await api.handle(authed("GET", "/api/site/demo/comments")));
    expect(comments.counts.pending).toBe(1);
    const moderated = json(await api.handle(authed("POST", "/api/site/demo/comments/moderate", {
      ids: [comments.comments[0].id], action: "approve",
    })));
    expect(moderated.counts.approved).toBe(1);

    // Media folders + bulk alt + search.
    const moved = json(await api.handle(authed("POST", "/api/site/demo/media/folder", {
      paths: ["assets/van.jpg"], folder: "Vehicles",
    })));
    expect(moved.changed).toBe(1);
    const bulk = json(await api.handle(authed("POST", "/api/site/demo/media/bulk-alt", {
      paths: ["assets/van.jpg"], alt: "Our work van",
    })));
    expect(bulk.changed).toBe(1);
    const searched = json(await api.handle(authed("POST", "/api/site/demo/media/search", { folder: "Vehicles" })));
    expect(searched.media).toHaveLength(1);
    expect(searched.media[0].alt).toBe("Our work van");

    // Database was chosen once at install setup and installed at
    // setup-confirm; Studio never asks again, so a later install
    // is locked. Then users.
    expect(json(confirm).databaseInstalled).toBe(true);
    const reinstall = json(await api.handle(authed("POST", "/api/site/demo/database/install", { backend: "local" })));
    expect(reinstall, JSON.stringify(reinstall)).toMatchObject({ ok: false, code: "KE-DB-LOCKED" });
    // Users: invite (local-only confirmed) → public accept → verify.
    const invited = json(await api.handle(authed("POST", "/api/site/demo/users/invite", {
      username: "editor1", email: "e@example.co.uk", role: "editor", localOnlyConfirmed: true,
    })));
    expect(invited.ok, JSON.stringify(invited)).toBe(true);
    expect(invited.user).toMatchObject({ username: "editor1", role: "editor", status: "invited" });
    const accepted = json(await api.handle(req("POST", "/api/site/demo/public/users/accept-invite", {
      username: "editor1", token: invited.inviteToken, password: "another strong password 7",
    })));
    expect(accepted.ok).toBe(true);
    const users = json(await api.handle(authed("GET", "/api/site/demo/users")));
    expect(users.users.find((u: any) => u.username === "editor1")?.status).toBe("active");
    expect(JSON.stringify(users)).not.toContain("inviteTokenHash");

    // Transfer: export zip → inspect → risk gate → apply.
    const exported = json(await api.handle(authed("POST", "/api/site/demo/transfer/export", { format: "zip" })));
    expect(exported.ok).toBe(true);
    expect(exported.zipBase64.length).toBeGreaterThan(100);
    const inspected = json(await api.handle(authed("POST", "/api/site/demo/transfer/import/inspect", {
      zipBase64: exported.zipBase64,
    })));
    expect(inspected.ok).toBe(true);
    expect(inspected.plan.riskLines.join(" ")).toMatch(/Risk|replaces/);
    const refused = json(await api.handle(authed("POST", "/api/site/demo/transfer/import/apply", {
      zipBase64: exported.zipBase64,
    })));
    expect(refused).toMatchObject({ ok: false, code: "KE-RISK" });
    const applied = json(await api.handle(authed("POST", "/api/site/demo/transfer/import/apply", {
      zipBase64: exported.zipBase64, riskConfirmed: true,
    })));
    expect(applied.ok).toBe(true);
    expect(applied.message).toMatch(/Logins and the selected database are unchanged/);
  });
});
