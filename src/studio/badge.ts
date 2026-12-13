/**
 * Kelik Studio — verified badge toggle store layer (spec
 * 3.20.7): per-website on/off behind the build gate. Pure
 * source transforms live in badge-pure.ts so the hosted Studio
 * shares them. Existing websites keep their current setting;
 * only an explicit toggle rewrites pages.
 */

import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { buildSite } from "../editor/publish.js";
import { getMenus } from "./menus.js";
import { applyBadgeToSource, badgeFromSource } from "./badge-pure.js";

export { applyBadgeToSource, badgeFromSource } from "./badge-pure.js";

export interface BadgeView {
  /** On when any page of the website currently shows the badge. */
  on: boolean;
  pages: { file: string; label: string; on: boolean }[];
}

export function getBadge(store: EditorStore): BadgeView {
  const pages = getMenus(store).map((m) => {
    const source = store.files().read(m.file);
    return { file: m.file, label: m.label, on: source ? badgeFromSource(source) : false };
  });
  return { on: pages.some((p) => p.on), pages };
}

/** Flip the badge for the whole website behind the build gate. */
export async function applyBadge(store: EditorStore, on: boolean): Promise<BadgeView> {
  const targets = getMenus(store).map((m) => m.file);
  const originals = new Map<string, string>();
  for (const file of targets) {
    const source = store.files().read(file);
    if (source === null) throw new EditorError("KE-BADGE", `Could not read ${file}.`);
    originals.set(file, source);
  }
  for (const file of targets) {
    await store.writeSource(file, applyBadgeToSource(originals.get(file) as string, on));
  }
  const result = buildSite(store.project(), store.files());
  if (!result.ok) {
    for (const [file, source] of originals) await store.writeSource(file, source);
    const reasons = result.problems.filter((p) => p.severity === "error").map((p) => p.plain).slice(0, 3);
    throw new EditorError(
      "KE-BADGE",
      `That change was refused by the safety check: ${reasons.join(" ") || "the site did not pass its proof check."} Your badge setting is unchanged.`,
    );
  }
  return getBadge(store);
}
