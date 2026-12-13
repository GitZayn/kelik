import { describe, expect, it } from "vitest";
import {
  activityFeed,
  atAGlance,
  attentionTotal,
  createQuickDraft,
  defaultScreenOptions,
  deleteQuickDraft,
  fuzzyScore,
  helpTabs,
  listQuickDrafts,
  moveCommandSelection,
  parseScreenOptions,
  publishQuickDraft,
  quickDraftToPost,
  relativeTime,
  searchCommands,
  toggleWidget,
  toolbarItems,
  updateQuickDraft,
  visibleWidgets,
} from "../src/studio/dashboard.js";
import {
  addTerm,
  archivePermalink,
  createEntry,
  deleteEntry,
  emptyContentStore,
  entryPermalink,
  getEntry,
  listEntries,
  parseContentStore,
  registerContentType,
  registerTaxonomy,
  serialiseContentStore,
  termAndDescendants,
  termTree,
  updateEntry,
  validateEntryValues,
  validateFieldValue,
  type ContentStore,
} from "../src/studio/content-types.js";
import {
  applyEditToMetadata,
  cropForAspect,
  fitWithin,
  planMediaEdit,
  regenerateSizesList,
  sizedPath,
  validateMediaEdit,
} from "../src/studio/media-edit.js";
import {
  activateTheme,
  createChildTheme,
  deleteTheme,
  diffThemes,
  discardThemePreview,
  emptyThemeLibrary,
  installTheme,
  listThemes,
  parseThemeLibrary,
  previewTheme,
  resolveTheme,
  themeActivationWarning,
  updateChildTheme,
  validateThemeUpload,
} from "../src/studio/theme-library.js";
import {
  assignTemplate,
  clearTemplateAssignment,
  createSiteTemplate,
  editSiteTemplate,
  editTemplatePart,
  emptySiteEditorState,
  listSiteTemplates,
  listTemplateParts,
  parseSiteEditorState,
  resolveTemplate,
  revertSiteTemplate,
  revertTemplatePart,
  siteEditorFromProject,
} from "../src/studio/site-editor.js";
import { THEME_PRESETS, themeManifest } from "../src/studio/themes.js";

const NOW = new Date("2026-12-13T12:00:00Z");

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

describe("dashboard at a glance", () => {
  it("shows only supplied counts, cleaned, in fixed order", () => {
    const items = atAGlance({ posts: 3.9, pages: 5, pendingComments: 2, media: -4 });
    expect(items.map((i) => i.id)).toEqual(["pages", "posts", "media", "pendingComments"]);
    expect(items.find((i) => i.id === "posts")?.count).toBe(3);
    expect(items.find((i) => i.id === "media")?.count).toBe(0);
    expect(items.find((i) => i.id === "pendingComments")?.needsAttention).toBe(true);
    expect(items.find((i) => i.id === "pages")?.needsAttention).toBe(false);
  });

  it("attention total sums pending work only", () => {
    expect(attentionTotal({ pendingComments: 2, pendingOrders: 3, orders: 40 })).toBe(5);
    expect(attentionTotal({})).toBe(0);
  });
});

describe("dashboard activity feed", () => {
  it("sorts newest first, caps, labels and ages items", () => {
    const feed = activityFeed(
      [
        { id: "a", kind: "comment", title: "Old", at: "2026-12-10T12:00:00Z" },
        { id: "b", kind: "order", title: "New", at: "2026-12-13T11:59:30Z" },
        { id: "c", kind: "post-published", title: "Mid", at: "2026-12-13T09:00:00Z" },
        { id: "d", kind: "other", title: "Broken date", at: "not-a-date" },
      ],
      { limit: 3, now: NOW },
    );
    expect(feed.map((f) => f.id)).toEqual(["b", "c", "a"]);
    expect(feed[0]?.label).toBe("New order");
    expect(feed[0]?.when).toBe("just now");
    expect(feed[1]?.when).toBe("3 hours ago");
    expect(feed[2]?.when).toBe("3 days ago");
  });

  it("relativeTime falls back to the date for old events", () => {
    expect(relativeTime("2026-01-05T00:00:00Z", NOW)).toBe("2026-01-05");
    expect(relativeTime("junk", NOW)).toBe("");
  });
});

describe("dashboard quick drafts", () => {
  it("creates, lists newest first, updates and deletes", () => {
    const one = createQuickDraft({ title: "First", body: "Hello" }, { now: NOW, id: "q1" });
    const two = createQuickDraft(
      { title: "Second" },
      { now: new Date("2026-12-13T13:00:00Z"), id: "q2" },
    );
    expect(listQuickDrafts([one, two]).map((d) => d.id)).toEqual(["q2", "q1"]);
    const updated = updateQuickDraft([one], "q1", { body: "Changed" }, NOW);
    expect(updated[0]?.body).toBe("Changed");
    expect(deleteQuickDraft([one, two], "q1").map((d) => d.id)).toEqual(["q2"]);
    expect(() => createQuickDraft({ title: " ", body: " " })).toThrow(/empty quick draft/);
    expect(() => updateQuickDraft([one], "nope", { body: "x" })).toThrow(/no longer exists/);
  });

  it("publishes into the existing post shape with a unique slug", () => {
    const draft = createQuickDraft(
      { title: "Café Opening!", body: "We open on Monday.\n\nMore detail here." },
      { now: NOW, id: "q1" },
    );
    const asDraft = quickDraftToPost(draft, { author: "Zain", now: NOW });
    expect(asDraft.status).toBe("draft");
    expect(asDraft.slug).toBe("cafe-opening");
    expect(asDraft.excerpt).toBe("We open on Monday.");

    const { post, drafts } = publishQuickDraft([draft], "q1", {
      author: "Zain",
      existingSlugs: ["cafe-opening"],
      now: NOW,
    });
    expect(post.status).toBe("published");
    expect(post.slug).toBe("cafe-opening-2");
    expect(post.publishAt).toBeNull();
    expect(post.categories).toEqual([]);
    expect(drafts).toEqual([]);
  });
});

describe("dashboard screen options", () => {
  it("defaults hide welcome, toggle persists in the shape", () => {
    const defaults = defaultScreenOptions();
    expect(defaults.hidden).toContain("welcome");
    const shown = toggleWidget(defaults, "welcome");
    expect(shown.hidden).not.toContain("welcome");
    const hiddenAgain = toggleWidget(shown, "welcome", false);
    expect(hiddenAgain.hidden).toContain("welcome");
    expect(() => toggleWidget(defaults, "nope")).toThrow(/Unknown dashboard widget/);
  });

  it("parses persisted options tolerantly and gates by role", () => {
    const parsed = parseScreenOptions({ version: 1, hidden: ["activity", "bogus"], order: ["shop"] });
    expect(parsed.hidden).toEqual(["activity"]);
    expect(parsed.order[0]).toBe("shop");
    expect(parsed.order).toContain("at-a-glance");
    expect(parseScreenOptions("junk")).toEqual(defaultScreenOptions());

    const ownerWidgets = visibleWidgets(defaultScreenOptions(), "owner").map((w) => w.id);
    expect(ownerWidgets).toContain("shop");
    const subscriberWidgets = visibleWidgets(defaultScreenOptions(), "subscriber").map((w) => w.id);
    expect(subscriberWidgets).not.toContain("shop");
    expect(subscriberWidgets).not.toContain("quick-draft");
    expect(subscriberWidgets).toContain("at-a-glance");
  });
});

describe("dashboard help, toolbar and command palette", () => {
  it("help tabs cover overview, actions and keyboard", () => {
    const tabs = helpTabs("dashboard");
    expect(tabs.map((t) => t.id)).toEqual(["overview", "actions", "shortcuts"]);
    expect(helpTabs("anything-else").length).toBeGreaterThan(0);
  });

  it("toolbar is gated by role capabilities", () => {
    const owner = toolbarItems("owner").map((i) => i.id);
    expect(owner).toContain("new-page");
    expect(owner).toContain("orders");
    const subscriber = toolbarItems("subscriber").map((i) => i.id);
    expect(subscriber).toContain("view-site");
    expect(subscriber).not.toContain("new-post");
    expect(subscriber).not.toContain("orders");
  });

  it("fuzzy search ranks label matches and finds initials/subsequences", () => {
    expect(fuzzyScore("media", "Media library")).toBeGreaterThan(fuzzyScore("media", "Form inbox"));
    expect(fuzzyScore("ml", "Media library")).toBeGreaterThan(0);
    expect(fuzzyScore("xyz", "Media library")).toBe(-1);

    const results = searchCommands("media", { role: "owner" });
    expect(results[0]?.item.id).toBe("media");
    expect(results.map((r) => r.index)).toEqual(results.map((_, i) => i));

    const blog = searchCommands("blog", { role: "author" });
    expect(blog.some((r) => r.item.id === "posts")).toBe(true);

    const subscriber = searchCommands("", { role: "subscriber", limit: 50 });
    expect(subscriber.some((r) => r.item.id === "users")).toBe(false);
    expect(subscriber.some((r) => r.item.id === "view-site")).toBe(true);
  });

  it("keyboard selection wraps", () => {
    expect(moveCommandSelection(0, -1, 5)).toBe(4);
    expect(moveCommandSelection(4, 1, 5)).toBe(0);
    expect(moveCommandSelection(2, 1, 5)).toBe(3);
    expect(moveCommandSelection(0, 1, 0)).toBe(-1);
  });
});

/* ------------------------------------------------------------------ */
/* Content types                                                       */
/* ------------------------------------------------------------------ */

function propertyStore(): ContentStore {
  let store = emptyContentStore();
  store = registerTaxonomy(store, {
    slug: "areas",
    label: "Areas",
    hierarchical: true,
    terms: [
      { slug: "london", label: "London" },
      { slug: "croydon", label: "Croydon", parent: "london" },
      { slug: "leeds", label: "Leeds" },
    ],
  });
  store = registerContentType(store, {
    slug: "properties",
    label: "Properties",
    singular: "Property",
    supports: ["title", "body", "cover"],
    taxonomies: [
      "areas",
      {
        slug: "features",
        label: "Features",
        hierarchical: false,
        terms: [{ slug: "garden", label: "Garden" }],
      },
    ],
    fields: [
      { name: "price", label: "Price", type: "number", required: true, min: 0 },
      { name: "available_from", label: "Available from", type: "date" },
      { name: "kind", label: "Kind", type: "select", options: ["flat", "house"], defaultValue: "flat" },
      { name: "furnished", label: "Furnished", type: "bool" },
      { name: "tour_url", label: "Tour link", type: "url" },
      { name: "floorplan", label: "Floorplan", type: "media" },
      { name: "notes", label: "Notes", type: "text", maxLength: 20 },
    ],
  });
  return store;
}

describe("content types registration", () => {
  it("registers CPT with inline + named taxonomies", () => {
    const store = propertyStore();
    expect(store.types[0]?.taxonomies).toEqual(["areas", "features"]);
    expect(store.taxonomies.map((t) => t.slug)).toEqual(["areas", "features"]);
    expect(store.types[0]?.permalinkBase).toBe("properties");
  });

  it("refuses reserved slugs, duplicates, unknown taxonomies and bad fields", () => {
    const store = propertyStore();
    expect(() => registerContentType(store, { slug: "posts", label: "Posts" })).toThrow(/already used/);
    expect(() => registerContentType(store, { slug: "properties", label: "Again" })).toThrow(/already registered/);
    expect(() =>
      registerContentType(store, { slug: "team", label: "Team", taxonomies: ["nope"] }),
    ).toThrow(/not registered/);
    expect(() =>
      registerContentType(store, {
        slug: "team", label: "Team",
        fields: [{ name: "Bad Name", label: "Bad", type: "text" }],
      }),
    ).toThrow(/lowercase/);
    expect(() =>
      registerContentType(store, {
        slug: "team", label: "Team",
        fields: [{ name: "size", label: "Size", type: "select" }],
      }),
    ).toThrow(/at least one option/);
    // Nothing half-registered.
    expect(store.types).toHaveLength(1);
  });

  it("enforces flat vs hierarchical taxonomy rules and cycles", () => {
    const store = emptyContentStore();
    expect(() =>
      registerTaxonomy(store, {
        slug: "tags2", label: "Tags", hierarchical: false,
        terms: [
          { slug: "a", label: "A" },
          { slug: "b", label: "B", parent: "a" },
        ],
      }),
    ).toThrow(/flat list/);
    expect(() =>
      registerTaxonomy(store, {
        slug: "loop", label: "Loop", hierarchical: true,
        terms: [
          { slug: "a", label: "A", parent: "b" },
          { slug: "b", label: "B", parent: "a" },
        ],
      }),
    ).toThrow(/loop/);
    expect(() =>
      registerTaxonomy(store, {
        slug: "orphan", label: "Orphan", hierarchical: true,
        terms: [{ slug: "a", label: "A", parent: "ghost" }],
      }),
    ).toThrow(/does not exist/);
  });

  it("term tree and descendants follow the hierarchy", () => {
    const store = propertyStore();
    const areas = store.taxonomies[0] as NonNullable<(typeof store.taxonomies)[0]>;
    expect(termAndDescendants(areas, "london")).toEqual(["london", "croydon"]);
    const tree = termTree(areas);
    expect(tree.map((t) => t.slug)).toEqual(["leeds", "london"]);
    expect(tree.find((t) => t.slug === "london")?.children[0]?.depth).toBe(1);

    const withTerm = addTerm(store, "features", { slug: "parking", label: "Parking" });
    expect(withTerm.taxonomies[1]?.terms).toHaveLength(2);
    expect(() => addTerm(store, "features", { slug: "x", label: "X", parent: "garden" })).toThrow(/flat/);
  });
});

describe("custom field validation", () => {
  it("validates every field type", () => {
    expect(validateFieldValue({ name: "t", label: "T", type: "text", required: true }, "")).toMatch(/required/);
    expect(validateFieldValue({ name: "n", label: "N", type: "number", min: 1, max: 5 }, 9)).toMatch(/at most 5/);
    expect(validateFieldValue({ name: "n", label: "N", type: "number" }, "3")).toMatch(/must be a number/);
    expect(validateFieldValue({ name: "d", label: "D", type: "date" }, "2026-02-30")).toMatch(/real calendar/);
    expect(validateFieldValue({ name: "d", label: "D", type: "date" }, "2026-12-13")).toBeNull();
    expect(validateFieldValue({ name: "s", label: "S", type: "select", options: ["a"] }, "b")).toMatch(/one of/);
    expect(validateFieldValue({ name: "b", label: "B", type: "bool" }, "yes")).toMatch(/yes or no/);
    expect(validateFieldValue({ name: "u", label: "U", type: "url" }, "javascript:alert(1)")).toMatch(/refused/);
    expect(validateFieldValue({ name: "u", label: "U", type: "url" }, "https://example.com")).toBeNull();
    expect(validateFieldValue({ name: "m", label: "M", type: "media" }, "../secret.jpg")).toMatch(/media library/);
    expect(validateFieldValue({ name: "m", label: "M", type: "media" }, "assets/plan.jpg")).toBeNull();
  });

  it("normalises values, fills defaults, rejects unknown keys", () => {
    const store = propertyStore();
    const type = store.types[0] as NonNullable<(typeof store.types)[0]>;
    const ok = validateEntryValues(type, { price: 250000, notes: "  Sunny  " });
    expect(ok.ok).toBe(true);
    expect(ok.values).toEqual({ price: 250000, kind: "flat", notes: "Sunny" });
    const bad = validateEntryValues(type, { mystery: 1 });
    expect(bad.ok).toBe(false);
    expect(bad.problems.map((p) => p.where)).toContain("mystery");
    expect(bad.problems.map((p) => p.where)).toContain("price");
  });
});

describe("content entries CRUD, list and permalinks", () => {
  it("creates, reads, updates, deletes with slug uniqueness", () => {
    let store = propertyStore();
    const created = createEntry(
      store, "properties",
      {
        title: "Sunny Flat in Croydon",
        status: "published",
        values: { price: 250000, furnished: true },
        terms: { areas: ["croydon"], features: ["garden"] },
        author: "Zain",
      },
      { now: NOW, id: "e1" },
    );
    store = created.store;
    expect(created.entry.slug).toBe("sunny-flat-in-croydon");
    expect(getEntry(store, "properties", "e1")?.title).toContain("Sunny");
    expect(() =>
      createEntry(store, "properties", { title: "Sunny Flat in Croydon", values: { price: 1 } }),
    ).toThrow(/already uses the address/);
    expect(() =>
      createEntry(store, "properties", { title: "Bad", values: { price: -1 } }),
    ).toThrow(/at least 0/);
    expect(() =>
      createEntry(store, "properties", { title: "Bad", values: { price: 1 }, terms: { areas: ["ghost"] } }),
    ).toThrow(/does not exist/);

    const updated = updateEntry(store, "properties", "e1", { values: { price: 240000 } }, NOW);
    store = updated.store;
    expect(updated.entry.values.price).toBe(240000);
    expect(updated.entry.createdAt).toBe(created.entry.createdAt);

    store = deleteEntry(store, "properties", "e1");
    expect(store.entries).toEqual([]);
    expect(() => deleteEntry(store, "properties", "e1")).toThrow(/does not exist/);
  });

  it("lists with search, status and hierarchical term filter", () => {
    let store = propertyStore();
    store = createEntry(store, "properties", {
      title: "Croydon Flat", status: "published",
      values: { price: 10 }, terms: { areas: ["croydon"] },
    }, { now: NOW }).store;
    store = createEntry(store, "properties", {
      title: "Leeds House", status: "draft",
      values: { price: 20, kind: "house" }, terms: { areas: ["leeds"] },
    }, { now: NOW }).store;

    expect(listEntries(store, "properties")).toHaveLength(2);
    expect(listEntries(store, "properties", { status: "published" })).toHaveLength(1);
    expect(listEntries(store, "properties", { query: "leeds house" })).toHaveLength(1);
    // Filtering by the parent area includes the child term.
    expect(
      listEntries(store, "properties", { term: { taxonomy: "areas", slug: "london" } }),
    ).toHaveLength(1);
    expect(listEntries(store, "properties", { sort: "title" })[0]?.title).toBe("Croydon Flat");
  });

  it("archive and single permalinks honour the base and hasArchive", () => {
    let store = propertyStore();
    const type = store.types[0] as NonNullable<(typeof store.types)[0]>;
    expect(archivePermalink(type)).toBe("/properties/");
    const { entry } = createEntry(store, "properties", { title: "A Flat", values: { price: 1 } });
    expect(entryPermalink(type, entry)).toBe("/properties/a-flat/");

    store = registerContentType(store, {
      slug: "team", label: "Team", hasArchive: false, permalinkBase: "our-team",
    });
    const team = store.types[1] as NonNullable<(typeof store.types)[1]>;
    expect(archivePermalink(team)).toBeNull();
  });

  it("round-trips the persisted JSON shape and names problems", () => {
    const store = propertyStore();
    const parsed = parseContentStore(JSON.parse(serialiseContentStore(store)));
    expect(parsed.problems).toEqual([]);
    expect(parsed.store.types[0]?.slug).toBe("properties");
    expect(parseContentStore(null).store).toEqual(emptyContentStore());
    expect(parseContentStore(42).problems[0]?.message).toMatch(/not readable/);
  });
});

/* ------------------------------------------------------------------ */
/* Media edit                                                          */
/* ------------------------------------------------------------------ */

const IMAGE = { path: "assets/photo.jpg", width: 1600, height: 900, bytes: 500000 };

describe("media edit plans", () => {
  it("crops, rotates 90 and flips with correct output sizes", () => {
    const plan = planMediaEdit(IMAGE, [
      { op: "crop", x: 100, y: 50, width: 800, height: 600 },
      { op: "rotate", degrees: 90 },
      { op: "flip", axis: "horizontal" },
    ]);
    expect(plan.steps.map((s) => s.output)).toEqual([
      { width: 800, height: 600 },
      { width: 600, height: 800 },
      { width: 600, height: 800 },
    ]);
    expect(plan.final).toEqual({ width: 600, height: 800 });
    expect(plan.runtimeNote).toMatch(/pixels themselves/);
  });

  it("rotating by an arbitrary angle grows the canvas by the bounding box", () => {
    const plan = planMediaEdit({ path: "a.jpg", width: 100, height: 100 }, [
      { op: "rotate", degrees: 45 },
    ]);
    expect(plan.final).toEqual({ width: 141, height: 141 });
  });

  it("scales keeping shape from one side, and names stretching", () => {
    const plan = planMediaEdit(IMAGE, [{ op: "scale", width: 800 }]);
    expect(plan.final).toEqual({ width: 800, height: 450 });
    const stretched = planMediaEdit(IMAGE, [{ op: "scale", width: 800, height: 800 }]);
    expect(stretched.steps[0]?.instruction).toMatch(/stretches/);
  });

  it("refuses out-of-bounds crops, empty edits and wild upscales", () => {
    expect(validateMediaEdit(IMAGE, [{ op: "crop", x: 1500, y: 0, width: 200, height: 100 }])[0])
      .toMatch(/outside/);
    expect(validateMediaEdit(IMAGE, [])[0]).toMatch(/No edit/);
    expect(validateMediaEdit(IMAGE, [{ op: "scale", width: 99999 }])[0]).toMatch(/too large|blurry/);
    expect(validateMediaEdit({ path: "x.jpg", width: 0, height: 0 }, [{ op: "flip", axis: "vertical" }])[0])
      .toMatch(/size is unknown/);
    expect(() => planMediaEdit(IMAGE, [{ op: "rotate", degrees: 0 }])).toThrow(/angle/);
  });

  it("regenerates thumbnail/medium/large/full without upscaling", () => {
    const sizes = regenerateSizesList(IMAGE);
    expect(sizes.map((s) => s.name)).toEqual(["thumbnail", "medium", "large", "full"]);
    expect(sizes[0]).toMatchObject({ width: 150, height: 150, cropped: true, path: "assets/photo-150x150.jpg" });
    expect(sizes[1]).toMatchObject({ width: 300, height: 169 });
    expect(sizes[2]).toMatchObject({ width: 1024, height: 576 });
    expect(sizes[3]).toMatchObject({ width: 1600, height: 900, path: "assets/photo.jpg" });

    const small = regenerateSizesList({ path: "assets/tiny.png", width: 80, height: 40 });
    expect(small[0]).toMatchObject({ width: 40, height: 40 });
    expect(small[2]).toMatchObject({ width: 80, height: 40 }); // never upscaled
    expect(sizedPath("noext", { width: 10, height: 10 })).toBe("noext-10x10");
    expect(fitWithin({ width: 1600, height: 900 }, { width: 300, height: 300 }))
      .toEqual({ width: 300, height: 169 });
  });

  it("cropForAspect centres on the focal point and clamps", () => {
    expect(cropForAspect(IMAGE, "1:1")).toEqual({ op: "crop", x: 350, y: 0, width: 900, height: 900 });
    expect(cropForAspect(IMAGE, "16:9")).toEqual({ op: "crop", x: 0, y: 0, width: 1600, height: 900 });
    const left = cropForAspect(IMAGE, 1, { x: 0, y: 0.5 });
    expect(left.x).toBe(0);
    expect(() => cropForAspect(IMAGE, "wide")).toThrow(/aspect ratio/);
  });

  it("applies a plan to metadata, keeping other fields and history", () => {
    const entry = { ...IMAGE, alt: "A photo", folder: "team", editHistory: ["Earlier edit."] };
    const plan = planMediaEdit(IMAGE, [{ op: "scale", width: 800 }]);
    const updated = applyEditToMetadata(entry, plan, { now: NOW, newBytes: 120000 });
    expect(updated).toMatchObject({ width: 800, height: 450, alt: "A photo", folder: "team", bytes: 120000 });
    expect(updated.editedAt).toBe(NOW.toISOString());
    expect(updated.editHistory).toHaveLength(2);
    expect(() => applyEditToMetadata({ ...IMAGE, path: "other.jpg" }, plan)).toThrow(/different image/);
  });
});

/* ------------------------------------------------------------------ */
/* Theme library                                                       */
/* ------------------------------------------------------------------ */

const BUILT_INS = THEME_PRESETS;
const ACTIVE = BUILT_INS[0] as NonNullable<(typeof BUILT_INS)[0]>;

function validManifest(name = "My Theme") {
  return { ...themeManifest(ACTIVE), name };
}

describe("theme upload validation and install", () => {
  it("accepts a valid manifest and installs without activating", () => {
    const state = emptyThemeLibrary(ACTIVE.id);
    const upload = {
      manifest: validManifest(),
      files: [
        { name: "my-theme/kelik-theme.json", bytes: 900 },
        { name: "my-theme/preview.jpg", bytes: 40000 },
      ],
    };
    expect(validateThemeUpload(upload)).toEqual([]);
    const { state: next, theme } = installTheme(state, BUILT_INS, upload);
    expect(theme.id).toBe("imported-my-theme");
    expect(next.activeId).toBe(ACTIVE.id);
    expect(listThemes(next, BUILT_INS).some((t) => t.source === "uploaded")).toBe(true);
    // Second install of the same name gets a numbered id.
    const again = installTheme(next, BUILT_INS, upload);
    expect(again.theme.id).toBe("imported-my-theme-2");
  });

  it("refuses executable files, traversal, missing manifest and unsafe content", () => {
    const state = emptyThemeLibrary(ACTIVE.id);
    expect(validateThemeUpload({
      manifest: validManifest(),
      files: [{ name: "kelik-theme.json" }, { name: "evil.js" }],
    }).join(" ")).toMatch(/run code/);
    expect(validateThemeUpload({
      manifest: validManifest(),
      files: [{ name: "../kelik-theme.json" }],
    }).join(" ")).toMatch(/unsafe path/);
    expect(validateThemeUpload({
      manifest: validManifest(),
      files: [{ name: "readme.txt" }],
    }).join(" ")).toMatch(/No kelik-theme\.json/);
    expect(validateThemeUpload({
      manifest: { ...validManifest(), name: "<script>alert(1)</script>" },
    }).join(" ")).toMatch(/script or external/);
    expect(validateThemeUpload({ manifest: { kelikTheme: 2 } }).length).toBeGreaterThan(3);
    expect(() =>
      installTheme(state, BUILT_INS, { manifest: { nope: true } }),
    ).toThrow(/refused/);
    expect(state.uploaded).toEqual([]);
  });
});

describe("child themes", () => {
  it("merges overrides over the parent, recursively", () => {
    let state = emptyThemeLibrary(ACTIVE.id);
    const child = createChildTheme(state, BUILT_INS, {
      name: "Brand tweak",
      parentId: ACTIVE.id,
      overrides: { palette: { brand: "#123456" }, radius: "4px", layout: { h1Size: "72px" } },
    }, { now: NOW });
    state = child.state;
    const resolved = resolveTheme(state, BUILT_INS, child.child.id);
    expect(resolved.palette.brand).toBe("#123456");
    expect(resolved.palette.paper).toBe(ACTIVE.palette.paper);
    expect(resolved.radius).toBe("4px");
    expect(resolved.layout.h1Size).toBe("72px");
    expect(resolved.layout.containerWidth).toBe(ACTIVE.layout.containerWidth);

    const grandchild = createChildTheme(state, BUILT_INS, {
      name: "Tweak two", parentId: child.child.id, overrides: { radius: "8px" },
    });
    const resolved2 = resolveTheme(grandchild.state, BUILT_INS, grandchild.child.id);
    expect(resolved2.palette.brand).toBe("#123456");
    expect(resolved2.radius).toBe("8px");

    const updated = updateChildTheme(state, BUILT_INS, child.child.id, { radius: "12px" });
    expect(resolveTheme(updated, BUILT_INS, child.child.id).radius).toBe("12px");
    expect(resolveTheme(updated, BUILT_INS, child.child.id).palette.brand).toBe(ACTIVE.palette.brand);
  });

  it("refuses bad overrides, missing parents and loops", () => {
    const state = emptyThemeLibrary(ACTIVE.id);
    expect(() =>
      createChildTheme(state, BUILT_INS, {
        name: "Bad", parentId: ACTIVE.id, overrides: { palette: { brand: "red; }" } },
      }),
    ).toThrow(/hex colour/);
    expect(() =>
      createChildTheme(state, BUILT_INS, { name: "Bad", parentId: "ghost" }),
    ).toThrow(/not in this site's library/);

    const loopy = {
      ...emptyThemeLibrary(ACTIVE.id),
      children: [
        { id: "child-a", name: "A", parentId: "child-b", overrides: {}, createdAt: NOW.toISOString() },
        { id: "child-b", name: "B", parentId: "child-a", overrides: {}, createdAt: NOW.toISOString() },
      ],
    };
    expect(() => resolveTheme(loopy, BUILT_INS, "child-a")).toThrow(/loop/);
  });

  it("delete refuses the active theme and parents of children", () => {
    let state = emptyThemeLibrary(ACTIVE.id);
    const installed = installTheme(state, BUILT_INS, { manifest: validManifest() });
    state = installed.state;
    const child = createChildTheme(state, BUILT_INS, {
      name: "Kid", parentId: installed.theme.id,
    });
    state = child.state;
    expect(() => deleteTheme(state, installed.theme.id)).toThrow(/depend/);
    expect(() => deleteTheme(state, ACTIVE.id)).toThrow(/active|built in/);
    const withoutChild = deleteTheme(state, child.child.id);
    expect(deleteTheme(withoutChild, installed.theme.id).uploaded).toEqual([]);
  });
});

describe("theme preview and activation", () => {
  it("previews on a copy with a diff summary; discard restores", () => {
    const other = BUILT_INS[1] as NonNullable<(typeof BUILT_INS)[1]>;
    const state = emptyThemeLibrary(ACTIVE.id);
    const preview = previewTheme(state, BUILT_INS, other.id);
    expect(preview.state.activeId).toBe(other.id);
    expect(state.activeId).toBe(ACTIVE.id); // original untouched
    expect(preview.diff.length).toBeGreaterThan(0);
    expect(preview.summary[0]).toMatch(/Previewing/);
    expect(preview.summary.join(" ")).toMatch(/Nothing is live yet/);
    expect(discardThemePreview(preview)).toEqual(state);
    expect(diffThemes(ACTIVE, ACTIVE)).toEqual([]);
  });

  it("activation needs confirmation and carries the English risk warning", () => {
    const other = BUILT_INS[1] as NonNullable<(typeof BUILT_INS)[1]>;
    const state = emptyThemeLibrary(ACTIVE.id);
    const warning = themeActivationWarning(state, BUILT_INS, other.id);
    expect(warning).toMatch(/restyles the whole website/);
    expect(warning).toMatch(/only goes live when you publish/);

    const refused = activateTheme(state, BUILT_INS, other.id);
    expect(refused.ok).toBe(false);
    expect(refused.state.activeId).toBe(ACTIVE.id);
    expect(refused.warning).toBe(warning);

    const done = activateTheme(state, BUILT_INS, other.id, { confirmed: true });
    expect(done.ok).toBe(true);
    expect(done.state.activeId).toBe(other.id);
    expect(parseThemeLibrary(done.state, ACTIVE.id).activeId).toBe(other.id);
    expect(parseThemeLibrary("junk", ACTIVE.id).activeId).toBe(ACTIVE.id);
  });
});

/* ------------------------------------------------------------------ */
/* Site editor                                                         */
/* ------------------------------------------------------------------ */

describe("site editor templates and parts", () => {
  it("seeds every template kind and the core parts", () => {
    const state = emptySiteEditorState();
    expect(listSiteTemplates(state).map((t) => t.kind)).toEqual([
      "home", "single", "archive", "page", "404", "search", "index",
    ]);
    expect(listTemplateParts(state).map((p) => p.kind)).toEqual(["header", "footer", "sidebar"]);
    expect(state.templates.every((t) => t.seeded)).toBe(true);
  });

  it("discovers real partials and layouts from project files", () => {
    const state = siteEditorFromProject({
      "src/layout.kelik": 'LAYOUT "main"\nBODY\n    SLOT "content"\nEND BODY\n',
      "src/partials/header.kelik": 'HEADER\n    H2 "Real header"\nEND HEADER\n',
      "src/partials/footer.kelik": 'FOOTER\n    P "Real footer"\nEND FOOTER\n',
      "src/index.kelik": 'PAGE "Home"\nBODY\n    H1 "Hi"\nEND BODY\nEND PAGE\n',
    });
    const header = listTemplateParts(state).find((p) => p.kind === "header");
    expect(header?.seeded).toBe(false);
    expect(header?.file).toBe("src/partials/header.kelik");
    expect(header?.source).toContain("Real header");
    const index = listSiteTemplates(state).find((t) => t.kind === "index");
    expect(index?.seeded).toBe(false);
    expect(index?.source).toContain("SLOT");
  });

  it("edits parts and templates with risk warnings, refusing empty/script", () => {
    const state = emptySiteEditorState();
    const edited = editTemplatePart(state, "part-header", 'HEADER\n    H2 "New"\nEND HEADER\n', NOW);
    expect(edited.part.seeded).toBe(false);
    expect(edited.warning).toMatch(/every page/);
    expect(state.parts[0]?.seeded).toBe(true); // original untouched

    const tpl = editSiteTemplate(state, "template-single", 'SECTION\n    H1 "Post"\nEND SECTION\n', NOW);
    expect(tpl.warning).toMatch(/draft/);
    expect(() => editTemplatePart(state, "part-header", "   ")).toThrow(/empty/);
    expect(() => editSiteTemplate(state, "template-page", "<script>x</script>")).toThrow(/script/);
    expect(() => editTemplatePart(state, "nope", "HEADER\nEND HEADER")).toThrow(/does not exist/);
  });

  it("creates custom templates with unique ids", () => {
    const state = emptySiteEditorState();
    const one = createSiteTemplate(state, { kind: "archive", name: "Grid archive" }, NOW);
    const two = createSiteTemplate(one.state, { kind: "archive", name: "Grid archive" }, NOW);
    expect(one.template.id).toBe("template-archive-grid-archive");
    expect(two.template.id).toBe("template-archive-grid-archive-2");
  });
});

describe("site editor assignment, resolution and revert", () => {
  it("resolves page > post type > kind > index fallback", () => {
    let state = emptySiteEditorState();
    const custom = createSiteTemplate(state, { kind: "archive", name: "Grid" }, NOW);
    state = custom.state;

    expect(resolveTemplate(state, { kind: "single" }).template.id).toBe("template-single");
    expect(resolveTemplate(state, {}).via).toBe("index-fallback");

    state = assignTemplate(state, { kind: "templateKind", templateKind: "archive" }, custom.template.id);
    expect(resolveTemplate(state, { kind: "archive" }).template.id).toBe(custom.template.id);

    state = assignTemplate(state, { kind: "postType", postType: "properties" }, "template-single");
    const byType = resolveTemplate(state, { postType: "properties", kind: "archive" });
    expect(byType).toMatchObject({ via: "postType" });
    expect(byType.template.id).toBe("template-single");

    state = assignTemplate(state, { kind: "page", page: "about" }, "template-page");
    expect(resolveTemplate(state, { page: "about", postType: "properties" }).via).toBe("page");

    state = clearTemplateAssignment(state, { kind: "page", page: "about" });
    expect(resolveTemplate(state, { page: "about", postType: "properties" }).via).toBe("postType");
    expect(() => assignTemplate(state, { kind: "page", page: "x" }, "ghost")).toThrow(/does not exist/);
  });

  it("reverts templates and parts to the starter versions", () => {
    let state = emptySiteEditorState();
    state = editSiteTemplate(state, "template-404", 'SECTION\n    H1 "Gone"\nEND SECTION\n', NOW).state;
    state = assignTemplate(state, { kind: "templateKind", templateKind: "404" }, "template-404");
    const reverted = revertSiteTemplate(state, "template-404");
    const tpl = reverted.state.templates.find((t) => t.id === "template-404");
    expect(tpl?.seeded).toBe(true);
    expect(tpl?.source).toContain("Page not found");
    expect(reverted.state.assignments["kind:404"]).toBe("template-404");
    expect(reverted.warning).toMatch(/starter version/);

    const editedPart = editTemplatePart(state, "part-footer", 'FOOTER\n    P "Mine"\nEND FOOTER\n', NOW).state;
    const partBack = revertTemplatePart(editedPart, "part-footer");
    expect(partBack.state.parts.find((p) => p.id === "part-footer")?.seeded).toBe(true);
  });

  it("parses persisted state, reseeding what is missing", () => {
    const state = emptySiteEditorState();
    const parsed = parseSiteEditorState(JSON.parse(JSON.stringify(state)));
    expect(parsed.templates).toHaveLength(7);
    const sparse = parseSiteEditorState({
      version: 1,
      templates: [{ id: "template-home", kind: "home", name: "Home", source: "SECTION\nEND SECTION\n", seeded: false, updatedAt: NOW.toISOString() }],
      parts: [],
      assignments: { "page:about": "template-home", "page:ghost": "missing" },
    });
    expect(sparse.templates).toHaveLength(7);
    expect(sparse.parts.map((p) => p.kind)).toEqual(["header", "footer", "sidebar"]);
    expect(sparse.assignments).toEqual({ "page:about": "template-home" });
    expect(parseSiteEditorState(null).templates).toHaveLength(7);
  });
});
