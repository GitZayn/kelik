/* Kelik Studio admin shell — the mature-CMS frame around the
 * existing screens. The sidebar mirrors the localhost editor
 * Studio NAV (same order, groups and labels); its buttons are
 * the same .tab-btn[data-tab] controls app.js already wires to
 * switchTab(), plus side buttons for the Builder canvas (Edit
 * and Builder are the one hosted canvas) and Create Website
 * (the brief modal). This file only decides which surface is
 * visible (full-width admin screen vs the Builder layout),
 * keeps the sidebar highlight + screen title in sync however a
 * screen was opened (sidebar, dashboard card, top-bar QA/Deploy,
 * phone viewbar), and lands on the Dashboard like a CMS admin
 * home. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* Every sidebar entry now opens its own screen directly, so no
 * screen highlights a hub. The one exception is the Appearance
 * hub panel itself (kept for deep links / command palette; it
 * has no sidebar entry — its cards are the Appearance group). */
const HUB = {};
const TITLES = {
  dashboard: "Dashboard", pages: "Pages", posts: "Posts",
  "content-types": "Content types", "media-edit": "Media",
  appearance: "Appearance", themes: "Theme presets",
  "theme-library": "Installed themes", design: "Customizer / Global Styles",
  sitemenus: "Menus", widgets: "Widgets", library: "Sections library",
  headfooter: "Head & Footer", "site-editor": "Site editor", links: "Links",
  shop: "Shop", booking: "Booking", forms: "Forms",
  inbox: "Form Inbox", manage: "Users, comments & media",
  seo: "SEO", database: "Database", data: "Data tables", api: "Live API",
  health: "Site health", settings: "Account & badge",
  sitesettings: "Site settings", transfer: "Export / Import",
  diagnostics: "Diagnostics", qa: "QA", deploy: "Deploy plan", source: "Source",
};

let currentTab = null;
/* One hosted screen can serve two sidebar entries (Comments and
 * Users both open manage; Admin and Account & badge both open
 * settings; Publish and Deploy plan both open deploy; Edit and
 * Builder are the one canvas). Remember which entry was clicked
 * so only that entry highlights and the title matches it. */
let preferredBtn = null;

function setScreen(mode) {
  document.body.dataset.screen = mode;
  const canvasBtns = $$('[data-nav="edit"], [data-nav="builder"]');
  const active = canvasBtns.includes(preferredBtn)
    ? preferredBtn
    : $('[data-nav="builder"]');
  canvasBtns.forEach((btn) =>
    btn.setAttribute("aria-current", mode === "builder" && btn === active ? "page" : "false"));
}

document.querySelector("#builderBack")?.addEventListener("click", () => showAdmin("dashboard"));

/* Builder layout: Inside Studio (sidebar visible) or Full page
 * (sidebar/topbar hidden, canvas gets the room). Both options,
 * same toggle as the localhost Studio; choice is remembered. */
const BUILDER_MODE_KEY = "kelik-builder-mode";
function setBuilderMode(mode) {
  const full = mode === "full";
  document.body.dataset.builderMode = full ? "full" : "inside";
  $$("[data-builder-mode]").forEach((btn) =>
    btn.setAttribute("aria-pressed", String((btn.dataset.builderMode === "full") === full)));
  try { localStorage.setItem(BUILDER_MODE_KEY, full ? "full" : "inside"); } catch { /* private mode */ }
  /* Canvas re-fits to the new width. */
  window.dispatchEvent(new Event("resize"));
}
$$("[data-builder-mode]").forEach((btn) =>
  btn.addEventListener("click", () => setBuilderMode(btn.dataset.builderMode)));
let savedBuilderMode = "inside";
try { savedBuilderMode = localStorage.getItem(BUILDER_MODE_KEY) || "inside"; } catch { /* private mode */ }
setBuilderMode(savedBuilderMode);
function showBuilder() {
  setScreen("builder");
  $$(".side-nav .tab-btn").forEach((btn) => {
    btn.classList.remove("is-active");
    btn.setAttribute("aria-selected", "false");
  });
  /* On narrow screens the Source view hides the Builder layout;
   * coming back to Builder must restore a Builder panel. */
  if (document.body.dataset.view === "source") {
    $('.view-btn[data-view="preview"]')?.click();
  }
}

function showAdmin(tab) {
  const changed = tab !== currentTab;
  currentTab = tab;
  setScreen("admin");
  document.querySelector(".bottom")?.classList.remove("collapsed");
  const hub = HUB[tab] || tab;
  const matches = $$(".side-nav .tab-btn").filter((btn) => btn.dataset.tab === hub);
  const activeBtn = matches.includes(preferredBtn) ? preferredBtn : matches[0];
  $$(".side-nav .tab-btn").forEach((btn) => {
    const active = btn === activeBtn;
    btn.classList.toggle("is-active", active);
    /* app.js switchTab marks every duplicate entry selected;
     * only the entry actually used is the current one. */
    btn.setAttribute("aria-selected", active ? "true" : "false");
    if (active && window.innerWidth <= 860) {
      const nav = btn.closest(".side-nav");
      if (nav) nav.scrollLeft = Math.max(0, btn.offsetLeft - 12);
    }
  });
  /* Shared screens take the clicked entry's label as the title
   * (Publish vs Deploy plan, Comments vs Users, Admin vs
   * Account & badge); otherwise the screen's own title. */
  const titleText = matches.length > 1 && activeBtn
    ? activeBtn.textContent.trim()
    : TITLES[tab] || "Studio";
  const title = $("#screenTitle");
  if (title) title.textContent = titleText;
  document.title = `${titleText} — Kelik Studio`;
  if (changed) document.querySelector(".bottom")?.scrollTo(0, 0);
}

/* Any panel becoming visible means an admin screen is active,
 * however it was opened. app.js switchTab() is the single door. */
function syncFromPanels() {
  const visible = $$(".tab-panel").find((panel) => !panel.hidden);
  if (visible) showAdmin(visible.id.replace(/^tab-/, ""));
}

const observer = new MutationObserver((records) => {
  if (records.some((r) => r.target.classList?.contains("tab-panel"))) syncFromPanels();
});
observer.observe(document.querySelector(".bottom"), {
  attributes: true, attributeFilter: ["hidden"], subtree: true,
});

/* Remember the sidebar entry used, before app.js switchTab()
 * (registered earlier) and the panel observer run. */
$$(".side-nav .tab-btn, .side-nav .side-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    preferredBtn = btn;
    /* Switching between two entries for the already-visible
     * screen (Comments → Users) changes no panel, so the
     * observer never fires — sync highlight/title directly. */
    const panel = btn.dataset.tab && document.getElementById(`tab-${btn.dataset.tab}`);
    if (panel && !panel.hidden) showAdmin(btn.dataset.tab);
  });
});

/* Edit and Builder are the one hosted canvas: editor Edit is
 * click-text-or-photo-in-the-preview, which is this canvas. */
$$('[data-nav="edit"], [data-nav="builder"]').forEach((btn) => {
  btn.addEventListener("click", showBuilder);
});

/* Create Website opens the same brief modal as the top bar
 * (answer questions, start blank, or build a theme). */
$('[data-nav="create"]')?.addEventListener("click", () => {
  $("#briefBtn")?.click();
});

/* Export / Import screen buttons run the top bar's whole-site
 * export/import — one implementation, two entries. */
$("#transferExport")?.addEventListener("click", () => $("#exportBtn")?.click());
$("#transferImport")?.addEventListener("click", () => $("#importBtn")?.click());

/* Phone/tablet viewbar: Preview/Blocks/Edit are Builder panels,
 * Source is an admin screen (app.js already switches to it). */
$$(".view-btn[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.view !== "source") showBuilder();
  });
});

/* Top-bar "More" menu closes after a choice or an outside click. */
const more = $(".top-more");
more?.addEventListener("click", (event) => {
  if (event.target.closest(".top-more-menu button")) more.open = false;
});
document.addEventListener("click", (event) => {
  if (more?.open && !more.contains(event.target)) more.open = false;
});

/* Land on the Dashboard (app.js boots into Diagnostics, which was
 * the old bottom-strip default). A ?tab= deep link wins. */
const wanted = new URLSearchParams(location.search).get("tab");
if (wanted && document.getElementById(`tab-${wanted}`)) {
  if (!window.__kelikBridge?.openTab(wanted)) syncFromPanels();
} else if (window.__kelikBridge?.openTab("dashboard")) {
  showAdmin("dashboard");
} else {
  syncFromPanels();
}
