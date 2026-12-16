import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* Zain: ek single word bhi difference nahi — localhost and
 * hosted Studio use the exact same headings, button words,
 * placeholders and clean URLs. Guard the canonical strings. */
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const editor = ["editor/ui/admin.js", "editor/ui/parity-remaining.js", "editor/ui/site-tools.js"].map(read).join("\n");
const hosted = ["studio/app.js", "studio/site-tools.js", "studio/parity-screens.js", "studio/parity-remaining.js", "studio/builder.js", "studio/index.html", "studio/admin-shell.js"].map(read).join("\n");

describe("studio exact words (localhost ≡ hosted)", () => {
  it("40 nav tabs both sides, same labels and order", () => {
    const nav = read("editor/ui/admin.js").match(/var NAV = \[([\s\S]*?)\];/)?.[1] ?? "";
    const editorLabels = [...nav.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]);
    const sidebar = read("studio/index.html").match(/<nav class="side-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const hostedLabels = [...sidebar.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => (m[1] as string).replace(/&amp;/g, "&").trim());
    expect(editorLabels).toHaveLength(40);
    expect(hostedLabels).toEqual(editorLabels);
  });

  it("no duplicate-screen titles or prefixed headings remain", () => {
    for (const bad of ["Users, comments & media", "Appearance — ", "Settings — Site settings", "Booking reminders", "Inbox & versions"]) {
      expect(editor, `editor still says "${bad}"`).not.toContain(bad);
      expect(hosted, `hosted still says "${bad}"`).not.toContain(bad);
    }
  });

  it("button words match the editor canonical labels", () => {
    for (const bad of ["Apply design to every page", "Apply menus to every page", "Apply widgets to every page", "Open site health", "Save selected section", "Make selected section synced", "Insert on Home"]) {
      expect(hosted, `hosted still says "${bad}"`).not.toContain(bad);
    }
    for (const good of ["Apply design", "Apply menus", "Apply widgets", "Open Site health"]) {
      expect(editor).toContain(good);
      expect(hosted).toContain(good);
    }
  });

  it("placeholders and clean URLs match", () => {
    for (const bad of ["Search blocks — try", "old-page.html", "new-page.html", "example.co.uk/index.html", "example.co.uk/contact.html", "Northgate Home Store"]) {
      expect(editor, `editor still shows "${bad}"`).not.toContain(bad);
      expect(hosted, `hosted still shows "${bad}"`).not.toContain(bad);
    }
    expect(editor).toContain("Search blocks — e.g. photo, price, form");
    expect(hosted).toContain("Search blocks — e.g. photo, price, form");
  });

  it("Live API heading is H1 in the byte-identical shared module", () => {
    expect(read("editor/ui/live-api.js")).toBe(read("studio/live-api.js"));
    expect(read("editor/ui/live-api.js")).toContain('el("h1", { text: "Live API" })');
  });
});

describe("drag Container into Section nests, highlights, selects (both Studios)", () => {
  it("canvas nest allows Container, keeps Section top-level, both Studios", () => {
    const editorAdmin = read("editor/ui/admin.js");
    const hostedBuilder = read("studio/builder.js");
    for (const src of [editorAdmin, hostedBuilder]) {
      expect(src).not.toContain('!== "container"');
      expect(src).toContain('!== "section"');
    }
    // Highlight the target section while dragging over it.
    expect(editorAdmin).toContain("builder-drop-highlight");
    expect(read("editor/ui/admin.css")).toContain(".builder-drop-highlight");
    expect(hostedBuilder).toContain("kelik-drop-into");
    expect(hostedBuilder).toContain("drop-into");
    expect(read("studio/studio.css")).toContain(".section-card.drop-into");
    // After the drop the new nested block is selected, not the section.
    expect(editorAdmin).toContain('selectedPath = path === "self" ? String(childIndex)');
    expect(hostedBuilder).toContain("selectElement(index, childPath)");
  });
});
