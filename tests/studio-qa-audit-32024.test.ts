import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { atAGlance, toolbarItems } from "../src/studio/dashboard.js";

/* QA audit 2026-12-14 (3.20.24, both Studios walked desktop +
 * 390px): dashboard "Open" buttons whose href carries a filter
 * ("#/posts?status=draft", "#/shop/orders?status=pending") or a
 * sub-path ("#/shop/products") were missing from the href→screen
 * maps, so they silently landed back on the Dashboard in BOTH
 * Studios. Hosted sidebar entries for Create/Edit and the whole
 * Appearance group had no icon. Editor field() labels were not
 * associated with their controls, the editor tab title never
 * followed the screen, and an unknown editor view rendered a
 * blank panel. These tests lock the fixes. */

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const hostedScreens = read("studio/parity-remaining.js");
const editorScreens = read("editor/ui/parity-remaining.js");
const hostedIndex = read("studio/index.html");
const hostedCss = read("studio/studio.css");
const adminShell = read("studio/admin-shell.js");
const editorAdmin = read("editor/ui/admin.js");

function mapKeys(source: string, startMarker: string): Set<string> {
  const start = source.indexOf(startMarker);
  expect(start, `map ${startMarker} exists`).toBeGreaterThan(-1);
  const block = source.slice(start, source.indexOf("};", start));
  return new Set([...block.matchAll(/"(#\/[^"]*)":/g)].map((m) => m[1] as string));
}

describe("studio QA audit fixes (3.20.24)", () => {
  it("every dashboard href resolves to a screen in BOTH Studios", () => {
    const counts = {
      pages: 1, posts: 1, draftPosts: 1, scheduledPosts: 1, media: 1,
      comments: 1, pendingComments: 1, products: 1, orders: 1,
      pendingOrders: 1, formSubmissions: 1, bookings: 1, users: 1,
    };
    const hrefs = [
      ...atAGlance(counts).map((i) => i.href),
      ...toolbarItems("owner").map((i) => i.href),
    ].filter((h) => h.startsWith("#/"));
    expect(hrefs.length).toBeGreaterThan(10);
    const hosted = mapKeys(hostedScreens, "const tabFor");
    const editor = mapKeys(editorScreens, "var TAB_FOR_HREF");
    for (const href of hrefs) {
      const base = href.split("?")[0] as string;
      expect(hosted, `hosted dashboard map missing ${base} (from ${href})`).toContain(base);
      expect(editor, `editor dashboard map missing ${base} (from ${href})`).toContain(base);
    }
    // Filter hrefs must be matched on their path part, both sides.
    expect(hostedScreens).toContain('String(href || "").split("?")[0]');
    expect(editorScreens).toContain('String(href || "").split("?")[0]');
  });

  it("dashboard Media/Themes entries open the screens they name", () => {
    // Hosted "#/media" opened the manage (Comments/Users) panel;
    // editor "#/themes" opened Installed themes, not Theme presets.
    expect(hostedScreens).toContain('"#/media": "media-edit"');
    expect(editorScreens).toContain('"#/themes": "themes"');
  });

  it("every hosted sidebar entry has an icon (parity with editor NAV icons)", () => {
    const sidebar = hostedIndex.match(/<nav class="side-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const entries = [...sidebar.matchAll(/data-(tab|nav)="([^"]+)"/g)];
    expect(entries.length).toBeGreaterThan(30);
    for (const [, kind, value] of entries) {
      expect(
        hostedCss,
        `hosted sidebar ${kind}="${value}" has no --icon rule`,
      ).toMatch(new RegExp(`\\.side-nav \\[data-${kind}="${value}"\\]\\s*\\{\\s*--icon:`));
    }
  });

  it("tab title follows the screen in both Studios, Builder included", () => {
    expect(adminShell).toContain('document.title = `${label} — Kelik Studio`');
    expect(editorAdmin).toContain('document.title = (activeNav');
    expect(editorAdmin).toContain('activeNav.label');
  });

  it("editor field() associates its label with the control", () => {
    expect(editorAdmin).toContain("labelEl.htmlFor = control.id");
    expect(editorAdmin).toContain('"kelik-field-" + fieldSeq');
  });

  it("hosted Database endpoint input has an accessible name", () => {
    expect(read("studio/app.js")).toContain('id="dbEndpoint" type="url" aria-label=');
  });

  it("unknown editor view falls back to the Dashboard, never a blank panel", () => {
    expect(editorAdmin).toContain('state.view = "dashboard";\n    renderShell();');
  });
});
