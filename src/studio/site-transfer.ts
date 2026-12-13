/**
 * Kelik Studio — whole-site export / import (parity depth).
 *
 * One shared, browser-safe bundle model for both Studios:
 * content + settings as JSON, or the same bundle as a .zip
 * (stored entries; deflated entries are read when the caller
 * supplies an inflater — the server passes zlib, the browser
 * can pass DecompressionStream output).
 *
 * Safety rules, enforced here and re-checked on the server:
 * - Logins, password hashes, database credentials and editor
 *   state are NEVER exported and are refused on import.
 * - The selected database does not change: import writes site
 *   files into this website, it does not move databases.
 * - Paths are project-relative only; traversal, absolute paths
 *   and hidden editor folders are rejected.
 * - Import is a wizard: inspect (dry-run plan + risk lines)
 *   first, then apply only with explicit risk confirmation.
 */

export const SITE_BUNDLE_FORMAT = "kelik-site";
export const SITE_BUNDLE_VERSION = 1;
export const MAX_BUNDLE_FILES = 2000;
export const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;

export interface SiteBundleFile {
  path: string;
  /** UTF-8 text, or base64 when encoding is "base64". */
  content: string;
  encoding: "utf8" | "base64";
}

export interface SiteBundle {
  format: typeof SITE_BUNDLE_FORMAT;
  version: number;
  exportedAt: string;
  siteName: string;
  files: SiteBundleFile[];
}

const FORBIDDEN_SEGMENTS = new Set([
  ".kelik-editor", ".kelik-history", "node_modules", ".git", "dist",
]);
const FORBIDDEN_BASENAMES = new Set([
  "auth.json", "studio-logins.json", "database.json", ".env",
]);

export function bundlePathProblem(path: string): string | null {
  const clean = path.replace(/\\/g, "/");
  if (clean === "" || clean.startsWith("/") || /^[a-zA-Z]:/.test(clean)) {
    return `"${path}" is not a project-relative path.`;
  }
  const parts = clean.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.some((p) => p === "..")) return `"${path}" tries to leave the project folder.`;
  if (parts.some((p) => FORBIDDEN_SEGMENTS.has(p))) {
    return `"${path}" is editor/database state and is never transferred.`;
  }
  const base = parts[parts.length - 1] ?? "";
  if (FORBIDDEN_BASENAMES.has(base) || base.startsWith(".env.")) {
    return `"${path}" can hold secrets and is never transferred.`;
  }
  return null;
}

export function isTextBundlePath(path: string): boolean {
  return /\.(kelik|json|md|txt|xml|svg|css|html|csv)$/i.test(path);
}

export function buildSiteBundle(input: {
  siteName: string;
  files: SiteBundleFile[];
  exportedAt?: Date;
}): SiteBundle {
  const files = [...input.files].sort((a, b) => a.path.localeCompare(b.path));
  const bundle: SiteBundle = {
    format: SITE_BUNDLE_FORMAT,
    version: SITE_BUNDLE_VERSION,
    exportedAt: (input.exportedAt ?? new Date()).toISOString(),
    siteName: input.siteName,
    files,
  };
  const problems = validateSiteBundle(bundle);
  if (problems.length > 0) throw new Error(problems[0]);
  return bundle;
}

export function bundleBytes(bundle: SiteBundle): number {
  return bundle.files.reduce(
    (sum, f) => sum + (f.encoding === "base64" ? Math.floor((f.content.length * 3) / 4) : f.content.length),
    0,
  );
}

export function validateSiteBundle(bundle: unknown): string[] {
  const problems: string[] = [];
  if (bundle === null || typeof bundle !== "object" || Array.isArray(bundle)) {
    return ["That file is not a Kelik site export."];
  }
  const record = bundle as Record<string, unknown>;
  if (record.format !== SITE_BUNDLE_FORMAT) {
    return ["That file is not a Kelik site export (missing kelik-site format marker)."];
  }
  if (typeof record.version !== "number" || record.version > SITE_BUNDLE_VERSION) {
    problems.push("This export was made by a newer Kelik — update Kelik first, then import.");
  }
  if (!Array.isArray(record.files)) {
    problems.push("The export has no file list.");
    return problems;
  }
  if (record.files.length > MAX_BUNDLE_FILES) {
    problems.push(`The export has over ${MAX_BUNDLE_FILES} files — too large to import safely.`);
  }
  const seen = new Set<string>();
  let bytes = 0;
  for (const entry of record.files) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push("An export entry is not an object.");
      continue;
    }
    const file = entry as Record<string, unknown>;
    const path = typeof file.path === "string" ? file.path : "";
    const problem = bundlePathProblem(path);
    if (problem) problems.push(problem);
    if (seen.has(path)) problems.push(`"${path}" appears twice in the export.`);
    seen.add(path);
    if (typeof file.content !== "string") {
      problems.push(`"${path}" has no content.`);
      continue;
    }
    if (file.encoding !== "utf8" && file.encoding !== "base64") {
      problems.push(`"${path}" has an unknown encoding.`);
    }
    bytes += file.encoding === "base64" ? Math.floor((file.content.length * 3) / 4) : file.content.length;
  }
  if (bytes > MAX_BUNDLE_BYTES) {
    problems.push("The export is over 64 MB — too large to import safely in one go.");
  }
  if (!seen.has("kelik.json")) {
    problems.push("The export has no kelik.json site settings file, so it is not a whole-site export.");
  }
  return problems;
}

export interface ImportPlan {
  siteName: string;
  exportedAt: string;
  create: string[];
  overwrite: string[];
  /** Existing files the import leaves untouched (merge import). */
  untouched: number;
  totalFiles: number;
  totalBytes: number;
  riskLines: string[];
}

export function siteImportRiskLines(plan: Pick<ImportPlan, "overwrite" | "create">): string[] {
  return [
    `Import replaces ${plan.overwrite.length} existing file(s) and adds ${plan.create.length} new file(s) in this website's draft. Nothing is published until you publish.`,
    "Studio logins, passwords and database credentials are never imported or changed.",
    "This website's selected database stays exactly as it is — import does not move or change databases.",
    "Export this website first so you can go back if the import is not what you expected.",
    "Check the site carefully after importing, then publish again.",
  ];
}

/** Dry-run: what an import would create/overwrite. Writes nothing. */
export function planSiteImport(bundle: SiteBundle, existingPaths: string[]): ImportPlan {
  const problems = validateSiteBundle(bundle);
  if (problems.length > 0) throw new Error(problems[0]);
  const existing = new Set(existingPaths);
  const create: string[] = [];
  const overwrite: string[] = [];
  for (const file of bundle.files) {
    (existing.has(file.path) ? overwrite : create).push(file.path);
  }
  const plan: ImportPlan = {
    siteName: bundle.siteName,
    exportedAt: bundle.exportedAt,
    create,
    overwrite,
    untouched: existingPaths.filter((p) => !bundle.files.some((f) => f.path === p)).length,
    totalFiles: bundle.files.length,
    totalBytes: bundleBytes(bundle),
    riskLines: [],
  };
  plan.riskLines = siteImportRiskLines(plan);
  return plan;
}

/* ------------------------------------------------------------------ */
/* Base64 (browser + Node, no Buffer)                                  */
/* ------------------------------------------------------------------ */

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* ------------------------------------------------------------------ */
/* Zip (stored writer; stored + deflate reader)                        */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bundleFileBytes(file: SiteBundleFile): Uint8Array {
  return file.encoding === "base64" ? base64ToBytes(file.content) : encoder.encode(file.content);
}

/** Serialise a bundle as a .zip (manifest + one entry per file). */
export function siteBundleToZip(bundle: SiteBundle): Uint8Array {
  const entries: { name: string; bytes: Uint8Array }[] = [
    {
      name: "kelik-site.json",
      bytes: encoder.encode(`${JSON.stringify({
        format: bundle.format,
        version: bundle.version,
        exportedAt: bundle.exportedAt,
        siteName: bundle.siteName,
        files: bundle.files.map((f) => f.path),
      }, null, 2)}\n`),
    },
    ...bundle.files.map((f) => ({ name: f.path, bytes: bundleFileBytes(f) })),
  ];
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 0, true); // stored
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.bytes.length, true);
    local.setUint32(22, entry.bytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, entry.bytes);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, entry.bytes.length, true);
    header.setUint32(24, entry.bytes.length, true);
    header.setUint16(28, nameBytes.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), nameBytes);
    offset += 30 + nameBytes.length + entry.bytes.length;
  }
  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const chunk of all) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/**
 * Read a .zip back into a bundle. Stored entries always work;
 * deflated entries need the caller's inflater (server: zlib
 * inflateRawSync; browser: DecompressionStream). CRCs are
 * verified — a corrupt entry fails the whole import.
 */
export function siteBundleFromZip(
  zip: Uint8Array,
  inflate?: (bytes: Uint8Array) => Uint8Array,
): SiteBundle {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const files: SiteBundleFile[] = [];
  let manifest: { siteName?: string; exportedAt?: string } = {};
  let offset = 0;
  let entries = 0;
  while (offset + 30 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const crc = view.getUint32(offset + 14, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(zip.subarray(nameStart, nameStart + nameLength));
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    let bytes: Uint8Array;
    if (method === 0) bytes = compressed;
    else if (method === 8 && inflate) bytes = inflate(compressed);
    else throw new Error(`"${name}" uses zip compression this Studio cannot read here. Re-export it, or import the JSON export instead.`);
    if (crc32(bytes) !== crc) throw new Error(`"${name}" is corrupt in that zip (checksum mismatch) — nothing was imported.`);
    entries += 1;
    if (entries > MAX_BUNDLE_FILES + 1) throw new Error(`That zip has over ${MAX_BUNDLE_FILES} files — too large to import safely.`);
    if (name === "kelik-site.json") {
      try {
        manifest = JSON.parse(decoder.decode(bytes)) as typeof manifest;
      } catch {
        /* manifest is advisory; kelik.json presence is the real check */
      }
    } else if (!name.endsWith("/")) {
      const problem = bundlePathProblem(name);
      if (problem) throw new Error(problem);
      files.push(
        isTextBundlePath(name)
          ? { path: name, content: decoder.decode(bytes), encoding: "utf8" }
          : { path: name, content: bytesToBase64(bytes), encoding: "base64" },
      );
    }
    offset = dataStart + compressedSize;
  }
  if (entries === 0) throw new Error("That file is not a zip Kelik can read.");
  const bundle: SiteBundle = {
    format: SITE_BUNDLE_FORMAT,
    version: SITE_BUNDLE_VERSION,
    exportedAt: manifest.exportedAt ?? new Date().toISOString(),
    siteName: manifest.siteName ?? "Imported site",
    files,
  };
  const problems = validateSiteBundle(bundle);
  if (problems.length > 0) throw new Error(problems[0]);
  return bundle;
}
