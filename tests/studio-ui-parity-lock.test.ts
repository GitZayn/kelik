import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* Studio parity lock (Zain, 2026-12-13): localhost Studio
 * (editor/ui) and hosted Studio (studio/) are the same product —
 * same navigation, labels, features, look. A change in one must
 * land in the other in the same change. See
 * docs/STUDIO-PARITY-LOCK.md. If this test fails, fix the other
 * Studio; do not weaken the lock. */

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const editorAdmin = read("editor/ui/admin.js");
const hostedIndex = read("studio/index.html");
const buildStudio = read("scripts/build-studio.mjs");

/* Canonical navigation: one order, groups and labels, both Studios.
 * KNOWN_GAPS are defects to close, recorded honestly — a label may
 * only sit there with a reason, and the list must shrink. */
const CANONICAL_NAV = [
  "Dashboard", "My Sites", "Create Website", "Design ideas",
  "Edit", "Builder", "Posts", "Content types", "Pages", "Media",
  "Comments", "Form Inbox",
  "Theme presets", "Installed themes", "Site editor",
  "Customizer / Global Styles", "Menus", "Widgets",
  "Sections library", "Links", "Head & Footer",
  "Shop", "Booking",
  "Publish", "Extensions", "Database", "Live API", "Users",
  "Export / Import", "Admin", "Site settings", "Account & badge",
  /* Hosted-born screens, now in BOTH Studios, same labels/order. */
  "Forms", "SEO", "Data tables", "Site health",
  "Diagnostics", "QA", "Deploy plan", "Source",
];

const KNOWN_GAPS: Record<string, string[]> = {
  hosted: [],
  editor: [], // Forms/SEO/Data/Health/Diagnostics/QA/Deploy/Source landed editor-side
};

function editorNavLabels(): string[] {
  const nav = editorAdmin.match(/var NAV = \[([\s\S]*?)\];/)?.[1] ?? "";
  return [...nav.matchAll(/label: "([^"]+)"/g)].map((m) => m[1] as string);
}

function hostedNavLabels(): string[] {
  const sidebar = hostedIndex.match(/<nav class="side-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  return [...sidebar.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) =>
    (m[1] as string).replace(/&amp;/g, "&").trim(),
  );
}

describe("studio UI parity lock (localhost ≡ hosted)", () => {
  it("every canonical nav label is in BOTH Studios (minus recorded gaps)", () => {
    const editor = editorNavLabels();
    const hosted = hostedNavLabels();
    for (const label of CANONICAL_NAV) {
      if (!KNOWN_GAPS.editor.includes(label)) {
        expect(editor, `editor NAV missing "${label}"`).toContain(label);
      }
      if (!KNOWN_GAPS.hosted.includes(label)) {
        expect(hosted, `hosted sidebar missing "${label}"`).toContain(label);
      }
    }
  });

  it("neither Studio invents nav labels outside the canonical list", () => {
    for (const label of editorNavLabels()) {
      expect(CANONICAL_NAV, `editor-only nav label "${label}" — add it hosted-side + canonical, or remove`).toContain(label);
    }
    for (const label of hostedNavLabels()) {
      expect(CANONICAL_NAV, `hosted-only nav label "${label}" — add it editor-side + canonical, or remove`).toContain(label);
    }
  });

  it("shared UI module is byte-identical in both Studios", () => {
    expect(read("editor/ui/header-footer-builder-ui.js")).toBe(
      read("studio/header-footer-builder-ui.js"),
    );
    expect(read("editor/ui/live-api.js")).toBe(read("studio/live-api.js"));
  });

  it("build-studio ships every hosted UI file", () => {
    for (const name of [
      "index.html", "app.js", "admin-shell.js", "parity-screens.js",
      "parity-remaining.js", "site-tools.js", "studio.css",
      "builder.js", "builder.css", "header-footer-builder-ui.js", "live-api.js",
    ]) {
      expect(buildStudio, `build-studio.mjs must ship studio/${name}`).toContain(`"${name}"`);
    }
  });

  it("Builder offers BOTH layouts in both Studios: Inside Studio + Full page toggle", () => {
    // Zain: dono options — Builder inside Studio (sidebar visible)
    // AND Builder on its own full page, toggle in both Studios,
    // same labels, same remembered choice key.
    for (const label of ["Inside Studio", "Full page"]) {
      expect(editorAdmin, `editor Builder missing "${label}"`).toContain(label);
      expect(hostedIndex, `hosted Builder missing "${label}"`).toContain(label);
    }
    expect(editorAdmin).toContain('data-builder-mode');
    expect(hostedIndex).toContain('data-builder-mode="inside"');
    expect(hostedIndex).toContain('data-builder-mode="full"');
    expect(editorAdmin).toContain("kelik-builder-mode");
    expect(read("studio/admin-shell.js")).toContain("kelik-builder-mode");
    // Full page hides the sidebar only when chosen, never always.
    expect(read("editor/ui/admin.css")).toContain(".shell.builder-full .sidebar");
    expect(read("studio/studio.css")).toContain('[data-builder-mode="full"] .side-nav');
  });

  it("hosted sidebar order is the editor NAV order exactly", () => {
    const editor = editorNavLabels();
    const hosted = hostedNavLabels();
    // Exact count both sides (40), no duplicate or extra tabs.
    expect(editor).toHaveLength(40);
    expect(hosted).toHaveLength(40);
    expect(hosted).toEqual(editor);
    expect(editor).toEqual(CANONICAL_NAV);
  });

  it("hosted-born screens are real editor screens, not dead nav entries", () => {
    const parity = read("editor/ui/parity-remaining.js");
    for (const fn of [
      "renderForms", "renderSeo", "renderDataTables", "renderSiteHealth",
      "renderDiagnostics", "renderQa", "renderDeployPlan", "renderSource",
    ]) {
      expect(parity, `editor parity module missing ${fn}`).toContain(`function ${fn}(`);
      expect(editorAdmin, `editor shell does not route ${fn}`).toContain(`KelikParity.${fn}`);
    }
    // Same headings/actions as hosted, backed by the shared models.
    for (const label of [
      "Form builder", "Insert on current page", "Run test submission",
      "Fill missing canonical URLs", "Download sitemap.xml",
      "Confirm live facts", "Add deploy files to project", "Save source",
    ]) {
      expect(parity, `editor screen missing "${label}"`).toContain(label);
    }
    const api = read("src/editor/api.ts");
    expect(api).toContain('sub === "tools"');
    for (const op of [
      "seo-save", "seo-fill-canonicals", "form-insert", "form-test",
      "health-facts", "deploy-add-files", "source-save",
    ]) {
      expect(api, `editor API missing parity op ${op}`).toContain(`op === "${op}"`);
    }
  });

  it("hosted chrome matches localhost: brand in sidebar, View site + Publish topbar", () => {
    const sidebar = hostedIndex.match(/<nav class="side-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(sidebar).toContain("your websites, one home");
    expect(hostedIndex).toContain('id="viewSiteBtn"');
    expect(hostedIndex).toContain('id="topPublishBtn"');
    expect(hostedIndex).toContain('id="draftBadge"');
    for (const panel of ["tab-sites", "tab-create", "tab-extensions"]) {
      expect(hostedIndex, `hosted panel ${panel}`).toContain(`id="${panel}"`);
    }
    // Builder head + device labels match localhost.
    expect(hostedIndex).toContain("builder-head");
    expect(hostedIndex).toContain(">Computer<");
    expect(hostedIndex).toContain(">Phone<");
  });

  it("blank-dashboard guard: shell explains a failed app load instead of blank", () => {
    const shell = read("studio/admin-shell.js");
    expect(shell).toContain("Studio did not finish loading");
    expect(shell).toContain("__kelikBridge");
  });

  it("every hosted module import resolves (no partial-deploy blank Studio)", () => {
    for (const name of ["app.js", "site-tools.js", "parity-screens.js", "parity-remaining.js", "builder.js", "admin-shell.js"]) {
      const source = read(`studio/${name}`);
      for (const match of source.matchAll(/from\s+"(\.[^"]+)"/g)) {
        const target = join(root, "studio", match[1] as string);
        expect(existsSync(target), `${name} imports missing ${match[1]}`).toBe(true);
      }
    }
  });

  it("hosted dist copies match studio sources (no stale hosted build)", () => {
    for (const name of [
      "index.html", "app.js", "admin-shell.js", "parity-screens.js",
      "parity-remaining.js", "site-tools.js", "studio.css",
      "builder.js", "builder.css", "header-footer-builder-ui.js", "live-api.js",
    ]) {
      const dist = join(root, "studio/dist", name);
      if (!existsSync(dist)) continue; // dist is a build artefact
      expect(readFileSync(dist, "utf8"), `studio/dist/${name} is stale — rerun scripts/build-studio.mjs`).toBe(
        read(`studio/${name}`),
      );
    }
  });
});
