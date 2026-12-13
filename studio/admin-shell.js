/* Kelik Studio admin shell — the mature-CMS frame around the
 * existing screens. The sidebar is the one navigation: its buttons
 * are the same .tab-btn[data-tab] controls app.js already wires to
 * switchTab(), so every screen keeps exactly one entry. This file
 * only decides which surface is visible (full-width admin screen
 * vs the Builder layout), keeps the sidebar highlight + screen
 * title in sync however a screen was opened (sidebar, dashboard
 * card, Appearance hub card, top-bar QA/Deploy, phone viewbar),
 * and lands on the Dashboard like a CMS admin home. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* Screens reached from a hub card highlight their hub in the
 * sidebar and still get their own title. */
const HUB = {
  themes: "appearance", "theme-library": "appearance", design: "appearance",
  sitemenus: "appearance", widgets: "appearance", library: "appearance",
  headfooter: "appearance", "site-editor": "appearance", links: "appearance",
  sitesettings: "settings",
};
const TITLES = {
  dashboard: "Dashboard", pages: "Pages", posts: "Posts",
  "content-types": "Content types", "media-edit": "Edit media",
  appearance: "Appearance", themes: "Theme presets",
  "theme-library": "Installed themes", design: "Customizer / Global Styles",
  sitemenus: "Menus", widgets: "Widgets", library: "Sections library",
  headfooter: "Head & Footer", "site-editor": "Site editor", links: "Links",
  shop: "Shop & Team", booking: "Booking", forms: "Forms",
  inbox: "Inbox & history", manage: "Users, comments & media",
  seo: "SEO", database: "Database", data: "Data tables", api: "API",
  health: "Site health", settings: "Settings", sitesettings: "Site settings",
  diagnostics: "Diagnostics", qa: "QA", deploy: "Deploy plan", source: "Source",
};

let currentTab = null;

function setScreen(mode) {
  document.body.dataset.screen = mode;
  const builderBtn = $('[data-nav="builder"]');
  if (builderBtn) builderBtn.setAttribute("aria-current", mode === "builder" ? "page" : "false");
}

function showBuilder() {
  setScreen("builder");
  $$(".side-nav .tab-btn").forEach((btn) => btn.classList.remove("is-active"));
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
  $$(".side-nav .tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === hub;
    btn.classList.toggle("is-active", active);
    if (active && window.innerWidth <= 860) {
      const nav = btn.closest(".side-nav");
      if (nav) nav.scrollLeft = Math.max(0, btn.offsetLeft - 12);
    }
  });
  const title = $("#screenTitle");
  if (title) title.textContent = TITLES[tab] || "Studio";
  document.title = `${TITLES[tab] || "Studio"} — Kelik Studio`;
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

$('[data-nav="builder"]')?.addEventListener("click", showBuilder);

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
