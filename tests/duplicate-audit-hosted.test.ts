import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* Hosted Studio duplicate-entry audit: the sidebar mirrors the
 * localhost editor Studio NAV exactly (same 40 entries, order,
 * groups, labels) and every entry opens its OWN screen —
 * Edit/Builder, Comments/Users, Admin/Account & badge and
 * Publish/Deploy plan are separate screens with canonical
 * headings, never one shared panel titled by the entry clicked. */

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const html = read("studio/index.html");
const app = read("studio/app.js");
const siteTools = read("studio/site-tools.js");
const shell = read("studio/admin-shell.js");
const editorAdmin = read("editor/ui/admin.js");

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
    const entries = [...nav.matchAll(/data-(?:tab|nav)="([^"]+)"[^>]*>([^<]+)</g)]
      .map((m) => `${m[2].replace(/&amp;/g, "&")} -> ${m[1]}`);
    expect(entries).toEqual([
      "Dashboard -> dashboard",
      "My Sites -> sites",
      "Create Website -> create",
      "Design ideas -> design-ideas",
      "Edit -> edit",
      "Builder -> builder",
      "Posts -> posts",
      "Content types -> content-types",
      "Pages -> pages",
      "Media -> media-edit",
      "Comments -> comments",
      "Form Inbox -> inbox",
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
      "Publish -> publish",
      "Extensions -> extensions",
      "Database -> database",
      "Live API -> api",
      "Users -> users",
      "Export / Import -> transfer",
      "Admin -> admin",
      "Site settings -> sitesettings",
      "Account & badge -> settings",
      "Forms -> forms",
      "SEO -> seo",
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
    expect(html).toContain('id="tab-sites"');
    expect(html).toContain('id="tab-extensions"');
    // Exact tab count both sides: 40 sidebar entries, labels and
    // order identical to the editor NAV — no duplicates, no extras.
    const editorNav = editorAdmin.match(/var NAV = \[([\s\S]*?)\];/)?.[1] ?? "";
    const editorLabels = [...editorNav.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]);
    const hostedLabels = entries.map((e) => e.split(" -> ")[0]);
    expect(editorLabels).toHaveLength(40);
    expect(hostedLabels).toHaveLength(40);
    expect(hostedLabels).toEqual(editorLabels);
    // No duplicate tab entries outside the sidebar: the phone
    // viewbar is a Builder panel switcher (Preview/Blocks/
    // Settings), and the top bar carries no QA/Deploy plan tabs.
    const viewbar = html.split('<nav class="viewbar"')[1].split("</nav>")[0];
    expect(viewbar).toContain("<span>Settings</span>");
    expect(viewbar).not.toContain("<span>Edit</span>");
    expect(viewbar).not.toContain("<span>Source</span>");
    expect(html).not.toContain('id="qaBtn"');
    expect(html).not.toContain('id="deployBtn"');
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

  it("every panel is reachable from the sidebar; no screen is shared", () => {
    const panels = [...htmlPanels, ...siteToolScreens];
    // No sidebar entry repeats a screen id (Builder is the one
    // canvas entry without a panel; Edit has its own panel).
    expect(new Set(tabButtons).size).toBe(tabButtons.length);
    expect(htmlPanels).not.toContain("manage");
    for (const panel of panels) {
      // The Appearance hub panel stays for deep links / command
      // palette; its cards are the Appearance sidebar group now.
      if (panel === "appearance") continue;
      const count = tabButtons.filter((t) => t === panel).length;
      expect(count, panel).toBe(1);
    }
    for (const entry of tabButtons) {
      expect(panels, entry).toContain(entry);
    }
    for (const panel of ["edit", "comments", "users", "admin", "settings", "publish", "deploy"]) {
      expect(htmlPanels, panel).toContain(panel);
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
    // Site settings is its own sidebar screen; Account & badge
    // no longer carries a duplicate teaser entry for it.
    expect(app).not.toContain('id="openSiteSettings"');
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

describe("hosted Studio: split duplicate screens", () => {
  const slice = (from: string, to: string) =>
    app.split(`function ${from}()`)[1].split(`function ${to}()`)[0];
  const comments = slice("renderComments", "renderUsers");
  const users = slice("renderUsers", "renderEdit");
  const edit = slice("renderEdit", "renderExtensions");
  const admin = slice("renderAdmin", "renderSettings");
  const account = slice("renderSettings", "renderSource");
  const publish = app.split("function publishProblemsCard()")[1].split("function renderDeploy()")[0];
  const deploy = app.split("function renderDeploy()")[1].split("function apiDocsFor")[0];

  it("canonical headings: nav label exactly, Create a website the one exception", () => {
    for (const title of [
      'comments: "Comments"', 'users: "Users"', 'admin: "Admin"',
      'settings: "Account & badge"', 'publish: "Publish"',
      'deploy: "Deploy plan"', 'edit: "Edit"', 'create: "Create a website"',
    ]) {
      expect(shell, title).toContain(title);
    }
    for (const source of [html, app, shell]) {
      expect(source).not.toContain("Users, comments & media");
      expect(source).not.toContain("Users, comments &amp; media");
    }
    expect(html).toContain('data-tab="comments"');
    expect(html).toContain('>Comments</button>');
    expect(html).toContain('data-tab="users"');
    expect(html).toContain('>Users</button>');
    expect(html).toContain('data-tab="admin"');
    expect(html).toContain('>Admin</button>');
    expect(html).toContain('data-tab="settings">Account &amp; badge<');
    expect(html).toContain('data-tab="publish"');
    expect(html).toContain('>Publish</button>');
    expect(html).toContain('data-tab="deploy">Deploy plan<');
    expect(html).toContain('data-tab="edit"');
    expect(html).toContain('>Edit</button>');
    expect(html).toContain('data-nav="builder">Builder<');
  });

  it("Comments is comments only; Users is users & roles only", () => {
    expect(comments).toContain("Visitor comments wait here for approval");
    expect(comments).toContain("Waiting: ${counts.pending}");
    expect(comments).toContain("Submit test comment");
    expect(comments).toContain("Moderation settings");
    expect(comments).toContain("Blocked words (comma separated, sent to spam)");
    expect(comments).toContain("Save settings");
    expect(comments).not.toContain("Users &amp; roles");
    expect(comments).not.toContain("<h3>Media</h3>");
    expect(comments).not.toContain("manageMedia");
    // Comment form defaults from the one live post store.
    expect(comments).toContain("hostedPostsLoad().posts[0]?.slug");
    expect(users).toContain("People who can sign in to this website's Studio");
    expect(users).toContain("<h3>Roles</h3>");
    expect(users).toContain("Invite a user");
    expect(users).not.toContain("Moderation settings");
    expect(users).not.toContain("<h3>Media</h3>");
    expect(users).not.toContain("Submit test comment");
  });

  it("Admin is lists/colours/business details; Account & badge is account/badge/safe", () => {
    expect(admin).toContain("Lists, colours and business details for this site");
    expect(admin).toContain('"Lists & prices"');
    expect(admin).toContain('"Colours"');
    expect(admin).toContain('"Business details"');
    expect(admin).toContain("No lists on this site yet");
    expect(admin).toContain("Brand colours");
    expect(admin).toContain("These details feed Google's business information");
    expect(admin).not.toContain("Verified badge");
    expect(account).toContain("<h3>Account</h3>");
    expect(account).toContain("<h3>Verified badge</h3>");
    expect(account).toContain("Show verified badge");
    expect(account).toContain("How Kelik keeps your site safe");
    expect(account).toContain("Email (SMTP)");
    expect(account).not.toContain("Lists & prices");
    expect(account).not.toContain("<h3>Site settings</h3>");
  });

  it("Publish is its own screen; Deploy plan keeps its steps and Open Publish", () => {
    expect(publish).toContain("Publishing rebuilds the site and runs Kelik's proof check");
    expect(publish).toContain("Suggestions");
    expect(publish).toContain("Site status");
    expect(publish).toContain("Publish now");
    expect(publish).toContain("<h3>History</h3>");
    expect(publish).toContain("<h3>Activity log</h3>");
    expect(publish).toContain("Putting this site on the internet");
    expect(publish).toContain("Go back to this");
    // Publish now really compiles/proof-checks, snapshots and
    // downloads the finished site — no fake live success.
    expect(publish).toContain("verifyPages(state.pages");
    expect(publish).toContain("finishedSiteZip()");
    expect(publish).toContain("Open Deploy plan");
    expect(deploy).toContain("The exact steps and files to put this website live");
    expect(deploy).toContain("Add deploy files to project");
    expect(deploy).toContain("Open Publish");
    expect(deploy).toContain('openStudioTab("publish")');
  });

  it("Edit is a classic block list, distinct from the Builder canvas", () => {
    expect(edit).toContain("Click any text or photo in the preview to change it");
    expect(edit).toContain("All text on this page");
    expect(edit).toContain("listSections(page.source)");
    expect(edit).toContain("setSectionText(");
    expect(edit).toContain("Open in Builder");
    expect(edit).toContain("Draft changes — not published");
  });

  it("My Sites, Extensions and Export/Import buttons match the editor", () => {
    const sites = html.split('id="tab-sites"')[1].split('id="tab-create"')[0];
    expect(sites).toContain('data-open-tab="edit">Edit<');
    expect(sites).toContain('data-open-tab="publish">Publish<');
    expect(sites).not.toContain(">Open<");
    expect(sites).not.toContain(">Builder<");
    expect(sites).not.toContain("Create Website");
    expect(sites).not.toContain("Import a website");
    const extensions = html.split('id="tab-extensions"')[1].split('id="tab-content-types"')[0];
    expect(extensions).toContain("Add ready-made sections — headers, pricing, reviews, forms and more");
    expect(extensions).toContain("Every install runs the full safety check");
    expect(html).toContain('id="transferExport">Download .zip<');
    expect(html).toContain('id="transferExportJson">Download .json<');
    expect(html).toContain('id="transferImport">Check import plan<');
    expect(read("studio/parity-remaining.js")).toContain("Open Site health");
  });

  it("clean URLs: no .html shown in Pages rows, preview title or permalinks", () => {
    expect(app).toContain("cleanDisplayPath(page.path)");
    expect(app).toContain("els.previewTitle.textContent = `${page.name} · ${cleanDisplayPath(page.path)}`");
    expect(app).toContain('URL "/contact/"');
    expect(app).not.toContain('URL "contact.html"');
    expect(app).not.toContain('URL "index.html"');
    expect(app).toContain("return `/blog/${(post.slug");
    // Internal filenames stay internal.
    expect(app).toContain('path: "index.html"');
  });

  it("site title/tagline/email are seeded and blank-synced from the project", () => {
    expect(app).toContain('title: "Bloom & Co. Florist"');
    expect(app).toContain('adminEmail: "hello@bloomandco.example"');
    expect(app).toContain("merged.projectName");
  });

  it("export/import is whole-site with legacy import, top bar and screen agree", () => {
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
