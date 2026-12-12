/**
 * Kelik Studio — Head & Footer store layer (spec 3.20.4):
 * site-wide (layout HEAD) and per-page saves behind the build
 * gate. Pure source transforms live in head-footer-pure.ts so
 * the hosted Studio shares them.
 */

import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { buildSite } from "../editor/publish.js";
import { getMenus } from "./menus.js";
import {
  HEAD_FOOTER_EMPTY,
  applyHeadFooterToSource,
  headFooterFromSource,
  validateHeadFooterData,
  type HeadFooterData,
} from "./head-footer-pure.js";

export {
  HEAD_FOOTER_EMPTY,
  applyHeadFooterToSource,
  headFooterFromSource,
  headFooterLines,
  validateHeadFooterData,
  type HeadFooterData,
} from "./head-footer-pure.js";

export interface HeadFooterScope {
  /** "site" = layout HEAD (or every page); "page" = one page file. */
  scope: "site" | "page";
  file?: string;
}

export interface HeadFooterView {
  site: HeadFooterData;
  siteFile: string | null;
  pages: { file: string; label: string; data: HeadFooterData }[];
}

function layoutFile(store: EditorStore): string | null {
  const layouts = Object.values(store.project().layouts);
  if (layouts.length > 0) return layouts[0] as string;
  const fallback = (store.files().list?.("layouts") ?? []).find((f) => f.endsWith(".kelik"));
  return fallback ?? null;
}

export function getHeadFooter(store: EditorStore): HeadFooterView {
  const siteFile = layoutFile(store);
  const siteSource = siteFile ? store.files().read(siteFile) : null;
  return {
    site: siteSource ? headFooterFromSource(siteSource) : { ...HEAD_FOOTER_EMPTY },
    siteFile,
    pages: getMenus(store).map((m) => {
      const source = store.files().read(m.file);
      return { file: m.file, label: m.label, data: source ? headFooterFromSource(source) : { ...HEAD_FOOTER_EMPTY } };
    }),
  };
}

/**
 * Save head/footer entries for a scope behind the build gate.
 * Site scope writes the layout (or every page when there is no
 * layout); page scope writes that page only. A refused build
 * restores every touched file.
 */
export async function applyHeadFooter(
  store: EditorStore,
  scope: HeadFooterScope,
  data: HeadFooterData,
): Promise<HeadFooterView> {
  const problems = validateHeadFooterData(data);
  if (problems.length > 0) {
    throw new EditorError("KE-HEADFOOTER", `Those entries were refused: ${problems.join(" ")} Nothing was saved.`);
  }
  let targets: string[];
  if (scope.scope === "page") {
    if (!scope.file) throw new EditorError("KE-HEADFOOTER", "Choose a page first.");
    targets = [scope.file];
  } else {
    const site = layoutFile(store);
    targets = site ? [site] : getMenus(store).map((m) => m.file);
  }
  const originals = new Map<string, string>();
  for (const file of targets) {
    const source = store.files().read(file);
    if (source === null) throw new EditorError("KE-HEADFOOTER", `Could not read ${file}.`);
    originals.set(file, source);
  }
  for (const file of targets) {
    await store.writeSource(file, applyHeadFooterToSource(originals.get(file) as string, data));
  }
  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    for (const [file, source] of originals) await store.writeSource(file, source);
    const reasons = result.problems.filter((p) => p.severity === "error").map((p) => p.plain).slice(0, 3);
    throw new EditorError(
      "KE-HEADFOOTER",
      `That change was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your head and footer are unchanged.`,
    );
  }
  return getHeadFooter(store);
}
