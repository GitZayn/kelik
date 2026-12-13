import { describe, expect, it } from "vitest";
import {
  applyReplaceToDetail,
  attachmentDetailFromListing,
  attachmentDetailView,
  parseAttachmentDetails,
  planReplaceFileKeepingUrl,
  updateAttachmentDetail,
  validateAttachmentPatch,
} from "../src/studio/media-attachment.js";
import {
  applyThemeVariation,
  BUILT_IN_VARIATIONS,
  parseThemeVariations,
  variationFromStyles,
  variationsForTheme,
} from "../src/studio/theme-variations.js";
import { GLOBAL_STYLES_DEFAULTS } from "../src/studio/global-styles.js";
import {
  archiveOrder,
  expandTemplate,
  generateSitePages,
} from "../src/studio/template-generation.js";
import {
  editSiteTemplate,
  emptySiteEditorState,
} from "../src/studio/site-editor.js";
import type { Post } from "../src/studio/blog.js";

const detail = () =>
  attachmentDetailFromListing({
    path: "assets/team.jpg", alt: "The team", title: "Team", caption: "Us",
    folder: "people", kind: "jpeg", bytes: 900_000, width: 1600, height: 900,
    addedAt: "2026-12-01T00:00:00.000Z",
    variants: [{ src: "assets/team-480.webp", width: 480, format: "webp" }],
    usedIn: ["src/index.kelik"],
  });

describe("attachment detail", () => {
  it("builds detail + view with slug, page path and warnings", () => {
    const view = attachmentDetailView(detail());
    expect(view.pagePath).toBe("media/team/");
    expect(view.missingAlt).toBe(false);
    expect(view.dimensionsLabel).toBe("1600 × 900px");
  });

  it("decorative clears missing-alt; decorative+alt is refused", () => {
    const d = { ...detail(), alt: "" };
    expect(attachmentDetailView(d).missingAlt).toBe(true);
    const decorative = updateAttachmentDetail(d, { decorative: true });
    expect(attachmentDetailView(decorative).missingAlt).toBe(false);
    expect(validateAttachmentPatch(detail(), { decorative: true }).join(" ")).toMatch(/Pick one/);
  });

  it("validates focal point, slug uniqueness and lengths", () => {
    expect(validateAttachmentPatch(detail(), { focalPoint: { x: 1.4, y: 0.5 } }).length).toBe(1);
    const other = { ...detail(), path: "assets/other.jpg", slug: "team" };
    expect(validateAttachmentPatch(detail(), { slug: "team" }, [detail(), other]).join(" "))
      .toMatch(/already uses/);
    expect(() => updateAttachmentDetail(detail(), { alt: "x".repeat(501) })).toThrow(/500/);
  });

  it("parses persisted details tolerantly and clamps focal point", () => {
    const parsed = parseAttachmentDetails([
      { path: "assets/a.png", alt: "A", focalPoint: { x: 2, y: -1 }, slug: "Bad Slug!" },
      { nope: true },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.focalPoint).toEqual({ x: 1, y: 0 });
    expect(parsed[0]?.slug).toBe("a");
  });
});

describe("replace file keeping URL", () => {
  it("plans same-path replace, preserves metadata, regenerates variants", () => {
    const plan = planReplaceFileKeepingUrl(detail(), {
      filename: "new-photo.jpg", kind: "jpg", bytes: 500_000, width: 1600, height: 900,
    });
    expect(plan.path).toBe("assets/team.jpg");
    expect(plan.urlKept).toBe(true);
    expect(plan.refusals).toEqual([]);
    expect(plan.metadataPreserved).toContain("alt");
    expect(plan.variantsToRegenerate).toEqual(["assets/team-480.webp"]);
    expect(plan.warnings.join(" ")).toMatch(/used in 1 place/);
  });

  it("refuses a different type under the kept extension", () => {
    const plan = planReplaceFileKeepingUrl(detail(), {
      filename: "team.png", kind: "png", bytes: 10, width: 100, height: 100,
    });
    expect(plan.refusals.join(" ")).toMatch(/lie about the file type/);
    expect(() =>
      applyReplaceToDetail(detail(), plan, { filename: "team.png", kind: "png", bytes: 10, width: 100, height: 100 }),
    ).toThrow(/refused/);
  });

  it("warns on aspect change and drops stale variants; apply keeps slug/metadata", () => {
    const plan = planReplaceFileKeepingUrl(
      detail(),
      { filename: "t.jpg", kind: "jpeg", bytes: 400_000, width: 900, height: 900 },
      { plannedVariantSrcs: ["assets/team-480.jpg"] },
    );
    expect(plan.warnings.join(" ")).toMatch(/aspect ratio/);
    expect(plan.staleVariants).toEqual(["assets/team-480.webp"]);
    const after = applyReplaceToDetail(detail(), plan,
      { filename: "t.jpg", kind: "jpeg", bytes: 400_000, width: 900, height: 900 },
      new Date("2026-12-13T00:00:00Z"));
    expect(after.path).toBe("assets/team.jpg");
    expect(after.slug).toBe("team");
    expect(after.alt).toBe("The team");
    expect(after.sizes).toEqual([]);
    expect(after.replaceHistory).toHaveLength(1);
    expect(after.replaceHistory[0]?.previousBytes).toBe(900_000);
  });
});

describe("theme variations", () => {
  it("every built-in applies cleanly with no contrast warnings", () => {
    for (const variation of BUILT_IN_VARIATIONS) {
      const applied = applyThemeVariation(GLOBAL_STYLES_DEFAULTS, variation);
      expect(applied.problems, variation.id).toEqual([]);
      expect(applied.warnings, variation.id).toEqual([]);
      expect(applied.changes.length, variation.id).toBeGreaterThan(0);
    }
  });

  it("never changes identity and never mutates the base", () => {
    const base = { ...GLOBAL_STYLES_DEFAULTS, identity: { title: "My Site", tagline: "", logo: "", logoAlt: "" } };
    const applied = applyThemeVariation(base, BUILT_IN_VARIATIONS[0]!);
    expect(applied.styles.identity.title).toBe("My Site");
    expect(base.colours.background).toBe("#FFFFFF");
    expect(applied.styles.colours.background).toBe("#0F172A");
  });

  it("captures a delta variation from current styles and parses custom ones", () => {
    const current = { ...GLOBAL_STYLES_DEFAULTS, colours: { ...GLOBAL_STYLES_DEFAULTS.colours, brand: "#14532D" } };
    const variation = variationFromStyles({
      id: "my-green", name: "My green", base: GLOBAL_STYLES_DEFAULTS, current,
    });
    expect(variation.overrides).toEqual({ colours: { brand: "#14532D" } });
    const parsed = parseThemeVariations([variation, { id: "midnight", name: "Dupe", overrides: { baseSize: "20px" } }, { bad: 1 }]);
    expect(parsed.map((v) => v.id)).toEqual(["my-green"]);
    expect(variationsForTheme("any", parsed).some((v) => v.id === "my-green")).toBe(true);
  });

  it("rejects identity overrides and empty variations", () => {
    const bad = applyThemeVariation(GLOBAL_STYLES_DEFAULTS, {
      id: "bad", name: "Bad", description: "", themeId: "", builtIn: false,
      overrides: { identity: { title: "Hacked" } } as never,
    });
    expect(bad.problems.join(" ")).toMatch(/identity/);
    expect(() => variationFromStyles({
      id: "same", name: "Same", base: GLOBAL_STYLES_DEFAULTS, current: GLOBAL_STYLES_DEFAULTS,
    })).toThrow(/changes nothing/);
  });
});

const post = (patch: Partial<Post> & { sticky?: boolean }): Post & { sticky?: boolean } => ({
  slug: "hello", title: "Hello", body: "First para.\n\n## Section\n\nMore.",
  excerpt: "", cover: "", coverAlt: "", categories: ["News"], tags: [],
  author: "Zain", status: "published", publishAt: "2026-12-01T00:00:00.000Z",
  seoTitle: "", seoDescription: "", updatedAt: "2026-12-01T00:00:00.000Z",
  ...patch,
});
const NOW = new Date("2026-12-13T00:00:00Z");

describe("template generation", () => {
  it("expands inline + block tokens and reports unknown tokens", () => {
    const out = expandTemplate(
      'SECTION\n    H1 "{{title}}"\n    {{content}}\n    P "{{nope}}"\nEND SECTION\n',
      { title: 'A "quoted" title' },
      { content: ['P "Body"'] },
    );
    expect(out.source).toContain('H1 "A \\"quoted\\" title"');
    expect(out.source).toContain('    P "Body"');
    expect(out.problems.join(" ")).toMatch(/Unknown template token/);
    expect(out.blocksUsed).toEqual(["content"]);
  });

  it("generates single/archive/404/search from edited templates, visible posts only", () => {
    let state = emptySiteEditorState();
    state = editSiteTemplate(state, "template-single",
      'SECTION\n    H1 "{{post.title}}"\n    P "{{post.date}} by {{post.author}}"\n    {{content}}\nEND SECTION\n', NOW).state;
    state = editSiteTemplate(state, "template-archive",
      'SECTION\n    H1 "{{archive.title}} ({{count}})"\n    {{posts}}\nEND SECTION\n', NOW).state;
    const pages = generateSitePages(state, {
      now: NOW, siteTitle: "Site", searchQuery: "hello",
      posts: [
        post({}),
        post({ slug: "draft", title: "Secret draft", status: "draft" }),
        post({ slug: "future", title: "Future", publishAt: "2027-01-01T00:00:00.000Z" }),
        post({ slug: "pinned", title: "Pinned hello", sticky: true, publishAt: "2026-11-01T00:00:00.000Z" }),
      ],
    });
    const kinds = pages.map((p) => `${p.kind}:${p.path}`);
    expect(kinds).toContain("single:blog/hello.html");
    expect(kinds).toContain("single:blog/pinned.html");
    expect(kinds).not.toContain("single:blog/draft.html");
    expect(kinds).toContain("archive:blog.html");
    expect(kinds).toContain("404:404.html");
    expect(kinds).toContain("search:search.html");
    const single = pages.find((p) => p.path === "blog/hello.html")!;
    expect(single.source).toContain('H1 "Hello"');
    expect(single.source).toContain('P "First para."');
    expect(single.seeded).toBe(false);
    const archive = pages.find((p) => p.kind === "archive")!;
    expect(archive.source).toContain("Latest posts (2)");
    expect(archive.source.indexOf("Pinned hello")).toBeLessThan(archive.source.indexOf('H2 "Hello"'));
    expect(archive.source).not.toContain("Secret draft");
    const search = pages.find((p) => p.kind === "search")!;
    expect(search.source).toContain("Pinned hello");
    expect(search.warnings.join(" ")).toMatch(/static fallback/);
    const notFound = pages.find((p) => p.kind === "404")!;
    expect(notFound.seeded).toBe(true);
  });

  it("appends the body with a warning when the template forgets {{content}}", () => {
    let state = emptySiteEditorState();
    state = editSiteTemplate(state, "template-single", 'SECTION\n    H1 "{{title}}"\nEND SECTION\n', NOW).state;
    const pages = generateSitePages(state, { now: NOW, posts: [post({})] });
    const single = pages.find((p) => p.kind === "single")!;
    expect(single.source).toContain('P "First para."');
    expect(single.warnings.join(" ")).toMatch(/no \{\{content\}\}/);
  });

  it("archiveOrder pins sticky visible posts only", () => {
    const ordered = archiveOrder([
      post({ slug: "a" }),
      post({ slug: "b", sticky: true, status: "draft" }),
      post({ slug: "c", sticky: true, publishAt: "2026-11-01T00:00:00.000Z" }),
    ], NOW);
    expect(ordered.map((p) => p.slug)).toEqual(["c", "a"]);
  });
});
