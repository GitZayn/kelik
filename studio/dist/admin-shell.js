/* Kelik Studio admin shell — the mature-CMS frame around the
 * existing screens. The sidebar mirrors the localhost editor
 * Studio NAV exactly (same 39 entries, order, groups and
 * labels); every entry opens its own screen through the same
 * .tab-btn[data-tab] controls app.js wires to switchTab(),
 * except Builder, which opens the canvas. Edit, Comments,
 * Users, Admin, Account & badge, Publish and Deploy plan are
 * separate screens with their own headings, as on localhost.
 * This file only decides which surface is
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
  dashboard: "Dashboard", sites: "My Sites", create: "Create a website",
  extensions: "Extensions", pages: "Pages", posts: "Posts",
  "content-types": "Content types", "media-edit": "Media",
  appearance: "Appearance", themes: "Theme presets",
  "theme-library": "Installed themes", design: "Customizer / Global Styles",
  sitemenus: "Menus", widgets: "Widgets", library: "Sections library",
  headfooter: "Head & Footer", "site-editor": "Site editor", links: "Links",
  shop: "Shop", booking: "Booking", forms: "Forms",
  inbox: "Form Inbox", comments: "Comments", users: "Users",
  seo: "SEO", database: "Database", data: "Data tables", api: "Live API",
  health: "Site health", admin: "Admin", settings: "Account & badge",
  edit: "Edit", publish: "Publish",
  sitesettings: "Site settings", transfer: "Export / Import",
  diagnostics: "Diagnostics", qa: "QA", deploy: "Deploy plan", source: "Source",
};

let currentTab = null;
/* Every sidebar entry opens its own screen, so the clicked
 * entry and the visible panel always agree. preferredBtn is
 * kept only so the Builder canvas entry highlights correctly
 * however the canvas was opened. */
let preferredBtn = null;

function setScreen(mode) {
  document.body.dataset.screen = mode;
  const builderBtn = $('[data-nav="builder"]');
  if (builderBtn) {
    builderBtn.setAttribute("aria-current", mode === "builder" ? "page" : "false");
    builderBtn.classList.toggle("is-active", mode === "builder");
  }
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
  const label = "Builder";
  document.title = `${label} — Kelik Studio`;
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
  const activeBtn = matches[0] || null;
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
  /* Canonical heading: the nav label exactly (the one
   * exception is Create Website -> "Create a website"). */
  const titleText = TITLES[tab] || "Studio";
  if (tab === "sites") syncMySiteCard();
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

/* Builder is the canvas; Edit is its own classic screen. */
$$('[data-nav="builder"]').forEach((btn) => {
  btn.addEventListener("click", showBuilder);
});

/* Create Website is a full screen (tab-create) like the
 * localhost Studio; its cards run the brief modal modes. */

/* Export / Import screen buttons are wired in app.js (Download
 * .zip / Download .json / Check import plan, editor wording). */

/* Phone/tablet viewbar switches Builder panels only
 * (Preview/Blocks/Settings) — it carries no duplicate Edit or
 * Source nav tabs; those live once, in the sidebar. */
$$(".view-btn[data-view]").forEach((btn) => {
  btn.addEventListener("click", showBuilder);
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
/* Legacy deep links: the old combined "manage" screen is now
 * Comments (Users has its own screen and its own link). */
const TAB_ALIASES = { manage: "comments" };
const wantedRaw = new URLSearchParams(location.search).get("tab");
const wanted = TAB_ALIASES[wantedRaw] || wantedRaw;
if (wanted && document.getElementById(`tab-${wanted}`)) {
  if (!window.__kelikBridge?.openTab(wanted)) syncFromPanels();
} else if (window.__kelikBridge?.openTab("dashboard")) {
  showAdmin("dashboard");
} else {
  syncFromPanels();
}

/* ------------------------------------------------------------------ */
/* Localhost-parity chrome wiring                                      */
/* ------------------------------------------------------------------ */

/* Top bar, localhost shape: View site opens the page preview
 * (Edit canvas); Publish opens the Publish screen. */
$("#viewSiteBtn")?.addEventListener("click", () => {
  preferredBtn = $('[data-nav="builder"]');
  showBuilder();
});
$("#topPublishBtn")?.addEventListener("click", () => {
  preferredBtn = $$(".side-nav .tab-btn").find(
    (btn) => btn.dataset.tab === "publish") || null;
  if (window.__kelikBridge?.openTab("publish")) showAdmin("publish");
});

/* Cards inside screens (My Sites / Create / Extensions) open
 * real screens through the same doors as the sidebar. */
$$("[data-open-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    preferredBtn = $$(".side-nav .tab-btn").find(
      (b) => b.dataset.tab === btn.dataset.openTab) || null;
    if (window.__kelikBridge?.openTab(btn.dataset.openTab)) {
      showAdmin(btn.dataset.openTab);
    }
  });
});
$$("[data-open-nav]").forEach((btn) => {
  btn.addEventListener("click", () => {
    preferredBtn = $(`[data-nav="${btn.dataset.openNav}"]`);
    showBuilder();
  });
});

/* Create Website cards run the brief modal's three modes —
 * one implementation (app.js), localhost card layout. */
$$("[data-create-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    $("#briefBtn")?.click();
    const label = { questions: "Answer questions", blank: "Start blank", theme: "Build my theme" }[btn.dataset.createMode];
    const modeBtn = $$("#briefCreateOptions button").find(
      (b) => b.textContent.trim() === label);
    if (modeBtn && btn.dataset.createMode !== "questions") modeBtn.click();
  });
});

/* My Sites card, editor shape: name, Draft changes/Published
 * badge, "N page(s) · last published … / never published",
 * Edit + Publish buttons. Publish history here is this
 * browser's version snapshots. */
function syncMySiteCard() {
  const name = $("#projectName")?.value?.trim();
  const nameEl = $("#mySiteName");
  if (nameEl && name) nameEl.textContent = name;
  const meta = $("#mySiteMeta");
  const pages = window.__kelikBridge?.getState?.()?.pages?.length;
  let lastPublish = null;
  try {
    const versions = JSON.parse(localStorage.getItem("kelik-versions-v1") || "[]");
    if (Array.isArray(versions) && versions.length) {
      lastPublish = versions.map((v) => v.at || v.createdAt || "").filter(Boolean).sort().pop() || null;
    }
  } catch { /* local only */ }
  if (meta && pages) {
    meta.textContent = `${pages} page(s)` + (lastPublish
      ? ` · last published ${new Date(lastPublish).toLocaleString()}`
      : " · never published");
  }
  const badge = $("#mySiteBadge");
  if (badge) {
    const draft = /Not saved yet|not published/.test($("#builderBar")?.textContent || "");
    badge.hidden = false;
    badge.textContent = draft ? "Draft changes" : "Published";
  }
}
function syncProjectNameWidth() {
  const input = $("#projectName");
  if (input) input.style.width = `${Math.max(4, Math.min(38, (input.value || "").length + 1))}ch`;
}
$("#projectName")?.addEventListener("input", () => { syncMySiteCard(); syncProjectNameWidth(); });
syncMySiteCard();
syncProjectNameWidth();
setTimeout(syncProjectNameWidth, 600);

/* Draft badge mirrors the Builder save state, like localhost. */
function syncDraftBadge() {
  const badge = $("#draftBadge");
  const bar = $("#builderBar")?.textContent || "";
  const draft = /Not saved yet|not published/.test(bar);
  if (badge) badge.hidden = !draft;
  const siteBadge = $("#mySiteBadge");
  if (siteBadge) {
    siteBadge.hidden = false;
    siteBadge.textContent = draft ? "Draft changes" : "Published";
  }
}
const builderBarEl = $("#builderBar");
if (builderBarEl) {
  new MutationObserver(syncDraftBadge).observe(builderBarEl, {
    childList: true, subtree: true, characterData: true,
  });
}
syncDraftBadge();

/* Screens that render their own heading (Live API) must not
 * repeat it as the shell title — localhost shows it once. */
function syncDuplicateTitle() {
  const title = $("#screenTitle");
  if (!title) return;
  const visible = $$(".tab-panel").find((panel) => !panel.hidden);
  const own = visible?.querySelector("h1, h2, h3");
  const hide = Boolean(
    own && own.textContent.trim() === title.textContent.trim());
  if (title.hidden !== hide) title.hidden = hide;
}
new MutationObserver(syncDuplicateTitle).observe(document.querySelector(".bottom"), {
  attributes: true, attributeFilter: ["hidden"], subtree: true,
});
syncDuplicateTitle();

/* Blank-dashboard guard: if app.js failed to load (stale or
 * partial deploy), the Dashboard panel is empty and every
 * sidebar button is dead. Say so plainly with a reload,
 * instead of a blank screen. */
setTimeout(() => {
  if (window.__kelikBridge) return;
  const panel = $("#tab-dashboard");
  if (!panel || panel.textContent.trim() !== "") return;
  panel.hidden = false;
  document.body.dataset.screen = "admin";
  const title = $("#screenTitle");
  if (title) { title.hidden = false; title.textContent = "Dashboard"; }
  panel.innerHTML =
    '<div class="studio-card"><h3>Studio did not finish loading</h3>' +
    "<p>Part of Kelik Studio failed to load, so this screen is empty. " +
    "Your website in this browser is untouched. Reload the page; " +
    "if it stays blank, the hosted copy is out of date and needs " +
    "redeploying from a fresh build.</p>" +
    '<button class="btn btn-primary" type="button" id="studioReload">Reload Studio</button></div>';
  $("#studioReload")?.addEventListener("click", () => location.reload());
}, 2500);
