/**
 * Posts admin depth (shared pure model): search, status/category
 * filters, bulk actions, quick edit, permalink preview and full
 * editor validation. Both Studios drive their Posts list table
 * from this model; editor Studio persists through its blog API,
 * hosted Studio keeps local posts state.
 */

import { describe, expect, it } from "vitest";

import {
  bulkActionRiskLines,
  bulkPostAction,
  filterPosts,
  postDisplayStatus,
  postPermalink,
  postStatusCounts,
  quickEditPost,
  searchPosts,
  validatePostEditor,
  type AdminPost,
} from "../src/studio/posts-admin.js";

const NOW = new Date("2026-12-13T10:00:00.000Z");

function post(patch: Partial<AdminPost>): AdminPost {
  return {
    slug: "hello",
    title: "Hello",
    body: "Welcome to the blog.",
    excerpt: "",
    cover: "",
    coverAlt: "",
    categories: [],
    tags: [],
    author: "Zain",
    status: "draft",
    publishAt: null,
    seoTitle: "",
    seoDescription: "",
    updatedAt: "2026-12-01T09:00:00.000Z",
    featured: false,
    ...patch,
  };
}

const POSTS: AdminPost[] = [
  post({ slug: "spring-tips", title: "Spring driving tips", status: "published", categories: ["Guides"], tags: ["driving"], author: "Zain" }),
  post({ slug: "winter-checks", title: "Winter car checks", status: "published", publishAt: "2027-01-05T09:00:00.000Z", categories: ["Guides", "Cars"], tags: ["winter"], author: "Amina" }),
  post({ slug: "draft-idea", title: "Half-written idea", status: "draft", categories: ["News"], author: "Zain" }),
  post({ slug: "old-news", title: "Old news", status: "trash", categories: ["News"], author: "Amina" }),
];

describe("posts-admin display status", () => {
  it("derives live/scheduled/draft/trash", () => {
    expect(postDisplayStatus(POSTS[0], NOW)).toBe("live");
    expect(postDisplayStatus(POSTS[1], NOW)).toBe("scheduled");
    expect(postDisplayStatus(POSTS[2], NOW)).toBe("draft");
    expect(postDisplayStatus(POSTS[3], NOW)).toBe("trash");
    expect(postStatusCounts(POSTS, NOW)).toEqual({ all: 3, live: 1, scheduled: 1, draft: 1, trash: 1 });
  });
});

describe("searchPosts + filterPosts", () => {
  it("searches title/author/categories/tags with AND terms", () => {
    expect(searchPosts(POSTS, "spring driving").map((p) => p.slug)).toEqual(["spring-tips"]);
    expect(searchPosts(POSTS, "amina").map((p) => p.slug)).toEqual(["winter-checks", "old-news"]);
    expect(searchPosts(POSTS, "  ")).toHaveLength(4);
    expect(searchPosts(POSTS, "nope")).toEqual([]);
  });

  it("filters by status (trash hidden by default), category, tag, author", () => {
    expect(filterPosts(POSTS, {}, NOW).map((p) => p.slug)).not.toContain("old-news");
    expect(filterPosts(POSTS, { status: "trash" }, NOW).map((p) => p.slug)).toEqual(["old-news"]);
    expect(filterPosts(POSTS, { status: "scheduled" }, NOW).map((p) => p.slug)).toEqual(["winter-checks"]);
    expect(filterPosts(POSTS, { category: "guides" }, NOW)).toHaveLength(2);
    expect(filterPosts(POSTS, { tag: "winter" }, NOW).map((p) => p.slug)).toEqual(["winter-checks"]);
    expect(filterPosts(POSTS, { author: "zain", status: "draft" }, NOW).map((p) => p.slug)).toEqual(["draft-idea"]);
    expect(filterPosts(POSTS, { query: "checks", category: "Cars" }, NOW).map((p) => p.slug)).toEqual(["winter-checks"]);
  });
});

describe("bulkPostAction", () => {
  it("publishes now, drafts, trashes, restores and deletes", () => {
    const published = bulkPostAction(POSTS, ["winter-checks", "draft-idea"], "publish", NOW);
    expect(published.changed).toEqual(["winter-checks", "draft-idea"]);
    expect(published.posts.find((p) => p.slug === "winter-checks")?.publishAt).toBeNull();
    expect(postDisplayStatus(published.posts[1], NOW)).toBe("live");

    const drafted = bulkPostAction(POSTS, ["spring-tips"], "draft", NOW);
    expect(drafted.posts[0].status).toBe("draft");

    const trashed = bulkPostAction(POSTS, ["spring-tips"], "trash", NOW);
    expect(trashed.posts[0].status).toBe("trash");
    const restored = bulkPostAction(trashed.posts, ["spring-tips"], "restore", NOW);
    expect(restored.posts[0].status).toBe("draft");

    const deleted = bulkPostAction(POSTS, ["old-news", "ghost"], "delete", NOW);
    expect(deleted.posts).toHaveLength(3);
    expect(deleted.changed).toEqual(["old-news"]);
    expect(deleted.missing).toEqual(["ghost"]);
  });

  it("refuses an empty selection and gives English risk lines", () => {
    expect(() => bulkPostAction(POSTS, [], "delete", NOW)).toThrow(/Tick at least one post/);
    expect(bulkActionRiskLines("delete", 2).join(" ")).toMatch(/cannot be undone/);
    expect(bulkActionRiskLines("trash", 1).join(" ")).toMatch(/restore/i);
  });
});

describe("quickEditPost", () => {
  it("edits title/slug/status/categories/tags and dedupes terms", () => {
    const { posts, post: edited } = quickEditPost(POSTS, "draft-idea", {
      title: "Better idea",
      slug: "better-idea",
      status: "published",
      categories: ["News", "news", " Guides "],
      tags: ["update"],
    }, NOW);
    expect(edited.slug).toBe("better-idea");
    expect(edited.categories).toEqual(["News", "Guides"]);
    expect(posts.map((p) => p.slug)).toContain("better-idea");
    expect(edited.updatedAt).toBe(NOW.toISOString());
  });

  it("refuses slug clashes, bad slugs and empty titles", () => {
    expect(() => quickEditPost(POSTS, "draft-idea", { slug: "spring-tips" }, NOW)).toThrow(/already uses/);
    expect(() => quickEditPost(POSTS, "draft-idea", { slug: "Bad Slug!" }, NOW)).toThrow(/lowercase/);
    expect(() => quickEditPost(POSTS, "draft-idea", { title: " " }, NOW)).toThrow(/title/);
    expect(() => quickEditPost(POSTS, "ghost", { title: "x" }, NOW)).toThrow(/not found/);
  });
});

describe("postPermalink", () => {
  it("previews default, dated and full addresses", () => {
    expect(postPermalink(POSTS[0])).toBe("blog/spring-tips.html");
    expect(postPermalink(POSTS[1], { structure: "date-postname" })).toBe("blog/2027/01/winter-checks.html");
    expect(postPermalink(POSTS[0], { siteUrl: "https://example.co.uk/" }))
      .toBe("https://example.co.uk/blog/spring-tips.html");
  });
});

describe("validatePostEditor", () => {
  it("passes a complete post and reports every problem together", () => {
    expect(validatePostEditor({
      title: "Good post", slug: "good-post", status: "published",
      cover: "assets/cover.jpg", coverAlt: "A car", categories: ["Guides"], tags: [],
    }, POSTS)).toEqual([]);

    const problems = validatePostEditor({
      title: "", slug: "spring-tips", status: "published",
      cover: "assets/cover.jpg", coverAlt: "", excerpt: "x".repeat(501),
      publishAt: "not-a-date", categories: Array(11).fill("c"),
    }, POSTS);
    const fields = problems.map((p) => p.field);
    expect(fields).toContain("title");
    expect(fields).toContain("slug");
    expect(fields).toContain("coverAlt");
    expect(fields).toContain("excerpt");
    expect(fields).toContain("publishAt");
    expect(fields).toContain("categories");
  });

  it("allows keeping your own slug on rename", () => {
    expect(validatePostEditor(
      { title: "Spring driving tips", slug: "spring-tips", status: "draft" },
      POSTS,
      "spring-tips",
    )).toEqual([]);
  });
});
