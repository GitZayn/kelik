/**
 * Kelik Studio — Menus screen model (shared, browser-safe).
 *
 * Multiple named menus, each assignable to a location (header,
 * footer, sidebar, mobile), with nested items and custom links
 * alongside page links. This sits above the older page-list menu
 * (studio/menus.ts, which orders pages for PAGES navigation):
 * a menu here is an explicit link tree the owner controls.
 *
 * Applying a menu writes a plain NAV block stamped with
 * `ID "kelik-menu-<location>"` into each page, so the next save
 * replaces exactly that block. Nested items render as a DIV
 * group under their parent link. Unassigning a location removes
 * its stamped block and nothing else.
 */

import {
  findBlocks,
  type BlockRange,
  findMarkedBlock,
  indentFragment,
  quoteKelik,
  removeBlock,
  replaceBlock,
} from "./source-blocks.js";

export type MenuLocation = "header" | "footer" | "sidebar" | "mobile";

export const MENU_LOCATIONS: { id: MenuLocation; label: string; hint: string }[] = [
  { id: "header", label: "Header", hint: "Main navigation in the page header." },
  { id: "footer", label: "Footer", hint: "Links in the page footer." },
  { id: "sidebar", label: "Sidebar", hint: "A link column before the main content." },
  { id: "mobile", label: "Mobile", hint: "A second navigation block for small screens; your theme decides when it shows." },
];

export interface SiteMenuItem {
  id: string;
  label: string;
  /** Page path ("about.html") or custom address. */
  url: string;
  kind: "page" | "custom";
  children: SiteMenuItem[];
}

export interface SiteMenu {
  id: string;
  name: string;
  items: SiteMenuItem[];
}

export interface SiteMenusState {
  menus: SiteMenu[];
  /** Location → menu id (null = nothing assigned). */
  locations: Record<MenuLocation, string | null>;
}

export const SITE_MENUS_EMPTY: SiteMenusState = {
  menus: [],
  locations: { header: null, footer: null, sidebar: null, mobile: null },
};

export const MENU_MAX_DEPTH = 3;

let itemCounter = 0;
export function menuItemId(): string {
  itemCounter += 1;
  return `item-${Date.now().toString(36)}-${itemCounter}`;
}

export function validateMenuUrl(url: string): string | null {
  const value = url.trim();
  if (value === "") return "Give the menu item an address.";
  if (/^(javascript|vbscript|data):/i.test(value)) return "That address is not allowed in a menu.";
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(value)) return null;
  // "/" is the home page — the most natural address an owner
  // types for a Home item; normalizeMenuUrl renders index.html.
  if (/^\/(?:[?#][^\s"']*)?$/.test(value)) return null;
  // Page spellings owners actually type: "about.html", "About",
  // "/about", "./about.html", "src/about.kelik", "about.html#team".
  if (/^(?:\.{0,2}\/)?[a-z0-9][a-z0-9\-._~\/]*(?:[?#][^\s"']*)?$/i.test(value) && !value.includes("..")) return null;
  return "Use a page address like about.html, a full https:// address, mailto:, tel: or a #anchor.";
}

/**
 * Canonical key for matching a menu address to a site page —
 * twin of canonicalPageKey in semantic.ts (kept local so this
 * module stays browser-safe): "Home2", "home2.html",
 * "src/home2.kelik" and "home2/index.html" are the same page.
 */
export function menuPageKey(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/^src\//i, "")
    .replace(/\.kelik$/i, ".html")
    .toLowerCase()
    .replace(/\/+$/, "")
    .replace(/\/index\.html?$/, "")
    .replace(/\.html?$/, "");
}

/**
 * The address a menu item should actually link to. A page item
 * typed as "Home2" / "src/builder-page.kelik" / "/builder-page"
 * is rewritten to the page's real published path when the site's
 * pages are known, so the saved menu never carries a spelling
 * that only the link checker forgives. Custom/external addresses
 * are left exactly as typed.
 */
export function normalizeMenuUrl(
  url: string,
  kind: "page" | "custom" = "page",
  knownPagePaths: readonly string[] = [],
): string {
  const value = url.trim();
  if (kind !== "page" || /^(https?:\/\/|mailto:|tel:|#)/i.test(value)) return value;
  const suffixAt = value.search(/[?#]/);
  const pathOnly = suffixAt === -1 ? value : value.slice(0, suffixAt);
  const suffix = suffixAt === -1 ? "" : value.slice(suffixAt);
  const key = menuPageKey(pathOnly);
  const known = knownPagePaths.find((p) => menuPageKey(p) === key);
  if (known) {
    const clean = known.replace(/^\.?\//, "");
    // Home keeps its internal spelling (publish rewrites it to
    // ./ or ../); every other page is stored clean, never .html.
    return `${key === "index" ? clean : clean.replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/")}${suffix}`;
  }
  if (key === "" || key === "index" || key === "home") {
    const home = knownPagePaths.find((p) => menuPageKey(p) === "index");
    return `${home ?? "index.html"}${suffix}`;
  }
  // A non-page file (price-list.pdf) is not a page spelling.
  if (/\.[a-z0-9]+$/i.test(pathOnly) && !/\.(html?|kelik)$/i.test(pathOnly)) return value;
  // No page list to resolve against: clean spelling
  // (lowercase slug + /), keeping a root-relative slash.
  const rootRelative = pathOnly.startsWith("/");
  const stem = key;
  return `${rootRelative ? "/" : ""}${stem}/${suffix}`;
}

export function validateSiteMenus(state: SiteMenusState): string[] {
  const problems: string[] = [];
  const menuIds = new Set<string>();
  for (const menu of state.menus) {
    if (menu.name.trim() === "" || menu.name.length > 80) problems.push("Every menu needs a name (up to 80 characters).");
    if (menuIds.has(menu.id)) problems.push(`Two menus share the id "${menu.id}".`);
    menuIds.add(menu.id);
    const itemIds = new Set<string>();
    const walk = (items: SiteMenuItem[], depth: number) => {
      if (depth > MENU_MAX_DEPTH) {
        problems.push(`Menu "${menu.name}" nests deeper than ${MENU_MAX_DEPTH} levels.`);
        return;
      }
      for (const item of items) {
        if (item.label.trim() === "" || item.label.length > 80) {
          problems.push(`A menu item in "${menu.name}" needs a label (up to 80 characters).`);
        }
        const urlProblem = validateMenuUrl(item.url);
        if (urlProblem) problems.push(`"${item.label || "Menu item"}": ${urlProblem}`);
        if (itemIds.has(item.id)) problems.push(`Menu "${menu.name}" has a duplicated item.`);
        itemIds.add(item.id);
        walk(item.children, depth + 1);
      }
    };
    walk(menu.items, 1);
  }
  for (const location of MENU_LOCATIONS) {
    const assigned = state.locations[location.id];
    if (assigned !== null && !menuIds.has(assigned)) {
      problems.push(`The ${location.label.toLowerCase()} location points at a menu that no longer exists.`);
    }
  }
  return problems;
}

/* ---------------- CRUD ---------------- */

export function createMenu(state: SiteMenusState, name: string): SiteMenusState {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed.length > 80) throw new Error("Give the menu a name (up to 80 characters).");
  const base = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "menu";
  let id = base;
  for (let n = 2; state.menus.some((m) => m.id === id); n += 1) id = `${base}-${n}`;
  return { ...state, menus: [...state.menus, { id, name: trimmed, items: [] }] };
}

export function renameMenu(state: SiteMenusState, menuId: string, name: string): SiteMenusState {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed.length > 80) throw new Error("Give the menu a name (up to 80 characters).");
  return { ...state, menus: state.menus.map((m) => (m.id === menuId ? { ...m, name: trimmed } : m)) };
}

export function deleteMenu(state: SiteMenusState, menuId: string): SiteMenusState {
  const locations = { ...state.locations };
  for (const location of MENU_LOCATIONS) {
    if (locations[location.id] === menuId) locations[location.id] = null;
  }
  return { menus: state.menus.filter((m) => m.id !== menuId), locations };
}

export function assignMenu(state: SiteMenusState, location: MenuLocation, menuId: string | null): SiteMenusState {
  if (menuId !== null && !state.menus.some((m) => m.id === menuId)) {
    throw new Error("That menu was not found — reload and try again.");
  }
  return { ...state, locations: { ...state.locations, [location]: menuId } };
}

/** Build a menu from the site's page list (the PAGES order). */
export function menuFromPages(
  name: string,
  pages: { label: string; path: string; inMenu?: boolean }[],
): SiteMenu {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "menu",
    name,
    items: pages
      .filter((p) => p.inMenu !== false)
      .map((p) => ({ id: menuItemId(), label: p.label, url: p.path, kind: "page" as const, children: [] })),
  };
}

function mapMenu(state: SiteMenusState, menuId: string, fn: (menu: SiteMenu) => SiteMenu): SiteMenusState {
  if (!state.menus.some((m) => m.id === menuId)) throw new Error("That menu was not found — reload and try again.");
  return { ...state, menus: state.menus.map((m) => (m.id === menuId ? fn(m) : m)) };
}

function findItemList(items: SiteMenuItem[], parentId: string | null): SiteMenuItem[] | null {
  if (parentId === null) return items;
  for (const item of items) {
    if (item.id === parentId) return item.children;
    const found = findItemList(item.children, parentId);
    if (found) return found;
  }
  return null;
}

function depthOf(items: SiteMenuItem[], itemId: string, depth = 1): number {
  for (const item of items) {
    if (item.id === itemId) return depth;
    const found = depthOf(item.children, itemId, depth + 1);
    if (found > 0) return found;
  }
  return 0;
}

export function addMenuItem(
  state: SiteMenusState,
  menuId: string,
  input: { label: string; url: string; kind?: "page" | "custom"; parentId?: string | null },
): SiteMenusState {
  const label = input.label.trim();
  if (label === "" || label.length > 80) throw new Error("Give the menu item a label (up to 80 characters).");
  const urlProblem = validateMenuUrl(input.url);
  if (urlProblem) throw new Error(urlProblem);
  return mapMenu(state, menuId, (menu) => {
    const items = JSON.parse(JSON.stringify(menu.items)) as SiteMenuItem[];
    const parentId = input.parentId ?? null;
    if (parentId !== null && depthOf(items, parentId) >= MENU_MAX_DEPTH) {
      throw new Error(`Menus nest at most ${MENU_MAX_DEPTH} levels deep.`);
    }
    const list = findItemList(items, parentId);
    if (!list) throw new Error("That parent menu item was not found — reload and try again.");
    list.push({
      id: menuItemId(),
      label,
      url: input.url.trim(),
      kind: input.kind ?? (/^(https?:|mailto:|tel:)/i.test(input.url.trim()) ? "custom" : "page"),
      children: [],
    });
    return { ...menu, items };
  });
}

export function updateMenuItem(
  state: SiteMenusState,
  menuId: string,
  itemId: string,
  patch: { label?: string; url?: string },
): SiteMenusState {
  if (patch.label !== undefined && (patch.label.trim() === "" || patch.label.length > 80)) {
    throw new Error("Give the menu item a label (up to 80 characters).");
  }
  if (patch.url !== undefined) {
    const problem = validateMenuUrl(patch.url);
    if (problem) throw new Error(problem);
  }
  return mapMenu(state, menuId, (menu) => {
    const items = JSON.parse(JSON.stringify(menu.items)) as SiteMenuItem[];
    const walk = (list: SiteMenuItem[]): boolean => {
      for (const item of list) {
        if (item.id === itemId) {
          if (patch.label !== undefined) item.label = patch.label.trim();
          if (patch.url !== undefined) item.url = patch.url.trim();
          return true;
        }
        if (walk(item.children)) return true;
      }
      return false;
    };
    if (!walk(items)) throw new Error("That menu item was not found — reload and try again.");
    return { ...menu, items };
  });
}

export function removeMenuItem(state: SiteMenusState, menuId: string, itemId: string): SiteMenusState {
  return mapMenu(state, menuId, (menu) => {
    const strip = (list: SiteMenuItem[]): SiteMenuItem[] =>
      list.filter((i) => i.id !== itemId).map((i) => ({ ...i, children: strip(i.children) }));
    return { ...menu, items: strip(menu.items) };
  });
}

/** Move an item up/down among its siblings, or indent/outdent it. */
export function moveMenuItem(
  state: SiteMenusState,
  menuId: string,
  itemId: string,
  direction: "up" | "down" | "indent" | "outdent",
): SiteMenusState {
  return mapMenu(state, menuId, (menu) => {
    const items = JSON.parse(JSON.stringify(menu.items)) as SiteMenuItem[];
    // Locate the item with its parent list and grandparent list.
    interface Spot { list: SiteMenuItem[]; index: number; parent: SiteMenuItem | null; parentList: SiteMenuItem[] | null }
    let spot: Spot | null = null;
    const walk = (list: SiteMenuItem[], parent: SiteMenuItem | null, parentList: SiteMenuItem[] | null) => {
      list.forEach((item, index) => {
        if (item.id === itemId) spot = { list, index, parent, parentList };
        walk(item.children, item, list);
      });
    };
    walk(items, null, null);
    if (!spot) throw new Error("That menu item was not found — reload and try again.");
    const { list, index, parent, parentList } = spot as Spot;
    if (direction === "up" && index > 0) {
      [list[index - 1], list[index]] = [list[index] as SiteMenuItem, list[index - 1] as SiteMenuItem];
    } else if (direction === "down" && index < list.length - 1) {
      [list[index + 1], list[index]] = [list[index] as SiteMenuItem, list[index + 1] as SiteMenuItem];
    } else if (direction === "indent" && index > 0) {
      if (depthOf(items, itemId) >= MENU_MAX_DEPTH) {
        throw new Error(`Menus nest at most ${MENU_MAX_DEPTH} levels deep.`);
      }
      const [item] = list.splice(index, 1);
      (list[index - 1] as SiteMenuItem).children.push(item as SiteMenuItem);
    } else if (direction === "outdent" && parent && parentList) {
      const [item] = list.splice(index, 1);
      const parentIndex = parentList.findIndex((i) => i.id === parent.id);
      parentList.splice(parentIndex + 1, 0, item as SiteMenuItem);
    }
    return { ...menu, items };
  });
}

/** Flatten a menu for display: item + depth, in order. */
export function flattenMenu(menu: SiteMenu): { item: SiteMenuItem; depth: number }[] {
  const out: { item: SiteMenuItem; depth: number }[] = [];
  const walk = (items: SiteMenuItem[], depth: number) => {
    for (const item of items) {
      out.push({ item, depth });
      walk(item.children, depth + 1);
    }
  };
  walk(menu.items, 1);
  return out;
}

/* ---------------- Rendering / applying ---------------- */

function renderItems(items: SiteMenuItem[], indent: string, knownPagePaths: readonly string[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const link = [
      `${indent}LINK`,
      `${indent}    TEXT ${quoteKelik(item.label)}`,
      `${indent}    URL ${quoteKelik(normalizeMenuUrl(item.url, item.kind, knownPagePaths))}`,
      `${indent}END`,
    ];
    if (item.children.length === 0) {
      lines.push(...link);
    } else {
      lines.push(
        `${indent}DIV`,
        ...link.map((l) => `    ${l}`),
        ...renderItems(item.children, `${indent}    `, knownPagePaths),
        `${indent}END`,
      );
    }
  }
  return lines;
}

/** The NAV block a location assignment writes into a page. */
export function renderMenuBlock(
  menu: SiteMenu,
  location: MenuLocation,
  indent = "",
  marker?: string,
  knownPagePaths: readonly string[] = [],
): string {
  const lines = [
    `${indent}NAV`,
    `${indent}    ID ${quoteKelik(marker ?? `kelik-menu-${location}`)}`,
    ...renderItems(menu.items, `${indent}    `, knownPagePaths),
    `${indent}END`,
  ];
  return lines.join("\n");
}

/** The marked SECTION a sidebar assignment writes (re-applied as-is). */
function renderSidebarBlock(menu: SiteMenu, indent: string, knownPagePaths: readonly string[]): string {
  return [
    `${indent}SECTION`,
    `${indent}    ID ${quoteKelik("kelik-menu-sidebar")}`,
    indentFragment(renderMenuBlock(menu, "sidebar", "", undefined, knownPagePaths), `${indent}    `),
    `${indent}END`,
  ].join("\n");
}

/**
 * The NAV a menu assignment may replace: only the automatic
 * page-list nav (a NAV holding PAGES) inside the landmark.
 * A hand-written nav — topbar call links, social icons, footer
 * columns — is the owner's design; adopting the first NAV found
 * deleted it on menu save (MAK layout corruption), so anything
 * else is kept and the menu is added alongside it.
 */
function adoptableNav(
  source: string,
  landmark: { start: number; end: number },
): BlockRange | null {
  const lines = source.split("\n");
  const navs = findBlocks(source, "NAV").filter((n) => n.start > landmark.start && n.end < landmark.end);
  return (
    navs.find((n) => lines.slice(n.start, n.end + 1).some((l) => /^\s*PAGES\s*$/.test(l))) ?? null
  );
}

/**
 * Apply one location assignment to a page source. `menu` null
 * removes the stamped block. Returns notes for anything skipped
 * (for example a header menu on a page with no header).
 */
export function applyMenuToSource(
  source: string,
  location: MenuLocation,
  menu: SiteMenu | null,
  knownPagePaths: readonly string[] = [],
): { source: string; notes: string[] } {
  const notes: string[] = [];
  const marker = `kelik-menu-${location}`;
  const marked = findMarkedBlock(source, marker);
  if (menu === null) {
    return { source: marked ? removeBlock(source, marked) : source, notes };
  }
  if (marked) {
    const replacement =
      location === "sidebar" && marked.keyword === "SECTION"
        ? renderSidebarBlock(menu, marked.indent, knownPagePaths)
        : renderMenuBlock(menu, location, marked.indent, undefined, knownPagePaths);
    return { source: replaceBlock(source, marked, replacement), notes };
  }

  if (location === "header" || location === "mobile") {
    const header = findBlocks(source, "HEADER")[0];
    if (!header) {
      notes.push(`No header on this page, so the ${location} menu was not placed here.`);
      return { source, notes };
    }
    // Replace only the automatic PAGES nav; a hand-written
    // header nav (topbar, socials, custom links) stays untouched.
    if (location === "header") {
      const existing = adoptableNav(source, header);
      if (existing) {
        return {
          source: replaceBlock(
            source,
            existing,
            renderMenuBlock(menu, location, existing.indent, undefined, knownPagePaths),
          ),
          notes,
        };
      }
    }
    const lines = source.split("\n");
    lines.splice(
      header.end,
      0,
      renderMenuBlock(menu, location, `${header.indent}    `, undefined, knownPagePaths),
    );
    return { source: lines.join("\n"), notes };
  }

  if (location === "footer") {
    const footer = findBlocks(source, "FOOTER")[0];
    if (footer) {
      const existing = adoptableNav(source, footer);
      if (existing) {
        return {
          source: replaceBlock(
            source,
            existing,
            renderMenuBlock(menu, location, existing.indent, undefined, knownPagePaths),
          ),
          notes,
        };
      }
      const lines = source.split("\n");
      lines.splice(
        footer.end,
        0,
        renderMenuBlock(menu, location, `${footer.indent}    `, undefined, knownPagePaths),
      );
      return { source: lines.join("\n"), notes };
    }
    const lines = source.split("\n");
    const bodyEnd = lines.findIndex((l) => /^\s*END BODY\s*$/.test(l));
    if (bodyEnd === -1) {
      notes.push("No footer or body end on this page, so the footer menu was not placed here.");
      return { source, notes };
    }
    lines.splice(
      bodyEnd,
      0,
      "    FOOTER",
      renderMenuBlock(menu, location, "        ", undefined, knownPagePaths),
      "    END",
    );
    return { source: lines.join("\n"), notes };
  }

  // Sidebar: a marked SECTION before the page content — MAIN on
  // a page, SLOT in a shared layout (never before the header,
  // which is where a bare BODY+1 insert landed in layouts).
  const lines = source.split("\n");
  const bodyAt = lines.findIndex((l) => /^\s*BODY\s*$/.test(l));
  if (bodyAt === -1) {
    notes.push("No body on this page, so the sidebar menu was not placed here.");
    return { source, notes };
  }
  const mainAt = lines.findIndex((l) => /^\s*MAIN\s*$/.test(l));
  const slotAt = lines.findIndex((l) => /^\s*SLOT\s*$/.test(l));
  const header = findBlocks(source, "HEADER")[0];
  const at =
    mainAt !== -1 ? mainAt : slotAt !== -1 ? slotAt : header ? header.end + 1 : bodyAt + 1;
  lines.splice(at, 0, renderSidebarBlock(menu, "    ", knownPagePaths));
  return { source: lines.join("\n"), notes };
}

/** Apply every location assignment to one page source. */
export function applyMenusToSource(
  source: string,
  state: SiteMenusState,
  knownPagePaths: readonly string[] = [],
): { source: string; notes: string[] } {
  const problems = validateSiteMenus(state);
  if (problems.length > 0) throw new Error(problems[0]);
  let out = source;
  const notes: string[] = [];
  for (const location of MENU_LOCATIONS) {
    const menuId = state.locations[location.id];
    const menu = menuId === null ? null : state.menus.find((m) => m.id === menuId) ?? null;
    const result = applyMenuToSource(out, location.id, menu, knownPagePaths);
    out = result.source;
    notes.push(...result.notes);
  }
  return { source: out, notes };
}

/** Coerce untrusted JSON into menus state. */
export function parseSiteMenus(value: unknown): SiteMenusState {
  const out: SiteMenusState = JSON.parse(JSON.stringify(SITE_MENUS_EMPTY)) as SiteMenusState;
  if (value === null || typeof value !== "object") return out;
  const record = value as Record<string, unknown>;
  const parseItems = (rows: unknown, depth: number): SiteMenuItem[] => {
    // Depth here only bounds recursion on hostile JSON; nesting
    // past MENU_MAX_DEPTH is kept so validateSiteMenus can name
    // it instead of the item silently vanishing on save.
    if (!Array.isArray(rows) || depth > 10) return [];
    const items: SiteMenuItem[] = [];
    for (const row of rows.slice(0, 100)) {
      if (row === null || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      if (typeof r.label !== "string" || typeof r.url !== "string") continue;
      // Keep items with an empty/invalid label or address:
      // dropping them here made "Add item" look broken — Apply
      // reported success while the item disappeared. Keeping
      // them lets validateSiteMenus refuse the save with the
      // plain-language reason, and the Menus screen shows the
      // item so the owner can remove or fix it.
      items.push({
        id: typeof r.id === "string" ? r.id.slice(0, 80) : menuItemId(),
        label: r.label.slice(0, 80),
        url: r.url.slice(0, 500),
        kind: r.kind === "custom" ? "custom" : "page",
        children: parseItems(r.children, depth + 1),
      });
    }
    return items;
  };
  if (Array.isArray(record.menus)) {
    for (const row of record.menus.slice(0, 50)) {
      if (row === null || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      if (typeof r.id !== "string" || typeof r.name !== "string") continue;
      out.menus.push({ id: r.id.slice(0, 80), name: r.name.slice(0, 80), items: parseItems(r.items, 1) });
    }
  }
  if (record.locations !== null && typeof record.locations === "object") {
    const locations = record.locations as Record<string, unknown>;
    for (const location of MENU_LOCATIONS) {
      const assigned = locations[location.id];
      out.locations[location.id] =
        typeof assigned === "string" && out.menus.some((m) => m.id === assigned) ? assigned : null;
    }
  }
  return out;
}
