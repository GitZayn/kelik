import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* Hosted Studio duplicate-entry audit: every screen panel is
 * reachable exactly once — a top tab button, an Appearance hub
 * card, or the Settings card for Site settings. No screen has
 * two entries and none is unreachable. */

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

describe("hosted Studio: one entry per screen", () => {
  it("Appearance hub screens have no top tab button", () => {
    for (const tab of ["themes", "headfooter", "theme-library", "site-editor"]) {
      expect(tabButtons, tab).not.toContain(tab);
      expect(htmlPanels, tab).toContain(tab); // panel kept
      expect(appearanceCards.map((c) => c.id), tab).toContain(tab);
    }
    expect(tabButtons).toContain("appearance");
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

  it("every panel is reachable exactly once", () => {
    const entries = [
      ...tabButtons,
      ...appearanceCards.map((c) => c.id),
      ...(app.includes('openStudioTab("sitesettings")') ? ["sitesettings"] : []),
    ];
    const panels = [...htmlPanels, ...siteToolScreens];
    for (const panel of panels) {
      expect(entries.filter((e) => e === panel), panel).toHaveLength(1);
    }
    for (const entry of entries) {
      expect(panels, entry).toContain(entry);
    }
  });

  it("Sections library and Links are Appearance cards; Site settings is a Settings card", () => {
    const byId = new Map(appearanceCards.map((c) => [c.id, c.label]));
    expect(byId.get("library")).toBe("Sections library");
    expect(byId.get("links")).toBe("Links");
    expect(byId.get("design")).toContain("Customizer");
    expect(byId.get("sitemenus")).toBe("Menus");
    expect(byId.get("widgets")).toBe("Widgets");
    expect(tabButtons).not.toContain("sitesettings");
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
    expect(html).toContain('data-tab="manage">Users, comments &amp; media<');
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

  it("honest labels: Data tables, Theme presets, Installed themes, Inbox & history", () => {
    expect(html).toContain('data-tab="data">Data tables<');
    expect(html).toContain('data-tab="api">API<');
    expect(html).not.toContain("Data &amp; API");
    const byId = new Map(appearanceCards.map((c) => [c.id, c.label]));
    expect(byId.get("themes")).toBe("Theme presets");
    expect(byId.get("theme-library")).toBe("Installed themes");
    expect(app).toContain("<strong>Theme presets</strong>");
    // Version history has no other home, so the tab says so.
    expect(html).toContain('data-tab="inbox">Inbox &amp; history<');
    expect(app).toContain("<h3>Form inbox (");
    expect(app).toContain("<h3>Version history (");
    for (const source of [html, app, siteTools]) {
      expect(source).not.toContain("Inbox & versions");
      expect(source).not.toContain("Theme library");
      expect(source.toLowerCase()).not.toContain("wordpress");
    }
  });
});
