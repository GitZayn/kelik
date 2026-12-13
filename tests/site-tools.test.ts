/**
 * Site tools parity screens (shared model): sections/patterns
 * library, synced blocks, global styles/customizer, menus,
 * widget areas, site settings, permalinks/redirects. Both
 * Studios use these pure modules; editor Studio persists the
 * state in kelik.json `siteTools`, hosted Studio in project
 * state — same shape, tested here once.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  STARTER_PATTERNS,
  deletePattern,
  duplicatePattern,
  exportPatterns,
  importPatterns,
  insertPattern,
  listPatterns,
  savePattern,
  saveSectionAsPattern,
  validatePatternSource,
} from "../src/studio/patterns.js";
import {
  convertSectionToSynced,
  countSyncedUses,
  createSyncedBlock,
  deleteSyncedBlock,
  detachSyncedBlock,
  editSyncedBlockEverywhere,
  insertSyncedBlock,
  syncedUsage,
} from "../src/studio/synced-blocks.js";
import {
  GLOBAL_STYLES_DEFAULTS,
  applyGlobalStylesToSource,
  globalStylesContrastWarnings,
  globalStylesFromSource,
  validateGlobalStyles,
} from "../src/studio/global-styles.js";
import {
  SITE_MENUS_EMPTY,
  addMenuItem,
  applyMenusToSource,
  assignMenu,
  createMenu,
  flattenMenu,
  menuFromPages,
  moveMenuItem,
  normalizeMenuUrl,
  parseSiteMenus,
  validateMenuUrl,
  validateSiteMenus,
} from "../src/studio/site-menus.js";
import {
  WIDGET_AREAS_EMPTY,
  addWidget,
  applyWidgetsToSource,
  newWidget,
  validateWidgets,
} from "../src/studio/widgets.js";
import {
  SITE_SETTINGS_DEFAULTS,
  applySiteSettingsToSource,
  validateSiteSettings,
} from "../src/studio/site-settings.js";
import {
  addRedirect,
  deleteRedirect,
  permalinkFor,
  redirectOutputFiles,
  renamePagePermalink,
  resolveRedirect,
  validateRedirect,
} from "../src/studio/permalinks.js";
import {
  SITE_TOOLS_EMPTY,
  applyHomepageChoice,
  applySiteToolsToPages,
  parseSiteTools,
  siteToolsFromConfig,
  siteToolsIntoConfig,
  siteToolsSummary,
  validateSiteTools,
  type SiteToolsPage,
  type SiteToolsState,
} from "../src/studio/site-tools.js";

function page(title: string, body: string, extra = ""): string {
  return [
    `PAGE "${title}"`,
    "HEAD",
    `    TITLE "${title}"`,
    `    DESCRIPTION "${title} page"`,
    '    LANGUAGE "English"',
    "END HEAD",
    extra,
    "BODY",
    "    HEADER",
    '        TEXT "Acme"',
    "        NAV",
    "            LINK",
    '                TEXT "Home"',
    '                URL "index.html"',
    "            END",
    "        END",
    "    END",
    "    MAIN",
    body,
    "    END",
    "    FOOTER",
    '        TEXT "Copyright Acme"',
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const HOME = page("Home", '        H1 "Welcome"\n        SECTION\n            H2 "Offer"\n            P "Half price this week."\n        END');
const ABOUT = page("About", '        H1 "About us"\n        P "We are Acme."');

function errors(source: string): string[] {
  return compile(source).diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code} ${d.message}`);
}

describe("sections / patterns library", () => {
  it("starter packs cover hero, pricing, FAQ and CTA and compile clean", () => {
    const categories = new Set(STARTER_PATTERNS.map((p) => p.category));
    for (const needed of ["hero", "pricing", "faq", "cta"] as const) {
      expect(categories.has(needed)).toBe(true);
    }
    for (const pattern of STARTER_PATTERNS) {
      expect(validatePatternSource(pattern.source)).toEqual([]);
      const inserted = insertPattern(ABOUT, [], pattern.id, 1);
      expect(errors(inserted), pattern.id).toEqual([]);
    }
  });

  it("saves a section from a page, inserts it elsewhere, renames/duplicates/deletes", () => {
    let library = saveSectionAsPattern([], HOME, 2, { name: "Offer band" });
    expect(library).toHaveLength(1);
    expect(library[0]?.source).toContain("Half price this week.");
    const inserted = insertPattern(ABOUT, library, library[0]?.id as string, 1);
    expect(inserted).toContain("Half price this week.");
    expect(errors(inserted)).toEqual([]);
    library = duplicatePattern(library, library[0]?.id as string);
    expect(library).toHaveLength(2);
    expect(listPatterns(library, { query: "offer" }).length).toBeGreaterThanOrEqual(2);
    library = deletePattern(library, library[0]?.id as string);
    expect(library).toHaveLength(1);
  });

  it("rejects whole pages, includes and synced placements as patterns", () => {
    expect(validatePatternSource(HOME).length).toBeGreaterThan(0);
    expect(validatePatternSource('INCLUDE "partials/x.kelik"').length).toBeGreaterThan(0);
    expect(validatePatternSource('USE "SyncedPromo"').length).toBeGreaterThan(0);
    expect(() => savePattern([], { name: "Bad", source: "SECTION\n" })).toThrow();
  });

  it("exports and imports the library with fresh ids on clashes", () => {
    const library = savePattern([], { name: "Offer", source: 'SECTION\n    H2 "Offer"\nEND\n' });
    const json = exportPatterns(library);
    const merged = importPatterns(library, json);
    expect(merged).toHaveLength(2);
    expect(new Set(merged.map((p) => p.id)).size).toBe(2);
    expect(() => importPatterns([], "not json")).toThrow(/not a Kelik sections export/);
  });
});

describe("synced reusable blocks", () => {
  it("edit once updates every page carrying the block", () => {
    let library = createSyncedBlock([], {
      name: "Promo banner",
      source: 'SECTION\n    H2 "Spring offer"\n    P "Half price."\nEND\n',
    });
    const block = library[0] as NonNullable<(typeof library)[0]>;
    expect(block.component).toBe("SyncedPromoBanner");
    let pages = [
      { file: "index.kelik", source: insertSyncedBlock(HOME, block, 2) },
      { file: "about.kelik", source: insertSyncedBlock(ABOUT, block, 1) },
      { file: "plain.kelik", source: ABOUT },
    ];
    expect(syncedUsage(pages, block).placements).toBe(2);
    for (const p of pages.slice(0, 2)) {
      expect(errors(p.source)).toEqual([]);
      expect(compile(p.source).html).toContain("Spring offer");
    }
    const edited = editSyncedBlockEverywhere(
      pages,
      library,
      block.id,
      'SECTION\n    H2 "Summer offer"\n    P "Two for one."\nEND\n',
    );
    pages = edited.pages;
    library = edited.library;
    expect(edited.changed.sort()).toEqual(["about.kelik", "index.kelik"]);
    for (const p of pages.slice(0, 2)) {
      expect(compile(p.source).html).toContain("Summer offer");
      expect(compile(p.source).html).not.toContain("Spring offer");
      expect(errors(p.source)).toEqual([]);
    }
    expect(pages[2]?.source).toBe(ABOUT);
  });

  it("converts a section to synced, detaches, and deletes by detaching", () => {
    const converted = convertSectionToSynced([], HOME, 2, "Offer");
    expect(converted.pageSource).toContain('USE "SyncedOffer"');
    expect(compile(converted.pageSource).html).toContain("Half price this week.");
    const detached = detachSyncedBlock(converted.pageSource, converted.block);
    expect(countSyncedUses(detached, converted.block)).toBe(0);
    expect(detached).not.toContain("COMPONENT");
    expect(compile(detached).html).toContain("Half price this week.");
    expect(errors(detached)).toEqual([]);

    const deleted = deleteSyncedBlock(
      [{ file: "index.kelik", source: converted.pageSource }],
      converted.library,
      converted.block.id,
    );
    expect(deleted.library).toEqual([]);
    expect(compile(deleted.pages[0]?.source as string).html).toContain("Half price this week.");
  });
});

describe("global styles / customizer", () => {
  it("applies colours, fonts, heading sizes, button, spacing and identity", () => {
    const styles = {
      ...GLOBAL_STYLES_DEFAULTS,
      colours: { ...GLOBAL_STYLES_DEFAULTS.colours, brand: "#123456", background: "#FAFAF7", ink: "#222222" },
      fonts: { heading: "Poppins", body: "Arial" },
      headingSizes: { h1: "52px", h2: "34px", h3: "22px" },
      button: { background: "#123456", colour: "#FFFFFF", radius: "8px", padding: "12px 24px" },
      spacing: { containerWidth: "960px", sectionPadding: "48px 20px" },
      identity: { title: "Acme Ltd", tagline: "We fix things", logo: "assets/logo.png", logoAlt: "Acme logo" },
    };
    const { source, notes } = applyGlobalStylesToSource(HOME, styles);
    expect(errors(source)).toEqual([]);
    expect(source).toContain('BACKGROUND "#FAFAF7"');
    expect(source).toContain('SIZE "52px"');
    expect(source).toContain('WIDTH "960px"');
    expect(source).toContain('FONT "Poppins"');
    expect(source).toContain('SOURCE "google:Poppins:400,500,600,700"');
    expect(source).toContain('SOURCE "assets/logo.png"');
    expect(source).toContain('TEXT "Acme Ltd"');
    expect(notes.join(" ")).toMatch(/Google Fonts/);
    const readBack = globalStylesFromSource(source);
    expect(readBack.colours.background).toBe("#FAFAF7");
    expect(readBack.headingSizes.h1).toBe("52px");
    expect(readBack.fonts.heading).toBe("Poppins");
    // Re-applying is stable (no duplicated FONT declaration).
    const again = applyGlobalStylesToSource(source, styles).source;
    expect(again.match(/FONT "Poppins"/g)?.length).toBeLessThanOrEqual(4);
    expect(errors(again)).toEqual([]);
  });

  it("validates values and warns on low contrast", () => {
    const bad = {
      ...GLOBAL_STYLES_DEFAULTS,
      colours: { ...GLOBAL_STYLES_DEFAULTS.colours, brand: "blue" },
      identity: { title: "", tagline: "", logo: "assets/logo.png", logoAlt: "" },
    };
    const problems = validateGlobalStyles(bad);
    expect(problems.join(" ")).toMatch(/Brand colour/);
    expect(problems.join(" ")).toMatch(/alt text/);
    const lowContrast = {
      ...GLOBAL_STYLES_DEFAULTS,
      colours: { ...GLOBAL_STYLES_DEFAULTS.colours, ink: "#AAAAAA", background: "#FFFFFF" },
    };
    expect(globalStylesContrastWarnings(lowContrast).join(" ")).toMatch(/hard to read/);
  });
});

describe("menus screen model", () => {
  it("multiple menus, nested items, custom links, locations", () => {
    let state = createMenu(SITE_MENUS_EMPTY, "Main");
    state = createMenu(state, "Footer links");
    const main = state.menus[0]?.id as string;
    state = addMenuItem(state, main, { label: "Home", url: "index.html", kind: "page" });
    state = addMenuItem(state, main, { label: "Services", url: "services.html", kind: "page" });
    const services = state.menus[0]?.items[1]?.id as string;
    state = addMenuItem(state, main, { label: "Repairs", url: "repairs.html", parentId: services });
    state = addMenuItem(state, main, { label: "Call us", url: "tel:+441234567890" });
    state = assignMenu(state, "header", main);
    expect(validateSiteMenus(state)).toEqual([]);
    expect(flattenMenu(state.menus[0] as never).map((r) => r.depth)).toEqual([1, 1, 2, 1]);

    const { source } = applyMenusToSource(HOME, state);
    expect(source).toContain('ID "kelik-menu-header"');
    expect(source).toContain('TEXT "Repairs"');
    expect(source).toContain('URL "tel:+441234567890"');
    expect(errors(source)).toEqual([]);
    // Re-applying replaces the stamped block, never duplicates it.
    const again = applyMenusToSource(source, state).source;
    expect(again.match(/kelik-menu-header/g)).toHaveLength(1);
    // Unassigning removes only the stamped block.
    const cleared = applyMenusToSource(source, assignMenu(state, "header", null)).source;
    expect(cleared).not.toContain("kelik-menu-header");
  });

  it("moves items, enforces depth and safe urls, builds from pages", () => {
    let state = createMenu(SITE_MENUS_EMPTY, "Main");
    const main = state.menus[0]?.id as string;
    state = addMenuItem(state, main, { label: "A", url: "a.html" });
    state = addMenuItem(state, main, { label: "B", url: "b.html" });
    const b = state.menus[0]?.items[1]?.id as string;
    state = moveMenuItem(state, main, b, "indent");
    expect(state.menus[0]?.items[0]?.children[0]?.label).toBe("B");
    state = moveMenuItem(state, main, b, "outdent");
    expect(state.menus[0]?.items).toHaveLength(2);
    expect(() => addMenuItem(state, main, { label: "X", url: "javascript:alert(1)" })).toThrow(/not allowed/);
    const fromPages = menuFromPages("Pages", [
      { label: "Home", path: "index.html" },
      { label: "Thanks", path: "thanks.html", inMenu: false },
    ]);
    expect(fromPages.items).toHaveLength(1);
  });

  it("accepts '/' as the home address and never silently drops an added item", () => {
    // Regression: "menu add nahi ho raha" — an item typed with
    // address "/" (or an empty/spacey address) entered the
    // editor draft unvalidated, then parseSiteMenus dropped it
    // on Apply while the screen reported success.
    expect(validateMenuUrl("/")).toBeNull();
    expect(normalizeMenuUrl("/", "page", ["index.html", "about.html"])).toBe("index.html");
    let state = createMenu(SITE_MENUS_EMPTY, "Main");
    const main = state.menus[0]?.id as string;
    state = addMenuItem(state, main, { label: "Home", url: "/" });
    state = assignMenu(state, "header", main);
    expect(validateSiteMenus(state)).toEqual([]);
    expect(applyMenusToSource(HOME, state, ["index.html"]).source).toContain('URL "index.html"');

    // Invalid items survive parsing so validation can name the
    // problem instead of the item vanishing on save.
    const parsed = parseSiteMenus({
      menus: [{
        id: "main", name: "Main",
        items: [
          { id: "a", label: "Services", url: "", kind: "page", children: [] },
          { id: "b", label: "About Us", url: "about us.html", kind: "page", children: [] },
          { id: "c", label: "", url: "contact.html", kind: "page", children: [] },
        ],
      }],
      locations: { header: "main", footer: null, sidebar: null, mobile: null },
    });
    expect(parsed.menus[0]?.items).toHaveLength(3);
    const problems = validateSiteMenus(parsed).join(" ");
    expect(problems).toMatch(/Give the menu item an address/);
    expect(problems).toMatch(/needs a label/);
    expect(() => applyMenusToSource(HOME, parsed)).toThrow();
  });

  it("both Studios validate on Add and explain the Apply step", async () => {
    const { readFileSync } = await import("node:fs");
    const editor = readFileSync(new URL("../editor/ui/site-tools.js", import.meta.url), "utf8");
    const hosted = readFileSync(new URL("../studio/site-tools.js", import.meta.url), "utf8");
    // Editor Add item mirrors the shared model's validation.
    expect(editor).toContain("Give the menu item a label (up to 80 characters). Nothing was added");
    expect(editor).toContain("Give the menu a name (up to 80 characters). Nothing was added.");
    expect(editor).toContain("click Apply menus below to save it into every page");
    // Hosted Add already validated via addMenuItem; it now
    // gives the same Apply + missing-page guidance.
    expect(hosted).toContain("click Apply menus below to save it into every page");
    expect(editor).toContain("is not a page on this site yet");
    expect(hosted).toContain("is not a page on this site yet");
  });
});

describe("widget areas", () => {
  it("renders text/links/contact/menu widgets into stamped areas", () => {
    let menus = createMenu(SITE_MENUS_EMPTY, "Quick");
    menus = addMenuItem(menus, menus.menus[0]?.id as string, { label: "About", url: "about.html" });
    let widgets = { ...WIDGET_AREAS_EMPTY };
    const text = { ...newWidget("text"), title: "Opening hours", body: "Mon–Fri 9–5.\n\nSat 10–2." };
    const contact = { ...newWidget("contact"), title: "Contact", phone: "+44 1234 567890", email: "hi@acme.example", address: "1 High Street" };
    const menuWidget = { ...newWidget("menu"), title: "Quick links", menuId: menus.menus[0]?.id as string };
    widgets = addWidget(widgets, "sidebar", text);
    widgets = addWidget(widgets, "footer-1", contact);
    widgets = addWidget(widgets, "footer-2", menuWidget);
    expect(validateWidgets(widgets, menus)).toEqual([]);
    const { source } = applyWidgetsToSource(HOME, widgets, menus);
    expect(source).toContain('ID "kelik-widgets-sidebar"');
    expect(source).toContain('ID "kelik-widgets-footer-1"');
    expect(source).toContain("Opening hours");
    expect(source).toContain('URL "tel:+441234567890"');
    expect(source).toContain('URL "mailto:hi@acme.example"');
    expect(errors(source)).toEqual([]);
    const again = applyWidgetsToSource(source, widgets, menus).source;
    expect(again.match(/kelik-widgets-sidebar/g)).toHaveLength(1);
    const cleared = applyWidgetsToSource(source, WIDGET_AREAS_EMPTY, menus).source;
    expect(cleared).not.toContain("kelik-widgets-");
    expect(errors(cleared)).toEqual([]);
  });

  it("validates widget content", () => {
    let widgets = { ...WIDGET_AREAS_EMPTY };
    widgets = addWidget(widgets, "sidebar", { ...newWidget("image"), imageSrc: "assets/x.png" });
    expect(validateWidgets(widgets).join(" ")).toMatch(/alt text/);
  });
});

describe("site settings", () => {
  it("applies language and hide-from-search, and reverses cleanly", () => {
    const settings = { ...SITE_SETTINGS_DEFAULTS, language: "Welsh", hideFromSearch: true };
    expect(validateSiteSettings(settings)).toEqual([]);
    const hidden = applySiteSettingsToSource(HOME, settings);
    expect(hidden).toContain('LANGUAGE "Welsh"');
    expect(hidden).toContain("noindex,nofollow");
    expect(errors(hidden)).toEqual([]);
    const visible = applySiteSettingsToSource(hidden, { ...settings, hideFromSearch: false });
    expect(visible).not.toContain("noindex,nofollow");
    expect(validateSiteSettings({ ...settings, timezone: "London" }).join(" ")).toMatch(/Timezone/);
  });
});

describe("permalinks and redirects", () => {
  it("validates, flattens chains, refuses loops and shadowing", () => {
    let redirects = addRedirect([], { from: "old.html", to: "new.html" }, ["index.html", "new.html"]);
    redirects = addRedirect(redirects, { from: "older.html", to: "old.html" });
    // older → old was flattened straight to new.
    expect(resolveRedirect(redirects, "older.html")).toBe("new.html");
    expect(validateRedirect({ from: "index.html", to: "x.html", status: 301 }, [], ["index.html"]).join(" "))
      .toMatch(/live page/);
    expect(() => addRedirect(redirects, { from: "new.html", to: "older.html" })).toThrow(/loop|live/);
    expect(() => addRedirect([], { from: "a.html", to: "javascript:alert(1)" })).toThrow();
    redirects = deleteRedirect(redirects, redirects[0]?.id as string);
    expect(redirects).toHaveLength(1);
  });

  it("renaming a page rewrites links and records a 301", () => {
    const pages: SiteToolsPage[] = [
      { file: "index.kelik", path: "index.html", label: "Home", source: HOME.replace('URL "index.html"', 'URL "about.html"') },
      { file: "about.kelik", path: "about.html", label: "About", source: ABOUT },
    ];
    const renamed = renamePagePermalink(pages, [], "about.kelik", "About Us");
    expect(renamed.newPath).toBe("about-us.html");
    expect(renamed.pages[0]?.source).toContain('URL "about-us.html"');
    expect(renamed.redirects[0]).toMatchObject({ from: "about.html", to: "about-us.html", status: 301 });
    expect(() => renamePagePermalink(pages, [], "index.kelik", "home")).toThrow(/home page/);
  });

  it("publishes static redirect pages plus _redirects and redirects.json", () => {
    const redirects = addRedirect([], { from: "blog/old-post.html", to: "blog/new-post.html" });
    const files = redirectOutputFiles(redirects);
    expect(files["blog/old-post.html"]).toContain('rel="canonical" href="new-post/"');
    expect(files["blog/old-post.html"]).toContain("refresh");
    expect(files["_redirects"]).toContain("/blog/old-post.html  /blog/new-post/  301");
    expect(JSON.parse(files["redirects.json"] as string).redirects).toHaveLength(1);
    expect(permalinkFor("My Post", "date-postname", { blog: true, date: "2026-12-13" }))
      .toBe("blog/2026/12/my-post/");
    expect(permalinkFor("About", "postname")).toBe("about/");
  });
});

describe("site tools state (both Studios, one shape)", () => {
  it("round-trips through kelik.json and applies to every page", () => {
    let state: SiteToolsState = parseSiteTools(undefined);
    state = {
      ...state,
      patterns: savePattern([], { name: "Offer", source: 'SECTION\n    H2 "Offer"\nEND\n' }),
      settings: { ...state.settings, title: "Acme", hideFromSearch: false },
    };
    let menus = createMenu(state.menus, "Main");
    menus = addMenuItem(menus, menus.menus[0]?.id as string, { label: "Home", url: "index.html" });
    menus = assignMenu(menus, "header", menus.menus[0]?.id as string);
    state = { ...state, menus };
    const config = siteToolsIntoConfig({ name: "acme", entry: "index.kelik" }, state);
    const restored = siteToolsFromConfig(config);
    expect(restored.patterns).toHaveLength(1);
    expect(restored.menus.locations.header).toBe(menus.menus[0]?.id);
    expect(validateSiteTools(restored)).toEqual([]);
    expect(siteToolsSummary(restored).menus).toBe(1);

    const pages: SiteToolsPage[] = [
      { file: "index.kelik", path: "index.html", label: "Home", source: HOME },
      { file: "about.kelik", path: "about.html", label: "About", source: ABOUT },
    ];
    const applied = applySiteToolsToPages(pages, restored);
    for (const p of applied.pages) {
      expect(errors(p.source)).toEqual([]);
      expect(p.source).toContain('ID "kelik-menu-header"');
      const html = compile(p.source).html;
      expect(verifyDocument(html).ok).toBe(true);
    }
  });

  it("homepage choice swaps index.html with a redirect for the old address", () => {
    const pages: SiteToolsPage[] = [
      { file: "index.kelik", path: "index.html", label: "Home", source: HOME },
      { file: "landing.kelik", path: "landing.html", label: "Landing", source: ABOUT },
    ];
    const result = applyHomepageChoice(pages, [], "landing.kelik");
    expect(result.changed).toBe(true);
    expect(result.pages.find((p) => p.file === "landing.kelik")?.path).toBe("index.html");
    expect(result.pages.find((p) => p.file === "index.kelik")?.path).toBe("home.html");
    expect(result.redirects[0]).toMatchObject({ from: "landing.html", to: "index.html", status: 301 });
    expect(SITE_TOOLS_EMPTY.version).toBe(1);
  });

  it("untrusted JSON is coerced, never trusted", () => {
    const state = parseSiteTools({
      patterns: [{ id: "x", name: "Bad", source: 'USE "SyncedNope"' }, "junk"],
      redirects: [{ from: "a.html", to: "javascript:alert(1)" }],
      menus: { menus: "nope", locations: { header: "ghost" } },
      settings: { permalinkStructure: "evil", hideFromSearch: "yes" },
    });
    expect(state.patterns).toEqual([]);
    expect(state.redirects).toEqual([]);
    expect(state.menus.locations.header).toBeNull();
    expect(state.settings.permalinkStructure).toBe("postname");
    expect(state.settings.hideFromSearch).toBe(false);
  });
});

describe("editor Studio store layer + publish output", () => {
  it("applies behind the build gate, persists kelik.json, publishes redirects", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, readFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = (await import("node:path")).default;
    const { LocalStore } = await import("../src/editor/store.js");
    const { buildSite } = await import("../src/editor/publish.js");
    const { applySiteTools, getSiteTools } = await import("../src/studio/site-tools-store.js");

    const dir = mkdtempSync(path.join(tmpdir(), "kelik-site-tools-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "acme",
      entry: "src/index.kelik",
      pages: [
        { file: "src/index.kelik", path: "index.html", label: "Home" },
        { file: "src/about.kelik", path: "about.html", label: "About" },
      ],
    }, null, 2));
    writeFileSync(path.join(dir, "src/index.kelik"), HOME);
    writeFileSync(path.join(dir, "src/about.kelik"), ABOUT);

    const store = new LocalStore(dir);
    const before = getSiteTools(store);
    expect(before.pages).toHaveLength(2);
    expect(before.starterPatterns.length).toBeGreaterThanOrEqual(8);

    let menus = createMenu(before.state.menus, "Main");
    menus = addMenuItem(menus, menus.menus[0]?.id as string, { label: "About", url: "about.html" });
    menus = assignMenu(menus, "header", menus.menus[0]?.id as string);
    const state = {
      ...before.state,
      menus,
      redirects: addRedirect([], { from: "old-about.html", to: "about.html" }),
    };
    const view = await applySiteTools(store, state, {
      kind: "insert-pattern", patternId: "starter-faq-open", file: "src/about.kelik", atIndex: 1,
    });
    expect(view.state.menus.locations.header).toBe(menus.menus[0]?.id);
    const aboutSource = readFileSync(path.join(dir, "src/about.kelik"), "utf8");
    expect(aboutSource).toContain("Questions, answered");
    expect(aboutSource).toContain('ID "kelik-menu-header"');
    const config = JSON.parse(readFileSync(path.join(dir, "kelik.json"), "utf8")) as Record<string, unknown>;
    expect((config.siteTools as { redirects: unknown[] }).redirects).toHaveLength(1);

    const built = buildSite(store.project(), store.files());
    expect(built.ok).toBe(true);
    expect(built.files["old-about.html"]).toContain('rel="canonical" href="about/"');
    expect(built.files["_redirects"]).toContain("/old-about.html  /about/  301");

    // A refused apply leaves sources and kelik.json untouched.
    const badState = {
      ...view.state,
      globalStyles: {
        ...view.state.globalStyles,
        colours: { ...view.state.globalStyles.colours, brand: "not-a-colour" },
      },
    };
    await expect(applySiteTools(store, badState)).rejects.toThrow(/refused/);
    expect(readFileSync(path.join(dir, "src/about.kelik"), "utf8")).toBe(aboutSource);
  });
});
