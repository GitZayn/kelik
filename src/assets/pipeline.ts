import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve } from "node:path";
import { emptyManifest, typicalBytesFor, type AssetEntry, type AssetManifest, type AssetVariant } from "./manifest.js";
import { DEFAULT_QUALITY, isProcessableImage, planVariants, variantPath, type AssetPlanOptions } from "./plan.js";

export interface ProcessOptions extends AssetPlanOptions {
  outDir: string;
  baseDir: string;
}

const SHARP_MISSING = "kelik assets needs the optional 'sharp' package: npm install sharp";

async function loadSharp(): Promise<any> {
  try {
    const mod = await import("sharp");
    return (mod as any).default ?? mod;
  } catch {
    throw new Error(SHARP_MISSING);
  }
}

function isRemote(src: string): boolean {
  return /^(https?:)?\/\//i.test(src) || /^data:/i.test(src);
}

export async function processAssets(
  srcs: string[],
  options: ProcessOptions,
): Promise<{
  manifest: AssetManifest;
  processed: string[];
  skipped: { src: string; reason: string }[];
  savedBytes: number;
}> {
  const sharp = await loadSharp();
  const manifest = emptyManifest();
  const processed: string[] = [];
  const skipped: { src: string; reason: string }[] = [];
  const quality = options.quality ?? DEFAULT_QUALITY;
  let savedBytes = 0;

  for (const src of srcs) {
    if (isRemote(src)) {
      skipped.push({ src, reason: "remote" });
      continue;
    }
    const clean = src.split("?")[0]!.split("#")[0]!;
    const absPath = resolve(options.baseDir, clean);
    let meta: any;
    let fileBytes: number;
    try {
      const st = await stat(absPath);
      fileBytes = st.size;
      meta = await sharp(absPath).metadata();
    } catch (err) {
      skipped.push({ src, reason: `unreadable: ${err instanceof Error ? err.message : String(err)}` });
      continue;
    }
    const width = typeof meta.width === "number" ? meta.width : 0;
    const height = typeof meta.height === "number" ? meta.height : 0;

    const ext = extname(clean).slice(1).toLowerCase();
    if (!isProcessableImage(clean)) {
      // svg/gif (and anything else sharp could read) passes through unprocessed,
      // but still gets a manifest entry with intrinsic size when available.
      const entry: AssetEntry = { src: clean, width, height, bytes: fileBytes, variants: [] };
      manifest.assets[clean] = entry;
      skipped.push({ src, reason: ext === "svg" || ext === "gif" ? "passthrough" : "unsupported" });
      continue;
    }
    if (width <= 0 || height <= 0) {
      skipped.push({ src, reason: "unreadable: missing dimensions" });
      continue;
    }

    const rel = relative(options.baseDir, absPath);
    const plans = planVariants(rel, width, height, options);
    const variants: AssetVariant[] = [];
    try {
      for (const plan of plans) {
        const outPath = join(options.outDir, plan.src);
        await mkdir(dirname(outPath), { recursive: true });
        let pipeline = sharp(absPath).resize({ width: plan.width, height: plan.height });
        if (plan.format === "webp") pipeline = pipeline.webp({ quality });
        else if (plan.format === "jpg") pipeline = pipeline.jpeg({ quality });
        else if (plan.format === "png") pipeline = pipeline.png();
        const info = await pipeline.toFile(outPath);
        variants.push({
          src: plan.src,
          width: info.width,
          height: info.height,
          format: plan.format as AssetVariant["format"],
          bytes: info.size,
        });
      }
    } catch (err) {
      skipped.push({ src, reason: `failed: ${err instanceof Error ? err.message : String(err)}` });
      continue;
    }

    const entry: AssetEntry = { src: clean, width, height, bytes: fileBytes, variants };
    manifest.assets[clean] = entry;
    processed.push(clean);
    savedBytes += entry.bytes - typicalBytesFor(entry);
  }

  return { manifest, processed, skipped, savedBytes };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export async function writeManifest(manifest: AssetManifest, path: string): Promise<void> {
  const json = JSON.stringify(sortKeys(manifest), null, 2) + "\n";
  await mkdir(dirname(resolve(path)), { recursive: true });
  await writeFile(path, json, "utf8");
}

export { variantPath };
