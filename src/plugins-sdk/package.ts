/**
 * Kelik Plugin SDK — extension packages (spec 3.15).
 *
 * A package is a folder or a .zip containing `kelik-extension.json`,
 * the declared `.kelik` component files, and optionally README /
 * LICENSE / test fixtures. Loading is hostile-input safe:
 *
 * - Paths are normalized and confined: no absolute paths, no `..`,
 *   no drive letters, no backslash tricks, no symlinks.
 * - Only declarative file types are allowed (.kelik, .json, .md,
 *   .txt). A .js/.html/.php file in the package is KL3155 — an
 *   extension has no code to ship.
 * - Size and count caps (64 files, 5 MB total, 1 MB per file) are
 *   enforced on the *uncompressed* sizes, so zip bombs fail.
 * - The content hash (SHA-256 over the canonical manifest plus
 *   every file's bytes, path-sorted) is recorded at install;
 *   a package whose bytes change under the same version cannot
 *   silently replace the installed one (KL3159).
 *
 * The zip reader/writer is dependency-free (store + deflate via
 * node:zlib) so the SDK adds no supply-chain surface.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { inflateRawSync, deflateRawSync } from "node:zlib";
import {
  MANIFEST_FILE,
  canonicalJson,
  parseExtensionJson,
  validateManifest,
  type ExtensionDiagnostic,
  type ExtensionManifest,
} from "./manifest.js";

export interface PackageFile {
  /** Package-relative path with forward slashes. */
  path: string;
  content: Buffer;
}

export interface ExtensionPackage {
  manifest: ExtensionManifest;
  /** Raw manifest JSON value (pre-validation shape). */
  manifestRaw: unknown;
  files: PackageFile[];
  /** Component sources by package-relative path. */
  componentSources: Map<string, string>;
  /** Optional test settings (test/settings.json), when shipped. */
  testSettings: Record<string, string> | null;
  /** sha256 content hash, hex. */
  hash: string;
  /** Where the package came from: a folder path, zip path, or URL. */
  origin: string;
}

export const MAX_FILES = 64;
export const MAX_TOTAL_BYTES = 5 * 1024 * 1024;
export const MAX_FILE_BYTES = 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([".kelik", ".json", ".md", ".txt"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".kelik-cache"]);

function err(code: string, message: string, fix: string, p?: string): ExtensionDiagnostic {
  return { code, severity: "error", message, fix, ...(p ? { path: p } : {}) };
}

/**
 * Normalize a package-relative path, or return null when it
 * escapes the package (absolute, drive letter, `..`, empty).
 */
export function safePackagePath(raw: string): string | null {
  if (raw.length === 0 || raw.length > 200) return null;
  if (/[\0-\x1f]/.test(raw)) return null;
  const normalized = raw.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) return null;
  const parts = normalized.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.length === 0) return null;
  if (parts.some((p) => p === "..")) return null;
  return parts.join("/");
}

function validateFiles(files: PackageFile[]): ExtensionDiagnostic[] {
  const out: ExtensionDiagnostic[] = [];
  if (files.length === 0) {
    out.push(err("KL3155", "The extension package is empty.", "A package needs kelik-extension.json plus at least one .kelik component file."));
    return out;
  }
  if (files.length > MAX_FILES) {
    out.push(err("KL3155", `The package has ${files.length} files; the limit is ${MAX_FILES}.`, "Ship only the manifest, component files, README and test fixtures."));
  }
  let total = 0;
  const seen = new Set<string>();
  for (const file of files) {
    total += file.content.length;
    if (seen.has(file.path)) {
      out.push(err("KL3155", `The package contains "${file.path}" twice.`, "Remove the duplicate entry.", file.path));
    }
    seen.add(file.path);
    if (file.content.length > MAX_FILE_BYTES) {
      out.push(err("KL3155", `"${file.path}" is ${(file.content.length / 1024).toFixed(0)} KB; one file may be at most 1 MB.`, "Extensions are small declarative files — split or trim it.", file.path));
    }
    const ext = path.posix.extname(file.path).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      out.push(err(
        "KL3155",
        `"${file.path}" is not an allowed extension file — packages may contain only .kelik components, .json, .md and .txt files. Extensions ship no code.`,
        "Remove the file. If you need behaviour, express it with Kelik components, settings and declared data.",
        file.path,
      ));
    }
    // Text files must be valid UTF-8 (no binary smuggling) and
    // carry no NUL/control bytes: the content hash frames files
    // as path + NUL + bytes + NUL, so a NUL inside file content
    // would let two different file sets hash identically.
    if (ALLOWED_EXTENSIONS.has(ext)) {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(file.content);
      } catch {
        out.push(err("KL3155", `"${file.path}" is not valid UTF-8 text.`, "Save the file as UTF-8 text.", file.path));
      }
      if (file.content.some((b) => b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d)) {
        out.push(err("KL3155", `"${file.path}" contains NUL or control bytes — package files are plain text.`, "Remove the control bytes; components, JSON and docs need none.", file.path));
      }
    }
  }
  if (total > MAX_TOTAL_BYTES) {
    out.push(err("KL3155", `The package is ${(total / 1024 / 1024).toFixed(1)} MB uncompressed; the limit is 5 MB.`, "Trim the package — components are text and should be kilobytes."));
  }
  return out;
}

/** Content hash: canonical manifest + sorted file bytes. */
export function packageHash(manifestRaw: unknown, files: PackageFile[]): string {
  const hash = createHash("sha256");
  hash.update("kelik-extension-v1\n");
  hash.update(canonicalJson(manifestRaw));
  hash.update("\n");
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const file of sorted) {
    hash.update(file.path);
    hash.update("\0");
    hash.update(file.content);
    hash.update("\0");
  }
  return hash.digest("hex");
}

function assemblePackage(
  files: PackageFile[],
  origin: string,
): { pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] } {
  const diagnostics: ExtensionDiagnostic[] = [...validateFiles(files)];
  const manifestFile = files.find((f) => f.path === MANIFEST_FILE);
  if (!manifestFile) {
    diagnostics.push(err("KL3150", `The package has no ${MANIFEST_FILE} at its root.`, "Add the manifest at the package root (kelik create-extension scaffolds one)."));
    return { pkg: null, diagnostics };
  }
  const parsed = parseExtensionJson(manifestFile.content.toString("utf8"), MANIFEST_FILE);
  diagnostics.push(...parsed.diagnostics);
  if (parsed.value === null) return { pkg: null, diagnostics };
  const validated = validateManifest(parsed.value);
  diagnostics.push(...validated.diagnostics);
  if (validated.manifest === null) return { pkg: null, diagnostics };
  const manifest = validated.manifest;

  const byPath = new Map(files.map((f) => [f.path, f]));
  const componentSources = new Map<string, string>();
  for (const component of manifest.components) {
    const file = byPath.get(component.file);
    if (!file) {
      diagnostics.push(err(
        "KL3152",
        `Component "${component.name}" points at "${component.file}", which is not in the package.`,
        "Add the file, or fix the path in the manifest.",
        component.file,
      ));
      continue;
    }
    componentSources.set(component.file, file.content.toString("utf8"));
  }
  // Every .kelik file in the package must be a declared component
  // file — undeclared sources are refused, not ignored.
  const declared = new Set(manifest.components.map((c) => c.file));
  for (const file of files) {
    if (file.path.endsWith(".kelik") && !declared.has(file.path)) {
      diagnostics.push(err(
        "KL3152",
        `"${file.path}" is a .kelik file the manifest does not declare.`,
        "Declare it under \"components\" or remove it — packages ship exactly what the manifest lists.",
        file.path,
      ));
    }
  }

  let testSettings: Record<string, string> | null = null;
  const settingsFile = byPath.get("test/settings.json");
  if (settingsFile) {
    const parsedSettings = parseExtensionJson(settingsFile.content.toString("utf8"), "test/settings.json");
    diagnostics.push(...parsedSettings.diagnostics);
    if (parsedSettings.value !== null) {
      const value = parsedSettings.value;
      if (value === null || typeof value !== "object" || Array.isArray(value) || !Object.values(value).every((v) => typeof v === "string")) {
        diagnostics.push(err("KL3153", "test/settings.json must be an object mapping setting names to string values.", "Give the gauntlet one realistic value per setting."));
      } else {
        testSettings = value as Record<string, string>;
      }
    }
  }

  if (diagnostics.some((d) => d.severity === "error")) return { pkg: null, diagnostics };
  return {
    pkg: {
      manifest,
      manifestRaw: parsed.value,
      files,
      componentSources,
      testSettings,
      hash: packageHash(parsed.value, files),
      origin,
    },
    diagnostics,
  };
}

/** Load an extension package from a folder. */
export function loadPackageFromDir(dir: string): { pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] } {
  const files: PackageFile[] = [];
  const diagnostics: ExtensionDiagnostic[] = [];
  let totalBytes = 0;
  const walk = (current: string, rel: string): void => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch (e) {
      diagnostics.push(err("KL3150", `Cannot read the extension folder ${dir}: ${e instanceof Error ? e.message : String(e)}`, "Check the folder exists and contains kelik-extension.json."));
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        diagnostics.push(err("KL3155", `"${relPath}" is a symbolic link — packages may not contain links.`, "Replace the link with the real file.", relPath));
        continue;
      }
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(current, entry.name), relPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const safe = safePackagePath(relPath);
      if (safe === null) {
        diagnostics.push(err("KL3155", `"${relPath}" is not a safe package path.`, "Rename it to plain letters, digits, hyphens and slashes.", relPath));
        continue;
      }
      // Enforce count/size caps from stat BEFORE reading: a
      // multi-GB file in the folder must fail on its metadata,
      // not after being loaded into memory.
      if (files.length >= MAX_FILES) {
        diagnostics.push(err("KL3155", `The package has more than ${MAX_FILES} files.`, "Ship only the manifest, component files, README and test fixtures.", relPath));
        continue;
      }
      let size: number;
      try {
        size = statSync(path.join(current, entry.name)).size;
      } catch {
        continue;
      }
      if (size > MAX_FILE_BYTES) {
        diagnostics.push(err("KL3155", `"${relPath}" is ${(size / 1024).toFixed(0)} KB; one file may be at most 1 MB.`, "Extensions are small declarative files — split or trim it.", relPath));
        continue;
      }
      totalBytes += size;
      if (totalBytes > MAX_TOTAL_BYTES) {
        diagnostics.push(err("KL3155", "The package is over 5 MB in total; the limit is 5 MB.", "Trim the package — components are text and should be kilobytes.", relPath));
        continue;
      }
      files.push({ path: safe, content: readFileSync(path.join(current, entry.name)) });
    }
  };
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { pkg: null, diagnostics: [err("KL3150", `Extension folder not found: ${dir}`, "Pass the folder containing kelik-extension.json.")] };
  }
  walk(dir, "");
  if (diagnostics.length > 0) return { pkg: null, diagnostics };
  return assemblePackage(files, dir);
}

/* ------------------------------------------------------------------ */
/* Minimal ZIP reader/writer (store + deflate, no dependencies)        */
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

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = (CRC_TABLE[(crc ^ buf[i]!) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Read a zip buffer into package files, enforcing every cap. */
export function readZipPackage(
  data: Buffer,
  origin: string,
): { pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] } {
  const diagnostics: ExtensionDiagnostic[] = [];
  const fail = (message: string, fix: string): { pkg: null; diagnostics: ExtensionDiagnostic[] } => ({
    pkg: null,
    diagnostics: [...diagnostics, err("KL3155", message, fix)],
  });
  if (data.length < 22 || data.readUInt32LE(0) !== 0x04034b50) {
    return fail("That file is not a zip archive.", "Upload the .zip produced by kelik extension pack, or a folder with kelik-extension.json.");
  }
  // Find the End Of Central Directory record.
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i -= 1) {
    if (data.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return fail("The zip archive is truncated (no central directory).", "Re-create the package with kelik extension pack.");
  const entryCount = data.readUInt16LE(eocd + 10);
  const cdOffset = data.readUInt32LE(eocd + 16);
  if (entryCount > MAX_FILES) {
    return fail(`The zip has ${entryCount} entries; the limit is ${MAX_FILES}.`, "Ship only the manifest, components, README and test fixtures.");
  }
  const files: PackageFile[] = [];
  let offset = cdOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < entryCount; i += 1) {
    if (offset + 46 > data.length || data.readUInt32LE(offset) !== 0x02014b50) {
      return fail("The zip central directory is corrupt.", "Re-create the package with kelik extension pack.");
    }
    const method = data.readUInt16LE(offset + 10);
    const expectedCrc = data.readUInt32LE(offset + 16);
    const compressedSize = data.readUInt32LE(offset + 20);
    const uncompressedSize = data.readUInt32LE(offset + 24);
    const nameLen = data.readUInt16LE(offset + 28);
    const extraLen = data.readUInt16LE(offset + 30);
    const commentLen = data.readUInt16LE(offset + 32);
    const externalAttrs = data.readUInt32LE(offset + 38);
    const localOffset = data.readUInt32LE(offset + 42);
    const rawName = data.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    offset += 46 + nameLen + extraLen + commentLen;
    if (rawName.endsWith("/")) continue; // directory entry
    // Unix symlink: file type 0o120000 in the high external attrs.
    if (((externalAttrs >>> 16) & 0o170000) === 0o120000) {
      return fail(`"${rawName}" is a symbolic link — packages may not contain links.`, "Replace the link with the real file.");
    }
    const safe = safePackagePath(rawName);
    if (safe === null) {
      return fail(`"${rawName}" tries to escape the package (path traversal is refused).`, "Use plain package-relative paths such as components/my-block.kelik.");
    }
    totalUncompressed += uncompressedSize;
    if (uncompressedSize > MAX_FILE_BYTES) {
      return fail(`"${safe}" expands to ${(uncompressedSize / 1024).toFixed(0)} KB; one file may be at most 1 MB.`, "Extensions are small declarative files — split or trim it.");
    }
    if (totalUncompressed > MAX_TOTAL_BYTES) {
      return fail("The zip expands past 5 MB — refused as a possible zip bomb.", "Ship a small declarative package (kilobytes, not megabytes).");
    }
    if (localOffset + 30 > data.length || data.readUInt32LE(localOffset) !== 0x04034b50) {
      return fail(`The zip entry for "${safe}" is corrupt.`, "Re-create the package with kelik extension pack.");
    }
    const localNameLen = data.readUInt16LE(localOffset + 26);
    const localExtraLen = data.readUInt16LE(localOffset + 28);
    const localName = data.subarray(localOffset + 30, localOffset + 30 + localNameLen).toString("utf8");
    if (localName !== rawName) {
      return fail(`The zip entry for "${safe}" has a mismatched local header name.`, "Re-create the package with kelik extension pack.");
    }
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressed = data.subarray(dataStart, dataStart + compressedSize);
    let content: Buffer;
    try {
      if (method === 0) content = Buffer.from(compressed);
      else if (method === 8) content = inflateRawSync(compressed, { maxOutputLength: MAX_FILE_BYTES });
      else return fail(`"${safe}" uses unsupported zip compression (method ${method}).`, "Re-create the package with kelik extension pack (store/deflate).");
    } catch {
      return fail(`"${safe}" could not be decompressed (corrupt or oversized).`, "Re-create the package with kelik extension pack.");
    }
    if (content.length !== uncompressedSize) {
      return fail(`"${safe}" decompressed to a different size than the zip declares.`, "Re-create the package with kelik extension pack.");
    }
    if (crc32(content) !== expectedCrc) {
      return fail(`"${safe}" fails its zip CRC check (corrupt or tampered entry).`, "Re-create the package with kelik extension pack.");
    }
    files.push({ path: safe, content });
  }
  // A single top-level folder wrapping the package is unwrapped
  // (the common "zip the folder" shape).
  const unwrapped = unwrapSingleRoot(files);
  return assemblePackage(unwrapped, origin);
}

function unwrapSingleRoot(files: PackageFile[]): PackageFile[] {
  if (files.some((f) => f.path === MANIFEST_FILE)) return files;
  const roots = new Set(files.map((f) => f.path.split("/")[0]));
  if (roots.size !== 1) return files;
  const root = [...roots][0] as string;
  if (!files.some((f) => f.path === `${root}/${MANIFEST_FILE}`)) return files;
  return files.map((f) => ({ path: f.path.slice(root.length + 1), content: f.content }));
}

/** Load a package from a .zip file on disk. */
export function loadPackageFromZip(zipPath: string): { pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] } {
  let data: Buffer;
  try {
    data = readFileSync(zipPath);
  } catch (e) {
    return { pkg: null, diagnostics: [err("KL3150", `Cannot read ${zipPath}: ${e instanceof Error ? e.message : String(e)}`, "Check the zip path.")] };
  }
  return readZipPackage(data, zipPath);
}

/** Load a package from a folder or .zip path (auto-detected). */
export function loadPackage(source: string): { pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] } {
  if (/\.zip$/i.test(source)) return loadPackageFromZip(source);
  return loadPackageFromDir(source);
}

/** Write a deterministic zip (deflate) for `kelik extension pack`. */
export function writeZip(files: PackageFile[]): Buffer {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const file of sorted) {
    const name = Buffer.from(file.path, "utf8");
    const compressed = deflateRawSync(file.content, { level: 9 });
    const crc = crc32(file.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12); // 1980-01-01 (deterministic)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(file.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, compressed);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(file.content.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += 30 + name.length + compressed.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, ...central, eocd]);
}
