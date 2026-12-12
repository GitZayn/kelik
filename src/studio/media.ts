/**
 * Kelik Studio — Media Library (spec 3.13, Studio Power Pack).
 *
 * The WordPress-media analogue: every image the site uses lives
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
  /** True when alt text is missing (KL3133). */
  missingAlt: boolean;
}

interface SidecarEntry {
  alt: string;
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
  const allAssets = store.listAssets().sort();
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
