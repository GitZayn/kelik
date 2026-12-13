/**
 * Kelik Studio — media depth (parity): search, folder filter
 * and bulk selection over the media library listing.
 *
 * Shared, browser-safe: operates on the listing shape both
 * Studios already render (path/alt/folder/kind/…). The store
 * writes (folders, bulk alt) live in media.ts; this module is
 * the pure query layer so editor Studio and hosted Studio
 * filter identically.
 */

export interface MediaListingEntry {
  path: string;
  alt: string;
  folder?: string;
  title?: string;
  caption?: string;
  kind: string;
  bytes: number;
  addedAt: string;
  usedIn: string[];
  missingAlt: boolean;
}

export type MediaSort = "newest" | "oldest" | "name" | "largest" | "smallest";

export interface MediaQuery {
  query?: string;
  /** Folder name, "" for unfiled, undefined for all. */
  folder?: string;
  kind?: string;
  missingAltOnly?: boolean;
  unusedOnly?: boolean;
  sort?: MediaSort;
}

export function searchMedia<T extends MediaListingEntry>(entries: T[], query: MediaQuery = {}): T[] {
  const needle = (query.query ?? "").trim().toLowerCase();
  const filtered = entries.filter((entry) => {
    if (query.folder !== undefined && (entry.folder ?? "") !== query.folder) return false;
    if (query.kind && entry.kind.toLowerCase() !== query.kind.toLowerCase()) return false;
    if (query.missingAltOnly && !entry.missingAlt) return false;
    if (query.unusedOnly && entry.usedIn.length > 0) return false;
    if (needle === "") return true;
    const haystack = [entry.path, entry.alt, entry.folder ?? "", entry.title ?? "", entry.caption ?? "", entry.kind]
      .join(" ")
      .toLowerCase();
    return needle.split(/\s+/).every((word) => haystack.includes(word));
  });
  const sort = query.sort ?? "newest";
  return filtered.sort((a, b) => {
    switch (sort) {
      case "oldest": return a.addedAt.localeCompare(b.addedAt) || a.path.localeCompare(b.path);
      case "name": return a.path.localeCompare(b.path);
      case "largest": return b.bytes - a.bytes || a.path.localeCompare(b.path);
      case "smallest": return a.bytes - b.bytes || a.path.localeCompare(b.path);
      default: return b.addedAt.localeCompare(a.addedAt) || a.path.localeCompare(b.path);
    }
  });
}

export function mediaFolderCounts(entries: MediaListingEntry[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const folder = entry.folder ?? "";
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (a.name === "" ? -1 : b.name === "" ? 1 : a.name.localeCompare(b.name)));
}

export function mediaSummary(entries: MediaListingEntry[]): {
  total: number;
  missingAlt: number;
  unused: number;
  folders: number;
  totalBytes: number;
} {
  return {
    total: entries.length,
    missingAlt: entries.filter((e) => e.missingAlt).length,
    unused: entries.filter((e) => e.usedIn.length === 0).length,
    folders: new Set(entries.map((e) => e.folder ?? "").filter(Boolean)).size,
    totalBytes: entries.reduce((sum, e) => sum + (e.bytes || 0), 0),
  };
}

/** Suggested alt text from a filename, for bulk review (never auto-applied). */
export function suggestedAltFromPath(path: string): string {
  const file = path.split("/").pop() ?? path;
  const stem = file.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (stem === "" || /^[0-9 ]+$/.test(stem)) return "";
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

export function bulkAltPlan(
  entries: MediaListingEntry[],
  paths: string[],
  alt: string,
): { path: string; alt: string }[] {
  const wanted = new Set(paths);
  const clean = alt.trim();
  return entries
    .filter((e) => wanted.has(e.path))
    .map((e) => ({ path: e.path, alt: clean !== "" ? clean : suggestedAltFromPath(e.path) }))
    .filter((u) => u.alt !== "");
}
