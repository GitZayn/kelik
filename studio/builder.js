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
    host.setSourceDirect(source);
    host.toast("Undone");
  }

  function redo() {
    const source = history.redo();
    if (source === null) return;
    host.setSourceDirect(source);
    host.toast("Redone");
  }

  /* ---------------- shell sync ---------------------------------- */

  /**
   * Called on every Studio refresh. When the page source changed
   * outside Builder edits (page switch, import, generate, repair),
   * reset undo history to it and load that page's saved versions.
   */
  function sync() {
    loadVersions();
    if (history.current !== host.getSource()) history.reset(host.getSource());
    renderBar();
  }

  /** Record an edit Studio just applied, for undo/redo. */
  function record(next, coalesceKey) {
    history.push(next, coalesceKey ? { coalesceKey } : {});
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

  function renderPalette() {
    const categories = [...new Set(BLOCK_PALETTE.map((b) => b.category))];
    els.palette.innerHTML = categories
      .map(
        (category) => `
        <h3 class="palette-category">${esc(category)}</h3>
        ${BLOCK_PALETTE.filter((b) => b.category === category)
          .map(
            (b) =>
              `<button class="snippet-btn block-btn" type="button" draggable="true" data-block="${esc(b.id)}" title="Drag onto the page, or click to add after the selected block"><strong>${esc(b.name)}</strong><span>${esc(b.description)}</span></button>`,
          )
          .join("")}`,
      )
      .join("");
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
  function navigatorRows(index) {
    const node = listNavigator(host.getSource())[index];
    if (!node || node.children.length === 0) return "";
    const rows = [];
    const walk = (n) => { rows.push(`<div class="nav-row" style="padding-left:${n.depth * 14}px"><span class="kind-chip">${esc(n.kind)}</span> ${esc(n.label)}</div>`); n.children.forEach(walk); };
    node.children.forEach(walk);
    return `<div class="navigator" aria-label="Layers inside this block">${rows.join("")}</div>`;
  }

  function renderBlocks() {
    const blocks = listBlocks(host.getSource());
    if (blocks.length === 0) {
      els.sectionList.innerHTML =
        '<p class="prop-empty">No blocks yet — drag one in from the palette, click a palette block, or fix the page source.</p>';
      wireListDrop(0);
      return;
    }
    els.sectionList.innerHTML = blocks
      .map(
        (b) => `
      <article class="section-card${b.index === host.getSelected() ? " selected" : ""}" draggable="true" data-index="${b.index}" tabindex="0" role="button" aria-pressed="${b.index === host.getSelected()}" aria-label="Block ${b.index + 1}: ${esc(b.label)}. Enter selects, Alt plus arrow keys move, Delete removes.">
        <div class="section-card-head">
          <span class="drag-handle" title="Drag to reorder">${ICONS.grip}</span>
          <span class="kind-chip">${esc(b.kind)}</span>
          <span class="section-label">${esc(b.label)}</span>
        </div>
        <div class="section-meta">${b.texts.length} editable text${b.texts.length === 1 ? "" : "s"}${b.hasImage ? " · image" : ""}</div>
        ${navigatorRows(b.index)}
        <div class="section-actions">
          <button class="icon-btn" type="button" data-act="up" title="Move up">${ICONS.up} Up</button>
          <button class="icon-btn" type="button" data-act="down" title="Move down">${ICONS.down} Down</button>
          <button class="icon-btn" type="button" data-act="dup" title="Duplicate">${ICONS.copy} Duplicate</button>
          <button class="icon-btn" type="button" data-act="copy" title="Copy block">Copy</button>
          <button class="icon-btn" type="button" data-act="paste" title="Paste copied block after this one">Paste</button>
          <button class="icon-btn danger" type="button" data-act="del" title="Remove">${ICONS.trash} Remove</button>
        </div>
      </article>`,
      )
      .join("");

    els.sectionList.querySelectorAll(".section-card").forEach((card) => {
      const index = Number(card.dataset.index);
      card.addEventListener("click", (event) => {
        if (event.target.closest("[data-act]")) return;
        host.select(index);
        if (host.isPhone()) host.setView("edit");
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

  function renderProps() {
    const blocks = listBlocks(host.getSource());
    const selected = Math.min(host.getSelected(), Math.max(0, blocks.length - 1));
    const blockInfo = blocks[selected];
    if (!blockInfo) {
      els.propPanel.innerHTML = '<p class="prop-empty">Select a block to edit its text and style.</p>';
      return;
    }
    const index = blockInfo.index;
    // Alt gets its own field below; keep it out of the generic list.
    const seen = {};
    const texts = blockInfo.texts
      .filter((t) => !t.path.endsWith("#prop:ALT"))
      .map((t) => ({ ...t, ...textFieldLabel(t, seen) }));
    const counts = {};
    texts.forEach((t) => {
      counts[t.label] = (counts[t.label] ?? 0) + 1;
    });

    const isContainer = CONTAINER_KINDS.has(blockInfo.kind);
    const styleProps = isContainer
      ? getSectionStyleProps(host.getSource(), index)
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

    els.propPanel.innerHTML = `
    <div class="prop-section-head">
      <span class="kind-chip">${esc(blockInfo.kind)}</span>
      <div class="section-label">${esc(blockInfo.label)}</div>
      <div class="section-actions">
        <button class="icon-btn" type="button" data-block-act="dup">${ICONS.copy} Duplicate</button>
        <button class="icon-btn danger" type="button" data-block-act="del">${ICONS.trash} Remove</button>
      </div>
    </div>
    <div class="prop-group">
      <h3>Text</h3>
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
    <div class="prop-group">
      <h3>CSS</h3>
      ${
        isContainer
          ? `
      <div class="segmented" role="group" aria-label="CSS device">
        <button class="seg-btn" type="button" data-target="base" aria-pressed="${target === "base"}">Desktop</button>
        <button class="seg-btn" type="button" data-target="tablet" aria-pressed="${target === "tablet"}">Tablet</button>
        <button class="seg-btn" type="button" data-target="mobile" aria-pressed="${target === "mobile"}">Mobile</button>
        <button class="seg-btn" type="button" data-target="hover" aria-pressed="${target === "hover"}">Hover</button>
      </div>
      <p class="prop-note">Values apply to this element on the selected device only. Clear a value to remove it for that device. Tablet is 761–1024px, mobile up to 760px.</p>
      ${CSS_PANEL_GROUPS.map((group) => `
      <h4 class="css-group-head">${esc(group.label)}</h4>
      ${group.fields.map((f) => `
      <div class="prop-row">
        <label for="prop-${f.prop}">${esc(f.label)}</label>
        ${f.kind === "color" ? `<div class="color-pair">
          <input type="color" id="color-${f.prop}" data-color-for="${f.prop}" value="${hex(values[f.prop])}" aria-label="${esc(f.label)} picker">
          <input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text" value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">
        </div>` : f.kind === "select" ? `<select class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}">
          ${(f.options ?? [""]).map((o) => `<option value="${esc(o)}"${(values[f.prop] ?? "") === o ? " selected" : ""}>${o === "" ? "Default" : esc(o)}</option>`).join("")}
        </select>` : `<input class="prop-input" id="prop-${f.prop}" data-prop="${f.prop}" type="text" value="${esc(values[f.prop] ?? "")}" placeholder="${esc(f.placeholder ?? "")}">`}
      </div>`).join("")}`).join("")}
      <p class="contrast-verdict ${verdict.level}" data-contrast role="status">${esc(verdict.message)}</p>
      ${
        issues.length
          ? `<ul class="builder-issues">${issues
              .map((i) => `<li class="${i.level}"><strong>${i.level === "fail" ? "Blocks publish" : "Warning"}:</strong> ${esc(i.message)}</li>`)
              .join("")}</ul>`
          : '<p class="contrast-verdict pass">This block passes Builder checks.</p>'
      }
      <h4 class="css-group-head">Custom CSS (this element, ${target === "base" ? "desktop" : target})</h4>
      <textarea class="prop-input" data-element-css rows="4" spellcheck="false" placeholder="color: #123456; padding: 24px;">${esc(readElementCss(host.getSource(), index, target === "base" ? "desktop" : target))}</textarea>
      <p class="prop-note">Declarations only — no selector needed. Stored with this element; verify still checks contrast and speed.</p>
      <button class="btn btn-small" type="button" data-apply-element-css>Apply element CSS</button>`
          : `<p class="prop-note">CSS controls apply to container blocks (SECTION, DIV, FOOTER…). This ${esc(blockInfo.kind)} block's text is editable above.</p>`
      }
    </div>
    <div class="prop-group">
      <h3>Class &amp; ID</h3>
      <div class="prop-row"><label for="prop-CLASS">Classes</label>
      <input class="prop-input" id="prop-CLASS" data-class-field type="text" list="site-classes" value="${esc((values.CLASS ?? "").split(/\s+/).filter((n) => n && !n.startsWith("studio-")).join(" "))}" placeholder="my-box featured"></div>
      <datalist id="site-classes">${listSiteClasses(host.getSource()).filter((n) => !n.startsWith("studio-")).map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      <p class="prop-note">Your own classes for this block — reuse a class to style many blocks the same way.</p>
      <div class="prop-row"><label for="prop-ID">ID</label>
      <input class="prop-input" id="prop-ID" data-id-field type="text" value="${esc(values.ID ?? "")}" placeholder="about-us"></div>
      <p class="prop-note">Unique on this page. Link to it with #${esc(values.ID || "your-id")}.</p>
      <p class="prop-note" data-class-error role="alert"></p>
      <h3>Custom CSS (this page)</h3>
      <textarea class="prop-input" data-custom-css rows="5" spellcheck="false" placeholder=".my-box { color: #123456; padding: 24px; }">${esc(readCustomCss(host.getSource()))}</textarea>
      <p class="prop-note">Scoped to your classes and stored in the page source. !important and external imports are refused; verify still checks contrast and speed.</p>
      <button class="btn btn-small" type="button" data-apply-css>Apply custom CSS</button>
    </div>`;

    els.propPanel.querySelectorAll("[data-block-act]").forEach((btn) => {
      btn.addEventListener("click", () => blockAction(btn.dataset.blockAct, index));
    });

    const classError = els.propPanel.querySelector("[data-class-error]");
    const classField = els.propPanel.querySelector("[data-class-field]");
    if (classField) classField.addEventListener("change", () => {
      try { host.applyEdit(() => setSectionClasses(host.getSource(), index, classField.value), { keepProps: true }); }
      catch (err) { if (classError) classError.textContent = err.message; }
    });
    const idField = els.propPanel.querySelector("[data-id-field]");
    if (idField) idField.addEventListener("change", () => {
      try { host.applyEdit(() => setSectionId(host.getSource(), index, idField.value), { keepProps: true }); renderProps(); }
      catch (err) { if (classError) classError.textContent = err.message; }
    });
    const cssBtn = els.propPanel.querySelector("[data-apply-css]");
    if (cssBtn) cssBtn.addEventListener("click", () => {
      const css = els.propPanel.querySelector("[data-custom-css]").value;
      if (!confirm("Apply custom CSS to this page?\n\nIt is scoped to your classes. Custom CSS can still hurt contrast or layout — verify checks the page before publishing.\n\nContinue?")) return;
      try { host.applyEdit(() => applyCustomCss(host.getSource(), css), { keepProps: true, message: "Custom CSS applied" }); }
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
        () => applyCssPanelProps(host.getSource(), index, { [name]: value }, target === "base" ? "desktop" : target),
        { keepProps: true, coalesceKey: `prop:${index}:${target}:${name}` },
      );
    };
    const elementCssBtn = els.propPanel.querySelector("[data-apply-element-css]");
    if (elementCssBtn) elementCssBtn.addEventListener("click", () => {
      const css = els.propPanel.querySelector("[data-element-css]").value;
      if (!confirm("Apply custom CSS to this element?\n\nCustom CSS can still hurt contrast or layout — verify checks the page before publishing.\n\nContinue?")) return;
      try {
        host.applyEdit(
          () => applyElementCss(host.getSource(), index, css, target === "base" ? "desktop" : target),
          { keepProps: true, message: "Element CSS applied" },
        );
        renderProps();
      } catch (err) { if (classError) classError.textContent = err.message; }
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
          "[data-kelik-block]{cursor:pointer}";
        doc.head.appendChild(style);
      }
      candidates.forEach((el, i) => {
        el.dataset.kelikBlock = String(i);
        el.classList.toggle("kelik-builder-selected", i === host.getSelected());
        el.addEventListener(
          "click",
          (event) => {
            event.preventDefault();
            host.select(i);
          },
          true,
        );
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
