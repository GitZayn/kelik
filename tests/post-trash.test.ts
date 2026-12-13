import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  deleteTrashedPost,
  displayStatus,
  emptyPostTrash,
  isVisiblePost,
  movePostToTrash,
  parsePostsFile,
  postDisplayCounts,
  restoreTrashedPost,
  serialisePosts,
  validatePostForSave,
  visiblePosts,
  type Post,
} from "../src/studio/blog.js";
import {
  addPostRevision,
  listCategories,
  restorePostRevision,
  schedulePost,
  scheduleReport,
} from "../src/studio/posts-depth.js";
import { bulkPostAction, postDisplayStatus } from "../src/studio/posts-admin.js";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

const NOW = new Date("2026-12-13T10:00:00.000Z");

function post(overrides: Partial<Post> = {}): Post {
  return {
    slug: "hello",
    title: "Hello",
    body: "First post.",
    excerpt: "",
    cover: "",
    coverAlt: "",
    categories: ["News"],
    tags: ["tips"],
    author: "Sam",
    status: "published",
    publishAt: "2026-12-01T09:00:00.000Z",
    seoTitle: "",
    seoDescription: "",
    updatedAt: "2026-12-01T09:00:00.000Z",
    featured: false,
    ...overrides,
  };
}

describe("post trash (server model)", () => {
  it("loads older stores without trash unchanged (backward compat)", () => {
    const legacy = JSON.stringify({
      posts: [
        { slug: "old-live", title: "Old live", body: "x", status: "published", publishAt: null, updatedAt: "2026-01-01T00:00:00.000Z" },
        { slug: "old-draft", title: "Old draft", body: "x", status: "draft", publishAt: null, updatedAt: "2026-01-01T00:00:00.000Z" },
      ],
    });
    const { posts, problems } = parsePostsFile(legacy);
    expect(problems).toEqual([]);
    expect(posts.map((p) => p.status)).toEqual(["published", "draft"]);
    expect(posts.every((p) => p.trashedAt === undefined)).toBe(true);
    // Round-trip does not invent a trashedAt field on live/draft posts.
    expect(serialisePosts(posts)).not.toContain("trashedAt");
    expect(parsePostsFile(serialisePosts(posts)).posts).toEqual(
      [...posts].sort((a, b) => a.slug.localeCompare(b.slug)),
    );
  });

  it("parses and round-trips a trashed post with its trash date", () => {
    const trashed = post({ status: "trash", trashedAt: "2026-12-12T09:00:00.000Z" });
    const { posts, problems } = parsePostsFile(serialisePosts([trashed]));
    expect(problems).toEqual([]);
    expect(posts[0]).toMatchObject({ status: "trash", trashedAt: "2026-12-12T09:00:00.000Z" });
    expect(displayStatus(posts[0] as Post, NOW)).toBe("trash");
    expect(postDisplayStatus(posts[0] as Post, NOW)).toBe("trash");
  });

  it("trashed posts are never visible, scheduled or counted as drafts", () => {
    const posts = [
      post({ slug: "live" }),
      post({ slug: "draft-one", status: "draft", publishAt: null }),
      post({ slug: "soon", publishAt: "2026-12-20T09:00:00.000Z" }),
      // Was live, and one whose schedule date has passed: both stay hidden in Trash.
      post({ slug: "gone", status: "trash", trashedAt: NOW.toISOString() }),
      post({ slug: "gone-soon", status: "trash", publishAt: "2026-12-20T09:00:00.000Z", trashedAt: NOW.toISOString() }),
    ];
    expect(visiblePosts(posts, NOW).map((p) => p.slug)).toEqual(["live"]);
    expect(posts.filter((p) => isVisiblePost(p, NOW)).map((p) => p.slug)).toEqual(["live"]);
    expect(postDisplayCounts(posts, NOW)).toEqual({ all: 3, live: 1, scheduled: 1, draft: 1, trash: 2 });
    const report = scheduleReport(posts, NOW);
    expect(report).toMatchObject({ live: 1, drafts: 1, trashed: 2, nextPublishAt: "2026-12-20T09:00:00.000Z" });
    expect(report.scheduled.map((s) => s.slug)).toEqual(["soon"]);
    // Taxonomy counts exclude trash.
    expect(listCategories(posts)).toEqual([
      { name: "News", slug: "news", count: 3, posts: ["live", "draft-one", "soon"] },
    ]);
  });

  it("trash → restore (to drafts, never straight live) → trash → delete for good", () => {
    let posts = [post(), post({ slug: "other", title: "Other" })];
    posts = movePostToTrash(posts, "hello", NOW);
    expect(posts[0]).toMatchObject({ status: "trash", trashedAt: NOW.toISOString() });
    expect(visiblePosts(posts, NOW).map((p) => p.slug)).toEqual(["other"]);
    // Idempotent: trashing again keeps the original trash date.
    const later = new Date("2026-12-14T10:00:00.000Z");
    expect(movePostToTrash(posts, "hello", later)[0]?.trashedAt).toBe(NOW.toISOString());

    posts = restoreTrashedPost(posts, "hello", later);
    expect(posts[0]?.status).toBe("draft");
    expect(posts[0]?.trashedAt).toBeUndefined();
    expect(posts[0]?.publishAt).toBe("2026-12-01T09:00:00.000Z"); // schedule kept
    expect(isVisiblePost(posts[0] as Post, later)).toBe(false);
    expect(() => restoreTrashedPost(posts, "hello", later)).toThrow(/not in Trash/);

    // Two-step delete: a draft/live post cannot be deleted for good.
    expect(() => deleteTrashedPost(posts, "hello")).toThrow(/Move "Hello" to Trash first/);
    posts = movePostToTrash(posts, "hello", later);
    posts = deleteTrashedPost(posts, "hello");
    expect(posts.map((p) => p.slug)).toEqual(["other"]);
    expect(() => deleteTrashedPost(posts, "hello")).toThrow(/not found/);
    expect(() => movePostToTrash(posts, "hello", NOW)).toThrow(/not found/);
  });

  it("empty trash removes only trashed posts and counts them", () => {
    const posts = [
      post({ slug: "a" }),
      post({ slug: "b", status: "trash", trashedAt: NOW.toISOString() }),
      post({ slug: "c", status: "draft", publishAt: null }),
      post({ slug: "d", status: "trash", trashedAt: NOW.toISOString() }),
    ];
    const { posts: next, removed } = emptyPostTrash(posts);
    expect(removed).toBe(2);
    expect(next.map((p) => p.slug)).toEqual(["a", "c"]);
  });

  it("saving with status trash stamps trashedAt; saving out of trash clears it", () => {
    const saved = validatePostForSave(
      { slug: "hello", title: "Hello", body: "x", status: "trash" }, [], NOW,
    );
    expect(saved).toMatchObject({ status: "trash", trashedAt: NOW.toISOString() });
    const restored = validatePostForSave(
      { originalSlug: "hello", slug: "hello", title: "Hello", body: "x", status: "draft", trashedAt: NOW.toISOString() },
      [saved], NOW,
    );
    expect(restored.status).toBe("draft");
    expect(restored.trashedAt).toBeUndefined();
  });

  it("unknown stored status warns and is treated as a private draft", () => {
    const { posts, problems } = parsePostsFile(JSON.stringify({
      posts: [{ slug: "x", title: "X", body: "x", status: "archived", publishAt: null, updatedAt: NOW.toISOString() }],
    }));
    expect(posts[0]?.status).toBe("draft");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ severity: "warning" });
    expect(problems[0]?.plain).toMatch(/unknown status "archived"/);
  });

  it("scheduling a trashed post is refused; revision restore keeps trash state", () => {
    const trashed = post({ status: "trash", trashedAt: NOW.toISOString() });
    expect(() => schedulePost([trashed], "hello", "2026-12-20T09:00:00.000Z")).toThrow(/in Trash/);

    const revisions = addPostRevision([], post(), "sam", NOW); // published snapshot
    const { restored } = restorePostRevision([trashed], revisions, revisions[0]?.id as string, NOW);
    expect(restored.status).toBe("trash");
    expect(restored.trashedAt).toBe(NOW.toISOString());

    const trashRevisions = addPostRevision([], trashed, "sam", NOW);
    const back = restorePostRevision([post()], trashRevisions, trashRevisions[0]?.id as string, NOW);
    expect(back.restored.status).toBe("published");
    expect(back.restored.trashedAt).toBeUndefined();
  });

  it("bulk admin actions carry trashedAt in and out of trash", () => {
    const trashed = bulkPostAction([post()], ["hello"], "trash", NOW);
    expect(trashed.posts[0]).toMatchObject({ status: "trash", trashedAt: NOW.toISOString() });
    const restored = bulkPostAction(trashed.posts, ["hello"], "restore", NOW);
    expect(restored.posts[0]?.status).toBe("draft");
    expect(restored.posts[0]?.trashedAt).toBeUndefined();
  });
});

describe("post trash (editor API)", () => {
  it("trash, restore, two-step delete and empty-trash end to end", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-trash-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "demo", entry: "src/index.kelik", outDir: "dist", target: "html",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }, null, 2));
    writeFileSync(path.join(dir, "src", "index.kelik"),
      "PAGE \"Home\"\nHEAD\n    TITLE \"Demo — Home\"\n    DESCRIPTION \"Demo site.\"\nEND HEAD\nBODY\n    MAIN\n        SECTION\n            H1 \"Demo\"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n");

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

    await api.handle(authed("POST", "/api/site/demo/blog/enable", { title: "News" }));
    for (const slug of ["hello", "second"]) {
      const saved = json(await api.handle(authed("POST", "/api/site/demo/posts/save", {
        slug, title: slug, body: "Body.", status: "published", publishAt: null,
      })));
      expect(saved.ok, JSON.stringify(saved)).toBe(true);
    }

    // Permanent delete of a live post is refused (two-step).
    const refused = json(await api.handle(authed("POST", "/api/site/demo/posts/delete", { slug: "hello" })));
    expect(refused.ok).toBe(false);
    expect(refused.error).toMatch(/to Trash first/);

    const trashed = json(await api.handle(authed("POST", "/api/site/demo/posts/trash", { slug: "hello" })));
    expect(trashed.ok, JSON.stringify(trashed)).toBe(true);
    expect(trashed.post).toMatchObject({ slug: "hello", status: "trash", displayStatus: "trash" });
    expect(trashed.post.trashedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(trashed.counts).toMatchObject({ all: 1, live: 1, trash: 1 });

    const list = json(await api.handle(authed("GET", "/api/site/demo/posts")));
    expect(list.counts).toMatchObject({ all: 1, live: 1, draft: 0, trash: 1 });
    expect(list.schedule).toMatchObject({ live: 1, drafts: 0, trashed: 1 });
    expect(list.posts.find((p: any) => p.slug === "hello")?.displayStatus).toBe("trash");

    const restored = json(await api.handle(authed("POST", "/api/site/demo/posts/restore", { slug: "hello" })));
    expect(restored.post).toMatchObject({ slug: "hello", status: "draft", displayStatus: "draft" });
    expect(restored.post.trashedAt).toBeUndefined();

    // Trash both, empty the trash, both gone for good.
    await api.handle(authed("POST", "/api/site/demo/posts/trash", { slug: "hello" }));
    await api.handle(authed("POST", "/api/site/demo/posts/trash", { slug: "second" }));
    const emptied = json(await api.handle(authed("POST", "/api/site/demo/posts/empty-trash", {})));
    expect(emptied).toMatchObject({ ok: true, removed: 2 });
    const after = json(await api.handle(authed("GET", "/api/site/demo/posts")));
    expect(after.posts).toEqual([]);
    expect(after.counts).toMatchObject({ all: 0, trash: 0 });

    const missing = json(await api.handle(authed("POST", "/api/site/demo/posts/trash", { slug: "hello" })));
    expect(missing.ok).toBe(false);
    expect(missing.error).toMatch(/not found/);
  });
});
