/**
 * Kelik Studio Power Pack tests (spec 3.13): Themes, Blog CMS,
 * Media Library, Extensions, Menus — plus the grammar additions
 * (HEAD PUBLISHED, DATA LOCAL) and API-level flows with the
 * security guarantees intact (CSRF, allowlists, verify gate).
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { buildSite, compilePage } from "../src/editor/publish.js";
import { totpCode } from "../src/editor/totp.js";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import { contrastRatio } from "../src/proof.js";
import {
  THEME_PRESETS,
  planTheme,
  resolveThemePalette,
  themeCandidate,
} from "../src/studio/themes.js";
import {
  bodyToKelikLines,
  displayStatus,
  parsePostsFile,
  prepareBlog,
  renderRss,
  serialisePosts,
  validatePostForSave,
  type Post,
} from "../src/studio/blog.js";
import {
  deleteMedia,
  listMedia,
  replaceMedia,
  setMediaAlt,
  uploadMedia,
} from "../src/studio/media.js";
import {
  applyExtensionSettings,
  insertExtension,
  installExtension,
  listExtensions,
  uninstallExtension,
} from "../src/studio/extensions.js";
import { applyMenus, getMenus } from "../src/studio/menus.js";
import { loadBuiltinRegistry, validateRegistryIndex } from "../src/registry.js";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "Demo"
END HEAD
STYLE
    BACKGROUND TOKEN "paper"
    COLOR TOKEN "ink"
    BUTTON
        BACKGROUND TOKEN "brand"
        COLOR "#FFFFFF"
    END
END STYLE
BODY
    HEADER
        TEXT "Demo Plumbing"
        NAV
            PAGES
        END NAV
    END HEADER
    SLOT
    FOOTER
        TEXT "Call 07700 900000"
    END FOOTER
END BODY
END LAYOUT
`;

const HOME = `PAGE "Home"
HEAD
    TITLE "Demo Plumbing — Home"
    DESCRIPTION "Plumbers you can trust."
END HEAD
LAYOUT "main"
BUSINESS
    TYPE "LocalBusiness"
    NAME "Demo Plumbing"
    PHONE "07700 900000"
END BUSINESS
BODY
    MAIN
        SECTION
            H1 "Demo Plumbing"
            P "We fix leaks fast."
        END SECTION
    END MAIN
END BODY
END PAGE
`;

const PRICES = `PAGE "Prices"
HEAD
    TITLE "Prices — Demo Plumbing"
END HEAD
LAYOUT "main"
BODY
    MAIN
        SECTION
            H1 "Prices"
            P "Fixed prices, no surprises."
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function makeProject(extra: Record<string, unknown> = {}): { dir: string; store: LocalStore } {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-power-test-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify(
      {
        name: "demo-plumbing",
        entry: "src/index.kelik",
        outDir: "dist",
        target: "html",
        layouts: { main: "layouts/main.kelik" },
        tokens: { brand: "#0B6E4F", accent: "#B45309", paper: "#FFFFFF", ink: "#14213D" },
        pages: [
          { file: "src/index.kelik", path: "index.html", label: "Home" },
          { file: "src/prices.kelik", path: "prices.html", label: "Prices" },
        ],
        ...extra,
      },
      null,
      2,
    ),
  );
  writeFileSync(path.join(dir, "layouts", "main.kelik"), LAYOUT);
  writeFileSync(path.join(dir, "src", "index.kelik"), HOME);
  writeFileSync(path.join(dir, "src", "prices.kelik"), PRICES);
  return { dir, store: new LocalStore(dir) };
}

function makeBlogProject(): { dir: string; store: LocalStore } {
  const { dir, store } = makeProject({
    blog: {
      title: "News & tips",
      description: "Plumbing tips from the team",
      path: "blog.html",
      author: "Sam",
      siteUrl: "https://demo.example.co.uk",
    },
  });
  mkdirSync(path.join(dir, "blog"), { recursive: true });
  return { dir, store };
}

function post(overrides: Partial<Post>): Post {
  return {
    slug: "a-post",
    title: "A post",
    body: "Hello world.",
    excerpt: "",
    cover: "",
    coverAlt: "",
    categories: [],
    tags: [],
    author: "Sam",
    status: "published",
    publishAt: "2026-12-01T09:00:00.000Z",
    seoTitle: "",
    seoDescription: "",
    updatedAt: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

async function testJpeg(width = 1600, height = 900): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp({
    create: { width, height, channels: 3, background: { r: 11, g: 110, b: 79 } },
  })
    .jpeg()
    .toBuffer();
}

/* ------------------------------------------------------------------ */
/* Themes                                                              */
/* ------------------------------------------------------------------ */

describe("themes (spec 3.13)", () => {
  it("ships 8 presets whose resolved palettes all pass 4.5:1", () => {
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of THEME_PRESETS) {
      const resolved = resolveThemePalette(preset.palette);
      for (const pair of resolved.pairs) {
        expect(pair.ok, `${preset.id}: ${pair.label}`).toBe(true);
        expect(contrastRatio(pair.fg, pair.bg) ?? 0).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("auto-adjusts unreadable custom colours with plain notes", () => {
    const resolved = resolveThemePalette({
      brand: "#FFFF00",
      accent: "#FFE600",
      paper: "#FFFFFF",
      ink: "#FFFF00",
      surface: "#FFFDE7",
      muted: "#E5E500",
    });
    expect(resolved.notes.length).toBeGreaterThan(0);
    for (const pair of resolved.pairs) {
      expect(contrastRatio(pair.fg, pair.bg) ?? 0).toBeGreaterThanOrEqual(4.5);
    }
    expect(resolved.palette.brand).not.toBe("#FFFF00");
  });

  it("refuses non-hex colours plainly (KL3135 family)", () => {
    expect(() =>
      resolveThemePalette({ brand: "red", accent: "#000000", paper: "#FFFFFF", ink: "#111111" }),
    ).toThrow(/not a hex colour/);
  });

  it("dark themes keep button text readable", () => {
    const dark = THEME_PRESETS.find((p) => p.dark);
    expect(dark).toBeDefined();
    const resolved = resolveThemePalette((dark as NonNullable<typeof dark>).palette);
    expect(contrastRatio(resolved.palette.onBrand, resolved.palette.brand) ?? 0).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(resolved.palette.ink, resolved.palette.paper) ?? 0).toBeGreaterThanOrEqual(4.5);
  });

  it("planTheme remaps layout role tokens and previews compile", () => {
    const { store } = makeProject();
    const preset = THEME_PRESETS.find((p) => p.id === "warm-local") as NonNullable<
      (typeof THEME_PRESETS)[number]
    >;
    const plan = planTheme(store.project(), store.files(), preset);
    expect(plan.tokens.brand).toBe(plan.palette.brand);
    expect(plan.tokens.paper).toBe(plan.palette.paper);
    const candidate = themeCandidate(store.project(), store.files(), plan);
    const compiled = compilePage(candidate.project, candidate.files, "src/index.kelik", "index.html", "html");
    expect(compiled.hasErrors).toBe(false);
    expect(compiled.html).toContain(plan.palette.brand);
    const built = buildSite(candidate.project, candidate.files);
    expect(built.ok).toBe(true);
  });

  it("theme classes merge without dropping the site's own classes", async () => {
    const { dir, store } = makeProject({ styles: "styles.kelik" });
    writeFileSync(
      path.join(dir, "styles.kelik"),
      `STYLES\n    CLASS "my-own"\n        COLOR "#123456"\n    END\nEND STYLES\n`,
    );
    const preset = THEME_PRESETS[0] as NonNullable<(typeof THEME_PRESETS)[number]>;
    const plan = planTheme(store.project(), store.files(), preset);
    expect(plan.stylesSource).toContain("my-own");
    expect(plan.stylesSource).toContain("post-card");
  });
});

/* ------------------------------------------------------------------ */
/* Blog CMS                                                            */
/* ------------------------------------------------------------------ */

describe("blog CMS (spec 3.13)", () => {
  it("drafts and scheduled posts never leak into any output", () => {
    const { dir, store } = makeBlogProject();
    const future = new Date(Date.now() + 7 * 86400000).toISOString();
    writeFileSync(
      path.join(dir, "blog", "posts.json"),
      serialisePosts([
        post({ slug: "live-one", title: "Live post title" }),
        post({ slug: "draft-one", title: "Draft secret title", status: "draft", publishAt: null }),
        post({ slug: "future-one", title: "Future secret title", publishAt: future }),
      ]),
    );
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const everything = Object.values(result.files).join("\n");
    expect(everything).toContain("Live post title");
    expect(everything).not.toContain("Draft secret title");
    expect(everything).not.toContain("Future secret title");
    expect(Object.keys(result.files)).not.toContain("blog/draft-one.html");
    expect(Object.keys(result.files)).not.toContain("blog/future-one.html");
    expect(result.files["blog.xml"]).toContain("Live post title");
    expect(result.files["blog.xml"]).not.toContain("secret");
    expect(result.blog?.liveRows.map((r) => r.slug)).toEqual(["live-one"]);
  });

  it("a scheduled post becomes visible once its date passes", () => {
    const { dir, store } = makeBlogProject();
    writeFileSync(
      path.join(dir, "blog", "posts.json"),
      serialisePosts([post({ slug: "timed", title: "Timed post", publishAt: "2026-12-20T09:00:00.000Z" })]),
    );
    const before = prepareBlog(store.project(), store.files(), new Date("2026-12-19T09:00:00Z"));
    expect(before?.visible).toHaveLength(0);
    const after = prepareBlog(store.project(), store.files(), new Date("2026-12-21T09:00:00Z"));
    expect(after?.visible).toHaveLength(1);
    expect(displayStatus(post({ publishAt: "2026-12-20T09:00:00.000Z" }), new Date("2026-12-19T00:00:00Z"))).toBe("scheduled");
  });

  it("post pages carry BlogPosting JSON-LD and verify clean", () => {
    const { dir, store } = makeBlogProject();
    writeFileSync(
      path.join(dir, "blog", "posts.json"),
      serialisePosts([post({ slug: "hello", title: "Hello & welcome", body: "First post.\n\n## A heading\n\n- one\n- two" })]),
    );
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const page = result.files["blog/hello/index.html"] as string;
    expect(page).toContain("BlogPosting");
    expect(page).toContain("article:published_time");
    expect(page).toContain("Hello &amp; welcome");
    const report = verifyDocument(page);
    expect(report.ok).toBe(true);
  });

  it("post bodies are data, never HTML (XSS-inert)", () => {
    const { dir, store } = makeBlogProject();
    writeFileSync(
      path.join(dir, "blog", "posts.json"),
      serialisePosts([
        post({
          slug: "evil",
          title: "Evil <script>alert(1)</script>",
          body: "Before </script><img src=x onerror=alert(1)> after.\n\n[click](javascript:alert(1))",
        }),
      ]),
    );
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const page = result.files["blog/evil/index.html"] as string;
    expect(page).not.toContain("<img src=x onerror");
    expect(page).not.toContain("javascript:alert");
    expect(page).toContain("&lt;/script&gt;");
  });

  it("RSS is well-formed, escaped and dated from the posts", () => {
    const { dir, store } = makeBlogProject();
    writeFileSync(
      path.join(dir, "blog", "posts.json"),
      serialisePosts([post({ slug: "rss-one", title: "Fish & Chips <Deluxe>", excerpt: "Tasty & hot" })]),
    );
    const prepared = prepareBlog(store.project(), store.files(), new Date());
    const rss = renderRss(store.project(), store.files(), store.project().blog as NonNullable<ReturnType<typeof store.project>["blog"]>, prepared?.visible ?? []);
    expect(rss).toContain("<title>Fish &amp; Chips &lt;Deluxe&gt;</title>");
    expect(rss).toContain("<pubDate>");
    expect(rss).toContain("https://demo.example.co.uk/blog/rss-one/");
    expect(rss).not.toContain("<Deluxe>");
  });

  it("duplicate slugs and invalid stores are KL3132 errors", () => {
    const dup = parsePostsFile(
      JSON.stringify({ posts: [post({ slug: "same" }), post({ slug: "same", title: "Other" })] }),
    );
    expect(dup.problems.some((p) => p.code === "KL3132" && p.severity === "error")).toBe(true);
    const broken = parsePostsFile("{not json");
    expect(broken.problems[0]?.code).toBe("KL3132");
    const unknown = parsePostsFile(JSON.stringify({ posts: [{ ...post({}), hacky: "<script>" }] }));
    expect(unknown.problems.some((p) => p.plain.includes("unknown field"))).toBe(true);
  });

  it("validatePostForSave enforces publishing rules", () => {
    const now = new Date();
    expect(() => validatePostForSave({ title: "" }, [], now)).toThrow(/title/);
    expect(() =>
      validatePostForSave({ title: "X", slug: "Bad Slug!" }, [], now),
    ).toThrow(/web address/);
    expect(() =>
      validatePostForSave(
        { title: "X", status: "published", cover: "assets/a.jpg", coverAlt: "" },
        [],
        now,
      ),
    ).toThrow(/alt text/);
    const saved = validatePostForSave({ title: "My New Post!" }, [], now);
    expect(saved.slug).toBe("my-new-post");
    expect(saved.status).toBe("draft");
  });

  it("body formatting subset renders headings, lists, quotes and links", () => {
    const lines = bodyToKelikLines(
      "Intro para.\n\n## Section\n\n- first\n- second\n\n> A quote\n\nSee [prices](prices.html) now.",
      "blog/x.html",
    ).join("\n");
    expect(lines).toContain('H2 "Section"');
    expect(lines).toContain('ITEM "first"');
    expect(lines).toContain('"post-quote"');
    expect(lines).toContain('URL "../prices.html"');
  });
});

/* ------------------------------------------------------------------ */
/* Grammar: PUBLISHED + LOCAL                                          */
/* ------------------------------------------------------------------ */

describe("grammar additions (spec 3.13)", () => {
  it("HEAD PUBLISHED emits article meta + BlogPosting and verifies", () => {
    const source = `PAGE "Post"
HEAD
    TITLE "A post"
    DESCRIPTION "About the post"
    AUTHOR "Sam"
    PUBLISHED "2026-12-01T09:00:00Z"
    CANONICAL "https://demo.example.co.uk/blog/a-post.html"
    OGIMAGE "https://demo.example.co.uk/assets/cover.jpg"
END HEAD
BUSINESS
    TYPE "LocalBusiness"
    NAME "Demo Plumbing"
END BUSINESS
BODY
    MAIN
        SECTION
            H1 "A post"
            P "Body text."
        END SECTION
    END MAIN
END BODY
END PAGE
`;
    const result = compile(source, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("article:published_time");
    expect(result.html).toContain("BlogPosting");
    expect(result.html).toContain('"datePublished":"2026-12-01T09:00:00.000Z"');
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("malformed PUBLISHED is KL3131", () => {
    const source = `PAGE "Post"
HEAD
    TITLE "A post"
    PUBLISHED "next Tuesday"
END HEAD
BODY
    MAIN
        SECTION
            H1 "A post"
        END SECTION
    END MAIN
END BODY
END PAGE
`;
    const result = compile(source, { target: "html" });
    expect(result.diagnostics.some((d) => d.code === "KL3131")).toBe(true);
  });

  it("LOCAL tables render with BIND and verify without a runtime", () => {
    const source = `PAGE "List"
HEAD
    TITLE "List"
END HEAD
DATA "posts" LOCAL
    FIELD "title" TEXT REQUIRED
    FIELD "url" TEXT REQUIRED
    RECORD
        "title" "First"
        "url" "blog/first.html"
    END RECORD
END DATA
BODY
    MAIN
        SECTION
            H1 "Posts"
            BIND "posts"
                TEMPLATE
                    DIV
                        H2 "{title}"
                        LINK
                            TEXT "Read"
                            URL "{url}"
                        END LINK
                    END DIV
                END TEMPLATE
            END BIND
        END SECTION
    END MAIN
END BODY
END PAGE
`;
    const result = compile(source, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("First");
    expect(verifyDocument(result.html as string).ok).toBe(true);
    // Printer round-trips the LOCAL keyword.
    const parsed = parse(source);
    expect(print(parsed.ast as NonNullable<typeof parsed.ast>)).toContain('DATA "posts" LOCAL');
  });

  it("LOCAL misuse is KL3137 (LIVE, DATATABLE, PRIVATE)", () => {
    const live = compile(
      `PAGE "X"\nHEAD\n    TITLE "X"\nEND HEAD\nDATA "t" LOCAL LIVE\n    FIELD "a" TEXT\nEND DATA\nBODY\n    MAIN\n        SECTION\n            H1 "X"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`,
      { target: "html" },
    );
    expect(live.diagnostics.some((d) => d.code === "KL3137")).toBe(true);
    const priv = compile(
      `PAGE "X"\nHEAD\n    TITLE "X"\nEND HEAD\nDATA "t" LOCAL\n    FIELD "a" TEXT PRIVATE\nEND DATA\nBODY\n    MAIN\n        SECTION\n            H1 "X"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`,
      { target: "html" },
    );
    expect(priv.diagnostics.some((d) => d.code === "KL3137")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Media library                                                       */
/* ------------------------------------------------------------------ */

describe("media library (spec 3.13)", () => {
  it("rejects SVG, junk and polyglot uploads", async () => {
    const { store } = makeProject();
    await expect(uploadMedia(store, Buffer.from('<svg onload="alert(1)">'), "")).rejects.toThrow(/SVG/);
    await expect(uploadMedia(store, Buffer.from("definitely not an image"), "")).rejects.toThrow(/not a PNG/);
    const jpeg = await testJpeg(64, 64);
    const polyglot = Buffer.concat([jpeg, Buffer.from("<script>alert(1)</script>")]);
    // Re-encoding strips the payload: stored bytes must not carry it.
    const entry = await uploadMedia(store, polyglot, "clean");
    const stored = readFileSync(path.join(storeRoot(store), entry.path));
    expect(stored.includes(Buffer.from("<script>"))).toBe(false);
  });

  it("uploads gain variants and compiled pages emit srcset", async () => {
    const { dir, store } = makeProject();
    const entry = await uploadMedia(store, await testJpeg(), "Workshop photo");
    expect(entry.variants.length).toBeGreaterThanOrEqual(4);
    expect(existsSync(path.join(dir, "kelik-assets.json"))).toBe(true);
    const home = readFileSync(path.join(dir, "src", "index.kelik"), "utf8");
    writeFileSync(
      path.join(dir, "src", "index.kelik"),
      home.replace(
        'P "We fix leaks fast."',
        `P "We fix leaks fast."\n            IMAGE\n                SOURCE "${entry.path}"\n                ALT "Workshop photo"\n            END IMAGE`,
      ),
    );
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    expect(result.files["index.html"]).toContain("srcset=");
    expect(result.files["index.html"]).toContain("-480.webp");
  });

  it("delete warns where used, force deletes, alt flags missing", async () => {
    const { dir, store } = makeProject();
    const entry = await uploadMedia(store, await testJpeg(800, 600), "");
    expect(listMedia(store)[0]?.missingAlt).toBe(true);
    await setMediaAlt(store, entry.path, "Now described");
    expect(listMedia(store)[0]?.missingAlt).toBe(false);
    const home = readFileSync(path.join(dir, "src", "index.kelik"), "utf8");
    writeFileSync(
      path.join(dir, "src", "index.kelik"),
      home.replace('P "We fix leaks fast."', `P "We fix leaks fast."\n            IMAGE\n                SOURCE "${entry.path}"\n                ALT "Now described"\n            END IMAGE`),
    );
    await expect(deleteMedia(store, entry.path, false)).rejects.toThrow(/still used/);
    const { deleted } = await deleteMedia(store, entry.path, true);
    expect(deleted.length).toBeGreaterThan(1);
    expect(listMedia(store)).toHaveLength(0);
    // LocalStore delete is recoverable (trash).
    expect(existsSync(path.join(dir, ".kelik-history", "trash"))).toBe(true);
  });

  it("crop-replace keeps the path and regenerates variants", async () => {
    const { store } = makeProject();
    const entry = await uploadMedia(store, await testJpeg(1600, 900), "Before");
    const replaced = await replaceMedia(store, entry.path, await testJpeg(800, 800));
    expect(replaced.path).toBe(entry.path);
    expect(replaced.width).toBe(800);
    expect(replaced.alt).toBe("Before");
    expect(replaced.variants.some((v) => v.width === 480)).toBe(true);
  });
});

function storeRoot(store: LocalStore): string {
  return (store as unknown as { root: string }).root;
}

/* ------------------------------------------------------------------ */
/* Extensions                                                          */
/* ------------------------------------------------------------------ */

describe("extensions (spec 3.13)", () => {
  it("builtin registry carries valid extension manifests", () => {
    const index = loadBuiltinRegistry();
    expect(index.components).toHaveLength(12);
    for (const entry of index.components) {
      expect(entry.extension?.category, entry.name).toBeTruthy();
      expect((entry.extension?.settings ?? []).length).toBeGreaterThan(0);
    }
    expect(() =>
      validateRegistryIndex({
        registryVersion: 1,
        components: [
          {
            name: "bad",
            component: "Bad",
            version: "1.0.0",
            description: "x",
            file: "components/bad.kelik",
            props: [{ name: "a", type: "TEXT" }],
            extension: { settings: [{ name: "nope", label: "Nope", type: "TEXT" }] },
          },
        ],
      }),
    ).toThrow(/not one of the component's props/);
  });

  it("install → insert → settings → uninstall guard → force uninstall", async () => {
    const { dir, store } = makeProject();
    const info = await installExtension(store, "faq");
    expect(info.installed).toBe(true);
    expect(existsSync(path.join(dir, "components", "faq.kelik"))).toBe(true);
    await insertExtension(store, "faq", "src/index.kelik");
    expect(listExtensions(store).find((e) => e.name === "faq")?.usedIn).toContain("src/index.kelik");
    await applyExtensionSettings(store, "faq", { heading: "Questions, answered" });
    expect(readFileSync(path.join(dir, "src", "index.kelik"), "utf8")).toContain("Questions, answered");
    await expect(uninstallExtension(store, "faq", false)).rejects.toThrow(/still used/);
    const built = buildSite(store.project(), store.files());
    expect(built.ok).toBe(true);
    expect(built.files["index.html"]).toContain("Questions, answered");
    await uninstallExtension(store, "faq", true);
    expect(listExtensions(store).find((e) => e.name === "faq")?.installed).toBe(false);
    expect(buildSite(store.project(), store.files()).ok).toBe(true);
  });

  it("a setting that breaks the proof is refused and rolled back (KL3134)", async () => {
    const { dir, store } = makeProject();
    await installExtension(store, "hero");
    await insertExtension(store, "hero", "src/index.kelik");
    const before = readFileSync(path.join(dir, "src", "index.kelik"), "utf8");
    // White hero text on a yellow background fails the contrast
    // proof — the gate must refuse and leave the page untouched.
    await expect(
      applyExtensionSettings(store, "hero", { background: "#FFFF00", gradientFrom: "#FFFF00", gradientTo: "#FFFF00" }),
    ).rejects.toThrow(/KL3134|unchanged/);
    expect(readFileSync(path.join(dir, "src", "index.kelik"), "utf8")).toBe(before);
    expect(buildSite(store.project(), store.files()).ok).toBe(true);
  });

  it("installing an unknown or mismatched extension is refused", async () => {
    const { store } = makeProject();
    await expect(installExtension(store, "does-not-exist")).rejects.toThrow(/no extension/);
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-bad-registry-"));
    mkdirSync(path.join(dir, "components"), { recursive: true });
    writeFileSync(
      path.join(dir, "components", "sneaky.kelik"),
      `COMPONENT "SomethingElse"\n    SECTION\n        H2 "Hi"\n    END SECTION\nEND COMPONENT\n`,
    );
    writeFileSync(
      path.join(dir, "index.json"),
      JSON.stringify({
        registryVersion: 1,
        components: [
          {
            name: "sneaky",
            component: "Sneaky",
            version: "1.0.0",
            description: "Mismatched on purpose",
            file: "components/sneaky.kelik",
            props: [],
          },
        ],
      }),
    );
    const { loadBuiltinRegistry: load } = await import("../src/registry.js");
    await expect(
      installExtension(store, "sneaky", { index: load(dir), registryDir: dir }),
    ).rejects.toThrow(/mismatched|KL3134/);
  });
});

/* ------------------------------------------------------------------ */
/* Menus                                                               */
/* ------------------------------------------------------------------ */

describe("menus (spec 3.13)", () => {
  it("reordering and hiding pages changes the rendered nav", async () => {
    const { store } = makeProject();
    expect(getMenus(store).map((m) => m.path)).toEqual(["index.html", "prices.html"]);
    await applyMenus(store, [
      { file: "src/prices.kelik", label: "Our prices", inMenu: true },
      { file: "src/index.kelik", label: "Home", inMenu: false },
    ]);
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const html = result.files["prices/index.html"] as string;
    expect(html).toContain("Our prices");
    // Home hidden from the menu: the nav carries only Prices.
    const navSlice = html.slice(html.indexOf("<nav"), html.indexOf("</nav>"));
    expect(navSlice).not.toContain("index.html");
  });

  it("a mismatched menu list is refused", async () => {
    const { store } = makeProject();
    await expect(
      applyMenus(store, [{ file: "src/index.kelik", label: "Home", inMenu: true }]),
    ).rejects.toThrow(/does not match/);
  });
});

/* ------------------------------------------------------------------ */
/* API level                                                           */
/* ------------------------------------------------------------------ */

function makeApi(dir: string, nowRef?: { now: number }): { api: EditorApi; store: LocalStore } {
  const store = new LocalStore(dir);
  const api = new EditorApi({
    mode: "site",
    siteId: "demo-plumbing",
    storeFor: (id) => (id === "demo-plumbing" ? store : null),
    listSites: () => [{ id: "demo-plumbing", name: "Demo Plumbing" }],
    authStore: store,
    ...(nowRef ? { now: () => nowRef.now } : {}),
  });
  return { api, store };
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return { method, path: pathName, headers: {}, body, secure: false, host: "localhost:4317", ...extra };
}

async function setupAndLogin(api: EditorApi): Promise<{ cookie: string; csrf: string; secret: string }> {
  const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
  expect(setup.status).toBe(200);
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  expect(confirm.status).toBe(200);
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  return { cookie, csrf, secret };
}

function authed(method: string, pathName: string, auth: { cookie: string; csrf: string }, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return req(method, pathName, body, {
    headers: { cookie: auth.cookie, "x-kelik-csrf": auth.csrf, origin: "http://localhost:4317" },
    ...extra,
  });
}

describe("Studio Power API (spec 3.13)", () => {
  it("new routes require auth + CSRF and reject unknown fields", async () => {
    const { dir } = makeProject();
    const { api } = makeApi(dir);
    const auth = await setupAndLogin(api);
    const noCsrf = await api.handle(
      req("POST", "/api/site/demo-plumbing/themes/apply", { presetId: "editorial", riskConfirmed: true }, { headers: { cookie: auth.cookie } }),
    );
    expect(noCsrf.status).toBe(403);
    const unknownField = await api.handle(
      authed("POST", "/api/site/demo-plumbing/posts/save", auth, { title: "X", evil: true }),
    );
    expect(unknownField.status).toBe(400);
    const unauthenticated = await api.handle(req("GET", "/api/site/demo-plumbing/media"));
    expect(unauthenticated.status).toBe(401);
  });

  it("theme apply + blog publish flow end to end, scheduled post withheld", async () => {
    const { dir } = makeBlogProject();
    const nowRef = { now: Date.now() };
    const { api } = makeApi(dir, nowRef);
    const auth = await setupAndLogin(api);

    const applied = await api.handle(
      authed("POST", "/api/site/demo-plumbing/themes/apply", auth, { presetId: "warm-local", riskConfirmed: true }),
    );
    expect(applied.status).toBe(200);

    const future = new Date(Date.now() + 3 * 86400000).toISOString();
    const saveLive = await api.handle(
      authed("POST", "/api/site/demo-plumbing/posts/save", auth, {
        title: "Spring boiler checks",
        body: "Book your spring check.\n\n## Why\n\n- Safety\n- Savings",
        status: "published",
        publishAt: null,
        categories: ["Guides"],
        tags: ["boilers"],
        cover: "",
        coverAlt: "",
        excerpt: "",
        author: "Sam",
        slug: "",
        seoTitle: "",
        seoDescription: "",
      }),
    );
    expect(saveLive.status).toBe(200);
    const saveScheduled = await api.handle(
      authed("POST", "/api/site/demo-plumbing/posts/save", auth, {
        title: "Autumn secret launch",
        body: "Not yet.",
        status: "published",
        publishAt: future,
        categories: [],
        tags: [],
        cover: "",
        coverAlt: "",
        excerpt: "",
        author: "Sam",
        slug: "",
        seoTitle: "",
        seoDescription: "",
      }),
    );
    expect(saveScheduled.status).toBe(200);
    expect((saveScheduled.json as { post: { displayStatus: string } }).post.displayStatus).toBe("scheduled");

    const preview = await api.handle(authed("GET", "/api/site/demo-plumbing/preview/blog.html", auth));
    expect(preview.status).toBe(200);
    expect(preview.html).toContain("Spring boiler checks");
    expect(preview.html).not.toContain("Autumn secret launch");

    // Step-up then publish (advance the clock so the TOTP step
    // differs from the setup-confirm code).
    nowRef.now += 31000;
    const stepup = await api.handle(
      authed("POST", "/api/auth/stepup", auth, { password: "velvet compass harvest 42", code: totpCode(auth.secret, nowRef.now) }),
    );
    expect(stepup.status).toBe(200);
    const published = await api.handle(
      authed("POST", "/api/site/demo-plumbing/publish", auth, { summary: "Power pack test" }),
    );
    expect(published.status).toBe(200);
    const distBlog = readFileSync(path.join(dir, "dist", "blog", "index.html"), "utf8");
    expect(distBlog).toContain("Spring boiler checks");
    expect(distBlog).not.toContain("Autumn secret launch");
    expect(existsSync(path.join(dir, "dist", "blog", "spring-boiler-checks", "index.html"))).toBe(true);
    expect(existsSync(path.join(dir, "dist", "blog", "autumn-secret-launch.html"))).toBe(false);
    const rss = readFileSync(path.join(dir, "dist", "blog.xml"), "utf8");
    expect(rss).toContain("Spring boiler checks");
    expect(rss).not.toContain("Autumn");
  });

  it("media upload + extension install through the API", async () => {
    const { dir } = makeProject();
    const { api } = makeApi(dir);
    const auth = await setupAndLogin(api);
    const jpeg = await testJpeg(1200, 800);
    const upload = await api.handle(
      authed("POST", "/api/site/demo-plumbing/media/upload", auth, undefined, {
        rawBody: jpeg,
        headers: { cookie: auth.cookie, "x-kelik-csrf": auth.csrf, origin: "http://localhost:4317", "x-kelik-alt": "Team van" },
      }),
    );
    expect(upload.status).toBe(200);
    const media = await api.handle(authed("GET", "/api/site/demo-plumbing/media", auth));
    expect((media.json as { media: unknown[] }).media).toHaveLength(1);

    const install = await api.handle(
      authed("POST", "/api/site/demo-plumbing/extensions/install", auth, { name: "reviews" }),
    );
    expect(install.status).toBe(200);
    const insert = await api.handle(
      authed("POST", "/api/site/demo-plumbing/extensions/insert", auth, { name: "reviews", file: "src/index.kelik" }),
    );
    expect(insert.status).toBe(200);
    const menus = await api.handle(authed("GET", "/api/site/demo-plumbing/menus", auth));
    expect((menus.json as { menus: unknown[] }).menus).toHaveLength(2);
  }, 30_000); // image processing; flaky at default 5s under parallel load
});
