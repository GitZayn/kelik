import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* Hosted Studio duplicate-entry audit: the sidebar mirrors the
 * localhost editor Studio NAV (same order, groups, labels).
 * Every screen panel is reachable from the sidebar; the only
 * shared screens are the ones serving two editor entries
 * (Comments/Users, Admin/Account & badge, Publish/Deploy plan).
 * My Sites and Extensions have no hosted screen yet and must
 * not appear as dead buttons. */

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const html = read("studio/index.html");
const app = read("studio/app.js");
const siteTools = read("studio/site-tools.js");

const tabButtons = [...html.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]);
const htmlPanels = [...html.matchAll(/id="tab-([^"]+)"/g)].map((m) => m[1]);
const cardsBlock = app.split("const cards = [")[1].split("];")[0];
const appearanceCards = [...cardsBlock.matchAll(/\["([a-z-]+)", "([^"]+)",/g)]
  .map((m) => ({ id: m[1], label: m[2] }));
const siteToolScreens = [...siteTools.matchAll(/\{ id: "([a-z]+)", label:/g)]
  .map((m) => m[1]);

describe("hosted Studio: sidebar mirrors editor NAV", () => {
  it("sidebar entries match editor order, groups and labels", () => {
    const nav = html.split('<nav class="side-nav"')[1].split("</nav>")[0];
    const entries = [...nav.matchAll(/data-(?:tab|nav)="([^"]+)">([^<]+)</g)]
      .map((m) => `${m[2].replace(/&amp;/g, "&")} -> ${m[1]}`);
    expect(entries).toEqual([
      "Dashboard -> dashboard",
      // My Sites: no hosted screen yet — omitted, not a dead button.
      "Create Website -> create",
      "Edit -> edit",
      "Builder -> builder",
      "Posts -> posts",
      "Content types -> content-types",
      "Pages -> pages",
      "Media -> media-edit",
      "Comments -> manage",
      "Form Inbox -> inbox",
      "Forms -> forms",
      "SEO -> seo",
      "Theme presets -> themes",
      "Installed themes -> theme-library",
      "Site editor -> site-editor",
      "Customizer / Global Styles -> design",
      "Menus -> sitemenus",
      "Widgets -> widgets",
      "Sections library -> library",
      "Links -> links",
      "Head & Footer -> headfooter",
      "Shop -> shop",
      "Booking -> booking",
      "Publish -> deploy",
      // Extensions: no hosted screen yet — omitted, not a dead button.
      "Database -> database",
      "Live API -> api",
      "Users -> manage",
      "Export / Import -> transfer",
      "Admin -> settings",
      "Site settings -> sitesettings",
      "Account & badge -> settings",
      "Data tables -> data",
      "Site health -> health",
      "Diagnostics -> diagnostics",
      "QA -> qa",
      "Deploy plan -> deploy",
      "Source -> source",
    ]);
    for (const group of ["Content", "Appearance", "Commerce", "System"]) {
      expect(nav).toContain(`<p class="side-group-label">${group}</p>`);
    }
    expect(nav).not.toContain(">My Sites<");
    expect(nav).not.toContain(">Extensions<");
  });

  it("site-tools injects panels only, never tab buttons", () => {
    expect(siteTools).not.toContain("tab-btn");
    expect(siteTools).not.toContain("dataset.tab");
    expect(siteToolScreens).toEqual([
      "library", "design", "sitemenus", "widgets", "sitesettings", "links",
    ]);
    // Panels are still created for switchTab, renderers registered.
    expect(siteTools).toContain("panel.id = `tab-${screen.id}`");
    expect(siteTools).toContain("window.__kelikSiteToolsScreens");
  });

  it("every panel is reachable from the sidebar; only shared screens repeat", () => {
    const panels = [...htmlPanels, ...siteToolScreens];
    for (const panel of panels) {
      // The Appearance hub panel stays for deep links / command
      // palette; its cards are the Appearance sidebar group now.
      if (panel === "appearance") continue;
      const count = tabButtons.filter((t) => t === panel).length;
      expect(count, panel).toBe(["manage", "settings", "deploy"].includes(panel) ? 2 : 1);
    }
    for (const entry of tabButtons) {
      expect(panels, entry).toContain(entry);
    }
  });

  it("Appearance screens and Site settings are sidebar entries; hub cards kept", () => {
    const byId = new Map(appearanceCards.map((c) => [c.id, c.label]));
    expect(byId.get("library")).toBe("Sections library");
    expect(byId.get("links")).toBe("Links");
    expect(byId.get("design")).toContain("Customizer");
    expect(byId.get("sitemenus")).toBe("Menus");
    expect(byId.get("widgets")).toBe("Widgets");
    for (const tab of ["themes", "theme-library", "site-editor", "design",
      "sitemenus", "widgets", "library", "links", "headfooter", "sitesettings"]) {
      expect(tabButtons, tab).toContain(tab);
    }
    expect(tabButtons).not.toContain("appearance");
    expect(app).toContain('id="openSiteSettings"');
    expect(app).toContain('openStudioTab("sitesettings")');
  });

  it("opening a screen does not depend on a tab button existing", () => {
    expect(app).toContain("function openStudioTab(name) {\n  return switchTab(name);");
    // switchTab hides every panel except the target (site-tools
    // panels included) and dispatches registered renderers.
    expect(app).toContain('document.querySelectorAll(".tab-panel")');
    expect(app).toContain("window.__kelikSiteToolsScreens?.[name]?.()");
    expect(app).toContain("openTab: openStudioTab");
  });
});

describe("hosted Studio: merged duplicates", () => {
  it("Users, comments & media has no duplicate Posts or Export/Import section", () => {
    const manage = app.split("function renderManage()")[1].split("function collectSiteBundle")[0];
    expect(manage).not.toContain("<h3>Posts</h3>");
    expect(manage).not.toContain("Export / Import");
    expect(manage).not.toContain("manageExport");
    expect(manage).not.toContain("blog/posts.json");
    expect(manage).toContain("Users &amp; roles");
    expect(manage).toContain("Comments (");
    expect(manage).toContain("<h3>Media</h3>");
    expect(html).toContain('data-tab="manage">Comments<');
    expect(html).toContain('data-tab="manage">Users<');
    // Comment form defaults from the one live post store.
    expect(manage).toContain("hostedPostsLoad().posts[0]?.slug");
  });

  it("top bar is the single export/import entry, whole-site with legacy import", () => {
    expect(html).toContain('id="exportBtn"');
    expect(html).toContain('id="importBtn"');
    expect(html).toContain('accept=".zip,application/zip,application/json,.json"');
    expect(app).toContain("siteBundleToZip(collectSiteBundle())");
    expect(app).toContain("importSiteBundle(siteBundleFromZip(bytes))");
    expect(app).toContain('parsed.format === "kelik-site"');
    expect(app).toContain("deserializeProject(text)"); // older pages-only exports
  });

  it("honest labels: Data tables, Theme presets, Installed themes, Form Inbox", () => {
    expect(html).toContain('data-tab="data">Data tables<');
    expect(html).toContain('data-tab="api">Live API<');
    expect(html).not.toContain("Data &amp; API");
    const byId = new Map(appearanceCards.map((c) => [c.id, c.label]));
    expect(byId.get("themes")).toBe("Theme presets");
    expect(byId.get("theme-library")).toBe("Installed themes");
    expect(app).toContain("<strong>Theme presets</strong>");
    // Sidebar label matches the editor NAV; version history
    // still lives on the same screen.
    expect(html).toContain('data-tab="inbox">Form Inbox<');
    expect(app).toContain("<h3>Form inbox (");
    expect(app).toContain("<h3>Version history (");
    for (const source of [html, app, siteTools]) {
      expect(source).not.toContain("Inbox & versions");
      expect(source).not.toContain("Theme library");
      expect(source.toLowerCase()).not.toContain("wordpress");
    }
  });
});
