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

/* ---------------- Add / duplicate / delete page (spec 3.20.1) ----------------
 * A site is not one page: Studio can add pages, duplicate an
 * existing one, and delete one — each behind the same build
 * gate as menu changes (links re-checked, proof re-verified;
 * a refused change leaves kelik.json and sources unchanged).
 * New pages join kelik.json pages, so PAGES navigation in the
 * layout shows them everywhere at once, and they open in Edit
 * and the Builder like any other page. */

export function slugifyPageTitle(title: string): string {
  return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function readConfig(store: EditorStore): { raw: string; config: Record<string, unknown> } {
  const raw = store.files().read("kelik.json");
  if (raw === null) throw new EditorError("KE-PROJECT", "kelik.json not found.");
  return { raw, config: JSON.parse(raw) as Record<string, unknown> };
}

function configPages(config: Record<string, unknown>, store: EditorStore): { file: string; path: string; label: string; nav?: boolean }[] {
  if (Array.isArray(config.pages) && config.pages.length > 0) {
    return config.pages as { file: string; path: string; label: string; nav?: boolean }[];
  }
  const project = store.project();
  return [{ file: project.entry, path: "index.html", label: "Home" }];
}

async function gatedConfigChange(
  store: EditorStore,
  raw: string,
  config: Record<string, unknown>,
  refusal: string,
): Promise<void> {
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
      `${refusal}: ${reasons.join(" ") || "the site did not pass its proof check."} Nothing was changed.`,
    );
  }
}

function quote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export interface AddPageInput {
  title: string;
  slug?: string;
  /** Duplicate this page file instead of starting blank. */
  duplicateOf?: string;
  inMenu?: boolean;
}

export async function addPage(store: EditorStore, input: AddPageInput): Promise<MenuItem[]> {
  const title = input.title.trim();
  if (title === "" || title.length > 80) {
    throw new EditorError("KE-MENU", "Give the page a title (up to 80 characters).");
  }
  const slug = (input.slug?.trim() ? slugifyPageTitle(input.slug) : slugifyPageTitle(title));
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === "index") {
    throw new EditorError("KE-MENU", "The page address must be lowercase letters, numbers and hyphens, and cannot be \"index\".");
  }
  const project = store.project();
  const { raw, config } = readConfig(store);
  const pages = configPages(config, store);
  const dir = project.entry.includes("/") ? project.entry.slice(0, project.entry.lastIndexOf("/")) : "src";
  const file = `${dir}/${slug}.kelik`;
  const pagePath = `${slug}.html`;
  if (pages.some((p) => p.file === file || p.path === pagePath) || store.files().read(file) !== null) {
    throw new EditorError("KE-MENU", `A page at ${pagePath} already exists — pick another address.`);
  }

  let source: string;
  if (input.duplicateOf) {
    const original = store.files().read(input.duplicateOf);
    if (original === null || !pages.some((p) => p.file === input.duplicateOf)) {
      throw new EditorError("KE-MENU", "The page to duplicate was not found — reload and try again.");
    }
    source = original
      .replace(/^PAGE\s+"[^"]*"/m, `PAGE ${quote(title)}`)
      .replace(/^(\s*)TITLE\s+"[^"]*"/m, `$1TITLE ${quote(title)}`);
  } else {
    const entrySource = store.files().read(project.entry) ?? "";
    const layout = /^[ \t]*LAYOUT\s+"([^"]+)"/m.exec(entrySource)?.[1];
    source = [
      `// kelik: 3.20`,
      `PAGE ${quote(title)}`,
      `HEAD`,
      `    TITLE ${quote(title)}`,
      `    DESCRIPTION ${quote(title)}`,
      `END HEAD`,
      ...(layout ? [`LAYOUT ${quote(layout)}`] : []),
      `BODY`,
      `    MAIN`,
      `        SECTION`,
      `            H1 ${quote(title)}`,
      `            P "Write this page in Studio — click the text to change it, or open it in the Builder."`,
      `        END SECTION`,
      `    END MAIN`,
      `END BODY`,
      `END PAGE`,
      ``,
    ].join("\n");
  }

  await store.writeSource(file, source);
  config.pages = [
    ...pages,
    { file, path: pagePath, label: title, ...(input.inMenu === false ? { nav: false } : {}) },
  ];
  try {
    await gatedConfigChange(store, raw, config, "That page was refused by the safety check");
  } catch (err) {
    await store.deleteSource(file).catch(() => undefined);
    throw err;
  }
  return getMenus(store);
}

export async function deletePage(store: EditorStore, file: string): Promise<MenuItem[]> {
  const project = store.project();
  const { raw, config } = readConfig(store);
  const pages = configPages(config, store);
  const page = pages.find((p) => p.file === file);
  if (!page) throw new EditorError("KE-MENU", "That page was not found — reload and try again.");
  if (file === project.entry) {
    throw new EditorError("KE-MENU", "The home page cannot be deleted.");
  }
  // Link guard: refuse while another page or layout links here,
  // naming the linking file so the owner can fix it first.
  const linkers: string[] = [];
  const candidates = [
    ...pages.filter((p) => p.file !== file).map((p) => p.file),
    ...Object.values(project.layouts ?? {}),
  ];
  for (const candidate of candidates) {
    const source = store.files().read(candidate);
    if (source && (source.includes(`"${page.path}"`) || source.includes(`/${page.path}`))) {
      linkers.push(candidate);
    }
  }
  if (linkers.length > 0) {
    throw new EditorError(
      "KE-MENU",
      `Other pages link to ${page.path} (${linkers.join(", ")}). Remove those links first, then delete the page.`,
    );
  }
  const source = store.files().read(file);
  config.pages = pages.filter((p) => p.file !== file);
  await gatedConfigChange(store, raw, config, "Deleting that page was refused by the safety check");
  if (source !== null) {
    try {
      await store.deleteSource(file);
    } catch {
      // Config no longer lists it; a leftover source file is
      // harmless and recoverable, so do not fail the delete.
    }
  }
  return getMenus(store);
}
