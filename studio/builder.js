/**
 * Kelik Builder — the visual page builder inside Kelik Studio.
 *
 * Layering, stated in the UI copy too: Kelik the language is the
 * agent-safe programming language / compiler / engine underneath;
 * Kelik Studio is the CMS built on it, and Kelik Builder is
 * Studio's visual editor. Blocks are ordinary Kelik language
 * source — Save writes the page's `.kelik` file, and Publish only
 * proceeds when the language layer's checks pass (zero compile
 * errors + the proof record verifies + no Builder validation
 * failure).
 *
 * This module owns the Builder surfaces (block palette, block list,
 * block property panel, undo/redo + save/publish/rollback bar,
 * click-a-block-in-preview selection) and talks to the Studio shell
 * (app.js) through the small host interface passed to createBuilder:
 *
 *   host.getSource()            current page .kelik source
 *   host.getPage()              { name, file, path } of current page
 *   host.getSelected()          selected block index
 *   host.select(index)          select a block (re-renders panels)
 *   host.applyEdit(fn, opts)    run a source edit through Studio
 *                               (records undo history, recompiles)
 *   host.setSourceDirect(src)   replace source + refresh (undo etc.)
 *   host.compileState()         { diagnostics, html, verifyOk }
 *   host.download(name, body)   save a file to the owner's machine
 *   host.toast(message)
 *   host.isPhone() / host.setView(name)
 *   host.getPropTarget() / host.setPropTarget(target)
 */

import {
  BLOCK_PALETTE,
  BuilderHistory,
  addBlock,
  applyBlockProps,
  canRollback,
  contrastVerdict,
  createVersionHistory,
  duplicateBlock,
  getSectionStyleProps,
  listBlocks,
  moveBlock,
  publishGate,
  publishVersion,
  removeBlock,
  rollbackVersion,
  saveVersion,
  setBlockImageAlt,
  setSectionProp,
  setSectionText,
  snapSpacing,
  validateBlockProps,
  CSS_PANEL_GROUPS,
  applyCssPanelProps,
  applyCustomCss,
  applyElementCss,
  copySection,
  listNavigator,
  listSiteClasses,
  pasteSection,
  readCustomCss,
  readElementCss,
  setSectionClasses,
  setSectionId,
  getElementStyleProps,
  getElementVisibility,
  setElementVisibility,
  setElementClasses,
  setElementId,
  spacingSides,
  spacingProps,
  SPACING_UNITS,
  listLayers,
  renameLayer,
  setLayerLocked,
  assertUnlocked,
  extractStyleProps,
  applyStyleProps,
  listClasses,
  renameClass,
  classDeleteWarning,
  deleteClass,
  editClassProps,
  createHistory,
  pushHistory,
  jumpToHistory,
  applyInlineTextEdit,
  moveBlockIntoContainer,
  listTemplates,
  templateEditWarning,
  applyTemplateEdit,
  searchFonts,
  applyFontToSource,
} from "./lib/index.js";

const CONTAINER_KINDS = new Set([
  "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST", "TABLE",
  "SIDEBAR", "ROW", "COLUMNS", "CAROUSEL", "CALLBAR", "FORM",
]);

const PROP_LABELS = {
  URL: "Link URL",
  CAPTION: "Caption",
  NAME: "Field name",
  PLACEHOLDER: "Placeholder",
  SOURCE: "Source",
  TITLE: "Title",
  QUOTE: "Quote",
  AUTHOR: "Author",
  ROLE: "Role",
  LABEL: "Label",
  DONE: "Done text",
};

/** 8-point padding presets offered before the custom value. */
const PADDING_PRESETS = [
  "0px", "8px 16px", "16px 24px", "24px", "32px 24px",
  "48px 24px", "64px 24px", "80px 24px", "96px 24px",
];

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function debounce(fn, ms) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

const ICONS = {
  grip: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="5" cy="3" r="1.4" fill="currentColor"/><circle cx="11" cy="3" r="1.4" fill="currentColor"/><circle cx="5" cy="8" r="1.4" fill="currentColor"/><circle cx="11" cy="8" r="1.4" fill="currentColor"/><circle cx="5" cy="13" r="1.4" fill="currentColor"/><circle cx="11" cy="13" r="1.4" fill="currentColor"/></svg>',
  up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3l5 6H3z" fill="currentColor"/></svg>',
  down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13L3 7h10z" fill="currentColor"/></svg>',
  copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  trash: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M6 4V2h4v2M4 4l1 10h6l1-10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

export function createBuilder(host, els) {
  const history = new BuilderHistory("");
  let versions = createVersionHistory();
  let versionsKey = null;
  let drag = null; // { kind: "block", index } | { kind: "palette", blockId }
  let dropTarget = null;
  // Nested element selection (batch 2): node path inside the
  // selected block ("self" = the block itself).
  let selectedPath = "self";
  let lastSelectedIndex = -1;
  // Parity-remaining: named history panel, style clipboard, and
  // the open "more tools" panel (classes / fonts / templates).
  let panelHistory = createHistory("");
  let styleClipboard = null;
  let toolsOpen = "";
  let fontQuery = "";
  let propTab = "content"; // Content first; Style/Advanced on demand
  let paletteQuery = "";
  let templateEditFile = "";
  const layerMap = () => {
    const map = new Map();
    try {
      for (const layer of listLayers(host.getSource())) {
        map.set(`${layer.section}|${layer.path}`, layer);
      }
    } catch { /* unparseable source: no layer meta */ }
    return map;
  };
  const lockSvg = (locked) => locked
    ? '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
    : '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>';
  const eyeSvg = (open) => open
    ? '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/></svg>'
    : '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.6M6.6 6.9A16.6 16.6 0 0 0 2 12s3.5 6 10 6c1.5 0 2.9-.3 4.1-.9"/></svg>';
  function eyeDevice() {
    const target = host.getPropTarget();
    return target === "tablet" || target === "mobile" ? target : "desktop";
  }
  function selectElement(index, path) {
    selectedPath = path;
    lastSelectedIndex = index;
    host.select(index);
    if (host.isPhone()) host.setView("edit");
  }
  function syncSelectedPath() {
    const index = host.getSelected();
    if (index !== lastSelectedIndex) { selectedPath = "self"; lastSelectedIndex = index; }
  }

  /* ---------------- versions (save / publish / rollback) -------- */

  function loadVersions() {
    const key = `kelik-builder-versions-${host.getPage().file}`;
    if (key === versionsKey) return;
    versionsKey = key;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? "null");
      versions =
        parsed && Array.isArray(parsed.versions)
          ? { ...createVersionHistory(), ...parsed }
          : createVersionHistory();
    } catch {
      versions = createVersionHistory();
    }
  }

  function persistVersions() {
    try {
      localStorage.setItem(versionsKey, JSON.stringify(versions));
    } catch {
      /* storage full/blocked: versions live in memory this session */
    }
  }

  function currentVersion() {
    return versions.versions.find((v) => v.id === versions.currentId) ?? null;
  }

  function isDirty() {
    const saved = currentVersion();
    return saved === null || saved.source !== host.getSource();
  }

  function save() {
    versions = saveVersion(versions, host.getSource());
    persistVersions();
    host.download(host.getPage().file, host.getSource());
    renderBar();
    host.toast(
      `Saved ${host.getPage().file} — the .kelik language source underneath this page (version ${versions.currentId})`,
    );
  }

  function pageIssues() {
    return listBlocks(host.getSource()).flatMap((b) =>
      validateBlockProps({
        color: b.style.COLOR,
        background: b.style.BACKGROUND,
        padding: b.style.PADDING,
        align: b.style.ALIGN,
        alt: b.imageAlt ?? undefined,
        hasImage: b.hasImage,
        backgroundImage: Boolean(b.style.BACKGROUNDIMAGE),
      }),
    );
  }

  function publish() {
    const { diagnostics, html, verifyOk } = host.compileState();
    const gate = publishGate({ diagnostics, verifyOk, issues: pageIssues() });
    if (!gate.ok) {
      renderBar(`Publish blocked: ${gate.reasons[0]}`);
      host.toast(`Publish blocked — ${gate.reasons.join(" ")}`);
      return;
    }
    const result = publishVersion(versions, host.getSource(), gate);
    versions = result.history;
    persistVersions();
    if (html !== null) host.download(host.getPage().path, html, "text/html");
    renderBar();
    host.toast(
      `Published ${host.getPage().name} — verify PASS${gate.warnings.length ? ` with ${gate.warnings.length} warning(s)` : ""}. Deploy from the Deploy plan tab when ready.`,
    );
  }

  function rollback() {
    const result = rollbackVersion(versions);
    if (result === null) {
      host.toast("No earlier saved version to roll back to — Save first");
      return;
    }
    // Verify-gated (3.20): restore only if that version still
    // compiles and its proof verifies; otherwise keep the
    // current page exactly as it is.
    if (typeof host.verifySource === "function") {
      const verify = host.verifySource(result.source);
      if (!verify.ok) {
        renderBar(`Rollback blocked: ${verify.problems[0] ?? "that version no longer verifies"}`);
        host.toast(
          `Rollback stopped by the verify gate — that version no longer passes, so your current page is unchanged. ${verify.problems[0] ?? ""}`,
        );
        return;
      }
    }
    versions = result.history;
    persistVersions();
    history.reset(result.source);
    host.setSourceDirect(result.source);
    host.toast(`Rolled back to saved version ${result.version.id} (${result.version.label})`);
  }

  /* ---------------- undo / redo --------------------------------- */

  function undo() {
    const source = history.undo();
    if (source === null) return;
    if (panelHistory.index > 0) panelHistory = { ...panelHistory, index: panelHistory.index - 1 };
    host.setSourceDirect(source);
    host.toast("Undone");
  }

  function redo() {
    const source = history.redo();
    if (source === null) return;
    if (panelHistory.index < panelHistory.entries.length - 1) {
      panelHistory = { ...panelHistory, index: panelHistory.index + 1 };
    }
    host.setSourceDirect(source);
    host.toast("Redone");
  }

  /** Jump to a named step in the history panel. */
  function jumpHistory(index) {
    try {
      panelHistory = jumpToHistory(panelHistory, index);
    } catch (err) { host.toast(err.message); return; }
    const entry = panelHistory.entries[panelHistory.index];
    history.reset(entry.source);
    host.setSourceDirect(entry.source);
    host.toast(`Session step: ${entry.label}`);
  }

  /* ---------------- shell sync ---------------------------------- */

  /**
   * Called on every Studio refresh. When the page source changed
   * outside Builder edits (page switch, import, generate, repair),
   * reset undo history to it and load that page's saved versions.
   */
  function sync() {
    loadVersions();
    if (history.current !== host.getSource()) {
      history.reset(host.getSource());
      panelHistory = createHistory(host.getSource(), { label: "Open page" });
    }
    renderBar();
  }

  /** Record an edit Studio just applied, for undo/redo + the
   * named history panel (label from the edit kind). */
  function record(next, coalesceKey) {
    history.push(next, coalesceKey ? { coalesceKey } : {});
    const label = coalesceKey
      ? coalesceKey.split(":")[0].replace(/^./, (c) => c.toUpperCase()) + " edit"
      : "Edit";
    panelHistory = pushHistory(panelHistory, label, next, { coalesceWithinMs: 1500 });
  }

  /* ---------------- builder bar --------------------------------- */

  function renderBar(note) {
    const bar = els.builderBar;
    if (!bar) return;
    const saved = currentVersion();
    const published = versions.versions.find((v) => v.id === versions.publishedId);
    const status =
      note ??
      (isDirty()
        ? saved
          ? `Unsaved changes since version ${saved.id}`
          : "Not saved yet"
        : `Saved as version ${saved.id}`) +
        (published ? ` · published version ${published.id}` : " · not published");
    // Build once, then update in place: replacing the buttons on
    // every refresh would swallow the first click after an edit
    // (the node under the pointer disappears between mousedown
    // and click).
    if (!bar.dataset.built) {
      bar.dataset.built = "true";
      bar.innerHTML = `
      <span class="builder-bar-label">Kelik Builder</span>
      <button class="btn btn-small" type="button" data-builder="undo" title="Undo (Ctrl+Z)">Undo</button>
      <button class="btn btn-small" type="button" data-builder="redo" title="Redo (Ctrl+Shift+Z)">Redo</button>
      <button class="btn btn-small" type="button" data-builder="save" title="Save this page's .kelik language source">Save .kelik</button>
      <button class="btn btn-small btn-primary" type="button" data-builder="publish" title="Publish only when compile + verify pass">Publish</button>
      <button class="btn btn-small" type="button" data-builder="rollback" title="Roll back to the previous saved version">Rollback</button>
      <span class="builder-status" role="status"></span>`;
      bar.querySelector('[data-builder="undo"]').addEventListener("click", undo);
      bar.querySelector('[data-builder="redo"]').addEventListener("click", redo);
      bar.querySelector('[data-builder="save"]').addEventListener("click", save);
      bar.querySelector('[data-builder="publish"]').addEventListener("click", publish);
      bar.querySelector('[data-builder="rollback"]').addEventListener("click", rollback);
    }
    bar.querySelector('[data-builder="undo"]').disabled = !history.canUndo;
    bar.querySelector('[data-builder="redo"]').disabled = !history.canRedo;
    bar.querySelector('[data-builder="rollback"]').disabled = !canRollback(versions);
    bar.querySelector(".builder-status").textContent = status;
  }

  /* ---------------- block palette ------------------------------- */

  function insertAt(blockId, atIndex) {
    const def = BLOCK_PALETTE.find((b) => b.id === blockId);
    if (blockId === "custom-code" && !confirm("Add a Custom code block?\n\nCustom code can break layout or slow this page. It runs sandboxed, Kelik guarantees cover the rest of the page, and the block is marked unverified in the proof report. Verify still checks the page before publishing.\n\nContinue?")) return;
    host.applyEdit(() => addBlock(host.getSource(), blockId, atIndex).source, {
      select: atIndex,
      message: `${def ? def.name : "Block"} added — edit it in the Block panel`,
    });
    if (host.isPhone()) host.setView("edit");
  }

  const PALETTE_LABELS = {
    Content: "Text & buttons", Media: "Photos & video", Layout: "Layout",
    Commerce: "Shop & prices", Engagement: "Forms & extras",
  };
  function renderPalette() {
    const categories = [...new Set(BLOCK_PALETTE.map((b) => b.category))];
    els.palette.innerHTML =
      `<label class="palette-search"><span class="visually-hidden">Search blocks</span>` +
      `<input type="search" data-palette-search placeholder="Search blocks \u2014 try photo, price, form" value="${esc(paletteQuery)}" autocomplete="off"></label>` +
      categories
        .map(
          (category) => `
        <h3 class="palette-category" data-palette-category="${esc(category)}">${esc(PALETTE_LABELS[category] ?? category)}</h3>
        ${BLOCK_PALETTE.filter((b) => b.category === category)
          .map(
            (b) =>
              `<button class="snippet-btn block-btn" type="button" draggable="true" data-block="${esc(b.id)}" data-search="${esc(`${b.name} ${b.description} ${PALETTE_LABELS[category] ?? category}`.toLowerCase())}" title="Click to add it to the page, or drag it where you want it"><strong>${esc(b.name)}</strong><span>${esc(b.description)}</span></button>`,
          )
          .join("")}`,
        )
        .join("") +
      `<p class="prop-empty palette-none" hidden>No blocks match that search. Clear it to see every block.</p>`;
    const search = els.palette.querySelector("[data-palette-search]");
    const applySearch = () => {
      const q = paletteQuery.trim().toLowerCase();
      let anyVisible = false;
      els.palette.querySelectorAll("[data-block]").forEach((btn) => {
        const show = !q || btn.dataset.search.includes(q);
        btn.hidden = !show;
        if (show) anyVisible = true;
      });
      els.palette.querySelectorAll("[data-palette-category]").forEach((head) => {
        let el = head.nextElementSibling;
        let visible = false;
        while (el && !el.hasAttribute("data-palette-category")) {
          if (el.hasAttribute("data-block") && !el.hidden) visible = true;
          el = el.nextElementSibling;
        }
        head.hidden = !visible;
      });
      els.palette.querySelector(".palette-none").hidden = anyVisible;
    };
    search.addEventListener("input", () => { paletteQuery = search.value; applySearch(); });
    applySearch();
    els.palette.querySelectorAll("[data-block]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const count = listBlocks(host.getSource()).length;
        insertAt(btn.dataset.block, Math.min(host.getSelected() + 1, count));
      });
      btn.addEventListener("dragstart", (event) => {
        drag = { kind: "palette", blockId: btn.dataset.block };
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("text/plain", `kelik-block:${btn.dataset.block}`);
      });
      btn.addEventListener("dragend", () => {
        drag = null;
        clearDropMarks();
      });
    });
  }

  /* ---------------- block list ---------------------------------- */

  function clearDropMarks() {
    els.sectionList
      .querySelectorAll(".drop-before, .drop-after")
      .forEach((el) => el.classList.remove("drop-before", "drop-after"));
  }

  function blockAction(action, index) {
    const source = host.getSource();
    // Locked layers refuse edit/delete/move in plain English.
    try {
      if (action === "del") assertUnlocked(source, index, "delete");
      else if (action === "up" || action === "down") assertUnlocked(source, index, "move");
      else if (action === "dup" || action === "paste") assertUnlocked(source, index, "edit");
    } catch (err) { host.toast(err.message); return; }
    const count = listBlocks(source).length;
    if (action === "up" && index > 0) {
      host.applyEdit(() => moveBlock(source, index, index - 1), { select: index - 1 });
    } else if (action === "down" && index < count - 1) {
      host.applyEdit(() => moveBlock(source, index, index + 1), { select: index + 1 });
    } else if (action === "dup") {
      host.applyEdit(() => duplicateBlock(source, index), {
        select: index + 1,
        message: "Block duplicated",
      });
    } else if (action === "copy") {
      clipboard = copySection(source, index);
      try { navigator.clipboard?.writeText(clipboard); } catch {}
      host.toast("Block copied — Paste puts it after the selected block, on any page.");
      renderBlocks();
    } else if (action === "paste") {
      if (!clipboard) { host.toast("Nothing copied yet — Copy a block first."); return; }
      host.applyEdit(() => pasteSection(source, clipboard, index + 1), { select: index + 1, message: "Block pasted" });
    } else if (action === "del") {
      host.applyEdit(() => removeBlock(source, index), {
        select: Math.max(0, index - 1),
        message: "Block removed — Undo brings it back",
      });
    }
  }

  let clipboard = "";
  function layerButtons(index, path, layer) {
    const locked = layer?.locked === true;
    const name = layer?.name ?? "";
    return `<button class="nav-eye" type="button" data-layer-rename="${esc(path)}"
        title="Rename this layer${name ? ` (now \u201c${esc(name)}\u201d)` : ""}" aria-label="Rename layer">Rename</button>
      <button class="nav-eye${locked ? " nav-hidden" : ""}" type="button" data-layer-lock="${esc(path)}"
        aria-pressed="${locked}" title="${locked ? "Unlock — locked blocks cannot be edited, deleted or moved" : "Lock — a locked block cannot be edited, deleted or moved until unlocked"}">${lockSvg(locked)}</button>`;
  }
  function navigatorRows(index) {
    const node = listNavigator(host.getSource())[index];
    if (!node || node.children.length === 0) return "";
    const device = eyeDevice();
    const layers = layerMap();
    const rows = [];
    const walk = (n) => {
      const visible = n.visibility[device];
      const isSel = index === host.getSelected() && selectedPath === n.path;
      const layer = layers.get(`${index}|${n.path}`);
      const display = layer?.name ? `${layer.name} (${n.kind})` : n.label;
      rows.push(`<div class="nav-row${isSel ? " nav-selected" : ""}" draggable="true"
        data-nav-drag="${esc(n.path)}" data-nav-kind="${esc(n.kind)}"
        style="padding-left:${n.depth * 14}px"
        title="Drag onto a container block to move this element inside it">
        <button class="nav-pick" type="button" data-nav-path="${esc(n.path)}" aria-pressed="${isSel}" title="Select this ${esc(n.kind)} element to style it. Double-click text in the preview to edit it inline.">
          <span class="kind-chip">${esc(n.kind)}</span> <span class="nav-label">${esc(display)}${layer?.locked ? " (locked)" : ""}</span>
        </button>
        ${layerButtons(index, n.path, layer)}
        <button class="nav-eye${visible ? "" : " nav-hidden"}" type="button" data-nav-eye="${esc(n.path)}"
          aria-pressed="${!visible}" title="${visible ? "Hide" : "Show"} this element on ${device}">${eyeSvg(visible)}</button>
      </div>`);
      n.children.forEach(walk);
    };
    node.children.forEach(walk);
    return `<div class="navigator" aria-label="Layers inside this block — click an element to style it, rename or lock it, drag it onto a container to move it inside, eye shows or hides it on ${device}">${rows.join("")}</div>`;
  }

  /** Drop the dragged block/element inside a container. */
  function dropIntoContainer(section, path) {
    const current = drag;
    drag = null;
    dropTarget = null;
    clearDropMarks();
    if (!current || (current.kind !== "element" && current.kind !== "block")) return;
    const from = current.kind === "element"
      ? { section: current.section, path: current.path }
      : current.index;
    // Append inside the container: a large index is clamped by
    // the model to the child count via its range check, so ask
    // for the current child count first.
    let childCount = 0;
    try {
      const nav = listNavigator(host.getSource())[section];
      const find = (n) => {
        if (!n) return null;
        if (n.path === path) return n;
        for (const c of n.children) { const hit = find(c); if (hit) return hit; }
        return null;
      };
      childCount = find(nav)?.children.length ?? 0;
    } catch { childCount = 0; }
    // Same-parent append: the model removes first, so the last
    // valid slot is one less than the current child count.
    if (typeof from === "object" && from.section === section && childCount > 0) {
      const parent = from.path.includes(".")
        ? from.path.slice(0, from.path.lastIndexOf(".")) : "self";
      if (parent === path) childCount -= 1;
    }
    host.applyEdit(
      () => moveBlockIntoContainer(host.getSource(), from, { section, path }, childCount),
      { select: section, message: "Block moved inside the container" },
    );
  }

  function renderBlocks() {
    syncSelectedPath();
    const blocks = listBlocks(host.getSource());
    if (blocks.length === 0) {
      els.sectionList.innerHTML =
        '<p class="prop-empty">No blocks yet — drag one in from the palette, click a palette block, or fix the page source.</p>';
      wireListDrop(0);
      return;
    }
    const layers = layerMap();
    els.sectionList.innerHTML = blocks
      .map((b) => {
        const layer = layers.get(`${b.index}|self`);
        return `
      <article class="section-card${b.index === host.getSelected() ? " selected" : ""}" draggable="true" data-index="${b.index}" data-kind="${esc(b.kind)}" tabindex="0" role="button" aria-pressed="${b.index === host.getSelected()}" aria-label="Block ${b.index + 1}: ${esc(layer?.name || b.label)}${layer?.locked ? " (locked)" : ""}. Enter selects, Alt plus arrow keys move, Delete removes. Drop a dragged element here to move it inside this block.">
        <div class="section-card-head">
          <span class="drag-handle" title="Drag to reorder, or onto another container to move inside it">${ICONS.grip}</span>
          <span class="kind-chip">${esc(b.kind)}</span>
          <span class="section-label">${esc(layer?.name || b.label)}${layer?.locked ? " (locked)" : ""}</span>
          ${layerButtons(b.index, "self", layer)}
        </div>`;
      })
      .map((html, i) => html + `
        <div class="section-meta">${blocks[i].texts.length} editable text${blocks[i].texts.length === 1 ? "" : "s"}${blocks[i].hasImage ? " · image" : ""}</div>
        ${navigatorRows(blocks[i].index)}
        <div class="section-actions">
          <button class="icon-btn" type="button" data-act="up" title="Move up">${ICONS.up} Up</button>
          <button class="icon-btn" type="button" data-act="down" title="Move down">${ICONS.down} Down</button>
          <button class="icon-btn" type="button" data-act="dup" title="Duplicate">${ICONS.copy} Duplicate</button>
          <button class="icon-btn" type="button" data-act="copy" title="Copy block">Copy</button>
          <button class="icon-btn" type="button" data-act="paste" title="Paste copied block after this one">Paste</button>
          <button class="icon-btn danger" type="button" data-act="del" title="Remove">${ICONS.trash} Remove</button>
        </div>
      </article>`)
      .join("");

    els.sectionList.querySelectorAll(".section-card").forEach((card) => {
      const index = Number(card.dataset.index);
      card.addEventListener("click", (event) => {
        if (event.target.closest("[data-act]") || event.target.closest(".navigator") || event.target.closest("[data-layer-rename],[data-layer-lock]")) return;
        selectElement(index, "self");
      });
      card.querySelectorAll("[data-nav-path]").forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          selectElement(index, btn.dataset.navPath);
        });
      });
      card.querySelectorAll("[data-nav-eye]").forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          const path = btn.dataset.navEye;
          const device = eyeDevice();
          const visible = getElementVisibility(host.getSource(), index, path)[device];
          selectedPath = path; lastSelectedIndex = index;
          host.applyEdit(
            () => setElementVisibility(host.getSource(), index, path, device, !visible),
            { message: `${visible ? "Hidden" : "Shown"} on ${device}` },
          );
        });
      });
      card.querySelectorAll("[data-layer-rename]").forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          const path = btn.dataset.layerRename;
          const current = layerMap().get(`${index}|${path}`)?.name ?? "";
          const name = prompt("Layer name (leave empty to clear it):", current);
          if (name === null) return;
          host.applyEdit(
            () => renameLayer(host.getSource(), { section: index, path }, name.trim() === "" ? null : name),
            { message: name.trim() === "" ? "Layer name cleared" : `Layer renamed to \u201c${name.trim()}\u201d` },
          );
        });
      });
      card.querySelectorAll("[data-layer-lock]").forEach((btn) => {
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          const path = btn.dataset.layerLock;
          const locked = layerMap().get(`${index}|${path}`)?.locked === true;
          host.applyEdit(
            () => setLayerLocked(host.getSource(), { section: index, path }, !locked),
            { message: locked ? "Layer unlocked — it can be edited again" : "Layer locked — it cannot be edited, deleted or moved until unlocked" },
          );
        });
      });
      // Drag an element row onto a container card/row to move it inside.
      card.querySelectorAll("[data-nav-drag]").forEach((row) => {
        row.addEventListener("dragstart", (event) => {
          event.stopPropagation();
          drag = { kind: "element", section: index, path: row.dataset.navDrag };
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", `kelik-element:${index}:${row.dataset.navDrag}`);
        });
        row.addEventListener("dragend", () => { drag = null; clearDropMarks(); });
        row.addEventListener("dragover", (event) => {
          if (drag?.kind !== "element" && drag?.kind !== "block") return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          row.classList.add("drop-after");
        });
        row.addEventListener("dragleave", () => row.classList.remove("drop-after"));
        row.addEventListener("drop", (event) => {
          event.preventDefault();
          event.stopPropagation();
          row.classList.remove("drop-after");
          dropIntoContainer(index, row.dataset.navDrag);
        });
      });
      card.addEventListener("keydown", (event) => {
        if (event.target.closest("[data-act]")) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          host.select(index);
          if (host.isPhone()) host.setView("edit");
        } else if (event.altKey && event.key === "ArrowUp") {
          event.preventDefault();
          blockAction("up", index);
        } else if (event.altKey && event.key === "ArrowDown") {
          event.preventDefault();
          blockAction("down", index);
        } else if (event.key === "Delete") {
          event.preventDefault();
          blockAction("del", index);
        } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
          event.preventDefault();
          blockAction("dup", index);
        }
      });
      card.querySelectorAll("[data-act]").forEach((btn) => {
        btn.addEventListener("click", () => blockAction(btn.dataset.act, index));
      });
      card.addEventListener("dragstart", (event) => {
        drag = { kind: "block", index };
        card.classList.add("dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
      });
      card.addEventListener("dragend", () => {
        drag = null;
        dropTarget = null;
        clearDropMarks();
        card.classList.remove("dragging");
      });
      card.addEventListener("dragover", (event) => {
        if (drag === null) return;
        if (drag.kind === "element") {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          card.classList.add("drop-after");
          dropTarget = -1; // move inside this container
          return;
        }
        if (drag.kind === "block" && drag.index === index) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = drag.kind === "palette" ? "copy" : "move";
        const rect = card.getBoundingClientRect();
        const after = event.clientY > rect.top + rect.height / 2;
        clearDropMarks();
        card.classList.add(after ? "drop-after" : "drop-before");
        dropTarget = after ? index + 1 : index;
      });
      card.addEventListener("drop", (event) => {
        event.preventDefault();
        if (drag === null || dropTarget === null) return;
        const at = dropTarget;
        const current = drag;
        drag = null;
        dropTarget = null;
        clearDropMarks();
        if (current.kind === "palette") {
          insertAt(current.blockId, at);
        } else if (current.kind === "element") {
          drag = current;
          dropIntoContainer(index, "self");
        } else {
          let to = at;
          if (current.index < to) to -= 1;
          if (to !== current.index) {
            host.applyEdit(() => moveBlock(host.getSource(), current.index, to), { select: to });
          }
        }
      });
    });
    wireListDrop(blocks.length);
  }

  /** Dropping a palette block on empty list space appends it. */
  function wireListDrop(count) {
    els.sectionList.ondragover = (event) => {
      if (drag !== null && drag.kind === "palette" && !event.target.closest(".section-card")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }
    };
    els.sectionList.ondrop = (event) => {
      if (drag !== null && drag.kind === "palette" && !event.target.closest(".section-card")) {
        event.preventDefault();
        const blockId = drag.blockId;
        drag = null;
        insertAt(blockId, count);
      }
    };
  }

  /* ---------------- property panel ------------------------------ */

  function textFieldLabel(text, seen) {
    const field = text.path.split("#")[1] ?? "text";
    let base = "Text";
    if (field.startsWith("prop:")) base = PROP_LABELS[field.slice(5)] ?? field.slice(5);
    seen[base] = (seen[base] ?? 0) + 1;
    return { label: base, ordinal: seen[base] };
  }

  function findNavNode(index, path) {
    const root = listNavigator(host.getSource())[index];
    if (!root) return null;
    let found = root;
    const walk = (n) => { if (n.path === path) found = n; n.children.forEach(walk); };
    walk(root);
    return found;
  }


  /* ---- parity-remaining tools: layer/style, session steps,
   * classes (this page), fonts, layout files (shared pure
   * models from lib). Whole-site design lives in Appearance ->
   * Customizer / Global Styles; templates and header/footer
   * parts live in the Site editor — these panels only point
   * there, they are not second homes for them. ---- */
  function renderBuilderTools(index, path) {
    const source = host.getSource();
    const layer = layerMap().get(`${index}|${path}`);
    let classes = [];
    try { classes = listClasses(source).filter((c) => !c.name.startsWith("studio-")); } catch { classes = []; }
    const fonts = searchFonts(fontQuery).slice(0, 12);
    let templates = [];
    try { templates = listTemplates(host.getProjectFiles ? host.getProjectFiles() : {}); } catch { templates = []; }
    const editingTemplate = templates.find((t) => t.file === templateEditFile);
    return `
    <div class="prop-group">
      <h3>Layer &amp; style</h3>
      <p class="prop-note">${layer?.name ? `Layer name: <strong>${esc(layer.name)}</strong>. ` : "This layer has no name yet — rename it in the navigator. "}${layer?.locked ? "It is <strong>locked</strong>: it cannot be edited, deleted or moved until you unlock it in the navigator." : "Lock it in the navigator to protect it from edits, deletion and moves."}</p>
      <div class="section-actions">
        <button class="icon-btn" type="button" data-copy-style>Copy style</button>
        <button class="icon-btn" type="button" data-paste-style${styleClipboard ? "" : " disabled"}>Paste style</button>
      </div>
      <p class="prop-note">Copy style takes only the look (colours, spacing, type) — never the words, links or photos. Paste style replaces this element's look with the copied one.</p>
      <p class="prop-note" data-tools-error role="alert"></p>
    </div>
    <div class="prop-group">
      <h3>Session steps</h3>
      <p class="prop-note">Edits made in this Builder session on this page. Saved versions and rollback are separate — use Save / Rollback in the Builder bar.</p>
      ${panelHistory.entries.length === 0
        ? '<p class="prop-empty">No edits yet this session.</p>'
        : `<ol class="history-list">${panelHistory.entries.map((entry, i) => `
          <li><button class="icon-btn${i === panelHistory.index ? " nav-selected" : ""}" type="button" data-history-jump="${i}" aria-current="${i === panelHistory.index}">${esc(entry.label)} <span class="prop-note">${esc(entry.at.slice(11, 19))}</span></button></li>`).join("")}</ol>
          <p class="prop-note">Click a step to jump back or forward to it. Editing after a jump starts a new branch.</p>`}
    </div>
    <div class="prop-group">
      <h3>Classes (this page)</h3>
      <p class="prop-note">Reusable classes defined on this page only. Whole-site colours, fonts and spacing live in <strong>Appearance → Customizer / Global Styles</strong>.</p>
      <div class="section-actions"><button class="icon-btn" type="button" data-open-screen="design">Open Customizer / Global Styles</button></div>
      ${classes.length === 0
        ? '<p class="prop-empty">No reusable classes on this page yet. Add one in Class &amp; ID above.</p>'
        : classes.map((c) => `
        <div class="shop-card">
          <strong>.${esc(c.name)}</strong> <span class="prop-note">used ${c.usageCount} time(s)${c.pages.length ? ` on ${esc(c.pages.join(", "))}` : ""}${c.extends ? ` · extends .${esc(c.extends)}` : ""}</span>
          <div class="prop-note">${esc(Object.entries(c.props).map(([k, v]) => `${k} ${v}`).join(" · ") || "No base props")}</div>
          <div class="section-actions">
            <button class="icon-btn" type="button" data-class-rename="${esc(c.name)}">Rename</button>
            <button class="icon-btn" type="button" data-class-edit="${esc(c.name)}">Edit props</button>
            <button class="icon-btn danger" type="button" data-class-delete="${esc(c.name)}">Delete</button>
          </div>
        </div>`).join("")}
    </div>
    <div class="prop-group">
      <h3>Font library</h3>
      <p class="prop-note">Applying a font here sets it on <strong>this page</strong>. The site-wide body and heading fonts are set in <strong>Appearance → Customizer / Global Styles</strong> and apply to every page.</p>
      <div class="prop-row"><label for="font-search">Search fonts</label>
      <input class="prop-input" id="font-search" data-font-search type="search" value="${esc(fontQuery)}" placeholder="e.g. serif, Inter, mono"></div>
      ${fonts.map((f) => `
        <div class="shop-row"><span style="font-family:${esc(f.stack)}"><strong>${esc(f.family)}</strong></span>
        <span class="prop-note">${esc(f.category)} · ${esc(f.source.kind)} · ${f.weights.join("/")}${f.note ? ` — ${esc(f.note)}` : ""}</span>
        <span class="section-actions">
          <button class="icon-btn" type="button" data-font-apply="${esc(f.family)}|${esc(f.source.kind)}|body">Use for body</button>
          <button class="icon-btn" type="button" data-font-apply="${esc(f.family)}|${esc(f.source.kind)}|heading">Headings</button>
        </span></div>`).join("") || '<p class="prop-empty">No fonts match that search.</p>'}
    </div>
    <div class="prop-group">
      <h3>Layout files</h3>
      <p class="prop-note">The layout and partial files behind this page, editable as source. Templates and shared header/footer parts have one home: <strong>Appearance → Site editor</strong>.</p>
      <div class="section-actions"><button class="icon-btn" type="button" data-open-screen="site-editor">Open Site editor</button></div>
      ${templates.length === 0
        ? '<p class="prop-empty">No layout or partial files in this project yet. They appear here when the project has layout or partial files; create templates and header/footer parts in the Site editor.</p>'
        : templates.map((t) => `
        <div class="shop-row"><span><strong>${esc(t.name)}</strong> <span class="prop-note">${esc(t.kind)} · ${esc(t.file)} · used by ${t.usedBy.length} page(s)</span></span>
        <button class="icon-btn" type="button" data-template-edit="${esc(t.file)}">Edit</button></div>`).join("")}
      ${editingTemplate ? `
        <p class="prop-note">${esc(templateEditWarning(editingTemplate))}</p>
        <textarea class="prop-input" data-template-source rows="10" spellcheck="false">${esc(editingTemplate.source)}</textarea>
        <div class="section-actions">
          <button class="btn btn-small" type="button" data-template-save="${esc(editingTemplate.file)}">Save layout file</button>
          <button class="icon-btn" type="button" data-template-cancel>Cancel</button>
        </div>` : ""}
    </div>`;
  }

  function wireBuilderTools(index, path) {
    const err = (msg) => {
      const el = els.propPanel.querySelector("[data-tools-error]");
      if (el) el.textContent = msg;
      host.toast(msg);
    };
    els.propPanel.querySelector("[data-copy-style]")?.addEventListener("click", () => {
      try {
        styleClipboard = extractStyleProps(host.getSource(), { section: index, path });
        host.toast(`Style copied (${Object.keys(styleClipboard).length} prop(s)) — select another element and Paste style.`);
        renderProps();
      } catch (e) { err(e.message); }
    });
    els.propPanel.querySelector("[data-paste-style]")?.addEventListener("click", () => {
      if (!styleClipboard) { err("Copy a style first."); return; }
      host.applyEdit(
        () => applyStyleProps(host.getSource(), styleClipboard, { section: index, path }),
        { message: "Style pasted — words and links unchanged" },
      );
    });
    els.propPanel.querySelectorAll("[data-history-jump]").forEach((btn) => {
      btn.addEventListener("click", () => jumpHistory(Number(btn.dataset.historyJump)));
    });
    // Cross-links to the one home of whole-site design / templates.
    // The shell owns navigation: click its tab button when present,
    // otherwise point at the Appearance hub instead of dead-ending.
    els.propPanel.querySelectorAll("[data-open-screen]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wanted = btn.dataset.openScreen;
        const tab = document.querySelector(`.tab-btn[data-tab="${wanted}"]`);
        if (tab) { tab.click(); return; }
        // Appearance is the single nav entry: open the hub, then
        // its card for the wanted screen.
        const hub = document.querySelector('.tab-btn[data-tab="appearance"]');
        if (hub) {
          hub.click();
          document.querySelector(`[data-appearance-open="${wanted}"]`)?.click();
          return;
        }
        host.toast(wanted === "site-editor"
          ? "Open Appearance → Site editor for templates and header/footer parts."
          : "Open Appearance → Customizer / Global Styles for whole-site design.");
      });
    });
    els.propPanel.querySelectorAll("[data-class-rename]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oldName = btn.dataset.classRename;
        const next = prompt(`Rename class .${oldName} everywhere it is used:`, oldName);
        if (!next || next.trim() === oldName) return;
        host.applyEdit(() => renameClass(host.getSource(), oldName, next.trim()),
          { message: `Class renamed to .${next.trim()}` });
      });
    });
    els.propPanel.querySelectorAll("[data-class-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.classEdit;
        const info = listClasses(host.getSource()).find((c) => c.name === name);
        const current = Object.entries(info?.props ?? {}).map(([k, v]) => `${k}=${v}`).join(", ");
        const input = prompt(`Edit .${name} props as PROP=value pairs (comma separated). Clear a value to remove it:`, current);
        if (input === null) return;
        const props = {};
        for (const pair of input.split(",")) {
          const at = pair.indexOf("=");
          if (at > 0) props[pair.slice(0, at).trim().toUpperCase()] = pair.slice(at + 1).trim();
        }
        try {
          host.applyEdit(() => editClassProps(host.getSource(), name, props),
            { message: `Class .${name} updated` });
        } catch (e) { err(e.message); }
      });
    });
    els.propPanel.querySelectorAll("[data-class-delete]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.classDelete;
        const info = listClasses(host.getSource()).find((c) => c.name === name);
        const warning = info ? classDeleteWarning(info) : `Delete class .${name}?`;
        if (!confirm(`Risk warning: ${warning}\n\nContinue?`)) return;
        host.applyEdit(() => deleteClass(host.getSource(), name),
          { message: `Class .${name} deleted` });
      });
    });
    const fontSearch = els.propPanel.querySelector("[data-font-search]");
    fontSearch?.addEventListener("change", () => { fontQuery = fontSearch.value; renderProps(); });
    els.propPanel.querySelectorAll("[data-font-apply]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [family, kind, target] = btn.dataset.fontApply.split("|");
        const font = searchFonts("").find((f) => f.family === family && f.source.kind === kind);
        if (!font) { err("That font is no longer in the library."); return; }
        host.applyEdit(() => applyFontToSource(host.getSource(), font.family, font, { target }).source,
          { message: `${family} applied to ${target === "heading" ? "headings" : "body text"} on this page` });
      });
    });
    els.propPanel.querySelectorAll("[data-template-edit]").forEach((btn) => {
      btn.addEventListener("click", () => { templateEditFile = btn.dataset.templateEdit; renderProps(); });
    });
    els.propPanel.querySelector("[data-template-cancel]")?.addEventListener("click", () => {
      templateEditFile = "";
      renderProps();
    });
    els.propPanel.querySelector("[data-template-save]")?.addEventListener("click", (event) => {
      const file = event.target.dataset.templateSave;
      const source = els.propPanel.querySelector("[data-template-source]")?.value ?? "";
      const files = host.getProjectFiles ? host.getProjectFiles() : {};
      const template = listTemplates(files).find((t) => t.file === file);
      if (!template) { err("That layout file was not found in this project."); return; }
      if (!confirm(`Risk warning: ${templateEditWarning(template)}\n\nSave this layout file?`)) return;
      try {
        const result = applyTemplateEdit(files, file, source);
        if (host.applyProjectFiles) host.applyProjectFiles(result.files);
        templateEditFile = "";
        host.toast(`Layout file "${template.name}" saved`);
        renderProps();
      } catch (e) { err(e.message); }
    });
  }

  function renderProps() {
    syncSelectedPath();
    const blocks = listBlocks(host.getSource());
    const selected = Math.min(host.getSelected(), Math.max(0, blocks.length - 1));
    const blockInfo = blocks[selected];
    if (!blockInfo) {
      els.propPanel.innerHTML = '<p class="prop-empty">Select a block to edit its text and style.</p>';
      return;
    }
    const index = blockInfo.index;
    const path = selectedPath;
    const element = findNavNode(index, path) ?? { kind: blockInfo.kind, label: blockInfo.label, styleable: true, visibility: getElementVisibility(host.getSource(), index) };
    const inElement = (textPath) => {
      const nodePath = textPath.split("#")[0];
      return path === "self" || nodePath === path || nodePath.startsWith(`${path}.`);
    };
    // Alt gets its own field below; keep it out of the generic list.
    const seen = {};
    const texts = blockInfo.texts
      .filter((t) => inElement(t.path))
      .filter((t) => !t.path.endsWith("#prop:ALT"))
      .map((t) => ({ ...t, ...textFieldLabel(t, seen) }));
    const counts = {};
    texts.forEach((t) => {
      counts[t.label] = (counts[t.label] ?? 0) + 1;
    });

    const isContainer = element.styleable !== false;
    const styleProps = isContainer
      ? getElementStyleProps(host.getSource(), index, path)
      : { base: {}, mobile: {}, tablet: {}, hover: {} };
    const target = host.getPropTarget();
    const values = styleProps[target] ?? {};
    const hex = (value) => (/^#[0-9a-f]{6}$/i.test(value ?? "") ? value : "#000000");
    const verdict = contrastVerdict(values.COLOR?.trim() || "#1F2937", values.BACKGROUND?.trim() || "#FFFFFF");
    const issues = validateBlockProps({
      color: values.COLOR,
      background: values.BACKGROUND,
      padding: values.PADDING,
      align: values.ALIGN,
      alt: blockInfo.imageAlt ?? undefined,
      hasImage: blockInfo.hasImage,
      backgroundImage: Boolean(values.BACKGROUNDIMAGE),
    });
    const snapped = values.PADDING ? snapSpacing(values.PADDING) : null;
    const offScale = snapped !== null && snapped !== values.PADDING.trim();

    const pageImages = [...new Set(
      [...host.getSource().matchAll(/(?:SOURCE|BACKGROUNDIMAGE)\s+"([^"]+)"/g)].map((m) => m[1]),
    )];
    const ratioPresets = ["1fr,1fr", "2fr,1fr", "1fr,2fr", "1fr,1fr,1fr", "2fr,1fr,1fr", "auto,auto"];
    const renderCssField = (f) => {
      if (f.kind === "spacing") {
        const sides = spacingSides(values, f);
        const unitOf = (v) => (SPACING_UNITS.find((u) => v.endsWith(u)) ?? "px");
        const unit = unitOf(sides.top || sides.right || "0px");
        const num = (v) => v.replace(/(px|%|em|rem|vw)$/, "");
        const sideInput = (key, label) => `
          <label class="spacing-side">${label}
            <input class="prop-input" type="text" inputmode="decimal" data-spacing="${f.prop}:${key}"
              value="${esc(sides[key] === "auto" ? "auto" : num(sides[key]))}" placeholder="0" aria-label="${esc(f.label)} ${label}">
          </label>`;
        return `<div class="prop-row spacing-row">
          <span class="spacing-label">${esc(f.label)}</span>
          <div class="spacing-grid">
            ${sideInput("top", "Top")}${sideInput("right", "Right")}${sideInput("bottom", "Bottom")}${sideInput("left", "Left")}
            <label class="spacing-side">Unit
              <select class="prop-input" data-spacing-unit="${f.prop}" aria-label="${esc(f.label)} unit">
                ${SPACING_UNITS.map((u) => `<option value="${u}"${u === unit ? " selected" : ""}>${u}</option>`).join("")}
              </select></label>
            <label class="spacing-link"><input type="checkbox" data-spacing-link="${f.prop}"> Link sides</label>
          </div></div>`;
      }
      if (f.kind === "image") {
        return `<div class="prop-row">
          <label for="prop-${f.prop}">${esc(f.label)}</label>
          <input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text"
            value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">
          ${pageImages.length ? `<select class="prop-input" data-media-pick="${f.prop}" aria-label="Pick an image already used on this page">
            <option value="">Pick from images on this page…</option>
            ${pageImages.map((u) => `<option value="${esc(u)}">${esc(u.split("/").pop())}</option>`).join("")}
          </select>` : ""}
          ${values[f.prop] ? `<img class="bg-preview" src="${esc(values[f.prop])}" alt="">` : ""}
        </div>`;
      }
      if (f.kind === "ratios") {
        return `<div class="prop-row">
          <label for="prop-${f.prop}">${esc(f.label)}</label>
          <div class="ratio-presets" role="group" aria-label="Column ratio presets">
            ${ratioPresets.map((r) => {
              const parts = r.split(",").map((x) => x === "auto" ? "1fr" : x);
              return `<button class="ratio-btn${(values[f.prop] ?? "") === r ? " ratio-on" : ""}" type="button" data-ratio="${r}" title="${r}">
                <span class="ratio-bar" style="grid-template-columns:${parts.join(" ")}">${parts.map(() => "<i></i>").join("")}</span>${esc(r)}
              </button>`;
            }).join("")}
          </div>
          <input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text"
            value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">
        </div>`;
      }
      return `<div class="prop-row">
        <label for="prop-${f.prop}">${esc(f.label)}</label>
        ${f.kind === "color" ? `<div class="color-pair">
          <input type="color" id="color-${f.prop}" data-color-for="${f.prop}" value="${hex(values[f.prop])}" aria-label="${esc(f.label)} picker">
          <input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text" value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">
        </div>` : f.kind === "select" ? `<select class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}">
          ${(f.options ?? [""]).map((o) => `<option value="${esc(o)}"${(values[f.prop] ?? "") === o ? " selected" : ""}>${o === "" ? "Default" : esc(f.optionLabels?.[o] ?? o)}</option>`).join("")}
        </select>` : `<input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text" value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">`}
      </div>`;
    };
    const visibility = element.visibility;
    els.propPanel.innerHTML = `
    <div class="prop-section-head">
      <span class="kind-chip">${esc(element.kind)}</span>
      <div class="section-label">${esc(element.label || blockInfo.label)}</div>
      ${path !== "self" ? `<button class="icon-btn" type="button" data-select-block>Back to whole block</button>` : ""}
      <div class="section-actions">
        <button class="icon-btn" type="button" data-block-act="dup">${ICONS.copy} Duplicate</button>
        <button class="icon-btn danger" type="button" data-block-act="del">${ICONS.trash} Remove</button>
      </div>
    </div>
    <div class="prop-tabs" role="tablist" aria-label="Block settings">
      ${[["content", "Content"], ["style", "Style"], ["advanced", "Advanced"]].map(([id, label]) =>
        `<button class="prop-tab" type="button" role="tab" data-prop-tab="${id}" aria-selected="${propTab === id}">${label}</button>`).join("")}
    </div>
    <div class="prop-pane" data-pane="content"${propTab === "content" ? "" : " hidden"}>
    <div class="prop-group">
      <h3>Words &amp; links</h3>
      <p class="prop-note">Type here and the page updates. You can also double-click words in the preview to edit them in place.</p>
      ${
        texts.length === 0
          ? '<p class="prop-empty">This block has no editable text.</p>'
          : texts
              .map(
                (t) => `
        <div class="text-field">
          <label for="text-${esc(t.path)}">${esc(t.label)}${counts[t.label] > 1 ? ` ${t.ordinal}` : ""}</label>
          ${
            t.text.length > 60
              ? `<textarea id="text-${esc(t.path)}" data-text-path="${esc(t.path)}" rows="3">${esc(t.text)}</textarea>`
              : `<input id="text-${esc(t.path)}" data-text-path="${esc(t.path)}" type="text" value="${esc(t.text)}">`
          }
        </div>`,
              )
              .join("")
      }
      ${
        blockInfo.hasImage
          ? `
        <div class="text-field">
          <label for="block-alt">Image alt text <span class="path">required — describes the photo for screen readers</span></label>
          <input id="block-alt" data-block-alt type="text" value="${esc(blockInfo.imageAlt ?? "")}" placeholder="Describe this photo">
        </div>`
          : ""
      }
    </div>
    </div>
    <div class="prop-pane" data-pane="style"${propTab === "style" ? "" : " hidden"}>
    <div class="prop-group">
      <h3>Look &amp; spacing</h3>
      ${
        isContainer
          ? `
      <p class="prop-note prop-device-label">Editing the look for:</p>
      <div class="segmented" role="group" aria-label="Device these style values apply to">
        <button class="seg-btn" type="button" data-target="base" aria-pressed="${target === "base"}">Desktop</button>
        <button class="seg-btn" type="button" data-target="tablet" aria-pressed="${target === "tablet"}">Tablet</button>
        <button class="seg-btn" type="button" data-target="mobile" aria-pressed="${target === "mobile"}">Mobile</button>
        <button class="seg-btn" type="button" data-target="hover" aria-pressed="${target === "hover"}">Hover</button>
      </div>
      <p class="prop-note">These values apply on the device picked above. Leave a box empty to use the normal look.</p>
      <h4 class="css-group-head">Visibility</h4>
      <div class="visibility-row" role="group" aria-label="Show or hide this element per device">
        ${["desktop", "tablet", "mobile"].map((d) => `
        <button class="vis-btn${visibility[d] ? "" : " vis-off"}" type="button" data-visibility="${d}" aria-pressed="${!visibility[d]}"
          title="${visibility[d] ? "Hide" : "Show"} on ${d}">${eyeSvg(visibility[d])} ${d}</button>`).join("")}
      </div>
      <p class="prop-note">Hidden elements stay in the page source — the eye brings them back. The navigator eye toggles the device tab you are on.</p>
      ${(() => {
        const BASIC = new Set(["Spacing", "Typography", "Colours & background", "Background image", "Border & shadow"]);
        const LABELS = { Typography: "Text style", "Colours & background": "Colours", "Border & shadow": "Border & corners" };
        const renderGroup = (group) => `
      <h4 class="css-group-head">${esc(LABELS[group.label] ?? group.label)}</h4>
      ${group.fields.map(renderCssField).join("")}`;
        return CSS_PANEL_GROUPS.filter((g) => BASIC.has(g.label)).map(renderGroup).join("") +
          `<details class="prop-more"><summary>More style options</summary>` +
          CSS_PANEL_GROUPS.filter((g) => !BASIC.has(g.label)).map(renderGroup).join("") +
          `</details>`;
      })()}
      <p class="contrast-verdict ${verdict.level}" data-contrast role="status">${esc(verdict.message)}</p>
      ${
        issues.length
          ? `<ul class="builder-issues">${issues
              .map((i) => `<li class="${i.level}"><strong>${i.level === "fail" ? "Blocks publish" : "Warning"}:</strong> ${esc(i.message)}</li>`)
              .join("")}</ul>`
          : '<p class="contrast-verdict pass">This block passes Builder checks.</p>'
      }
`
          : `<p class="prop-note">This ${esc(element.kind)} cannot carry style props — select the block or an element inside it. Its text is editable above.</p>`
      }
    </div>
    </div>
    <div class="prop-pane" data-pane="advanced"${propTab === "advanced" ? "" : " hidden"}>
    <p class="prop-note">For developers. You do not need anything here to build a normal page.</p>
    <div class="prop-group">
      <h3>Custom CSS (this element, ${target === "base" ? "desktop" : target})</h3>
      <textarea class="prop-input" data-element-css rows="4" spellcheck="false" placeholder="color: #123456; padding: 24px;">${esc(readElementCss(host.getSource(), index, target === "base" ? "desktop" : target, path))}</textarea>
      <p class="prop-note">Declarations only \u2014 no selector needed. Stored with this element; verify still checks contrast and speed.</p>
      <button class="btn btn-small" type="button" data-apply-element-css>Apply element CSS</button>
    </div>
    <div class="prop-group">
      <h3>Class &amp; ID</h3>
      <div class="prop-row"><label for="prop-CLASS">Classes on this block</label>
      <input class="prop-input" id="prop-CLASS" data-class-field type="text" list="page-classes" value="${esc((values.CLASS ?? "").split(/\s+/).filter((n) => n && !n.startsWith("studio-")).join(" "))}" placeholder="my-box featured"></div>
      <datalist id="page-classes">${listSiteClasses(host.getSource()).filter((n) => !n.startsWith("studio-")).map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      <p class="prop-note">Your own classes for this block — reuse a class to style many blocks the same way.</p>
      <div class="prop-row"><label for="prop-ID">ID</label>
      <input class="prop-input" id="prop-ID" data-id-field type="text" value="${esc(values.ID ?? "")}" placeholder="about-us"></div>
      <p class="prop-note">Unique on this page. Link to it with #${esc(values.ID || "your-id")}.</p>
      <p class="prop-note" data-class-error role="alert"></p>
      <h3>Custom CSS (this page)</h3>
      <textarea class="prop-input" data-custom-css rows="5" spellcheck="false" placeholder=".my-box { color: #123456; padding: 24px; }">${esc(readCustomCss(host.getSource()))}</textarea>
      <p class="prop-note">Scoped to your classes and stored in this page's source only — it does not change other pages. Whole-site design lives in <strong>Appearance → Customizer / Global Styles</strong>. !important and external imports are refused; verify still checks contrast and speed.</p>
      <button class="btn btn-small" type="button" data-apply-css>Apply custom CSS</button>
    </div>
    ${renderBuilderTools(index, path)}
    </div>`;

    els.propPanel.querySelectorAll("[data-prop-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        propTab = btn.dataset.propTab;
        els.propPanel.querySelectorAll("[data-prop-tab]").forEach((b) =>
          b.setAttribute("aria-selected", String(b === btn)));
        els.propPanel.querySelectorAll("[data-pane]").forEach((pane) => {
          pane.hidden = pane.dataset.pane !== propTab;
        });
      });
    });
    els.propPanel.querySelectorAll("[data-block-act]").forEach((btn) => {
      btn.addEventListener("click", () => blockAction(btn.dataset.blockAct, index));
    });
    wireBuilderTools(index, path);

    const classError = els.propPanel.querySelector("[data-class-error]");
    const classField = els.propPanel.querySelector("[data-class-field]");
    if (classField) classField.addEventListener("change", () => {
      try { host.applyEdit(() => setElementClasses(host.getSource(), index, path, classField.value), { keepProps: true }); }
      catch (err) { if (classError) classError.textContent = err.message; }
    });
    const idField = els.propPanel.querySelector("[data-id-field]");
    if (idField) idField.addEventListener("change", () => {
      try { host.applyEdit(() => setElementId(host.getSource(), index, path, idField.value), { keepProps: true }); renderProps(); }
      catch (err) { if (classError) classError.textContent = err.message; }
    });
    const cssBtn = els.propPanel.querySelector("[data-apply-css]");
    if (cssBtn) cssBtn.addEventListener("click", () => {
      const css = els.propPanel.querySelector("[data-custom-css]").value;
      if (!confirm("Apply custom CSS to this page?\n\nIt is scoped to your classes. Custom CSS can still hurt contrast or layout — verify checks the page before publishing.\n\nContinue?")) return;
      try { host.applyEdit(() => applyCustomCss(host.getSource(), css), { keepProps: true, message: "Custom CSS applied to this page" }); }
      catch (err) { if (classError) classError.textContent = err.message; }
    });

    els.propPanel.querySelectorAll("[data-text-path]").forEach((input) => {
      const apply = debounce(() => {
        host.applyEdit(
          () => setSectionText(host.getSource(), index, input.dataset.textPath, input.value),
          { keepProps: true, coalesceKey: `text:${index}:${input.dataset.textPath}` },
        );
      }, 450);
      input.addEventListener("input", apply);
    });

    const altInput = els.propPanel.querySelector("[data-block-alt]");
    if (altInput) {
      const applyAlt = debounce(() => {
        host.applyEdit(() => setBlockImageAlt(host.getSource(), index, altInput.value), {
          keepProps: true,
          coalesceKey: `alt:${index}`,
        });
      }, 450);
      altInput.addEventListener("input", applyAlt);
      altInput.addEventListener("change", () => {
        host.applyEdit(() => setBlockImageAlt(host.getSource(), index, altInput.value), {
          keepProps: true,
          coalesceKey: `alt:${index}`,
        });
        renderProps();
      });
    }

    els.propPanel.querySelectorAll("[data-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        host.setPropTarget(btn.dataset.target);
        renderProps();
      });
    });

    const applyProp = (name, value) => {
      host.applyEdit(
        () => applyCssPanelProps(host.getSource(), index, { [name]: value }, target === "base" ? "desktop" : target, path),
        { keepProps: true, coalesceKey: `prop:${index}:${path}:${target}:${name}` },
      );
    };
    const elementCssBtn = els.propPanel.querySelector("[data-apply-element-css]");
    if (elementCssBtn) elementCssBtn.addEventListener("click", () => {
      const css = els.propPanel.querySelector("[data-element-css]").value;
      if (!confirm("Apply custom CSS to this element?\n\nCustom CSS can still hurt contrast or layout — verify checks the page before publishing.\n\nContinue?")) return;
      try {
        host.applyEdit(
          () => applyElementCss(host.getSource(), index, css, target === "base" ? "desktop" : target, path),
          { keepProps: true, message: "Element CSS applied" },
        );
        renderProps();
      } catch (err) { if (classError) classError.textContent = err.message; }
    });

    const backBtn = els.propPanel.querySelector("[data-select-block]");
    if (backBtn) backBtn.addEventListener("click", () => selectElement(index, "self"));
    els.propPanel.querySelectorAll("[data-visibility]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const device = btn.dataset.visibility;
        const visible = getElementVisibility(host.getSource(), index, path)[device];
        host.applyEdit(
          () => setElementVisibility(host.getSource(), index, path, device, !visible),
          { message: `${visible ? "Hidden" : "Shown"} on ${device}` },
        );
      });
    });
    els.propPanel.querySelectorAll("[data-media-pick]").forEach((sel) => {
      sel.addEventListener("change", () => {
        if (!sel.value) return;
        applyProp(sel.dataset.mediaPick, sel.value);
        renderProps();
      });
    });
    els.propPanel.querySelectorAll("[data-ratio]").forEach((btn) => {
      btn.addEventListener("click", () => { applyProp("RATIOS", btn.dataset.ratio); renderProps(); });
    });
    // Per-side spacing: four fields + unit + link. Values write the
    // side props for the current device; "auto" passes through.
    const applySpacing = (baseProp) => {
      const field = CSS_PANEL_GROUPS.flatMap((g) => g.fields).find((f) => f.prop === baseProp);
      if (!field) return;
      const unit = els.propPanel.querySelector(`[data-spacing-unit="${baseProp}"]`)?.value ?? "px";
      const sides = {};
      for (const key of ["top", "right", "bottom", "left"]) {
        const raw = els.propPanel.querySelector(`[data-spacing="${baseProp}:${key}"]`)?.value.trim() ?? "";
        sides[key] = raw === "" ? "" : raw === "auto" || /(px|%|em|rem|vw)$/.test(raw) ? raw : `${raw}${unit}`;
      }
      host.applyEdit(
        () => applyCssPanelProps(host.getSource(), index, spacingProps(field, sides),
          target === "base" ? "desktop" : target, path),
        { keepProps: true, coalesceKey: `spacing:${index}:${path}:${target}:${baseProp}` },
      );
    };
    els.propPanel.querySelectorAll("[data-spacing]").forEach((input) => {
      const [baseProp, key] = input.dataset.spacing.split(":");
      const apply = debounce(() => applySpacing(baseProp), 450);
      input.addEventListener("input", () => {
        const linked = els.propPanel.querySelector(`[data-spacing-link="${baseProp}"]`)?.checked;
        if (linked) {
          els.propPanel.querySelectorAll(`[data-spacing^="${baseProp}:"]`).forEach((other) => {
            if (other !== input) other.value = input.value;
          });
        }
        apply();
      });
      input.addEventListener("change", () => { applySpacing(baseProp); renderProps(); });
      void key;
    });
    els.propPanel.querySelectorAll("[data-spacing-unit]").forEach((sel) => {
      sel.addEventListener("change", () => { applySpacing(sel.dataset.spacingUnit); renderProps(); });
    });

    const verdictEl = els.propPanel.querySelector("[data-contrast]");
    const refreshVerdict = () => {
      if (!verdictEl) return;
      const bg = els.propPanel.querySelector('[data-prop="BACKGROUND"]')?.value.trim() || "#FFFFFF";
      const fg = els.propPanel.querySelector('[data-prop="COLOR"]')?.value.trim() || "#1F2937";
      const next = contrastVerdict(fg, bg);
      verdictEl.className = `contrast-verdict ${next.level}`;
      verdictEl.textContent = next.message;
    };

    els.propPanel.querySelectorAll("[data-prop]").forEach((input) => {
      const apply = debounce(() => applyProp(input.dataset.prop, input.value.trim()), 450);
      input.addEventListener("input", () => {
        refreshVerdict();
        apply();
      });
      input.addEventListener("change", () => {
        applyProp(input.dataset.prop, input.value.trim());
        renderProps();
      });
    });
    els.propPanel.querySelectorAll("[data-color-for]").forEach((picker) => {
      picker.addEventListener("input", () => {
        const text = els.propPanel.querySelector(`[data-prop="${picker.dataset.colorFor}"]`);
        if (text) text.value = picker.value;
        refreshVerdict();
        applyProp(picker.dataset.colorFor, picker.value);
      });
    });
    const preset = els.propPanel.querySelector("[data-padding-preset]");
    if (preset) {
      preset.addEventListener("change", () => {
        if (preset.value === "") return;
        applyProp("PADDING", preset.value);
        renderProps();
      });
    }
    const snap = els.propPanel.querySelector("[data-snap-padding]");
    if (snap) {
      snap.addEventListener("click", () => {
        applyProp("PADDING", snap.dataset.snapPadding);
        renderProps();
      });
    }
  }

  /* ---------------- preview click-to-select --------------------- */

  /**
   * Clicking a block in the live preview selects it. The compiled
   * page's top-level elements line up with the page's blocks (a MAIN
   * wrapper is expanded in place; scripts/styles/badge chrome are
   * skipped). When counts do not line up, preview clicks are left
   * alone rather than selecting the wrong block.
   */
  function attachPreview() {
    const frame = els.preview;
    const wire = () => {
      const doc = frame.contentDocument;
      if (!doc || !doc.body) return;
      const blocks = listBlocks(host.getSource());
      let candidates = [...doc.body.children].filter(
        (el) =>
          !["SCRIPT", "STYLE", "LINK"].includes(el.tagName) &&
          !el.classList.contains("k-skip") &&
          !el.classList.contains("kelik-badge"),
      );
      candidates = candidates.flatMap((el) => {
        if (el.tagName !== "MAIN") return [el];
        const kids = [...el.children].filter(
          (c) => !["SCRIPT", "STYLE"].includes(c.tagName),
        );
        return kids.length > 0 ? kids : [el];
      });
      if (candidates.length !== blocks.length || blocks.length === 0) return;
      if (!doc.getElementById("kelik-builder-style")) {
        const style = doc.createElement("style");
        style.id = "kelik-builder-style";
        style.textContent =
          ".kelik-builder-selected{outline:3px solid #F59E0B;outline-offset:-3px}" +
          ".kelik-builder-element{outline:3px solid #0B6E4F;outline-offset:-3px}" +
          "[data-kelik-block]{cursor:pointer}" +
          "[data-kelik-block]:hover{outline:2px dashed #135E96;outline-offset:-2px}" +
          "[data-kelik-path]:hover{outline:2px solid rgba(19,94,150,.55);outline-offset:1px}" +
          "[contenteditable=true]{outline:2px solid #135E96!important;cursor:text}";
        doc.head.appendChild(style);
      }
      // Nested canvas selection: match navigator elements to preview
      // DOM nodes (tag + label, document order) and tag them, so a
      // click on a heading/button/image selects that element.
      const TAG_FOR = { H1: "H1", H2: "H2", H3: "H3", P: "P", LINK: "A", BUTTON: "BUTTON",
        IMAGE: "IMG", LIST: "UL", ITEM: "LI", NAV: "NAV", HEADER: "HEADER", FOOTER: "FOOTER",
        SECTION: "SECTION", FORM: "FORM", TABLE: "TABLE", ROW: "TR", CELL: "TD", VIDEO: "VIDEO" };
      const nav = listNavigator(host.getSource());
      candidates.forEach((el, i) => {
        el.dataset.kelikBlock = String(i);
        el.title = "Click to select this block \u2014 double-click words to edit them";
        el.classList.toggle("kelik-builder-selected", i === host.getSelected() && selectedPath === "self");
        const used = new Set([el]);
        const annotate = (node) => {
          for (const child of node.children) {
            const tag = TAG_FOR[child.kind] ?? "DIV";
            const label = (child.label ?? "").trim().slice(0, 40);
            const match = [...el.querySelectorAll(tag.toLowerCase())].find((cand) =>
              !used.has(cand) &&
              (label === "" || (cand.textContent ?? "").includes(label) || (cand.getAttribute("alt") ?? "") === label));
            if (match) {
              used.add(match);
              match.dataset.kelikPath = child.path;
              match.title = "Click to edit this \u2014 double-click to type";
              match.classList.toggle("kelik-builder-element",
                i === host.getSelected() && selectedPath === child.path);
            }
            annotate(child);
          }
        };
        if (nav[i]) annotate(nav[i]);
        el.addEventListener(
          "click",
          (event) => {
            if (event.target.isContentEditable) return;
            event.preventDefault();
            const hit = event.target.closest("[data-kelik-path]");
            selectElement(i, hit && el.contains(hit) ? hit.dataset.kelikPath : "self");
          },
          true,
        );
        // Inline text editing: double-click a heading/paragraph/
        // button in the preview, type, Enter or click away saves
        // through applyInlineTextEdit (locked blocks refuse).
        el.addEventListener("dblclick", (event) => {
          const hit = event.target.closest("[data-kelik-path]");
          if (!hit || !el.contains(hit)) return;
          event.preventDefault();
          const path = hit.dataset.kelikPath;
          selectElement(i, path);
          const original = hit.textContent;
          hit.contentEditable = "true";
          hit.focus();
          const doc = hit.ownerDocument;
          const range = doc.createRange();
          range.selectNodeContents(hit);
          const sel = doc.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          let done = false;
          const commit = (save) => {
            if (done) return;
            done = true;
            hit.contentEditable = "false";
            const text = hit.textContent.trim();
            if (!save || text === original.trim()) { hit.textContent = original; return; }
            host.applyEdit(
              () => applyInlineTextEdit(host.getSource(), { section: i, path }, text),
              { message: "Text edited inline" },
            );
          };
          hit.addEventListener("blur", () => commit(true), { once: true });
          hit.addEventListener("keydown", (keyEvent) => {
            if (keyEvent.key === "Enter") { keyEvent.preventDefault(); hit.blur(); }
            if (keyEvent.key === "Escape") { hit.textContent = original; commit(false); hit.blur(); }
          });
        }, true);
      });
    };
    if (!frame.dataset.builderWired) {
      frame.dataset.builderWired = "true";
      frame.addEventListener("load", wire);
    }
    wire();
  }

  /* ---------------- keyboard ------------------------------------ */

  function attachKeyboard() {
    document.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (editing) return; // native text undo wins inside fields
      event.preventDefault();
      if (key === "y" || event.shiftKey) redo();
      else undo();
    });
  }

  return {
    renderPalette,
    renderBlocks,
    renderProps,
    renderBar,
    sync,
    record,
    undo,
    redo,
    save,
    publish,
    rollback,
    attachPreview,
    attachKeyboard,
  };
}
