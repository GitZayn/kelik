/**
 * Kelik Studio (hosted) — Site tools screens: Library
 * (sections/patterns + synced blocks), Customizer / Global Styles (global styles
 * + identity), Menus, Widgets, Site settings, and
 * Links (permalinks + redirects).
 *
 * Self-contained: injects its panels (never tab buttons — each
 * screen has exactly one entry: an Appearance hub card, or the
 * Settings card for Site settings) into the Studio shell and
 * talks to app.js through window.__kelikBridge. Renderers are
 * registered on window.__kelikSiteToolsScreens so app.js
 * switchTab() can open a panel that has no tab button. All logic
 * lives in the shared pure model (lib/studio/*), the same code
 * editor Studio uses — state shape is identical in both.
 */

import {
  PATTERN_CATEGORIES,
  STARTER_PATTERNS,
  deletePattern,
  duplicatePattern,
  insertPattern,
  listPatterns,
  renamePattern,
  saveSectionAsPattern,
} from "./lib/studio/patterns.js";
import {
  convertSectionToSynced,
  deleteSyncedBlock,
  detachSyncedBlock,
  editSyncedBlockEverywhere,
  insertSyncedBlock,
  syncedUsage,
} from "./lib/studio/synced-blocks.js";
import {
  FONT_CHOICES,
  globalStylesContrastWarnings,
  validateGlobalStyles,
} from "./lib/studio/global-styles.js";
import {
  MENU_LOCATIONS,
  addMenuItem,
  assignMenu,
  createMenu,
  deleteMenu,
  flattenMenu,
  menuPageKey,
  moveMenuItem,
  removeMenuItem,
  renameMenu,
} from "./lib/studio/site-menus.js";
import {
  WIDGET_AREAS,
  WIDGET_TYPES,
  addWidget,
  moveWidget,
  newWidget,
  removeWidget,
  updateWidget,
} from "./lib/studio/widgets.js";
import {
  COMMON_TIMEZONES,
  DATE_FORMATS,
  PERMALINK_STRUCTURES,
} from "./lib/studio/site-settings.js";
import {
  REDIRECT_STATUSES,
  addRedirect,
  deleteRedirect,
  redirectOutputFiles,
  renamePagePermalink,
} from "./lib/studio/permalinks.js";
import { DEFAULT_GLOBAL_CSS } from "./lib/global-css.js";
import { inspectFontUpload } from "./lib/studio/font-library.js";
import {
  applyHomepageChoice,
  applySiteToolsToPages,
  parseSiteTools,
  validateSiteTools,
} from "./lib/studio/site-tools.js";

const bridge = () => window.__kelikBridge;
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Clean URL path for a page file path: index.html -> /, contact.html -> /contact/. */
function cleanPath(path) {
  const clean = String(path || "").replace(/^\.?\//, "").replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/");
  if (clean === "" || clean === "index.html" || clean === "index/") return "/";
  return clean.startsWith("/") ? clean : `/${clean}`;
}
function state() {
  const s = bridge().getState();
  if (!s.siteTools) s.siteTools = parseSiteTools(undefined);
  else s.siteTools = parseSiteTools(s.siteTools);
  // Adopt hand-written GLOBALCSS lines into the CSS box when
  // the project state has none yet (same rule as editor Studio).
  if (!(s.siteTools.globalStyles.customCss || "").trim()) {
    for (const page of s.pages || []) {
      const lines = String(page.source || "").split("\n")
        .map((line) => /^\s*GLOBALCSS\s+"((?:\\.|[^"\\])*)"\s*$/.exec(line))
        .filter(Boolean)
        .map((m) => m[1].replace(/\\(.)/g, "$1"));
      if (lines.length > 0) {
        s.siteTools.globalStyles.customCss = lines.join("\n");
        break;
      }
    }
  }
  // Site settings / Customizer identity show the current site,
  // never blanks, while the project already has a name: seed
  // empty fields from state (project name, identity, account
  // email when the shell carries one). Seeding only fills
  // blanks — an owner's typed value is never overwritten.
  const settings = s.siteTools.settings;
  const identity = s.siteTools.globalStyles.identity;
  if (!settings.title.trim()) settings.title = identity.title.trim() || s.projectName || "";
  if (!identity.title.trim()) identity.title = settings.title;
  if (!settings.tagline.trim()) settings.tagline = identity.tagline || "";
  if (!identity.tagline.trim()) identity.tagline = settings.tagline;
  if (!settings.adminEmail.trim()) settings.adminEmail = s.adminEmail || s.email || "";
  return s;
}
function tools() { return state().siteTools; }
function pages() {
  return state().pages.map((p) => ({ file: p.file, path: p.path, label: p.name, source: p.source }));
}
function writePages(next) {
  const s = state();
  s.pages = s.pages.map((p, i) => ({ ...p, path: next[i].path, source: next[i].source }));
}
function persist(message) {
  bridge().save();
  bridge().refresh();
  if (message) bridge().toast(message);
}
function fail(err) {
  bridge().toast(err instanceof Error ? err.message : String(err));
}

/** Apply the whole site-tools state to every page. */
function applyAll(message = "Saved — applied to every page. Publish/deploy to make it live.") {
  try {
    const problems = validateSiteTools(tools());
    if (problems.length > 0) throw new Error(problems[0]);
    let nextPages = pages();
    let nextTools = tools();
    if (nextTools.settings.homepageFile) {
      const home = applyHomepageChoice(nextPages, nextTools.redirects, nextTools.settings.homepageFile);
      nextPages = home.pages;
      nextTools = { ...nextTools, redirects: home.redirects };
      state().siteTools = nextTools;
    }
    const applied = applySiteToolsToPages(nextPages, nextTools);
    writePages(applied.pages);
    // One toast: a placement note must not replace the success
    // message (it read as a failure when the menu had applied).
    persist(applied.notes.length > 0 ? `${message} ${applied.notes[0]}` : message);
    renderAll();
  } catch (err) {
    fail(err);
  }
}

/* ---------------------------------------------------------------- */
/* Library: patterns + synced blocks                                 */
/* ---------------------------------------------------------------- */

let libraryFilter = "all";
let libraryQuery = "";

function renderLibrary() {
  const panel = $("#tab-library");
  if (!panel) return;
  const t = tools();
  const current = bridge().currentPage();
  const items = listPatterns(t.patterns, { category: libraryFilter, query: libraryQuery });
  const usage = new Map(t.synced.map((b) => [b.id, syncedUsage(pages(), b)]));
  panel.innerHTML =
    `<h3>Sections library</h3>` +
    `<p>Starter packs (hero, pricing, FAQ, call to action…) and your saved sections. Inserting copies the section; synced blocks stay connected.</p>` +
    `<div class="shop-row">` +
    `<label>Category <select id="libCategory"><option value="all">All</option>` +
    PATTERN_CATEGORIES.map((c) => `<option value="${c.id}"${libraryFilter === c.id ? " selected" : ""}>${c.label}</option>`).join("") +
    `</select></label>` +
    `<label>Search <input id="libQuery" type="search" value="${esc(libraryQuery)}" placeholder="hero, pricing, offer…"></label>` +
    `<label>Name <input id="libSectionName" placeholder="Name"></label>` +
    `<button class="btn" type="button" id="libSaveSection">Save as reusable section</button>` +
    `<button class="btn btn-primary" type="button" id="libConvertSynced">Make it a synced block</button>` +
    `</div>` +
    `<div class="theme-grid">` +
    items.map((p) =>
      `<div class="theme-card"><strong>${esc(p.name)}</strong>` +
      `<p>${"starter" in p && p.starter
        ? esc(p.description || "")
        : `${esc(p.description || "Your saved section")} · ${esc(p.category)}`}</p>` +
      `<button class="btn btn-primary" type="button" data-lib-insert="${esc(p.id)}">Insert</button>` +
      ("starter" in p && p.starter ? "" :
        ` <button class="btn" type="button" data-lib-rename="${esc(p.id)}">Rename</button>` +
        ` <button class="btn" type="button" data-lib-duplicate="${esc(p.id)}">Duplicate</button>` +
        ` <button class="btn" type="button" data-lib-delete="${esc(p.id)}">Delete</button>`) +
      `</div>`,
    ).join("") +
    `</div>` +
    `<h3>Synced blocks</h3>` +
    (t.synced.length === 0
      ? `<p class="prop-empty">None yet — convert a section above.</p>`
      : t.synced.map((b) => {
          const u = usage.get(b.id);
          return `<div class="shop-row"><strong>${esc(b.name)} (synced)</strong>` +
            `<span>${u.placements} placement(s) on ${u.pages.length} page(s). Edit once — every placement updates.</span>` +
            `<button class="btn" type="button" data-synced-insert="${esc(b.id)}">Place on page</button>` +
            `<button class="btn" type="button" data-synced-detach="${esc(b.id)}">Detach on this page</button>` +
            `<button class="btn" type="button" data-synced-delete="${esc(b.id)}">Delete…</button></div>` +
            `<label>Block content (Kelik source) ` +
            `<textarea data-synced-source="${esc(b.id)}" rows="6" spellcheck="false">${esc(b.source)}</textarea></label>` +
            `<button class="btn btn-primary" type="button" data-synced-save="${esc(b.id)}">Save &amp; update everywhere</button>`;
        }).join(""));

  $("#libCategory").addEventListener("change", (e) => { libraryFilter = e.target.value; renderLibrary(); });
  $("#libQuery").addEventListener("input", (e) => { libraryQuery = e.target.value; renderLibrary(); $("#libQuery")?.focus(); });
  $("#libSaveSection").addEventListener("click", () => {
    const name = $("#libSectionName").value.trim();
    if (!name) { fail(new Error("Give the saved section a name first.")); return; }
    try {
      const s = state();
      s.siteTools = { ...t, patterns: saveSectionAsPattern(t.patterns, current.source, s.selected ?? 0, { name }) };
      persist(`Saved “${name}” to your library.`);
      renderLibrary();
    } catch (err) { fail(err); }
  });
  $("#libConvertSynced").addEventListener("click", () => {
    const name = $("#libSectionName").value.trim();
    if (!name) { fail(new Error("Give the synced block a name first.")); return; }
    try {
      const s = state();
      const converted = convertSectionToSynced(t.synced, current.source, s.selected ?? 0, name);
      s.siteTools = { ...t, synced: converted.library };
      current.source = converted.pageSource;
      persist(`“${name}” is now a synced block — edit it here and every placement updates.`);
      renderLibrary();
    } catch (err) { fail(err); }
  });
  $$("[data-lib-insert]", panel).forEach((btn) => btn.addEventListener("click", () => {
    try {
      const s = state();
      current.source = insertPattern(current.source, t.patterns, btn.dataset.libInsert, (s.selected ?? 0) + 1);
      persist("Section inserted — click its text to edit it.");
    } catch (err) { fail(err); }
  }));
  $$("[data-lib-rename]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const name = window.prompt("New name:");
    if (!name) return;
    try {
      state().siteTools = { ...t, patterns: renamePattern(t.patterns, btn.dataset.libRename, name) };
      persist("Renamed."); renderLibrary();
    } catch (err) { fail(err); }
  }));
  $$("[data-lib-duplicate]", panel).forEach((btn) => btn.addEventListener("click", () => {
    try {
      state().siteTools = { ...t, patterns: duplicatePattern(t.patterns, btn.dataset.libDuplicate) };
      persist("Duplicated."); renderLibrary();
    } catch (err) { fail(err); }
  }));
  $$("[data-lib-delete]", panel).forEach((btn) => btn.addEventListener("click", () => {
    if (!window.confirm("Delete this saved section? Pages already using a copy keep theirs.")) return;
    state().siteTools = { ...t, patterns: deletePattern(t.patterns, btn.dataset.libDelete) };
    persist("Deleted."); renderLibrary();
  }));
  $$("[data-synced-insert]", panel).forEach((btn) => btn.addEventListener("click", () => {
    try {
      const block = t.synced.find((b) => b.id === btn.dataset.syncedInsert);
      current.source = insertSyncedBlock(current.source, block, (state().selected ?? 0) + 1);
      persist(`Placed “${block.name}” — it stays in sync with the library copy.`);
      renderLibrary();
    } catch (err) { fail(err); }
  }));
  $$("[data-synced-save]", panel).forEach((btn) => btn.addEventListener("click", () => {
    try {
      const source = $(`[data-synced-source="${btn.dataset.syncedSave}"]`, panel).value;
      const edited = editSyncedBlockEverywhere(pages(), t.synced, btn.dataset.syncedSave, source);
      writePages(edited.pages);
      state().siteTools = { ...t, synced: edited.library };
      persist(`Updated everywhere (${edited.changed.length} page(s) changed).`);
      renderLibrary();
    } catch (err) { fail(err); }
  }));
  $$("[data-synced-detach]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const block = t.synced.find((b) => b.id === btn.dataset.syncedDetach);
    current.source = detachSyncedBlock(current.source, block);
    persist("Detached — this page now has its own copy.");
    renderLibrary();
  }));
  $$("[data-synced-delete]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const remove = window.confirm(
      "Delete this synced block?\n\nOK = remove every placement from every page.\nCancel = keep the content as plain copies (detach everywhere).",
    );
    try {
      const deleted = deleteSyncedBlock(pages(), t.synced, btn.dataset.syncedDelete, remove ? "remove" : "detach");
      writePages(deleted.pages);
      state().siteTools = { ...t, synced: deleted.library };
      persist(remove ? "Synced block and its placements removed." : "Synced block deleted; placements kept as plain copies.");
      renderLibrary();
    } catch (err) { fail(err); }
  }));
}

function download(filename, content) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------------------------------------------- */
/* Design: global styles + identity                                  */
/* ---------------------------------------------------------------- */

function colourField(label, key, value) {
  return `<label>${label} <input type="color" data-gs-colour="${key}" value="${esc(value)}"> ` +
    `<input type="text" data-gs-colour-text="${key}" value="${esc(value)}" size="8"></label>`;
}

function renderDesign() {
  const panel = $("#tab-design");
  if (!panel) return;
  const gs = tools().globalStyles;
  const warnings = globalStylesContrastWarnings(gs);
  const customFamilies = [...new Set((gs.customFonts || []).map((f) => f.family))];
  const fontOptions = (selected) =>
    FONT_CHOICES.map((f) => `<option value="${esc(f.name)}"${f.name === selected ? " selected" : ""}>${esc(f.name)}${f.kind === "google" ? " (Google Fonts)" : ""}</option>`).join("") +
    customFamilies.map((name) => `<option value="${esc(name)}"${name === selected ? " selected" : ""}>${esc(name)} (your font)</option>`).join("");
  panel.innerHTML =
    `<h3>Customizer — global styles</h3>` +
    `<p>Site-wide colours, fonts, heading sizes, buttons, spacing and identity. Applying rewrites the STYLE block on every page — ordinary Kelik source, checked by the same proofs.</p>` +
    (warnings.length ? `<p class="alert-bad" role="alert">${warnings.map(esc).join("<br>")}</p>` : "") +
    `<h4>Colours</h4><div class="shop-row">` +
    colourField("Brand colour", "brand", gs.colours.brand) +
    colourField("Accent colour", "accent", gs.colours.accent) +
    colourField("Background", "background", gs.colours.background) +
    colourField("Text colour", "ink", gs.colours.ink) +
    colourField("Surface", "surface", gs.colours.surface) +
    colourField("Muted", "muted", gs.colours.muted) +
    colourField("Text on brand", "onBrand", gs.colours.onBrand) +
    `</div><h4>Fonts &amp; type</h4><div class="shop-row">` +
    `<label>Heading font <select data-gs="fonts.heading">${fontOptions(gs.fonts.heading)}</select></label>` +
    `<label>Body font <select data-gs="fonts.body">${fontOptions(gs.fonts.body)}</select></label>` +
    `<label>Base text size <input data-gs="baseSize" value="${esc(gs.baseSize)}" size="7"></label>` +
    `<label>H1 size <input data-gs="headingSizes.h1" value="${esc(gs.headingSizes.h1)}" size="7"></label>` +
    `<label>H2 size <input data-gs="headingSizes.h2" value="${esc(gs.headingSizes.h2)}" size="7"></label>` +
    `<label>H3 size <input data-gs="headingSizes.h3" value="${esc(gs.headingSizes.h3)}" size="7"></label>` +
    `<label>Heading weight <select data-gs="headingWeight">${[400, 500, 600, 700, 800, 900].map((w) => `<option${String(w) === gs.headingWeight ? " selected" : ""}>${w}</option>`).join("")}</select></label>` +
    `</div><h4>Your own fonts</h4>` +
    `<p>Upload your own font (.woff2, .woff, .ttf or .otf). It ships with your site in <code>fonts/</code> — nothing loads from elsewhere — and you can pick it as heading/body font above or use its family name in classes and global CSS. Google Fonts in the lists above load from Google instead.</p>` +
    ((gs.customFonts || []).length === 0
      ? `<p class="prop-empty">No custom fonts yet.</p>`
      : (gs.customFonts || []).map((f, i) =>
          `<div class="shop-row"><strong style="font-family:'${esc(f.family)}'">${esc(f.family)}</strong><span>${f.weight} ${esc(f.style)} · ${esc(f.path)}</span>` +
          `<button class="btn btn-small" type="button" data-font-remove="${i}">Remove</button></div>`).join("")) +
    `<div class="shop-row"><label>Font file <input id="gsFontFile" type="file" accept=".woff2,.woff,.ttf,.otf"></label>` +
    `<label>Family name <input id="gsFontFamily" placeholder="Family name (optional — read from file name)"></label>` +
    `<label>Weight <select id="gsFontWeight"><option value="">Weight from file name</option>${[100,200,300,400,500,600,700,800,900].map((w) => `<option>${w}</option>`).join("")}</select></label>` +
    `<button class="btn" type="button" id="gsFontUpload">Upload custom font</button></div>` +
    `<h4>Buttons &amp; spacing</h4><div class="shop-row">` +
    colourField("Button background", "button.background", gs.button.background) +
    colourField("Button text", "button.colour", gs.button.colour) +
    `<label>Button radius <input data-gs="button.radius" value="${esc(gs.button.radius)}" size="8"></label>` +
    `<label>Button padding <input data-gs="button.padding" value="${esc(gs.button.padding)}" size="10"></label>` +
    `<label>Content width <input data-gs="spacing.containerWidth" value="${esc(gs.spacing.containerWidth)}" size="8"></label>` +
    `<label>Section padding <input data-gs="spacing.sectionPadding" value="${esc(gs.spacing.sectionPadding)}" size="10"></label>` +
    `</div><h4>Identity</h4><div class="shop-row">` +
    `<label>Site title <input data-gs="identity.title" value="${esc(gs.identity.title)}"></label>` +
    `<label>Tagline <input data-gs="identity.tagline" value="${esc(gs.identity.tagline)}"></label>` +
    `<label>Logo (path or URL) <input data-gs="identity.logo" value="${esc(gs.identity.logo)}" ></label>` +
    `<label>Logo alt text <input data-gs="identity.logoAlt" value="${esc(gs.identity.logoAlt)}"></label>` +
    `</div><button class="btn btn-primary" type="button" id="gsApply">Apply design</button>` +
    `<h4>Global custom CSS (whole website)</h4>` +
    `<p>Your own CSS for every page — utility classes like <code>.flex-row</code> / <code>.flex-col</code>, element rules and media queries. ` +
    `Saving stamps it into every page, so compiled pages and the Builder canvas preview show the same thing. ` +
    `It is emitted after Kelik's CSS, so it overrides the defaults below — for example <code>.container { max-width: 900px; }</code>. ` +
    `@import, external url()s and javascript: URLs are refused.</p>` +
    `<label>Custom CSS <textarea id="gsCustomCss" rows="14" spellcheck="false" style="width:100%;box-sizing:border-box" ` +
    `placeholder=".flex-row { display: flex; flex-direction: row; }&#10;.flex-col { display: flex; flex-direction: column; }">${esc(gs.customCss || "")}</textarea></label>` +
    `<p class="hint">Risk warning: custom CSS can hurt contrast or layout on every page. The safety check still runs before publishing, and the proof record marks this CSS unverified.</p>` +
    `<button class="btn btn-primary" type="button" id="gsCssSave">Save global CSS</button>` +
    `<h4>Default global CSS (always shipped)</h4>` +
    `<p class="hint">Container widths: mobile full width, tablet max 720px, desktop max 1140px. Only classes a page uses are emitted.</p>` +
    `<label>Default CSS <textarea rows="12" readonly spellcheck="false" style="width:100%;box-sizing:border-box">${esc(DEFAULT_GLOBAL_CSS)}</textarea></label>`;

  const setPath = (obj, path, value) => {
    const parts = path.split(".");
    let cursor = obj;
    for (const part of parts.slice(0, -1)) cursor = cursor[part];
    cursor[parts[parts.length - 1]] = value;
  };
  $$("[data-gs]", panel).forEach((input) => input.addEventListener("change", () => {
    setPath(tools().globalStyles, input.dataset.gs, input.value);
    bridge().save();
  }));
  $$("[data-gs-colour]", panel).forEach((input) => input.addEventListener("input", () => {
    const key = input.dataset.gsColour;
    if (key.startsWith("button.")) setPath(tools().globalStyles, key, input.value);
    else tools().globalStyles.colours[key] = input.value;
    const text = $(`[data-gs-colour-text="${key}"]`, panel);
    if (text) text.value = input.value;
    bridge().save();
  }));
  $$("[data-gs-colour-text]", panel).forEach((input) => input.addEventListener("change", () => {
    const key = input.dataset.gsColourText;
    if (key.startsWith("button.")) setPath(tools().globalStyles, key, input.value);
    else tools().globalStyles.colours[key] = input.value;
    bridge().save();
    renderDesign();
  }));
  $$("[data-font-remove]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const removed = tools().globalStyles.customFonts.splice(Number(btn.dataset.fontRemove), 1)[0];
    if (removed && state().files) delete state().files[removed.path];
    bridge().save();
    renderDesign();
    bridge().toast("Font removed — Apply design to update every page.");
  }));
  $("#gsFontUpload").addEventListener("click", async () => {
    const file = $("#gsFontFile").files?.[0];
    if (!file) { fail(new Error("Pick a font file first (.woff2, .woff, .ttf or .otf).")); return; }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const weight = $("#gsFontWeight").value;
      const upload = inspectFontUpload(file.name, bytes, {
        family: $("#gsFontFamily").value.trim() || undefined,
        weight: weight ? Number(weight) : undefined,
      });
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const s = state();
      s.files = s.files || {};
      const previous = s.files[upload.path];
      s.files[upload.path] = `data:font/${upload.format};base64,${btoa(binary)}`;
      try {
        localStorage.setItem("kelik-studio-v1", JSON.stringify(s));
      } catch {
        if (previous === undefined) delete s.files[upload.path]; else s.files[upload.path] = previous;
        throw new Error("This browser's storage is full, so the font could not be kept here. Use a smaller .woff2 file or export the site to free space. Nothing was added.");
      }
      const list = tools().globalStyles.customFonts;
      const at = list.findIndex((f) => f.family.toLowerCase() === upload.family.toLowerCase() && f.weight === upload.weight && f.style === upload.style);
      const entry = { family: upload.family, path: upload.path, weight: upload.weight, style: upload.style };
      if (at >= 0) list[at] = entry; else list.push(entry);
      bridge().save();
      renderDesign();
      bridge().toast(`${upload.family} ${upload.weight} added — pick it as heading/body font, then Apply design.`);
    } catch (err) { fail(err); }
  });
  $("#gsApply").addEventListener("click", () => {
    tools().globalStyles.customCss = $("#gsCustomCss").value;
    const problems = validateGlobalStyles(tools().globalStyles);
    if (problems.length > 0) { fail(new Error(problems[0])); return; }
    applyAll("Design applied to every page.");
  });
  $("#gsCssSave").addEventListener("click", () => {
    if (!window.confirm(
      "Risk warning: save this CSS for the whole website? It applies to every page and can hurt contrast or layout. The safety check runs before publishing.",
    )) return;
    tools().globalStyles.customCss = $("#gsCustomCss").value;
    const problems = validateGlobalStyles(tools().globalStyles);
    if (problems.length > 0) { fail(new Error(problems[0])); return; }
    applyAll("Global CSS saved — it applies to every page and the Builder preview.");
  });
}

/* ---------------------------------------------------------------- */
/* Menus                                                             */
/* ---------------------------------------------------------------- */

let selectedMenuId = "";

function renderMenus() {
  const panel = $("#tab-sitemenus");
  if (!panel) return;
  const t = tools();
  if (!t.menus.menus.some((m) => m.id === selectedMenuId)) selectedMenuId = t.menus.menus[0]?.id ?? "";
  const menu = t.menus.menus.find((m) => m.id === selectedMenuId);
  const locationOptions = (selected) =>
    `<option value="">— none —</option>` +
    t.menus.menus.map((m) => `<option value="${esc(m.id)}"${m.id === selected ? " selected" : ""}>${esc(m.name)}</option>`).join("");
  panel.innerHTML =
    `<h3>Menus</h3><p>Named menus with nested items and custom links, assigned to locations. Saving writes each assigned menu into every page.</p>` +
    `<div class="shop-row"><label>Menu <select id="menuSelect">` +
    (t.menus.menus.length === 0 ? `<option value="">No menus yet</option>` : "") +
    t.menus.menus.map((m) => `<option value="${esc(m.id)}"${m.id === selectedMenuId ? " selected" : ""}>${esc(m.name)}</option>`).join("") +
    `</select></label>` +
    `<button class="btn" type="button" id="menuCreate">New menu</button>` +
    (menu ? `<button class="btn" type="button" id="menuRename">Rename</button><button class="btn" type="button" id="menuDelete">Delete this menu</button>` : "") +
    `</div>` +
    (menu
      ? `<div>` + flattenMenu(menu).map(({ item, depth }) =>
          `<div class="shop-row" style="margin-left:${(depth - 1) * 28}px"><strong>${esc(item.label)}</strong><span>${esc(item.url)}</span>` +
          `<button class="btn btn-small" type="button" data-menu-move="up:${esc(item.id)}">↑</button>` +
          `<button class="btn btn-small" type="button" data-menu-move="down:${esc(item.id)}">↓</button>` +
          `<button class="btn btn-small" type="button" data-menu-move="indent:${esc(item.id)}">Indent</button>` +
          `<button class="btn btn-small" type="button" data-menu-move="outdent:${esc(item.id)}">Outdent</button>` +
          `<button class="btn btn-small" type="button" data-menu-remove="${esc(item.id)}">Remove</button></div>`,
        ).join("") + `</div>` +
        `<div class="shop-row"><label>New item label <input id="menuItemLabel"></label>` +
        `<label>Address <input id="menuItemUrl" placeholder="about/ or https://…"></label>` +
        `<label>Under <select id="menuItemParent"><option value="">Top level</option>` +
        flattenMenu(menu).map(({ item, depth }) => `<option value="${esc(item.id)}">${"— ".repeat(depth - 1)}${esc(item.label)}</option>`).join("") +
        `</select></label><button class="btn" type="button" id="menuItemAdd">Add item</button></div>`
      : `<p class="prop-empty">Create a menu to get started.</p>`) +
    `<h4>Locations</h4><div class="shop-row">` +
    MENU_LOCATIONS.map((loc) =>
      `<label>${loc.label} <select data-menu-location="${loc.id}">${locationOptions(t.menus.locations[loc.id] ?? "")}</select></label>`,
    ).join("") +
    `</div><p class="hint">${MENU_LOCATIONS.map((l) => `${l.label}: ${l.hint}`).join(" ")}</p>` +
    `<button class="btn btn-primary" type="button" id="menusApply">Apply menus</button>`;

  $("#menuSelect").addEventListener("change", (e) => { selectedMenuId = e.target.value; renderMenus(); });
  $("#menuCreate").addEventListener("click", () => {
    const name = window.prompt("Menu name:");
    if (!name) return;
    try {
      state().siteTools = { ...t, menus: createMenu(t.menus, name) };
      selectedMenuId = tools().menus.menus[tools().menus.menus.length - 1].id;
      bridge().save(); renderMenus();
    } catch (err) { fail(err); }
  });
  $("#menuRename")?.addEventListener("click", () => {
    const name = window.prompt("New menu name:", menu.name);
    if (!name) return;
    try { state().siteTools = { ...t, menus: renameMenu(t.menus, menu.id, name) }; bridge().save(); renderMenus(); }
    catch (err) { fail(err); }
  });
  $("#menuDelete")?.addEventListener("click", () => {
    if (!window.confirm(`Delete menu “${menu.name}”? Locations using it are cleared on next apply.`)) return;
    state().siteTools = { ...t, menus: deleteMenu(t.menus, menu.id) };
    bridge().save(); renderMenus();
  });
  $("#menuItemAdd")?.addEventListener("click", () => {
    try {
      const label = $("#menuItemLabel").value.trim();
      const url = $("#menuItemUrl").value.trim();
      state().siteTools = {
        ...t,
        menus: addMenuItem(t.menus, menu.id, {
          label,
          url,
          parentId: $("#menuItemParent").value || null,
        }),
      };
      bridge().save(); renderMenus();
      // Same guidance as editor Studio: the item is saved, but
      // only Apply writes it into pages — and a page address
      // with no such page yet will refuse that Apply.
      let note = "";
      if (!/^(https?:\/\/|mailto:|tel:|#)/i.test(url)) {
        const pathOnly = url.split(/[?#]/)[0];
        const isFile = /\.[a-z0-9]+$/i.test(pathOnly) && !/\.(html?|kelik)$/i.test(pathOnly);
        let key = menuPageKey(pathOnly);
        if (key === "" || key === "index" || key === "home") key = "index";
        if (!isFile && !pages().some((p) => menuPageKey(p.path) === key)) {
          note = ` Note: “${url}” is not a page on this site yet — create that page first (Pages), or Apply will refuse while this menu is assigned to a location.`;
        }
      }
      bridge().toast(`“${label}” added to “${menu.name}” — click Apply menus below to save it into every page.${note}`);
    } catch (err) { fail(err); }
  });
  $$("[data-menu-move]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const [direction, itemId] = btn.dataset.menuMove.split(":");
    try {
      state().siteTools = { ...t, menus: moveMenuItem(t.menus, menu.id, itemId, direction) };
      bridge().save(); renderMenus();
    } catch (err) { fail(err); }
  }));
  $$("[data-menu-remove]", panel).forEach((btn) => btn.addEventListener("click", () => {
    state().siteTools = { ...t, menus: removeMenuItem(t.menus, menu.id, btn.dataset.menuRemove) };
    bridge().save(); renderMenus();
  }));
  $$("[data-menu-location]", panel).forEach((select) => select.addEventListener("change", () => {
    try {
      state().siteTools = { ...t, menus: assignMenu(t.menus, select.dataset.menuLocation, select.value || null) };
      bridge().save();
    } catch (err) { fail(err); }
  }));
  $("#menusApply").addEventListener("click", () => applyAll("Menus applied to every page."));
}

/* ---------------------------------------------------------------- */
/* Widgets                                                           */
/* ---------------------------------------------------------------- */

let selectedArea = "sidebar";

function renderWidgets() {
  const panel = $("#tab-widgets");
  if (!panel) return;
  const t = tools();
  const widgets = t.widgets[selectedArea];
  const field = (widget, key, label, value) =>
    `<label>${label} <input data-widget-field="${esc(widget.id)}:${key}" value="${esc(value)}"></label>`;
  panel.innerHTML =
    `<h3>Widget areas</h3><p>Small blocks around the page. Saving writes each area into every page; an empty area is removed.</p>` +
    `<div class="shop-row"><label>Area <select id="widgetArea">` +
    WIDGET_AREAS.map((a) => `<option value="${a.id}"${a.id === selectedArea ? " selected" : ""}>${a.label} (${t.widgets[a.id].length})</option>`).join("") +
    `</select></label><span class="hint">${esc(WIDGET_AREAS.find((a) => a.id === selectedArea)?.hint ?? "")}</span>` +
    `<label>Add widget <select id="widgetType">${WIDGET_TYPES.map((w) => `<option value="${w.id}">${w.label}</option>`).join("")}</select></label>` +
    `<button class="btn" type="button" id="widgetAdd">Add</button></div>` +
    (widgets.length === 0 ? `<p class="prop-empty">No widgets in this area.</p>` : "") +
    widgets.map((w) =>
      `<div class="theme-card"><strong>${esc(WIDGET_TYPES.find((x) => x.id === w.type)?.label ?? w.type)}</strong>` +
      `<div class="shop-row">${field(w, "title", "Title", w.title)}` +
      (w.type === "text" ? `<label>Text <textarea data-widget-field="${esc(w.id)}:body" rows="3">${esc(w.body)}</textarea></label>` : "") +
      (w.type === "links" ? `<label>Links (Label | address, one per line) <textarea data-widget-links="${esc(w.id)}" rows="3">${esc(w.links.map((l) => `${l.label} | ${l.url}`).join("\n"))}</textarea></label>` : "") +
      (w.type === "contact"
        ? field(w, "phone", "Phone", w.phone) + field(w, "email", "Email", w.email) + field(w, "address", "Address", w.address)
        : "") +
      (w.type === "image"
        ? field(w, "imageSrc", "Image path/URL", w.imageSrc) + field(w, "imageAlt", "Alt text", w.imageAlt) + field(w, "imageUrl", "Link (optional)", w.imageUrl)
        : "") +
      (w.type === "menu"
        ? `<label>Menu <select data-widget-field="${esc(w.id)}:menuId"><option value="">Choose…</option>` +
          t.menus.menus.map((m) => `<option value="${esc(m.id)}"${m.id === w.menuId ? " selected" : ""}>${esc(m.name)}</option>`).join("") +
          `</select></label>`
        : "") +
      `<button class="btn btn-small" type="button" data-widget-move="up:${esc(w.id)}">↑</button>` +
      `<button class="btn btn-small" type="button" data-widget-move="down:${esc(w.id)}">↓</button>` +
      `<button class="btn btn-small" type="button" data-widget-remove="${esc(w.id)}">Remove</button></div></div>`,
    ).join("") +
    `<button class="btn btn-primary" type="button" id="widgetsApply">Apply widgets</button>`;

  $("#widgetArea").addEventListener("change", (e) => { selectedArea = e.target.value; renderWidgets(); });
  $("#widgetAdd").addEventListener("click", () => {
    state().siteTools = { ...t, widgets: addWidget(t.widgets, selectedArea, newWidget($("#widgetType").value)) };
    bridge().save(); renderWidgets();
  });
  $$("[data-widget-field]", panel).forEach((input) => input.addEventListener("change", () => {
    const [id, key] = input.dataset.widgetField.split(":");
    try {
      state().siteTools = { ...t, widgets: updateWidget(t.widgets, selectedArea, id, { [key]: input.value }) };
      bridge().save();
    } catch (err) { fail(err); }
  }));
  $$("[data-widget-links]", panel).forEach((input) => input.addEventListener("change", () => {
    const links = input.value.split("\n").map((line) => {
      const [label, url] = line.split("|").map((s) => (s ?? "").trim());
      return { label: label ?? "", url: url ?? "" };
    }).filter((l) => l.label || l.url);
    state().siteTools = { ...t, widgets: updateWidget(t.widgets, selectedArea, input.dataset.widgetLinks, { links }) };
    bridge().save();
  }));
  $$("[data-widget-move]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const [direction, id] = btn.dataset.widgetMove.split(":");
    state().siteTools = { ...t, widgets: moveWidget(t.widgets, selectedArea, id, direction) };
    bridge().save(); renderWidgets();
  }));
  $$("[data-widget-remove]", panel).forEach((btn) => btn.addEventListener("click", () => {
    state().siteTools = { ...t, widgets: removeWidget(t.widgets, selectedArea, btn.dataset.widgetRemove) };
    bridge().save(); renderWidgets();
  }));
  $("#widgetsApply").addEventListener("click", () => applyAll("Widgets applied to every page."));
}

/* ---------------------------------------------------------------- */
/* Site settings                                                     */
/* ---------------------------------------------------------------- */

function renderSiteSettings() {
  const panel = $("#tab-sitesettings");
  if (!panel) return;
  const s = tools().settings;
  panel.innerHTML =
    `<p>General settings for the whole website. Language and search visibility are written into every page; the homepage choice swaps the homepage and redirects the old address.</p>` +
    `<div class="shop-row">` +
    `<label>Site title <input data-setting="title" value="${esc(s.title)}"></label>` +
    `<label>Tagline <input data-setting="tagline" value="${esc(s.tagline)}"></label>` +
    `<label>Language <input data-setting="language" value="${esc(s.language)}"></label>` +
    `<label>Admin email <input data-setting="adminEmail" type="email" value="${esc(s.adminEmail)}"></label>` +
    `</div><div class="shop-row">` +
    `<label>Timezone <select data-setting="timezone">${COMMON_TIMEZONES.map((tz) => `<option${tz === s.timezone ? " selected" : ""}>${tz}</option>`).join("")}</select></label>` +
    `<label>Date format <select data-setting="dateFormat">${DATE_FORMATS.map((f) => `<option value="${esc(f.id)}"${f.id === s.dateFormat ? " selected" : ""}>${esc(f.label)}</option>`).join("")}</select></label>` +
    `<label>Homepage <select data-setting="homepageFile"><option value="">Current homepage</option>` +
    state().pages.map((p) => `<option value="${esc(p.file)}"${p.file === s.homepageFile ? " selected" : ""}>${esc(p.name)} (${esc(cleanPath(p.path))})</option>`).join("") +
    `</select></label>` +
    `<label>Permalink structure <select data-setting="permalinkStructure">` +
    PERMALINK_STRUCTURES.map((p) => `<option value="${p.id}"${p.id === s.permalinkStructure ? " selected" : ""}>${p.label} — ${esc(p.example.replace(/\.html/g, "/"))}</option>`).join("") +
    `</select></label>` +
    `</div><label><input type="checkbox" id="settingHide"${s.hideFromSearch ? " checked" : ""}> Hide this site from search engines</label>` +
    `<p class="hint">Risk warning: hiding asks search engines to remove every page from results. Visitors with the address can still open it.</p>` +
    `<button class="btn btn-primary" type="button" id="settingsApply">Apply settings</button>`;

  $$("[data-setting]", panel).forEach((input) => input.addEventListener("change", () => {
    tools().settings[input.dataset.setting] = input.value;
    bridge().save();
  }));
  $("#settingHide").addEventListener("change", (e) => {
    if (e.target.checked && !window.confirm(
      "Risk warning: hiding this site from search engines asks them to remove every page from search results. New customers will not find it. Continue?",
    )) {
      e.target.checked = false;
      return;
    }
    tools().settings.hideFromSearch = e.target.checked;
    bridge().save();
  });
  $("#settingsApply").addEventListener("click", () => applyAll("Settings applied."));
}

/* ---------------------------------------------------------------- */
/* Links: permalinks + redirects                                     */
/* ---------------------------------------------------------------- */

function renderLinks() {
  const panel = $("#tab-links");
  if (!panel) return;
  const t = tools();
  panel.innerHTML =
    `<h3>Links — permalinks &amp; redirects</h3>` +
    `<p>Renaming a page address rewrites internal links and records a permanent redirect. Redirects publish as static pages plus <code>_redirects</code> and <code>redirects.json</code>.</p>` +
    `<h4>Page addresses</h4>` +
    state().pages.map((p) =>
      `<div class="shop-row"><strong>${esc(p.name)}</strong><span>${esc(cleanPath(p.path))}</span>` +
      (p.path === "index.html"
        ? `<span class="hint">Home page — always /</span>`
        : `<label>New address <input data-rename-slug="${esc(p.file)}" placeholder="new-name"></label>` +
          `<button class="btn" type="button" data-rename-page="${esc(p.file)}">Rename + redirect</button>`) +
      `</div>`,
    ).join("") +
    `<h4>Redirects (${t.redirects.length})</h4>` +
    (t.redirects.length === 0 ? `<p class="prop-empty">No redirects yet.</p>` : "") +
    t.redirects.map((r) =>
      `<div class="shop-row"><span><code>${esc(r.from)}</code> → <code>${esc(r.to)}</code> (${r.status})</span>` +
      (r.note ? `<span class="hint">${esc(r.note)}</span>` : "") +
      `<button class="btn btn-small" type="button" data-redirect-delete="${esc(r.id)}">Delete</button></div>`,
    ).join("") +
    `<div class="shop-row"><label>Old address <input id="redirectFrom" placeholder="old-page/"></label>` +
    `<label>New address <input id="redirectTo" placeholder="new-page/"></label>` +
    `<label>Type <select id="redirectStatus">${REDIRECT_STATUSES.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join("")}</select></label>` +
    `<button class="btn" type="button" id="redirectAdd">Add redirect</button>` +
    `<button class="btn" type="button" id="redirectDownload">Download _redirects</button></div>`;

  $$("[data-rename-page]", panel).forEach((btn) => btn.addEventListener("click", () => {
    const slug = $(`[data-rename-slug="${btn.dataset.renamePage}"]`, panel).value;
    try {
      const renamed = renamePagePermalink(pages(), t.redirects, btn.dataset.renamePage, slug);
      writePages(renamed.pages);
      state().siteTools = { ...t, redirects: renamed.redirects };
      persist(`${renamed.oldPath} renamed to ${renamed.newPath} — old address redirects.`);
      renderLinks();
    } catch (err) { fail(err); }
  }));
  $("#redirectAdd").addEventListener("click", () => {
    try {
      state().siteTools = {
        ...t,
        redirects: addRedirect(t.redirects, {
          from: $("#redirectFrom").value,
          to: $("#redirectTo").value,
          status: Number($("#redirectStatus").value),
        }, state().pages.map((p) => p.path)),
      };
      persist("Redirect added — it publishes with the site.");
      renderLinks();
    } catch (err) { fail(err); }
  });
  $$("[data-redirect-delete]", panel).forEach((btn) => btn.addEventListener("click", () => {
    if (!window.confirm("Delete this redirect? Old shared links to that address will stop working.")) return;
    state().siteTools = { ...t, redirects: deleteRedirect(t.redirects, btn.dataset.redirectDelete) };
    persist("Redirect deleted.");
    renderLinks();
  }));
  $("#redirectDownload").addEventListener("click", () => {
    const files = redirectOutputFiles(t.redirects);
    download("_redirects", files["_redirects"] ?? "");
  });
}

/* ---------------------------------------------------------------- */
/* Panel injection — no tab buttons                                  */
/* ---------------------------------------------------------------- */
/* Duplicate-entry rule: these screens are reached exactly once,    */
/* from a hub card (Appearance for library/design/sitemenus/        */
/* widgets/links, Settings for sitesettings). Injecting top tabs    */
/* here as well gave every screen two entries, so only the panels   */
/* are created; app.js switchTab() shows the panel and calls the    */
/* renderer registered below.                                       */

const SCREENS = [
  { id: "library", label: "Sections library", render: renderLibrary },
  { id: "design", label: "Customizer", render: renderDesign },
  { id: "sitemenus", label: "Menus", render: renderMenus },
  { id: "widgets", label: "Widgets", render: renderWidgets },
  { id: "sitesettings", label: "Site settings", render: renderSiteSettings },
  { id: "links", label: "Links", render: renderLinks },
];

function renderAll() {
  for (const screen of SCREENS) {
    const panel = $(`#tab-${screen.id}`);
    if (panel && !panel.hidden) screen.render();
  }
}

function showTab(id) {
  // Prefer the shell's switchTab: it hides every panel (including
  // these) and dispatches to the registered renderer.
  if (bridge()?.openTab) { bridge().openTab(id); return; }
  $$(".tab-panel").forEach((panel) => { panel.hidden = panel.id !== `tab-${id}`; });
  SCREENS.find((screen) => screen.id === id)?.render();
}

function init() {
  if (!bridge()) return;
  const bottom = $(".bottom");
  if (!bottom) return;
  window.__kelikSiteToolsScreens = Object.fromEntries(
    SCREENS.map((screen) => [screen.id, screen.render]),
  );
  for (const screen of SCREENS) {
    if ($(`#tab-${screen.id}`)) continue;
    const panel = document.createElement("div");
    panel.id = `tab-${screen.id}`;
    panel.className = "tab-panel";
    panel.hidden = true;
    bottom.appendChild(panel);
  }
  // Deep link for screenshots/support: ?tab=library etc.
  const wanted = new URLSearchParams(location.search).get("tab");
  if (wanted && SCREENS.some((screen) => screen.id === wanted)) showTab(wanted);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
