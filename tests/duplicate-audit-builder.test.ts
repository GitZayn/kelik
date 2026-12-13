/**
 * Duplicate audit (Builder + parity screens): one home per
 * concept, honest scope labels, and a Ctrl+K palette that knows
 * every main screen once, under its current name.
 *
 * Scope labels: Builder classes / custom CSS / fonts are
 * this-page; whole-site design is Customizer / Global Styles;
 * templates + header/footer parts live in the Site editor
 * (Builder shows "Layout files" and points there). Theme
 * presets = built-in designs; Installed themes = install /
 * child / preview. Builder session history = "Session steps",
 * distinct from saved versions. Hosted booking screen is
 * "Booking & reminders"; the editor screen is reminders, so
 * "Booking reminders".
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const builder = readFileSync("studio/builder.js", "utf8");
const hosted = readFileSync("studio/parity-remaining.js", "utf8");
const editor = readFileSync("editor/ui/parity-remaining.js", "utf8");
const files = { builder, hosted, editor };

function paletteEntries(source: string): { label: string; href: string }[] {
  const block = source.slice(
    source.indexOf("EXTRA_COMMANDS = ["),
    source.indexOf("];", source.indexOf("EXTRA_COMMANDS = [")),
  );
  return [...block.matchAll(/label: "([^"]+)", group: "[^"]+", href: "([^"]+)"/g)]
    .map((m) => ({ label: m[1], href: m[2] }));
}

describe("duplicate audit — Builder labels", () => {
  it("scopes classes and custom CSS to this page, cross-linking whole-site design", () => {
    expect(builder).toContain("<h3>Classes (this page)</h3>");
    expect(builder).toContain("<h3>Custom CSS (this page)</h3>");
    expect(builder).toContain("Appearance → Customizer / Global Styles");
    expect(builder).not.toContain("Classes manager");
  });

  it("font library states page scope vs site fonts", () => {
    expect(builder).toContain("Font library");
    expect(builder).toMatch(/sets it on <strong>this page<\/strong>/);
    expect(builder).toContain("site-wide body and heading fonts");
  });

  it("templates panel is Layout files pointing at the Site editor", () => {
    expect(builder).toContain("<h3>Layout files</h3>");
    expect(builder).toContain("Open Site editor");
    expect(builder).not.toContain("<h3>Templates</h3>");
    expect(builder).not.toContain("Save template");
  });

  it("session history is Session steps, distinct from saved versions", () => {
    expect(builder).toContain("<h3>Session steps</h3>");
    expect(builder).not.toContain("<h3>History</h3>");
    expect(builder).toContain("Saved versions and rollback are separate");
  });
});

describe("duplicate audit — parity screens", () => {
  it("theme library is Installed themes in both Studios, presets pointed to", () => {
    for (const source of [hosted, editor]) {
      expect(source).toContain("Installed themes");
      expect(source).toContain("Appearance → Theme presets");
      expect(source).not.toContain('"Theme library"');
      expect(source).not.toContain("<h3>Theme library</h3>");
    }
  });

  it("booking naming is honest per Studio", () => {
    expect(hosted).toContain('label: "Booking & reminders"');
    expect(editor).toContain('label: "Booking reminders"');
    expect(editor).toContain('"Booking reminders"');
  });

  it("palette knows the main screens under current names, once each", () => {
    for (const source of [hosted, editor]) {
      const entries = paletteEntries(source);
      const labels = entries.map((e) => e.label);
      for (const label of [
        "Theme presets", "Installed themes", "Sections library",
        "Customizer / Global Styles", "Site editor", "Content types",
        "Edit media", "Links", "Site settings", "Settings",
      ]) {
        expect(labels, label).toContain(label);
      }
      // No duplicate labels inside the static list, and every
      // href is mapped to a real tab/view in the same file.
      expect(new Set(labels).size).toBe(labels.length);
      for (const entry of entries) {
        expect(source, entry.href).toContain(`"${entry.href}":`);
      }
      // Renamed base commands are deduped by href, Ctrl+K intact.
      expect(source).toContain("COMMAND_LABELS");
      expect(source).toMatch(/ctrlKey \|\| event\.metaKey/);
      expect(source).toContain('event.key.toLowerCase() === "k"');
    }
    // Hosted palette also reaches the Appearance hub; the old
    // duplicate "Dashboard home" entry is gone (base Dashboard
    // command already covers it).
    expect(paletteEntries(hosted).map((e) => e.label)).toContain("Appearance");
    expect(hosted).not.toContain('label: "Dashboard home"');
    // Editor palette covers dashboard/posts/media even before
    // the server bundle loads.
    const editorLabels = paletteEntries(editor).map((e) => e.label);
    for (const label of ["Dashboard", "Pages", "Posts", "Media library"]) {
      expect(editorLabels, label).toContain(label);
    }
  });

  it("no exact duplicate static ids or headings in the three files", () => {
    for (const [name, source] of Object.entries(files)) {
      const ids = [...source.matchAll(/\bid="([^"${]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, `${name} ids`).toBe(ids.length);
      const headings = [...source.matchAll(/<h[1-4][^>]*>([^<${}]{2,60})<\/h[1-4]>/g)]
        .map((m) => m[1].trim());
      expect(new Set(headings).size, `${name} headings`).toBe(headings.length);
    }
  });

  it("no competitor names in user-facing copy", () => {
    for (const source of Object.values(files)) {
      expect(source).not.toMatch(/wordpress|elementor|wix|squarespace|webflow|shopify/i);
    }
  });
});
