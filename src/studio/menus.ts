/**
 * Kelik Studio — Menus editor (spec 3.13, Studio Power Pack).
 *
 * The WordPress-menus analogue, Kelik-style: the site menu is
 * the kelik.json page list. PAGES blocks in layouts expand it
 * (in order, honouring each page's nav flag), so reordering
 * pages or toggling their menu visibility here changes every
 * menu on the site — header, footer and sidebar alike — with
 * the build gate re-checking links and proofs afterwards.
 *
 * Generated blog entries are managed by the blog itself and are
 * excluded here; the blog index appears in menus through the
 * same page list once the blog is enabled.
 */

import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { buildSite } from "../editor/publish.js";

export interface MenuItem {
  file: string;
  path: string;
  label: string;
  /** True when the page appears in menus (nav !== false). */
  inMenu: boolean;
  isHome: boolean;
}

export function getMenus(store: EditorStore): MenuItem[] {
  const project = store.project();
  const pages =
    project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: project.entry.replace(/\.kelik$/i, ".html"), label: "Home" }];
  return pages
    .filter((p) => p.file !== "src/blog.kelik" && !p.file.startsWith("src/blog/"))
    .map((p) => ({
      file: p.file,
      path: p.path,
      label: p.label,
      inMenu: p.nav !== false,
      isHome: p.file === project.entry,
    }));
}

export interface MenuUpdate {
  file: string;
  label: string;
  inMenu: boolean;
}

/**
 * Apply a menu arrangement: the given order becomes the page
 * order, labels and menu visibility are updated, and the site
 * must still build + verify (link checks catch broken menus).
 */
export async function applyMenus(store: EditorStore, items: MenuUpdate[]): Promise<MenuItem[]> {
  const project = store.project();
  const current = getMenus(store);
  const known = new Map(current.map((m) => [m.file, m]));
  if (items.length !== current.length) {
    throw new EditorError("KE-MENU", "The menu list does not match the site's pages — reload and try again.");
  }
  const seen = new Set<string>();
  for (const item of items) {
    if (!known.has(item.file) || seen.has(item.file)) {
      throw new EditorError("KE-MENU", "The menu list does not match the site's pages — reload and try again.");
    }
    seen.add(item.file);
    if (item.label.trim() === "" || item.label.trim().length > 60) {
      throw new EditorError("KE-MENU", "Menu labels must be 1–60 characters.");
    }
  }
  const raw = store.files().read("kelik.json");
  if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found.");
  const config = JSON.parse(raw) as Record<string, unknown>;
  const byFile = new Map(
    (project.pages.length > 0
      ? project.pages
      : [{ file: project.entry, path: project.entry.replace(/\.kelik$/i, ".html"), label: "Home" }]
    ).map((p) => [p.file, p]),
  );
  const nextPages = items.map((item) => {
    const page = byFile.get(item.file) as { file: string; path: string; label: string; nav?: boolean };
    return {
      file: page.file,
      path: page.path,
      label: item.label.trim(),
      ...(item.inMenu ? {} : { nav: false }),
    };
  });
  config.pages = nextPages;
  await store.writeSource("kelik.json", `${JSON.stringify(config, null, 2)}\n`);
  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    await store.writeSource("kelik.json", raw);
    const reasons = result.problems
      .filter((p) => p.severity === "error")
      .map((p) => p.plain)
      .slice(0, 3);
    throw new EditorError(
      "KE-MENU",
      `That menu change was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your menu is unchanged.`,
    );
  }
  return getMenus(store);
}
