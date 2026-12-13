/**
 * Kelik Studio (hosted) — parity-remaining screens: Dashboard
 * home, Content types, Media edit, Installed themes, Site
 * editor, booking reminders, the top toolbar and the Ctrl+K command
 * palette. Each screen renders a pure model from lib/studio/*.js
 * (the same code the tests cover and the editor Studio uses).
 *
 * Honest scope, labelled in the UI: this hosted copy keeps its
 * working state in this browser (local mode) until the website's
 * own database Studio is connected — there, the same screens
 * save to that website's database. Nothing is stored centrally.
 */

import {
  atAGlance, attentionTotal, activityFeed, createQuickDraft,
  listQuickDrafts, updateQuickDraft, deleteQuickDraft,
  DASHBOARD_WIDGETS, parseScreenOptions, toggleWidget,
  visibleWidgets, helpTabs, toolbarItems, searchCommands,
  moveCommandSelection,
} from "./lib/studio/dashboard.js";
import {
  emptyContentStore, parseContentStore, serialiseContentStore,
  registerContentType, registerTaxonomy, addTerm, createEntry,
  updateEntry, deleteEntry, listEntries, archivePermalink,
  entryPermalink, termPermalink, getContentType,
} from "./lib/studio/content-types.js";
import {
  planMediaEdit, validateMediaEdit, MEDIA_EDIT_RUNTIME_NOTE,
} from "./lib/studio/media-edit.js";
import {
  emptyThemeLibrary, parseThemeLibrary, listThemes, resolveTheme,
  installTheme, createChildTheme, deleteTheme, previewTheme,
  discardThemePreview, themeActivationWarning, activateTheme,
} from "./lib/studio/theme-library.js";
import {
  SITE_TEMPLATE_KINDS, emptySiteEditorState, siteEditorFromProject,
  listSiteTemplates, listTemplateParts, editSiteTemplate,
  editTemplatePart, createSiteTemplate, assignTemplate,
  clearTemplateAssignment, resolveTemplate, revertSiteTemplate,
  revertTemplatePart, partEditWarning, parseSiteEditorState,
} from "./lib/studio/site-editor.js";
import {
  BOOKING_REMINDER_NOTE, DEFAULT_REMINDER_CONFIG,
  parseReminderConfig, validateReminderConfig, dueReminders,
  markReminderSent, reminderMessage,
} from "./lib/studio/booking.js";

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* in-memory only */ }
}

export function createRemainingScreens(ctx) {
  const { esc, toast, download } = ctx;
  const state = () => ctx.getState();
  const role = () => (ctx.getRole ? ctx.getRole() : "owner");
  const openTab = (tab) => ctx.openTab(tab);
  const localNote = `<p class="prop-empty">This hosted copy keeps this screen's data in this browser (local mode) until this website's own database Studio is connected — there, the same screen saves to your database. Kelik stores nothing centrally.</p>`;

  /* ---------------- Dashboard home ---------------- */
  function renderDashboard() {
    const panel = document.querySelector("#tab-dashboard");
    if (!panel) return;
    const counts = ctx.dashboardCounts ? ctx.dashboardCounts() : { pages: state().pages.length };
    const glance = atAGlance(counts);
    const attention = attentionTotal(counts);
    const activity = activityFeed(ctx.dashboardActivity ? ctx.dashboardActivity() : [], { limit: 10 });
    const drafts = listQuickDrafts(load("kelik-quick-drafts", []));
    const options = parseScreenOptions(load("kelik-screen-options", null));
    const widgets = visibleWidgets(options, role());
    const help = helpTabs("dashboard");
    const helpTab = renderDashboard.helpTab || help[0]?.id;
    const toolbar = toolbarItems(role());
    /* At-a-glance hrefs carry filters ("#/posts?status=draft",
     * "#/shop/orders?status=pending") — match on the path part or
     * those Open buttons silently land back on the Dashboard. */
    const tabFor = (href) => ({
      "#/dashboard": "dashboard", "#/pages": "pages", "#/posts": "posts",
      "#/posts/new": "posts", "#/pages/new": "pages", "#/media": "media-edit",
      "#/media/upload": "media-edit", "#/comments": "comments",
      "#/shop": "shop", "#/shop/products": "shop", "#/shop/orders": "shop",
      "#/inbox": "inbox", "#/booking": "booking", "#/users": "users",
      "#/search": "dashboard", "#/profile": "settings",
    })[String(href || "").split("?")[0]];

    const widgetHtml = {
      "at-a-glance": `<div class="shop-card"><h4>At a glance</h4>
        ${attention > 0 ? `<p><strong>${attention} item(s) need your attention.</strong></p>` : ""}
        ${glance.map((item) => `<p class="shop-row"><span><strong>${item.count}</strong> ${esc(item.label)} — ${esc(item.hint)}${item.needsAttention ? " <strong>(needs attention)</strong>" : ""}</span>
          <button class="btn btn-small" type="button" data-dash-open="${esc(tabFor(item.href) || "dashboard")}">Open</button></p>`).join("")}</div>`,
      activity: `<div class="shop-card"><h4>Activity</h4>
        ${activity.length === 0 ? `<p class="prop-empty">Nothing yet — edits, posts and submissions will appear here.</p>`
          : activity.map((a) => `<p class="shop-row"><span><strong>${esc(a.label)}:</strong> ${esc(a.title)}${a.actor ? ` by ${esc(a.actor)}` : ""}</span><span class="prop-empty">${esc(a.when)}</span></p>`).join("")}</div>`,
      "quick-draft": `<div class="shop-card"><h4>Quick draft</h4>
        <form id="quickDraftForm" class="shop-form">
          <label>Title <input name="title"></label>
          <label>Notes <textarea name="body" rows="3" placeholder="Jot it down — private until you publish"></textarea></label>
          <div class="shop-actions"><button class="btn btn-primary" type="submit">Save quick draft</button></div>
        </form>
        ${drafts.map((d) => `<p class="shop-row"><span><strong>${esc(d.title || "(untitled)")}</strong> — ${esc(d.body.slice(0, 80))}</span>
          <span><button class="btn btn-small" type="button" data-draft-publish="${esc(d.id)}">Publish as post</button>
          <button class="btn btn-small" type="button" data-draft-delete="${esc(d.id)}">Delete</button></span></p>`).join("")}</div>`,
      "site-health": `<div class="shop-card"><h4>Site health</h4><p>Checks for this site, honestly reported — including anything Kelik cannot check from here.</p>
        <button class="btn btn-small" type="button" data-dash-open="health">Open Site health</button></div>`,
      shop: `<div class="shop-card"><h4>Shop</h4><p>Products, orders and sales for this site.</p>
        <button class="btn btn-small" type="button" data-dash-open="shop">Open shop</button></div>`,
      welcome: `<div class="shop-card"><h4>Welcome</h4><p>New here? Add a page, write a post, or pick a theme — publish only goes live when the verify check passes.</p>
        <button class="btn btn-small" type="button" data-dash-open="pages">Pages</button>
        <button class="btn btn-small" type="button" data-dash-open="posts">Posts</button>
        <button class="btn btn-small" type="button" data-dash-open="theme-library">Installed themes</button></div>`,
    };

    /* Localhost Dashboard order: sub, toolbar, Screen options +
     * Help as open cards, then the widgets — two-column grid
     * (studio.css). The shell owns the Dashboard heading. */
    panel.innerHTML =
      `<p class="screen-sub">Your site at a glance. Press <strong>Ctrl+K</strong> (Cmd+K on a Mac) anywhere in Studio to search screens and actions.</p>` +
      localNote +
      `<div class="dash-toolbar" role="toolbar" aria-label="Studio toolbar">` +
      toolbar.map((item) => `<button class="btn btn-small" type="button" data-toolbar="${esc(item.id)}" data-href="${esc(item.href)}">${esc(item.label)}</button>`).join(" ") +
      `</div>` +
      `<details class="shop-card dash-card" open><summary>Screen options</summary>
        <p>Choose which dashboard widgets show. Your choice is saved with your own account on this website.</p>
        ${DASHBOARD_WIDGETS.map((w) => `<label class="check-line"><input type="checkbox" data-widget-toggle="${esc(w.id)}"${options.hidden.includes(w.id) ? "" : " checked"}> ${esc(w.label)} — ${esc(w.description)}</label>`).join("")}
      </details>` +
      `<details class="shop-card dash-card" open><summary>Help</summary>
        <div role="tablist" aria-label="Dashboard help">
          ${help.map((t) => `<button class="btn btn-small" type="button" role="tab" aria-selected="${t.id === helpTab}" data-help-tab="${esc(t.id)}">${esc(t.label)}</button>`).join(" ")}
        </div>
        ${(help.find((t) => t.id === helpTab) || help[0])?.body.map((line) => `<p>${esc(line)}</p>`).join("") || ""}
      </details>` +
      widgets.map((w) => widgetHtml[w.id] || "").join("");

    panel.querySelectorAll("[data-dash-open]").forEach((btn) =>
      btn.addEventListener("click", () => openTab(btn.dataset.dashOpen)));
    panel.querySelectorAll("[data-toolbar]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (btn.dataset.toolbar === "command-palette") return openCommandPalette();
        if (btn.dataset.toolbar === "view-site") return toast("Publish, then open your live site address to view it.");
        openTab(tabFor(btn.dataset.href) || "dashboard");
      }));
    panel.querySelectorAll("[data-widget-toggle]").forEach((box) =>
      box.addEventListener("change", () => {
        store("kelik-screen-options", toggleWidget(options, box.dataset.widgetToggle, box.checked));
        renderDashboard();
      }));
    panel.querySelectorAll("[data-help-tab]").forEach((btn) =>
      btn.addEventListener("click", () => { renderDashboard.helpTab = btn.dataset.helpTab; renderDashboard(); }));
    panel.querySelector("#quickDraftForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const draft = createQuickDraft({ title: event.target.title.value, body: event.target.body.value });
        store("kelik-quick-drafts", [...load("kelik-quick-drafts", []), draft]);
        toast("Quick draft saved — private until you publish it");
        renderDashboard();
      } catch (err) { toast(err.message); }
    });
    panel.querySelectorAll("[data-draft-delete]").forEach((btn) =>
      btn.addEventListener("click", () => {
        store("kelik-quick-drafts", deleteQuickDraft(load("kelik-quick-drafts", []), btn.dataset.draftDelete));
        renderDashboard();
      }));
    panel.querySelectorAll("[data-draft-publish]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const draft = load("kelik-quick-drafts", []).find((d) => d.id === btn.dataset.draftPublish);
        if (!draft) return;
        if (ctx.publishQuickDraft) ctx.publishQuickDraft(draft);
        store("kelik-quick-drafts", deleteQuickDraft(load("kelik-quick-drafts", []), draft.id));
        toast("Quick draft published as a post — see the Posts tab");
        renderDashboard();
      }));
    void updateQuickDraft;
  }

  /* ---------------- Command palette (Ctrl+K) ---------------- */
  /* Static list — keep in sync with the Studio nav (index.html /
   * app.js Appearance hub). One entry per screen, under its
   * current name: Theme presets (built-in designs), Installed
   * themes (install/child/preview), Sections library. Alias
   * entries share the href of a base command from
   * lib/studio/dashboard.js (Themes / Patterns / Booking) so the
   * new names are searchable; results are renamed and deduped
   * by href below, so no screen ever appears twice. */
  const EXTRA_COMMANDS = [
    { id: "appearance", label: "Appearance", group: "Screens", href: "#/appearance", keywords: ["design", "look", "hub"] },
    { id: "theme-presets", label: "Theme presets", group: "Screens", href: "#/themes", keywords: ["themes", "preset", "design", "colours", "fonts"] },
    { id: "installed-themes", label: "Installed themes", group: "Screens", href: "#/theme-library", keywords: ["theme library", "install theme", "child theme", "preview theme"] },
    { id: "customizer", label: "Customizer / Global Styles", group: "Screens", href: "#/customizer", keywords: ["global styles", "brand colours", "site fonts", "identity", "whole site"] },
    { id: "sections-library", label: "Sections library", group: "Screens", href: "#/patterns", keywords: ["patterns", "sections", "reusable", "synced blocks"] },
    { id: "site-editor", label: "Site editor", group: "Screens", href: "#/site-editor", keywords: ["templates", "header", "footer", "parts"] },
    { id: "head-footer", label: "Head & Footer", group: "Screens", href: "#/headfooter", keywords: ["head", "footer", "meta", "scripts"] },
    { id: "content-types", label: "Content types", group: "Screens", href: "#/content-types", keywords: ["custom post type", "taxonomy", "fields", "entries"] },
    { id: "media-edit", label: "Edit media", group: "Screens", href: "#/media-edit", keywords: ["crop", "rotate", "resize", "flip", "image"] },
    { id: "booking-reminders", label: "Booking & reminders", group: "Screens", href: "#/booking", keywords: ["booking", "appointments", "reminder", "due", "whatsapp"] },
    { id: "links", label: "Links", group: "Screens", href: "#/links", keywords: ["permalinks", "redirects", "urls"] },
    { id: "site-settings", label: "Site settings", group: "Screens", href: "#/site-settings", keywords: ["general", "language", "homepage", "search visibility"] },
    { id: "settings", label: "Settings", group: "Settings", href: "#/settings", keywords: ["badge", "email", "account"] },
    { id: "seo", label: "SEO", group: "Screens", href: "#/seo", keywords: ["search", "meta", "sitemap"] },
    { id: "forms", label: "Forms", group: "Screens", href: "#/forms", keywords: ["form builder", "contact form"] },
    { id: "database", label: "Database", group: "Screens", href: "#/database", keywords: ["mysql", "postgres", "connection"] },
  ];
  /* Base commands whose screen was renamed; applied to results. */
  const COMMAND_LABELS = {
    themes: "Theme presets", patterns: "Sections library",
    booking: "Booking & reminders", menus: "Menus", widgets: "Widgets",
  };
  const TAB_FOR_HREF = {
    "#/dashboard": "dashboard", "#/pages": "pages", "#/posts": "posts",
    "#/posts/new": "posts", "#/pages/new": "pages", "#/media": "media-edit",
    "#/media/upload": "media-edit", "#/comments": "comments", "#/menus": "sitemenus",
    "#/widgets": "widgets", "#/themes": "themes", "#/patterns": "library",
    "#/users": "users", "#/shop": "shop", "#/booking": "booking",
    "#/inbox": "inbox", "#/site-health": "health", "#/publish": "publish",
    "#/content-types": "content-types", "#/media-edit": "media-edit",
    "#/theme-library": "theme-library", "#/site-editor": "site-editor",
    "#/appearance": "appearance", "#/customizer": "design",
    "#/headfooter": "headfooter", "#/links": "links",
    "#/site-settings": "sitesettings", "#/settings": "settings",
    "#/seo": "seo", "#/forms": "forms", "#/database": "database",
    "#/settings/general": "sitesettings", "#/settings/permalinks": "links",
    "#/settings/database": "database", "#/profile": "settings",
    "#/search": "dashboard",
  };
  /* Rename + dedupe search results so each screen shows once,
   * under its current name, whichever alias matched. */
  function paletteResults(query) {
    const seen = new Set();
    return searchCommands(query, { role: role(), extra: EXTRA_COMMANDS, limit: 60 })
      .map((r) => ({ ...r, item: { ...r.item, label: COMMAND_LABELS[r.item.id] || r.item.label } }))
      .filter((r) => {
        if (seen.has(r.item.href)) return false;
        seen.add(r.item.href);
        return true;
      })
      .slice(0, 12);
  }
  let paletteEl = null;
  function closeCommandPalette() {
    paletteEl?.remove();
    paletteEl = null;
  }
  function openCommandPalette() {
    closeCommandPalette();
    let selected = 0;
    let results = paletteResults("");
    paletteEl = document.createElement("div");
    paletteEl.className = "modal-backdrop";
    paletteEl.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Search Studio">
      <label>Search screens and actions
        <input type="search" data-palette-input placeholder="Type to search — arrow keys + Enter, Esc closes" autocomplete="off">
      </label>
      <div data-palette-results role="listbox" aria-label="Results"></div>
    </div>`;
    document.body.appendChild(paletteEl);
    const input = paletteEl.querySelector("[data-palette-input]");
    const list = paletteEl.querySelector("[data-palette-results]");
    const draw = () => {
      list.innerHTML = results.length === 0
        ? `<p class="prop-empty">No screens or actions match.</p>`
        : results.map((r, i) => `<p class="shop-row"><button class="btn btn-small${i === selected ? " btn-primary" : ""}" type="button" role="option" aria-selected="${i === selected}" data-palette-pick="${i}">${esc(r.item.label)}</button>
            <span class="prop-empty">${esc(r.item.group)}</span></p>`).join("");
      list.querySelectorAll("[data-palette-pick]").forEach((btn) =>
        btn.addEventListener("click", () => pick(Number(btn.dataset.palettePick))));
    };
    const pick = (index) => {
      const result = results[index];
      if (!result) return;
      closeCommandPalette();
      if (result.item.href === "/") { toast("Publish, then open your live site address to view it."); return; }
      openTab(TAB_FOR_HREF[String(result.item.href || "").split("?")[0]] || "dashboard");
    };
    input.addEventListener("input", () => {
      results = paletteResults(input.value);
      selected = 0;
      draw();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); selected = moveCommandSelection(selected, 1, results.length); draw(); }
      else if (event.key === "ArrowUp") { event.preventDefault(); selected = moveCommandSelection(selected, -1, results.length); draw(); }
      else if (event.key === "Enter") { event.preventDefault(); pick(selected); }
      else if (event.key === "Escape") closeCommandPalette();
    });
    paletteEl.addEventListener("click", (event) => { if (event.target === paletteEl) closeCommandPalette(); });
    draw();
    input.focus();
  }
  function mountCommandPalette() {
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (paletteEl) closeCommandPalette();
        else openCommandPalette();
      }
    });
  }

  /* ---------------- Content types ---------------- */
  const contentUi = { type: "", query: "", status: "all", term: "", editing: "" };
  function contentStore() {
    const raw = load("kelik-content-types", null);
    return raw ? parseContentStore(raw).store : emptyContentStore();
  }
  function saveContentStore(next) {
    store("kelik-content-types", JSON.parse(serialiseContentStore(next)));
  }
  function renderContentTypes() {
    const panel = document.querySelector("#tab-content-types");
    if (!panel) return;
    const content = contentStore();
    if (!contentUi.type && content.types.length) contentUi.type = content.types[0].slug;
    const type = getContentType(content, contentUi.type);
    let entries = [];
    if (type) {
      const [taxSlug, termSlug] = contentUi.term.split(":");
      entries = listEntries(content, type.slug, {
        query: contentUi.query, status: contentUi.status,
        ...(termSlug ? { term: { taxonomy: taxSlug, slug: termSlug } } : {}),
      });
    }
    const editing = type ? entries.find((e) => e.id === contentUi.editing) : null;
    panel.innerHTML =
      `<h3>Content types</h3>
       <p>Your own kinds of content — team members, properties, recipes — with custom fields, taxonomies (categories/tags) and their own web addresses.</p>
       ${localNote}
       <p id="contentStatus" role="status">${esc(renderContentTypes.status || "")}</p>
       <div class="shop-card"><h4>Register a content type</h4>
       <form id="contentTypeForm" class="shop-form">
         <label>Label <input name="label" required></label>
         <label>Slug <input name="slug" required></label>
         <label>Singular <input name="singular"></label>
         <label>Permalink base <input name="permalinkBase"> <span class="prop-empty">Defaults to the slug.</span></label>
         <label class="check-line"><input type="checkbox" name="hasArchive" checked> Has an archive (listing) page</label>
         <label>Custom fields — one per line as name|Label|type (text, number, date, select, bool, url, media), add |required, select options after a colon
           <textarea name="fields" rows="3" placeholder="role|Role|text|required"></textarea></label>
         <label>Taxonomy — slug|Label|hierarchical or flat (optional)
           <input name="taxonomy" placeholder="departments|Departments|hierarchical"></label>
         <div class="shop-actions"><button class="btn btn-primary" type="submit">Register content type</button></div>
       </form></div>
       <div class="shop-card"><h4>Taxonomies</h4>
       ${content.taxonomies.length === 0 ? `<p class="prop-empty">No taxonomies yet — add one with a content type above, or below.</p>`
         : content.taxonomies.map((tax) => `<p class="shop-row"><span><strong>${esc(tax.label)}</strong> (${esc(tax.slug)}, ${tax.hierarchical ? "hierarchical" : "flat"}) — terms: ${tax.terms.map((t) => `${esc(t.label)} <span class="prop-empty">${esc(termPermalink(tax, t))}</span>`).join(", ") || "none yet"}</span></p>`).join("")}
       <form id="taxonomyForm" class="shop-form">
         <label>Taxonomy slug <input name="slug" required></label>
         <label>Label <input name="label" required></label>
         <label class="check-line"><input type="checkbox" name="hierarchical"> Hierarchical (terms can have parents)</label>
         <div class="shop-actions"><button class="btn" type="submit">Register taxonomy</button></div>
       </form>
       <form id="termForm" class="shop-form">
         <label>Taxonomy <select name="taxonomy">${content.taxonomies.map((t) => `<option value="${esc(t.slug)}">${esc(t.label)}</option>`).join("")}</select></label>
         <label>Term slug <input name="slug" required></label>
         <label>Term label <input name="label" required></label>
         <label>Parent term slug (hierarchical only) <input name="parent"></label>
         <div class="shop-actions"><button class="btn" type="submit">Add term</button></div>
       </form></div>
       <div class="shop-card"><h4>Entries</h4>
       ${content.types.length === 0 ? `<p class="prop-empty">Register a content type first, then add entries here.</p>` : `
       <form id="entryFilterForm" class="shop-form">
         <label>Content type <select name="type">${content.types.map((t) => `<option value="${esc(t.slug)}"${t.slug === contentUi.type ? " selected" : ""}>${esc(t.label)}</option>`).join("")}</select></label>
         <label>Search <input name="query" type="search" value="${esc(contentUi.query)}"></label>
         <label>Status <select name="status">
           <option value="all"${contentUi.status === "all" ? " selected" : ""}>All</option>
           <option value="published"${contentUi.status === "published" ? " selected" : ""}>Published</option>
           <option value="draft"${contentUi.status === "draft" ? " selected" : ""}>Draft</option></select></label>
         <label>Term <select name="term"><option value="">Any term</option>
           ${content.taxonomies.flatMap((tax) => tax.terms.map((term) =>
             `<option value="${esc(tax.slug)}:${esc(term.slug)}"${contentUi.term === `${tax.slug}:${term.slug}` ? " selected" : ""}>${esc(tax.label)}: ${esc(term.label)}</option>`)).join("")}
         </select></label>
         <div class="shop-actions"><button class="btn" type="submit">Filter entries</button></div>
       </form>
       ${type ? `<p>Archive address: <strong>${esc(archivePermalink(type) || "(no archive page)")}</strong> · ${entries.length} entr${entries.length === 1 ? "y" : "ies"} shown</p>` : ""}
       ${entries.map((entry) => `<p class="shop-row"><span><strong>${esc(entry.title)}</strong> (${esc(entry.status)}) — ${esc(type ? entryPermalink(type, entry) : "")}
         ${Object.entries(entry.values).map(([k, v]) => `<br><span class="prop-empty">${esc(k)}: ${esc(String(v))}</span>`).join("")}</span>
         <span><button class="btn btn-small" type="button" data-entry-edit="${esc(entry.id)}">Edit</button>
         <button class="btn btn-small" type="button" data-entry-delete="${esc(entry.id)}">Delete</button></span></p>`).join("")}
       <form id="entryForm" class="shop-form">
         <h4>${editing ? `Edit entry: ${esc(editing.title)}` : `New ${esc(type?.singular || "entry")}`}</h4>
         <label>Title <input name="title" required value="${esc(editing?.title || "")}"></label>
         <label>Slug <input name="slug" value="${esc(editing?.slug || "")}"> <span class="prop-empty">Auto from title when blank.</span></label>
         <label>Status <select name="status">
           <option value="draft"${editing?.status !== "published" ? " selected" : ""}>Draft</option>
           <option value="published"${editing?.status === "published" ? " selected" : ""}>Published</option></select></label>
         ${(type?.fields || []).map((field) => `<label>${esc(field.label)}${field.required ? " (required)" : ""}
           ${field.type === "select"
             ? `<select name="field:${esc(field.name)}"><option value=""></option>${(field.options || []).map((o) => `<option value="${esc(o)}"${String(editing?.values[field.name] ?? "") === o ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`
             : field.type === "bool"
               ? `<input type="checkbox" name="field:${esc(field.name)}"${editing?.values[field.name] ? " checked" : ""}>`
               : `<input name="field:${esc(field.name)}" type="${field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "url" || field.type === "media" ? "url" : "text"}" value="${esc(String(editing?.values[field.name] ?? ""))}">`}
         </label>`).join("")}
         ${(type?.taxonomies || []).map((taxSlug) => {
           const tax = content.taxonomies.find((t) => t.slug === taxSlug);
           if (!tax) return "";
           return `<label>${esc(tax.label)} (comma-separated term slugs) <input name="terms:${esc(taxSlug)}" value="${esc((editing?.terms[taxSlug] || []).join(", "))}"> <span class="prop-empty">Terms: ${esc(tax.terms.map((t) => t.slug).join(", "))}</span></label>`;
         }).join("")}
         <div class="shop-actions"><button class="btn btn-primary" type="submit">${editing ? "Save entry" : "Add entry"}</button>
         ${editing ? `<button class="btn" type="button" id="entryCancel">Cancel edit</button>` : ""}</div>
       </form>`}
       </div>`;
    const status = (msg) => { renderContentTypes.status = msg; renderContentTypes(); };
    panel.querySelector("#contentTypeForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        const fields = f.fields.value.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
          const [name, label, typeAndOptions, required] = line.split("|").map((x) => x.trim());
          const [fieldType, options] = (typeAndOptions || "text").split(":").map((x) => x.trim());
          return {
            name, label: label || name, type: fieldType || "text",
            ...(required === "required" ? { required: true } : {}),
            ...(options ? { options: options.split(",").map((x) => x.trim()).filter(Boolean) } : {}),
          };
        });
        const taxLine = f.taxonomy.value.trim();
        const taxonomies = taxLine ? [(() => {
          const [slug, label, kind] = taxLine.split("|").map((x) => x.trim());
          return { slug, label: label || slug, hierarchical: kind === "hierarchical", terms: [] };
        })()] : [];
        const next = registerContentType(contentStore(), {
          slug: f.slug.value.trim(), label: f.label.value.trim(),
          singular: f.singular.value.trim() || undefined,
          permalinkBase: f.permalinkBase.value.trim() || undefined,
          hasArchive: f.hasArchive.checked, fields, taxonomies,
        });
        saveContentStore(next);
        contentUi.type = f.slug.value.trim();
        status(`Content type "${f.label.value.trim()}" registered.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#taxonomyForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        saveContentStore(registerTaxonomy(contentStore(), {
          slug: f.slug.value.trim(), label: f.label.value.trim(),
          hierarchical: f.hierarchical.checked, terms: [],
        }));
        status(`Taxonomy "${f.label.value.trim()}" registered.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#termForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        saveContentStore(addTerm(contentStore(), f.taxonomy.value, {
          slug: f.slug.value.trim(), label: f.label.value.trim(),
          ...(f.parent.value.trim() ? { parent: f.parent.value.trim() } : {}),
        }));
        status(`Term "${f.label.value.trim()}" added.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#entryFilterForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      contentUi.type = event.target.type.value;
      contentUi.query = event.target.query.value;
      contentUi.status = event.target.status.value;
      contentUi.term = event.target.term.value;
      contentUi.editing = "";
      renderContentTypes();
    });
    panel.querySelectorAll("[data-entry-edit]").forEach((btn) =>
      btn.addEventListener("click", () => { contentUi.editing = btn.dataset.entryEdit; renderContentTypes(); }));
    panel.querySelectorAll("[data-entry-delete]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Risk warning: delete this entry? It is removed from this content type and its address stops working. This cannot be undone from here.\n\nContinue?")) return;
        try {
          saveContentStore(deleteEntry(contentStore(), contentUi.type, btn.dataset.entryDelete));
          status("Entry deleted.");
        } catch (err) { status(err.message); }
      }));
    panel.querySelector("#entryCancel")?.addEventListener("click", () => { contentUi.editing = ""; renderContentTypes(); });
    panel.querySelector("#entryForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      const currentType = getContentType(contentStore(), contentUi.type);
      if (!currentType) return;
      const values = {};
      for (const field of currentType.fields) {
        const input = f.elements[`field:${field.name}`];
        if (!input) continue;
        if (field.type === "bool") values[field.name] = input.checked;
        else if (field.type === "number") values[field.name] = input.value === "" ? "" : Number(input.value);
        else values[field.name] = input.value;
      }
      const terms = {};
      for (const taxSlug of currentType.taxonomies) {
        const input = f.elements[`terms:${taxSlug}`];
        if (input) terms[taxSlug] = input.value.split(",").map((x) => x.trim()).filter(Boolean);
      }
      const input = {
        title: f.title.value, slug: f.slug.value.trim() || undefined,
        status: f.status.value, values, terms, author: "owner",
      };
      try {
        const result = editing
          ? updateEntry(contentStore(), currentType.slug, editing.id, input)
          : createEntry(contentStore(), currentType.slug, input);
        saveContentStore(result.store);
        contentUi.editing = "";
        status(`Entry "${result.entry.title}" saved — ${entryPermalink(currentType, result.entry)}`);
      } catch (err) { status(err.message); }
    });
  }
  renderContentTypes.status = "";

  /* ---------------- Media edit (canvas pixel apply) ---------------- */
  let mediaImage = null; // { name, width, height, bitmap }
  function renderMediaEdit() {
    const panel = document.querySelector("#tab-media-edit");
    if (!panel) return;
    const libraryImages = Object.keys(state().files || {}).filter((p) => /\.(png|jpe?g|webp|gif|svg)$/i.test(p));
    panel.innerHTML =
      `<h3>Edit media</h3>
       <p>Crop, rotate, scale and flip an image. ${esc(MEDIA_EDIT_RUNTIME_NOTE)}</p>
       ${localNote}
       <p id="mediaEditStatus" role="status">${esc(renderMediaEdit.status || "")}</p>
       <div class="shop-card"><h4>Choose an image</h4>
         <label>Upload an image to edit <input type="file" id="mediaEditFile" accept="image/*"></label>
         ${libraryImages.length ? `<p class="prop-empty">In this project: ${libraryImages.map(esc).join(", ")}. Their pixel size is not measured in this browser copy, so upload the file here to edit it safely.</p>` : ""}
         ${mediaImage ? `<p><strong>${esc(mediaImage.name)}</strong> — ${mediaImage.width}×${mediaImage.height}px</p>
         <canvas id="mediaEditCanvas" style="max-width:100%;height:auto;border:1px solid #ccc" aria-label="Image being edited"></canvas>` : ""}
       </div>
       ${mediaImage ? `<div class="shop-card"><h4>Edit</h4>
       <form id="mediaEditForm" class="shop-form">
         <label class="check-line"><input type="checkbox" name="useCrop"> Crop</label>
         <label>Crop X <input name="cropX" type="number" value="0"></label>
         <label>Crop Y <input name="cropY" type="number" value="0"></label>
         <label>Crop width <input name="cropW" type="number" value="${mediaImage.width}"></label>
         <label>Crop height <input name="cropH" type="number" value="${mediaImage.height}"></label>
         <label>Rotate (degrees, 0 = none) <input name="rotate" type="number" value="0"></label>
         <label>Scale to width (blank = keep) <input name="scaleW" type="number"></label>
         <label>Scale to height (blank = keep shape) <input name="scaleH" type="number"></label>
         <label>Flip <select name="flip"><option value="">No flip</option>
           <option value="horizontal">Left-to-right</option><option value="vertical">Top-to-bottom</option></select></label>
         <div class="shop-actions">
           <button class="btn" type="submit">Check edit plan</button>
           <button class="btn btn-primary" type="button" id="mediaEditApply">Apply edit + download sizes</button>
         </div>
       </form>
       <div id="mediaEditPlan"></div></div>` : ""}`;
    const status = (msg) => { renderMediaEdit.status = msg; renderMediaEdit(); };
    const drawOriginal = () => {
      const canvas = panel.querySelector("#mediaEditCanvas");
      if (!canvas || !mediaImage) return;
      canvas.width = mediaImage.width;
      canvas.height = mediaImage.height;
      canvas.getContext("2d").drawImage(mediaImage.bitmap, 0, 0);
    };
    drawOriginal();
    panel.querySelector("#mediaEditFile").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        const bitmap = await createImageBitmap(file);
        mediaImage = { name: file.name, width: bitmap.width, height: bitmap.height, bitmap };
        status(`Loaded ${file.name} (${bitmap.width}×${bitmap.height}px). The original file is kept until you confirm the edit.`);
      } catch { status("That file could not be read as an image."); }
    });
    const readOps = () => {
      const f = panel.querySelector("#mediaEditForm");
      const ops = [];
      if (f.useCrop.checked) ops.push({ op: "crop", x: Number(f.cropX.value), y: Number(f.cropY.value), width: Number(f.cropW.value), height: Number(f.cropH.value) });
      if (Number(f.rotate.value) !== 0) ops.push({ op: "rotate", degrees: Number(f.rotate.value) });
      if (f.scaleW.value || f.scaleH.value) ops.push({ op: "scale", ...(f.scaleW.value ? { width: Number(f.scaleW.value) } : {}), ...(f.scaleH.value ? { height: Number(f.scaleH.value) } : {}) });
      if (f.flip.value) ops.push({ op: "flip", axis: f.flip.value });
      return ops;
    };
    const showPlan = () => {
      const ops = readOps();
      const image = { path: mediaImage.name, width: mediaImage.width, height: mediaImage.height };
      const problems = validateMediaEdit(image, ops);
      const holder = panel.querySelector("#mediaEditPlan");
      if (problems.length) { holder.innerHTML = `<p role="alert">${esc(problems.join(" "))}</p>`; return null; }
      const plan = planMediaEdit(image, ops);
      holder.innerHTML = `<h4>Edit plan</h4>
        ${plan.steps.map((step) => `<p class="shop-row"><span>${esc(step.instruction)}</span><span>${step.input.width}×${step.input.height} → ${step.output.width}×${step.output.height}</span></p>`).join("")}
        <p>Final size <strong>${plan.final.width}×${plan.final.height}px</strong>. Sizes regenerated:</p>
        ${plan.sizes.map((size) => `<p class="shop-row"><span>${esc(size.name)}${size.cropped ? " (square crop)" : ""}</span><span>${esc(size.path)} · ${size.width}×${size.height}</span></p>`).join("")}
        <p class="prop-empty">${esc(plan.runtimeNote)}</p>`;
      return plan;
    };
    panel.querySelector("#mediaEditForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      showPlan();
    });
    panel.querySelector("#mediaEditApply")?.addEventListener("click", async () => {
      const plan = showPlan();
      if (!plan) return;
      if (!confirm(`Apply this edit to ${mediaImage.name}? The edited image and its sizes download to your machine; the original file on your machine is not changed.\n\nContinue?`)) return;
      // Pixel apply on canvas, one op at a time, following the plan.
      let canvas = document.createElement("canvas");
      canvas.width = mediaImage.width;
      canvas.height = mediaImage.height;
      canvas.getContext("2d").drawImage(mediaImage.bitmap, 0, 0);
      for (const step of plan.steps) {
        const next = document.createElement("canvas");
        next.width = step.output.width;
        next.height = step.output.height;
        const g = next.getContext("2d");
        const op = step.op;
        if (op.op === "crop") g.drawImage(canvas, op.x, op.y, op.width, op.height, 0, 0, op.width, op.height);
        else if (op.op === "scale") g.drawImage(canvas, 0, 0, step.output.width, step.output.height);
        else if (op.op === "flip") {
          g.translate(op.axis === "horizontal" ? next.width : 0, op.axis === "vertical" ? next.height : 0);
          g.scale(op.axis === "horizontal" ? -1 : 1, op.axis === "vertical" ? -1 : 1);
          g.drawImage(canvas, 0, 0);
        } else if (op.op === "rotate") {
          g.translate(next.width / 2, next.height / 2);
          g.rotate((op.degrees * Math.PI) / 180);
          g.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        }
        canvas = next;
      }
      const preview = panel.querySelector("#mediaEditCanvas");
      if (preview) {
        preview.width = canvas.width;
        preview.height = canvas.height;
        preview.getContext("2d").drawImage(canvas, 0, 0);
      }
      const saveCanvas = (source, name) => new Promise((resolve) => {
        source.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = name.split("/").pop();
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          resolve();
        }, "image/png");
      });
      for (const size of plan.sizes) {
        if (size.name === "full") { await saveCanvas(canvas, size.path); continue; }
        const sized = document.createElement("canvas");
        sized.width = size.width;
        sized.height = size.height;
        const g = sized.getContext("2d");
        if (size.cropped) {
          const side = Math.min(canvas.width, canvas.height);
          g.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, size.width, size.height);
        } else {
          g.drawImage(canvas, 0, 0, size.width, size.height);
        }
        await saveCanvas(sized, size.path);
      }
      status(`Edit applied — ${plan.final.width}×${plan.final.height}px plus ${plan.sizes.length - 1} regenerated size(s) downloaded.`);
    });
  }
  renderMediaEdit.status = "";

  /* ---------------- Installed themes ---------------- */
  let themePreview = null;
  function themeLibrary() {
    const builtIns = ctx.themePresets || [];
    const saved = load("kelik-theme-library", null);
    return saved ? parseThemeLibrary(saved, builtIns[0]?.id || "") : emptyThemeLibrary(builtIns[0]?.id || "");
  }
  function renderThemeLibrary() {
    const panel = document.querySelector("#tab-theme-library");
    if (!panel) return;
    const builtIns = ctx.themePresets || [];
    const library = themeLibrary();
    const themes = listThemes(library, builtIns);
    panel.innerHTML =
      `<h3>Installed themes</h3>
       <p>Themes installed on this site: install a theme, make a child theme with your own adjustments, preview before anything changes, and activate with a risk check. A theme changes layout, type scale, header and rhythm — not only colours. Built-in starting designs live under <strong>Appearance → Theme presets</strong>.</p>
       ${localNote}
       <p id="themeLibraryStatus" role="status">${esc(renderThemeLibrary.status || "")}</p>
       ${themePreview ? `<div class="shop-card"><h4>Previewing: ${esc(themePreview.theme.name)}</h4>
         ${themePreview.summary.map((line) => `<p>${esc(line)}</p>`).join("")}
         <div class="shop-actions">
           <button class="btn btn-primary" type="button" id="themePreviewActivate">Activate this theme</button>
           <button class="btn" type="button" id="themePreviewDiscard">Discard preview</button>
         </div></div>` : ""}
       <div class="theme-grid">
       ${themes.map((theme) => `<article class="theme-card">
         <strong style="display:block;font-size:18px">${esc(theme.name)}${theme.active ? " (active)" : ""}</strong>
         <p>${esc(theme.description)}</p>
         <p class="prop-empty">${esc(theme.source)}${theme.parentId ? ` · child of ${esc(theme.parentId)}` : ""}</p>
         <div class="shop-actions">
           <button class="btn btn-small" type="button" data-theme-preview="${esc(theme.id)}">Preview</button>
           <button class="btn btn-small btn-primary" type="button" data-theme-activate="${esc(theme.id)}"${theme.active ? " disabled" : ""}>Activate</button>
           ${theme.source !== "built-in" ? `<button class="btn btn-small" type="button" data-theme-delete="${esc(theme.id)}">Delete</button>` : ""}
         </div></article>`).join("")}
       </div>
       <div class="shop-card"><h4>Install a theme</h4>
         <p>Paste a kelik-theme.json manifest, or choose the file. Kelik validates it and refuses anything unsafe — a theme is design values only, never code.</p>
         <form id="themeInstallForm" class="shop-form">
           <label>Manifest (JSON) <textarea name="manifest" rows="5" placeholder='{"kelikTheme":1,"name":"My theme",...}'></textarea></label>
           <label>…or choose a kelik-theme.json file <input type="file" name="file" accept="application/json,.json"></label>
           <div class="shop-actions"><button class="btn btn-primary" type="submit">Install theme</button></div>
         </form></div>
       <div class="shop-card"><h4>Create a child theme</h4>
         <p>A child theme inherits its parent and keeps only your adjustments, so parent updates still flow through.</p>
         <form id="childThemeForm" class="shop-form">
           <label>Name <input name="name" required></label>
           <label>Parent theme <select name="parent">${themes.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
           <label>Brand colour <input name="brand" type="color" value="#0B3D66"></label>
           <label>Accent colour <input name="accent" type="color" value="#F59E0B"></label>
           <label>Corner radius (px) <input name="radius" type="number" min="0" max="64"> <span class="prop-empty">Leave blank to inherit.</span></label>
           <div class="shop-actions"><button class="btn btn-primary" type="submit">Create child theme</button></div>
         </form></div>`;
    const status = (msg) => { renderThemeLibrary.status = msg; renderThemeLibrary(); };
    const save = (next) => store("kelik-theme-library", next);
    const activate = (id) => {
      const current = themeLibrary();
      const warning = themeActivationWarning(current, builtIns, id);
      if (!confirm(`Risk warning: ${warning}\n\nActivate this theme on every page?`)) return;
      try {
        const activated = activateTheme(current, builtIns, id, { confirmed: true });
        if (!activated.ok) { status(activated.warning); return; }
        const next = activated.state;
        save(next);
        themePreview = null;
        if (ctx.applyThemePreset) ctx.applyThemePreset(resolveTheme(next, builtIns, id));
        status(`Theme activated. Publish is verify-gated, and saved versions can roll back.`);
      } catch (err) { status(err.message); }
    };
    panel.querySelectorAll("[data-theme-preview]").forEach((btn) =>
      btn.addEventListener("click", () => {
        try {
          themePreview = previewTheme(themeLibrary(), builtIns, btn.dataset.themePreview);
          renderThemeLibrary();
        } catch (err) { status(err.message); }
      }));
    panel.querySelectorAll("[data-theme-activate]").forEach((btn) =>
      btn.addEventListener("click", () => activate(btn.dataset.themeActivate)));
    panel.querySelectorAll("[data-theme-delete]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Risk warning: delete this installed theme? Pages keep their current design until you activate another theme.\n\nContinue?")) return;
        try { save(deleteTheme(themeLibrary(), btn.dataset.themeDelete)); status("Theme deleted."); }
        catch (err) { status(err.message); }
      }));
    panel.querySelector("#themePreviewDiscard")?.addEventListener("click", () => {
      if (themePreview) save(discardThemePreview(themePreview));
      themePreview = null;
      status("Preview discarded — nothing changed.");
    });
    panel.querySelector("#themePreviewActivate")?.addEventListener("click", () => {
      if (themePreview) activate(themePreview.theme.id);
    });
    panel.querySelector("#themeInstallForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        let text = f.manifest.value.trim();
        if (!text && f.file.files[0]) text = await f.file.files[0].text();
        if (!text) throw new Error("Paste a manifest or choose a kelik-theme.json file first.");
        const manifest = JSON.parse(text);
        const result = installTheme(themeLibrary(), builtIns, { manifest });
        save(result.state);
        status(`Theme "${result.theme.name}" installed — preview it before activating.`);
      } catch (err) { status(err instanceof SyntaxError ? "That manifest is not valid JSON — nothing was installed." : err.message); }
    });
    panel.querySelector("#childThemeForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      try {
        const overrides = { palette: { brand: f.brand.value, accent: f.accent.value } };
        if (f.radius.value !== "") overrides.radius = `${Number(f.radius.value)}px`;
        const result = createChildTheme(themeLibrary(), builtIns, {
          name: f.name.value, parentId: f.parent.value, overrides,
        });
        save(result.state);
        status(`Child theme "${result.child.name}" created — preview it before activating.`);
      } catch (err) { status(err.message); }
    });
  }
  renderThemeLibrary.status = "";

  /* ---------------- Site editor ---------------- */
  const siteEditorUi = { editingTemplate: "", editingPart: "" };
  function siteEditorState() {
    const saved = load("kelik-site-editor", null);
    if (saved) return parseSiteEditorState(saved);
    const files = ctx.getProjectFiles ? ctx.getProjectFiles() : {};
    return Object.keys(files).length ? siteEditorFromProject(files) : emptySiteEditorState();
  }
  function renderSiteEditor() {
    const panel = document.querySelector("#tab-site-editor");
    if (!panel) return;
    const editorState = siteEditorState();
    const templates = listSiteTemplates(editorState);
    const parts = listTemplateParts(editorState);
    const editingTemplate = templates.find((t) => t.id === siteEditorUi.editingTemplate);
    const editingPart = parts.find((p) => p.id === siteEditorUi.editingPart);
    const pages = state().pages.map((p) => p.name);
    panel.innerHTML =
      `<h3>Site editor</h3>
       <p>Templates decide how kinds of pages look (home, single post, archive, 404…); template parts are the shared header, footer and sidebar. Edits save as a draft and only go live when you publish.</p>
       ${localNote}
       <p id="siteEditorStatus" role="status">${esc(renderSiteEditor.status || "")}</p>
       <div class="shop-card"><h4>Templates</h4>
       ${templates.map((t) => `<p class="shop-row"><span><strong>${esc(t.name)}</strong> <span class="prop-empty">${esc(t.kind)}${t.seeded ? " · starter template" : " · edited"}</span></span>
         <span><button class="btn btn-small" type="button" data-template-open="${esc(t.id)}">Edit</button>
         <button class="btn btn-small" type="button" data-template-revert="${esc(t.id)}">Revert to default</button></span></p>`).join("")}
       ${editingTemplate ? `<form id="siteTemplateForm" class="shop-form">
         <label>${esc(editingTemplate.name)} template source (Kelik)
           <textarea name="source" rows="10" spellcheck="false">${esc(editingTemplate.source)}</textarea></label>
         <div class="shop-actions"><button class="btn btn-primary" type="submit">Save template</button>
         <button class="btn" type="button" id="siteTemplateCancel">Cancel</button></div></form>` : ""}
       <form id="siteTemplateCreateForm" class="shop-form">
         <label>New template name <input name="name" required></label>
         <label>Kind <select name="kind">${SITE_TEMPLATE_KINDS.map((k) => `<option value="${esc(k.kind)}">${esc(k.label)} — ${esc(k.hint)}</option>`).join("")}</select></label>
         <div class="shop-actions"><button class="btn" type="submit">Create template</button></div>
       </form></div>
       <div class="shop-card"><h4>Template parts</h4>
       ${parts.map((part) => `<p class="shop-row"><span><strong>${esc(part.name)}</strong> <span class="prop-empty">${esc(part.kind)}${part.file ? ` · ${esc(part.file)}` : ""}${part.seeded ? " · starter part" : " · edited"}</span></span>
         <span><button class="btn btn-small" type="button" data-part-open="${esc(part.id)}">Edit</button>
         <button class="btn btn-small" type="button" data-part-revert="${esc(part.id)}">Revert to default</button></span></p>`).join("")}
       ${editingPart ? `<p class="prop-note">${esc(partEditWarning(editingPart))}</p>
       <form id="sitePartForm" class="shop-form">
         <label>${esc(editingPart.name)} part source (Kelik)
           <textarea name="source" rows="8" spellcheck="false">${esc(editingPart.source)}</textarea></label>
         <div class="shop-actions"><button class="btn btn-primary" type="submit">Save part</button>
         <button class="btn" type="button" id="sitePartCancel">Cancel</button></div></form>` : ""}
       </div>
       <div class="shop-card"><h4>Assign a template</h4>
       <form id="assignTemplateForm" class="shop-form">
         <label>Applies to <select name="targetKind">
           <option value="page">A page</option><option value="postType">A content type</option>
           <option value="templateKind">A template kind</option></select></label>
         <label>Page / content type slug / kind <input name="target" list="assign-targets" required value="${esc(pages[0] || "")}">
           <datalist id="assign-targets">${pages.map((name) => `<option value="${esc(name)}">`).join("")}
           ${SITE_TEMPLATE_KINDS.map((k) => `<option value="${esc(k.kind)}">`).join("")}</datalist></label>
         <label>Template <select name="template">${templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.kind)})</option>`).join("")}</select></label>
         <div class="shop-actions"><button class="btn btn-primary" type="submit">Assign template</button></div>
       </form>
       ${Object.entries(editorState.assignments).map(([key, templateId]) => {
         const template = templates.find((t) => t.id === templateId);
         return `<p class="shop-row"><span>${esc(key)} → <strong>${esc(template?.name || templateId)}</strong></span>
           <button class="btn btn-small" type="button" data-assignment-clear="${esc(key)}">Clear</button></p>`;
       }).join("") || `<p class="prop-empty">No assignments yet — each kind uses its own template, falling back to the default (index) template.</p>`}
       <form id="resolveTemplateForm" class="shop-form">
         <label>Check which template a page uses <input name="page" list="assign-targets" value="${esc(pages[0] || "")}"></label>
         <div class="shop-actions"><button class="btn" type="submit">Check</button></div>
       </form>
       <p id="resolveTemplateResult" role="status"></p>
       </div>`;
    const status = (msg) => { renderSiteEditor.status = msg; renderSiteEditor(); };
    const save = (next) => store("kelik-site-editor", next);
    panel.querySelectorAll("[data-template-open]").forEach((btn) =>
      btn.addEventListener("click", () => { siteEditorUi.editingTemplate = btn.dataset.templateOpen; renderSiteEditor(); }));
    panel.querySelectorAll("[data-part-open]").forEach((btn) =>
      btn.addEventListener("click", () => { siteEditorUi.editingPart = btn.dataset.partOpen; renderSiteEditor(); }));
    panel.querySelectorAll("[data-template-revert]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Risk warning: revert this template to the starter default? Your edits to it are removed.\n\nContinue?")) return;
        try { save(revertSiteTemplate(siteEditorState(), btn.dataset.templateRevert).state); status("Template reverted to the default."); }
        catch (err) { status(err.message); }
      }));
    panel.querySelectorAll("[data-part-revert]").forEach((btn) =>
      btn.addEventListener("click", () => {
        if (!confirm("Risk warning: revert this part to the starter default? It changes everywhere the part appears.\n\nContinue?")) return;
        try { save(revertTemplatePart(siteEditorState(), btn.dataset.partRevert).state); status("Part reverted to the default."); }
        catch (err) { status(err.message); }
      }));
    panel.querySelector("#siteTemplateCancel")?.addEventListener("click", () => { siteEditorUi.editingTemplate = ""; renderSiteEditor(); });
    panel.querySelector("#sitePartCancel")?.addEventListener("click", () => { siteEditorUi.editingPart = ""; renderSiteEditor(); });
    panel.querySelector("#siteTemplateForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const result = editSiteTemplate(siteEditorState(), editingTemplate.id, event.target.source.value);
        if (!confirm(`Risk warning: ${result.warning}\n\nSave this template?`)) return;
        save(result.state);
        siteEditorUi.editingTemplate = "";
        status(`Template "${result.template.name}" saved as a draft.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#sitePartForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!confirm(`Risk warning: ${partEditWarning(editingPart)}\n\nSave this part?`)) return;
      try {
        const result = editTemplatePart(siteEditorState(), editingPart.id, event.target.source.value);
        save(result.state);
        siteEditorUi.editingPart = "";
        status(`Part "${result.part.name}" saved as a draft — check a few pages after publishing.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#siteTemplateCreateForm").addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const result = createSiteTemplate(siteEditorState(), {
          kind: event.target.kind.value, name: event.target.name.value,
        });
        save(result.state);
        status(`Template "${result.template.name}" created — edit it above, then assign it.`);
      } catch (err) { status(err.message); }
    });
    panel.querySelector("#assignTemplateForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const f = event.target;
      const target = f.targetKind.value === "page"
        ? { kind: "page", page: f.target.value }
        : f.targetKind.value === "postType"
          ? { kind: "postType", postType: f.target.value }
          : { kind: "templateKind", templateKind: f.target.value };
      try {
        save(assignTemplate(siteEditorState(), target, f.template.value));
        status("Template assigned.");
      } catch (err) { status(err.message); }
    });
    panel.querySelectorAll("[data-assignment-clear]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const key = btn.dataset.assignmentClear;
        const [kind, ...rest] = key.split(":");
        const target = kind === "page" ? { kind: "page", page: rest.join(":") }
          : kind === "postType" ? { kind: "postType", postType: rest.join(":") }
          : { kind: "templateKind", templateKind: rest.join(":") }; // key prefix is "kind:"
        save(clearTemplateAssignment(siteEditorState(), target));
        status("Assignment cleared — the default template applies again.");
      }));
    panel.querySelector("#resolveTemplateForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const page = event.target.page.value;
      const resolution = resolveTemplate(siteEditorState(), { page });
      panel.querySelector("#resolveTemplateResult").textContent =
        `"\"${page}\" uses the \"${resolution.template.name}\" template (decided by: ${resolution.via})."`;
    });
  }
  renderSiteEditor.status = "";

  /* ---------------- Booking ---------------- */
  function renderBookingReminders() {
    const panel = document.querySelector("#tab-booking");
    if (!panel || panel.querySelector("#bookingReminders")) return;
    const settings = load("kelik-booking-settings", {});
    const config = parseReminderConfig(settings.reminders || DEFAULT_REMINDER_CONFIG);
    const bookings = load("kelik-bookings", []);
    const due = dueReminders(bookings, new Date(), config);
    const card = document.createElement("div");
    card.className = "shop-card";
    card.id = "bookingReminders";
    card.innerHTML =
      `<h4>Reminders</h4>
       <p class="prop-empty">Part of Booking &amp; reminders — appointments are above; this card is only the reminder rules and due queue.</p>
       <p>${esc(BOOKING_REMINDER_NOTE)}</p>
       <p id="reminderStatus" role="status">${esc(renderBookingReminders.status || "")}</p>
       <label class="check-line"><input type="checkbox" id="remindersEnabled"${config.enabled ? " checked" : ""}> Reminders on</label>
       ${config.rules.map((rule, i) => `<p class="shop-row"><span>${rule.hoursBefore} hour(s) before, by ${esc(rule.channel)}</span>
         <button class="btn btn-small" type="button" data-rule-delete="${i}">Remove rule</button></p>`).join("")}
       <form id="reminderRuleForm" class="shop-form">
         <label>Hours before the appointment <input name="hours" type="number" min="1" max="720" value="24" required></label>
         <label>Channel <select name="channel"><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
         <div class="shop-actions"><button class="btn" type="submit">Add reminder rule</button></div>
       </form>
       <h4>Due now (${due.length})</h4>
       ${due.length === 0 ? `<p class="prop-empty">No reminders are due. Confirmed bookings queue here when their reminder time arrives.</p>`
         : due.map((item, i) => {
             const message = reminderMessage(item.booking, {
               businessName: settings.businessName || state().projectName || "",
               timezone: settings.timezone || "Europe/London",
             });
             return `<div class="shop-card">
               <p><strong>${esc(item.booking.customerName)}</strong> — ${esc(item.booking.serviceName)} on ${esc(item.booking.date)} at ${esc(item.booking.start)} (${esc(item.channel)}, due ${esc(item.dueAt.slice(0, 16).replace("T", " "))})</p>
               <p>${esc(message.text)}</p>
               <div class="shop-actions">
                 ${item.channel === "whatsapp" && message.whatsapp ? `<a class="btn btn-small" target="_blank" rel="noopener" href="${esc(message.whatsapp.url)}">Send on WhatsApp</a>` : ""}
                 ${item.channel === "email" && message.email ? `<a class="btn btn-small" href="mailto:${esc(message.email.to)}?subject=${encodeURIComponent(message.email.subject)}&body=${encodeURIComponent(message.email.text)}">Send by email</a>` : ""}
                 <button class="btn btn-small" type="button" data-reminder-sent="${i}">Mark sent</button>
               </div></div>`;
           }).join("")}`;
    panel.appendChild(card);
    const saveConfig = (next) => {
      const problems = validateReminderConfig(next);
      if (problems.length) { renderBookingReminders.status = problems.join(" "); return false; }
      store("kelik-booking-settings", { ...load("kelik-booking-settings", {}), reminders: next });
      return true;
    };
    const rerender = () => { card.remove(); renderBookingReminders(); };
    card.querySelector("#remindersEnabled").addEventListener("change", (event) => {
      if (saveConfig({ ...config, enabled: event.target.checked })) rerender();
    });
    card.querySelectorAll("[data-rule-delete]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const rules = config.rules.filter((_, i) => i !== Number(btn.dataset.ruleDelete));
        if (saveConfig({ ...config, rules })) rerender();
      }));
    card.querySelector("#reminderRuleForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const hours = Number(event.target.hours.value);
      const channel = event.target.channel.value;
      const rule = { id: `${channel}-${hours}h`, hoursBefore: hours, channel, enabled: true };
      if (saveConfig({ ...config, rules: [...config.rules, rule] })) {
        renderBookingReminders.status = "Reminder rule added.";
        rerender();
      } else rerender();
    });
    card.querySelectorAll("[data-reminder-sent]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const item = due[Number(btn.dataset.reminderSent)];
        store("kelik-bookings", markReminderSent(load("kelik-bookings", []), item.booking.id, item.key));
        renderBookingReminders.status = "Reminder marked sent — it will not queue again.";
        rerender();
      }));
  }
  renderBookingReminders.status = "";

  /* ---------------- Data / Diagnostics / QA / Deploy / Source ----
   * Those panels are rendered by the shell (app.js); this adds
   * the editor Studio heading + buttons the shell does not render
   * yet, idempotently: if the shell renders the same heading or
   * button itself, the enhancer adds nothing. Headings are the
   * nav labels; page labels are clean URL paths (no .html). */
  const cleanPath = (path) => {
    const clean = String(path || "").replace(/^\.?\//, "").replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/");
    if (clean === "" || clean === "index.html" || clean === "index/") return "/";
    return clean.startsWith("/") ? clean : `/${clean}`;
  };
  const hasButton = (panel, label) =>
    [...panel.querySelectorAll("button")].some((b) => b.textContent.trim() === label);
  const hasHeading = (panel, label) =>
    [...panel.querySelectorAll("h1,h2,h3,h4")].some((h) => h.textContent.trim() === label);
  function parityButton(label, onClick, primary) {
    const btn = document.createElement("button");
    btn.className = primary ? "btn btn-primary" : "btn";
    btn.type = "button";
    btn.textContent = label;
    btn.dataset.parityTools = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
  function ensureHeading(panel, label) {
    if (!panel || hasHeading(panel, label)) return;
    const heading = document.createElement("h3");
    heading.textContent = label;
    heading.dataset.parityTools = label;
    panel.prepend(heading);
  }
  function enhanceToolsPanels() {
    ensureHeading(document.querySelector("#tab-data"), "Data tables");
    ensureHeading(document.querySelector("#tab-qa"), "QA");
    const deploy = document.querySelector("#tab-deploy");
    if (deploy && deploy.childElementCount > 0) {
      ensureHeading(deploy, "Deploy plan");
      if (!hasButton(deploy, "Open Publish")) {
        deploy.appendChild(parityButton("Open Publish", () => {
          const publish = [...document.querySelectorAll('.tab-btn[data-tab="deploy"]')]
            .find((b) => b.textContent.trim() === "Publish");
          if (publish) publish.click(); else openTab("deploy");
        }));
      }
    }
    const diagnostics = document.querySelector("#tab-diagnostics");
    if (diagnostics && diagnostics.childElementCount > 0) {
      ensureHeading(diagnostics, "Diagnostics");
      // Editor shows "Fix it for me" on fixable diagnostics; the
      // hosted fix engine is the shell Repair action, so the
      // button runs exactly that — only while errors are shown.
      if (diagnostics.querySelector(".diag.error") && !hasButton(diagnostics, "Fix it for me")) {
        diagnostics.appendChild(parityButton("Fix it for me", () => {
          const repair = document.querySelector("#repairBtn");
          if (repair) repair.click();
          else toast("Repair is not available on this screen.");
        }));
      }
    }
    const source = document.querySelector("#tab-source");
    if (source) {
      ensureHeading(source, "Source");
      const page = state().pages[state().current] || state().pages[0];
      let label = source.querySelector("[data-parity-source-label]");
      if (!label) {
        label = document.createElement("p");
        label.dataset.paritySourceLabel = "true";
        const editor = source.querySelector("#sourceEditor");
        if (editor) source.insertBefore(label, editor); else source.appendChild(label);
      }
      if (page) {
        const text = `${page.name} (${cleanPath(page.path)})`;
        if (label.textContent !== text) label.textContent = text;
      }
      if (!hasButton(source, "Save source")) {
        const row = document.createElement("div");
        row.className = "shop-actions";
        row.append(
          parityButton("Save source", () => {
            // Hosted source edits apply as you type; Save re-applies
            // the current text through the same input path and
            // confirms it, like editor's "Source saved" message.
            const editor = source.querySelector("#sourceEditor");
            if (editor) editor.dispatchEvent(new Event("input", { bubbles: true }));
            if (ctx.refresh) ctx.refresh();
            toast("Source saved — publish to make it live.");
          }, true),
          parityButton("Open Diagnostics", () => openTab("diagnostics")),
          parityButton("Open Builder", () => {
            const builder = document.querySelector('[data-nav="builder"]');
            if (builder) builder.click(); else openTab("dashboard");
          }),
        );
        source.appendChild(row);
      }
    }
  }
  let enhanceQueued = false;
  function mountToolsParity() {
    if (mountToolsParity.done || typeof MutationObserver === "undefined") return;
    mountToolsParity.done = true;
    const queue = () => {
      if (enhanceQueued) return;
      enhanceQueued = true;
      queueMicrotask(() => { enhanceQueued = false; enhanceToolsPanels(); });
    };
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    queue();
  }
  mountToolsParity();

  return {
    renderDashboard,
    renderContentTypes,
    renderMediaEdit,
    renderThemeLibrary,
    renderSiteEditor,
    renderBookingReminders,
    mountCommandPalette,
    openCommandPalette,
  };
}
