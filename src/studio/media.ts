/**
 * Kelik Studio — Media Library (spec 3.13, Studio Power Pack).
 *
 * The media library: every image the site uses lives
 * in one library (assets/ + images/), with alt text, responsive
 * variants and usage tracking.
 *
 * - Uploads reuse the editor's hardened pipeline (magic-byte
 *   sniffing, SVG/polyglot rejection, sharp re-encode, size
 *   caps) — a media upload is never stored raw.
 * - Responsive variants (webp + jpg at 480/960/1440) are
 *   generated on upload and recorded in kelik-assets.json, so
 *   compiled pages emit srcset automatically. This closes the
 *   Brief Builder gap where Studio-created sites shipped
 *   full-size images to phones.
 * - Alt text lives in a sidecar (assets/media.json); the
 *   library flags images with no description (KL3133) and the
 *   compiler's own a11y checks still apply at build.
 * - Deleting an image that pages still reference is refused
 *   with the list of uses, unless explicitly forced.
 */

import type { EditorStore } from "../editor/store.js";
import { EditorError } from "../editor/edits.js";
import { processUpload, UploadError } from "../editor/uploads.js";
import { planVariants, isProcessableImage } from "../assets/plan.js";
import {
  emptyManifest,
  parseManifest,
  type AssetEntry,
  type AssetManifest,
  type AssetVariant,
} from "../assets/manifest.js";
import { parsePostsFile, POSTS_FILE } from "./blog.js";
import { groupMediaVariants } from "./ops.js";

export const MEDIA_SIDECAR = "assets/media.json";
export const ASSET_MANIFEST = "kelik-assets.json";

export interface MediaEntry {
  path: string;
  alt: string;
  width: number;
  height: number;
  bytes: number;
  kind: string;
  addedAt: string;
  /** Responsive variants recorded for this image. */
  variants: { src: string; width: number; format: string }[];
  /** Where the image is used (page files, layout, blog covers). */
  usedIn: string[];
  /** Library folder (metadata only — the file path never moves). */
  folder: string;
  title: string;
  caption: string;
  /** True when alt text is missing (KL3133). */
  missingAlt: boolean;
}

interface SidecarEntry {
  alt: string;
  folder?: string;
  title?: string;
  caption?: string;
  width: number;
  height: number;
  bytes: number;
  kind: string;
  addedAt: string;
}

type Sidecar = Record<string, SidecarEntry>;

function loadSidecar(store: EditorStore): Sidecar {
  const raw = store.files().read(MEDIA_SIDECAR);
  if (raw === null) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Sidecar = {};
    for (const [path, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === null || typeof value !== "object" || Array.isArray(value)) continue;
      const v = value as Record<string, unknown>;
      out[path] = {
        alt: typeof v.alt === "string" ? v.alt : "",
        folder: typeof v.folder === "string" ? v.folder : "",
        title: typeof v.title === "string" ? v.title : "",
        caption: typeof v.caption === "string" ? v.caption : "",
        width: typeof v.width === "number" ? v.width : 0,
        height: typeof v.height === "number" ? v.height : 0,
        bytes: typeof v.bytes === "number" ? v.bytes : 0,
        kind: typeof v.kind === "string" ? v.kind : "",
        addedAt: typeof v.addedAt === "string" ? v.addedAt : "",
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function saveSidecar(store: EditorStore, sidecar: Sidecar): Promise<void> {
  const sorted: Sidecar = {};
  for (const key of Object.keys(sidecar).sort()) sorted[key] = sidecar[key] as SidecarEntry;
  await store.writeSource(MEDIA_SIDECAR, `${JSON.stringify(sorted, null, 2)}\n`);
}

function loadManifest(store: EditorStore): AssetManifest {
  const raw = store.files().read(ASSET_MANIFEST);
  return (raw ? parseManifest(raw) : null) ?? emptyManifest();
}

async function saveManifest(store: EditorStore, manifest: AssetManifest): Promise<void> {
  const assets: Record<string, AssetEntry> = {};
  for (const key of Object.keys(manifest.assets).sort()) assets[key] = manifest.assets[key] as AssetEntry;
  await store.writeSource(ASSET_MANIFEST, `${JSON.stringify({ version: 1, assets }, null, 2)}\n`);
}

function isVariantFile(path: string, manifest: AssetManifest): boolean {
  for (const entry of Object.values(manifest.assets)) {
    if (entry.variants.some((v) => v.src === path)) return true;
  }
  return false;
}

function kindFromPath(path: string): string {
  const dot = path.lastIndexOf(".");
  const ext = dot === -1 ? "" : path.slice(dot + 1).toLowerCase();
  return ext === "jpg" ? "jpeg" : ext;
}

/** Find every source that references an asset path. */
export function findMediaUsage(store: EditorStore, assetPath: string): string[] {
  const files = store.files();
  const project = store.project();
  const uses: string[] = [];
  const candidates = new Set<string>();
  for (const page of project.pages) candidates.add(page.file);
  candidates.add(project.entry);
  for (const layout of Object.values(project.layouts)) candidates.add(layout);
  for (const record of Object.values(project.components)) candidates.add(record.file);
  if (files.list) {
    for (const rel of files.list("src")) if (rel.endsWith(".kelik")) candidates.add(rel);
    for (const rel of files.list("layouts")) if (rel.endsWith(".kelik")) candidates.add(rel);
    for (const rel of files.list("components")) if (rel.endsWith(".kelik")) candidates.add(rel);
  }
  for (const rel of [...candidates].sort()) {
    const source = files.read(rel);
    if (source !== null && source.includes(assetPath)) uses.push(rel);
  }
  const { posts } = parsePostsFile(files.read(POSTS_FILE));
  for (const post of posts) {
    if (post.cover === assetPath) uses.push(`blog post "${post.title}"`);
    else if (post.body.includes(assetPath)) uses.push(`blog post "${post.title}" (body)`);
  }
  return uses;
}

/** The full library listing for the Studio Media section. */
export function listMedia(store: EditorStore): MediaEntry[] {
  const sidecar = loadSidecar(store);
  const manifest = loadManifest(store);
  const entries: MediaEntry[] = [];
  const allAssets = store.listAssets().filter((p) => p.startsWith("assets/") || p.startsWith("images/")).sort();
  // Variants group under their original even when the manifest is
  // missing/stale (spec 3.18): photo-480.webp is not a second photo.
  const grouped = new Map(groupMediaVariants(allAssets).map((g) => [g.original, g.variants]));
  const groupedVariants = new Set([...grouped.values()].flat());
  for (const path of allAssets) {
    if (isVariantFile(path, manifest) || groupedVariants.has(path)) continue;
    const meta = sidecar[path];
    const manifestEntry = manifest.assets[path];
    const alt = meta?.alt ?? "";
    entries.push({
      path,
      alt,
      width: meta?.width ?? manifestEntry?.width ?? 0,
      height: meta?.height ?? manifestEntry?.height ?? 0,
      bytes: meta?.bytes ?? manifestEntry?.bytes ?? 0,
      kind: meta?.kind ?? kindFromPath(path),
      addedAt: meta?.addedAt ?? "",
      variants: (() => {
        const fromManifest = (manifestEntry?.variants ?? []).map((v) => ({
          src: v.src,
          width: v.width,
          format: v.format,
        }));
        const seen = new Set(fromManifest.map((v) => v.src));
        for (const src of grouped.get(path) ?? []) {
          if (seen.has(src)) continue;
          const m = /-(\d+)\.(webp|jpg|jpeg|png)$/i.exec(src);
          fromManifest.push({ src, width: m ? Number(m[1]) : 0, format: (m ? (m[2] as string).toLowerCase() : "") as "webp" | "jpg" | "png" });
        }
        return fromManifest.sort((a, b) => a.width - b.width);
      })(),
      usedIn: findMediaUsage(store, path),
      folder: meta?.folder ?? "",
      title: meta?.title ?? "",
      caption: meta?.caption ?? "",
      missingAlt: alt.trim() === "",
    });
  }
  return entries;
}

async function loadSharp(): Promise<any> {
  try {
    const mod: any = await import("sharp");
    return mod.default ?? mod;
  } catch {
    throw new EditorError(
      "KE-MEDIA",
      "Image processing is not available on this server, so uploads are paused. Ask your web designer to install the image tools (npm install sharp).",
    );
  }
}

/** Generate + store responsive variants; returns the manifest entry. */
async function generateVariants(
  store: EditorStore,
  relPath: string,
  bytes: Buffer,
  width: number,
  height: number,
): Promise<AssetEntry> {
  const entry: AssetEntry = { src: relPath, width, height, bytes: bytes.length, variants: [] };
  if (!isProcessableImage(relPath)) return entry;
  const sharp = await loadSharp();
  const variants: AssetVariant[] = [];
  for (const planned of planVariants(relPath, width, height)) {
    try {
      const out = await sharp(bytes)
        .resize({ width: planned.width })
        .toFormat(planned.format === "webp" ? "webp" : "jpeg", { quality: 80 })
        .toBuffer();
      await store.writeAsset(planned.src, out);
      variants.push({
        src: planned.src,
        width: planned.width,
        height: planned.height,
        format: planned.format as "webp" | "jpg",
        bytes: out.length,
      });
    } catch {
      // A failed variant is skipped; the original still ships.
    }
  }
  entry.variants = variants;
  return entry;
}

async function registerInLibrary(
  store: EditorStore,
  relPath: string,
  processed: { bytes: Buffer; kind: string; width: number; height: number },
  alt: string,
  now: Date,
): Promise<MediaEntry> {
  const manifest = loadManifest(store);
  const entry = await generateVariants(store, relPath, processed.bytes, processed.width, processed.height);
  manifest.assets[relPath] = entry;
  await saveManifest(store, manifest);

  const sidecar = loadSidecar(store);
  sidecar[relPath] = {
    ...sidecar[relPath],
    alt: alt.trim(),
    width: processed.width,
    height: processed.height,
    bytes: processed.bytes.length,
    kind: processed.kind,
    addedAt: now.toISOString(),
  };
  await saveSidecar(store, sidecar);

  return {
    path: relPath,
    alt: alt.trim(),
    width: processed.width,
    height: processed.height,
    bytes: processed.bytes.length,
    kind: processed.kind,
    addedAt: now.toISOString(),
    variants: entry.variants.map((v) => ({ src: v.src, width: v.width, format: v.format })),
    usedIn: [],
    folder: sidecar[relPath]?.folder ?? "",
    title: sidecar[relPath]?.title ?? "",
    caption: sidecar[relPath]?.caption ?? "",
    missingAlt: alt.trim() === "",
  };
}

/**
 * Upload one image into the library: hardened processing,
 * storage, variants, manifest + sidecar registration.
 */
export async function uploadMedia(
  store: EditorStore,
  bytes: Buffer,
  alt: string,
  now: Date = new Date(),
): Promise<MediaEntry> {
  let processed;
  try {
    processed = await processUpload(bytes);
  } catch (err) {
    if (err instanceof UploadError) throw new EditorError("KE-MEDIA", err.message);
    throw err;
  }
  const relPath = await store.writeUpload(processed.filename, processed.bytes);
  return registerInLibrary(store, relPath, processed, alt, now);
}

/**
 * Register an already-stored upload (Studio Create Website
 * staged photos) so it gains variants + a manifest entry.
 */
export async function registerExistingUpload(
  store: EditorStore,
  relPath: string,
  bytes: Buffer,
  alt: string,
  now: Date = new Date(),
): Promise<MediaEntry> {
  let processed;
  try {
    processed = await processUpload(bytes);
  } catch (err) {
    if (err instanceof UploadError) throw new EditorError("KE-MEDIA", err.message);
    throw err;
  }
  await store.writeAsset(relPath, processed.bytes);
  return registerInLibrary(store, relPath, processed, alt, now);
}

/**
 * Replace an image's pixels (browser crop/resize result) at the
 * same path, so every reference keeps working. The replacement
 * goes through the same hardened processing; variants are
 * regenerated.
 */
export async function replaceMedia(
  store: EditorStore,
  relPath: string,
  bytes: Buffer,
  now: Date = new Date(),
): Promise<MediaEntry> {
  if (!/^(assets|images)\//.test(relPath) || relPath.includes("..")) {
    throw new EditorError("KE-MEDIA", "That image is not in the media library.");
  }
  let processed;
  try {
    processed = await processUpload(bytes);
  } catch (err) {
    if (err instanceof UploadError) throw new EditorError("KE-MEDIA", err.message);
    throw err;
  }
  await store.writeAsset(relPath, processed.bytes);
  const sidecar = loadSidecar(store);
  const alt = sidecar[relPath]?.alt ?? "";
  return registerInLibrary(store, relPath, processed, alt, now);
}

export async function setMediaAlt(store: EditorStore, relPath: string, alt: string): Promise<void> {
  if (alt.length > 500) throw new EditorError("KE-MEDIA", "Alt text is over 500 characters — keep it short and descriptive.");
  const sidecar = loadSidecar(store);
  const existing = sidecar[relPath];
  sidecar[relPath] = {
    ...existing,
    alt: alt.trim(),
    width: existing?.width ?? 0,
    height: existing?.height ?? 0,
    bytes: existing?.bytes ?? 0,
    kind: existing?.kind ?? kindFromPath(relPath),
    addedAt: existing?.addedAt ?? new Date().toISOString(),
  };
  await saveSidecar(store, sidecar);
}

/**
 * Delete an image (and its variants). Refuses while the image
 * is referenced, listing the uses, unless `force` is set.
 */
export async function deleteMedia(
  store: EditorStore,
  relPath: string,
  force: boolean,
): Promise<{ deleted: string[] }> {
  if (!/^(assets|images)\//.test(relPath) || relPath.includes("..")) {
    throw new EditorError("KE-MEDIA", "That image is not in the media library.");
  }
  const uses = findMediaUsage(store, relPath);
  if (uses.length > 0 && !force) {
    throw new EditorError(
      "KE-MEDIA",
      `This photo is still used in: ${uses.join(", ")}. Remove it there first, or delete anyway and those places will show a missing image until you replace it.`,
    );
  }
  const manifest = loadManifest(store);
  const entry = manifest.assets[relPath];
  const deleted: string[] = [];
  for (const variant of entry?.variants ?? []) {
    await store.deleteAsset(variant.src);
    deleted.push(variant.src);
  }
  await store.deleteAsset(relPath);
  deleted.push(relPath);
  delete manifest.assets[relPath];
  await saveManifest(store, manifest);
  const sidecar = loadSidecar(store);
  delete sidecar[relPath];
  await saveSidecar(store, sidecar);
  return { deleted };
}

/* ------------------------------------------------------------------ */
/* Folders, bulk alt text and search (parity depth)                    */
/* Folders are library metadata in the sidecar: organising photos     */
/* never moves files, so page references can never break.              */
/* ------------------------------------------------------------------ */

export function normaliseMediaFolder(folder: string): string {
  const clean = folder.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").replace(/\s+/g, " ");
  if (clean.length > 80 || clean.includes("..")) {
    throw new EditorError("KE-MEDIA", "Folder names are up to 80 characters and cannot contain \"..\".");
  }
  return clean;
}

export function listMediaFolders(store: EditorStore): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of Object.values(loadSidecar(store))) {
    const folder = entry.folder ?? "";
    if (folder !== "") counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Move photos into a folder ("" = unfiled). Returns rows changed. */
export async function setMediaFolder(
  store: EditorStore,
  relPaths: string[],
  folder: string,
): Promise<number> {
  const clean = normaliseMediaFolder(folder);
  const sidecar = loadSidecar(store);
  let changed = 0;
  for (const relPath of [...new Set(relPaths)].slice(0, 500)) {
    if (!/^(assets|images)\//.test(relPath) || relPath.includes("..")) continue;
    const existing = sidecar[relPath];
    sidecar[relPath] = {
      alt: existing?.alt ?? "",
      width: existing?.width ?? 0,
      height: existing?.height ?? 0,
      bytes: existing?.bytes ?? 0,
      kind: existing?.kind ?? kindFromPath(relPath),
      addedAt: existing?.addedAt ?? new Date().toISOString(),
      title: existing?.title ?? "",
      caption: existing?.caption ?? "",
      folder: clean,
    };
    changed += 1;
  }
  if (changed > 0) await saveSidecar(store, sidecar);
  return changed;
}

export async function renameMediaFolder(
  store: EditorStore,
  from: string,
  to: string,
): Promise<number> {
  const cleanFrom = normaliseMediaFolder(from);
  const cleanTo = normaliseMediaFolder(to);
  if (cleanFrom === "") throw new EditorError("KE-MEDIA", "Pick a folder to rename.");
  const sidecar = loadSidecar(store);
  let changed = 0;
  for (const entry of Object.values(sidecar)) {
    if ((entry.folder ?? "") === cleanFrom) {
      entry.folder = cleanTo;
      changed += 1;
    }
  }
  if (changed === 0) throw new EditorError("KE-MEDIA", `No photos are in the folder "${cleanFrom}".`);
  await saveSidecar(store, sidecar);
  return changed;
}

/**
 * Bulk alt text: one description applied to many photos, or a
 * per-photo map. Empty alt is refused in bulk so a stray click
 * cannot wipe descriptions.
 */
export async function bulkSetMediaAlt(
  store: EditorStore,
  updates: { path: string; alt: string }[],
): Promise<number> {
  if (updates.length === 0 || updates.length > 500) {
    throw new EditorError("KE-MEDIA", "Pick between 1 and 500 photos for bulk alt text.");
  }
  for (const update of updates) {
    if (update.alt.trim() === "") {
      throw new EditorError("KE-MEDIA", "Bulk alt text cannot be empty — descriptions would be wiped.");
    }
    if (update.alt.length > 500) {
      throw new EditorError("KE-MEDIA", "Alt text is over 500 characters — keep it short and descriptive.");
    }
  }
  const sidecar = loadSidecar(store);
  let changed = 0;
  for (const update of updates) {
    if (!/^(assets|images)\//.test(update.path) || update.path.includes("..")) continue;
    const existing = sidecar[update.path];
    sidecar[update.path] = {
      ...existing,
      alt: update.alt.trim(),
      width: existing?.width ?? 0,
      height: existing?.height ?? 0,
      bytes: existing?.bytes ?? 0,
      kind: existing?.kind ?? kindFromPath(update.path),
      addedAt: existing?.addedAt ?? new Date().toISOString(),
    };
    changed += 1;
  }
  if (changed > 0) await saveSidecar(store, sidecar);
  return changed;
}
