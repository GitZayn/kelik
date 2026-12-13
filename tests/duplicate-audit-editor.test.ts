import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const admin = read("editor/ui/admin.js");
const siteTools = read("editor/ui/site-tools.js");

/* Duplicate audit (editor Studio): one nav entry per screen,
   no combined screen duplicating the Appearance group, and no
   two labels that read as the same thing. */
describe("editor duplicate audit", () => {
  it("has no combined Site tools nav or dispatch", () => {
    expect(admin).not.toContain('label: "Site tools"');
    expect(admin).not.toContain('id: "sitetools"');
    // Only a legacy redirect remains, landing on a single screen.
    expect(admin).toContain(
      'if (state.view === "sitetools") { state.view = "appearance-library"; renderShell(); return; }',
    );
    expect(siteTools).not.toContain("grouped under Site tools");
  });

  it("every former combined screen is reachable from its own nav entry", () => {
    for (const [id, label, tab] of [
      ["customizer", "Customizer / Global Styles", "design"],
      ["appearance-menus", "Menus", "menus"],
      ["appearance-widgets", "Widgets", "widgets"],
      ["appearance-library", "Sections library", "library"],
      ["appearance-links", "Links", "links"],
      ["site-settings", "Site settings", "settings"],
    ]) {
      expect(admin, id).toContain(`{ id: "${id}", label: "${label}"`);
      expect(admin, id).toContain(`state.view === "${id}"`);
      expect(admin, id).toContain(`initialTab: "${tab}"`);
    }
    // Appearance group carries library + links; System group
    // carries site settings next to the account screen.
    expect(admin).toContain(
      '{ id: "appearance-library", label: "Sections library", icon: "sections", group: "Appearance" }',
    );
    expect(admin).toContain(
      '{ id: "appearance-links", label: "Links", icon: "link", group: "Appearance" }',
    );
    expect(admin).toContain('group: "System"');
  });

  it("single-screen openings render no internal tab bar duplicating nav", () => {
    expect(siteTools).toContain("var single = !!helpers.initialTab;");
    expect(siteTools).toContain("if (!single) {");
    expect(siteTools).toContain('["library", "Sections library", renderLibrary]');
    expect(siteTools).not.toContain('["library", "Library", renderLibrary]');
  });

  it("theme screens have distinct names", () => {
    expect(admin).toContain('{ id: "themes", label: "Theme presets"');
    expect(admin).toContain('{ id: "theme-library", label: "Installed themes"');
    expect(admin).not.toContain('label: "Themes"');
    expect(admin).not.toContain('label: "Theme library"');
    expect(admin).toContain('h("h1", { text: "Theme presets" })');
  });

  it("Edit media opens from the Media screen, not a duplicate nav entry", () => {
    expect(admin).not.toContain('{ id: "media-edit", label: "Edit media"');
    expect(admin).toContain("Edit media — crop, rotate, resize");
    expect(admin).toContain('state.view = "media-edit"; renderShell();');
    // Dispatch stays so the screen itself is unchanged.
    expect(admin).toContain('state.view === "media-edit"');
  });

  it("Builder copy points at the real Publish screen", () => {
    expect(admin).not.toContain("live on the History screen");
    expect(admin).toContain(
      "Saved drafts and publish history live on the Publish screen.",
    );
    expect(admin).toContain('h("h3", { text: "Session steps" })');
  });

  it("nav labels are unique and copy names no competitor", () => {
    const labels = [...admin.matchAll(/\{ id: "[^"]+", label: "([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(labels.length).toBeGreaterThan(20);
    expect(new Set(labels).size).toBe(labels.length);
    expect(admin + siteTools).not.toMatch(
      /wordpress|elementor|wix|squarespace|webflow|shopify/i,
    );
  });
});
