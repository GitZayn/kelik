/**
 * Kelik Plugin SDK — marketplace registry (spec 3.15).
 *
 * The public registry is a static JSON index (GitHub-hosted:
 * GitZayn/kelik-extensions) listing extension packages with
 * their content hashes and badges:
 *
 * - **Verified** — the package passed `kelik extension test` in
 *   registry CI at the pinned hash.
 * - **Community** — listed without CI verification. Studio may
 *   install it only after an explicit warning, and the local
 *   gauntlet + build gate still run. A badge never replaces
 *   local verification; it only tells owners what CI saw.
 *
 * Hash pinning: the index carries the SHA-256 package hash.
 * Studio refuses a download whose hash differs (KL3158), and
 * records the hash at install, so a package that changes under
 * the same version cannot silently replace the installed one
 * (KL3159).
 *
 * The index is cached under the project's .kelik-cache so the
 * gallery works offline with the last-seen index, labelled as
 * cached. Transport is https-only (localhost http for tests),
 * reusing the component-registry rule.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  compareVersions,
  parseExtensionJson,
  parsePermissions,
  type ExtensionDiagnostic,
  type ExtensionPermissions,
} from "./manifest.js";
import { readZipPackage, type ExtensionPackage } from "./package.js";

export const DEFAULT_EXTENSIONS_REGISTRY =
  "https://raw.githubusercontent.com/GitZayn/kelik-extensions/main/index.json";

export type ExtensionBadge = "verified" | "community";

export interface MarketplaceEntry {
  name: string;
  version: string;
  author: string;
  description: string;
  category: string;
  minKelik: string;
  /** Package URL: a .zip (https) or a manifest URL whose folder holds the files. */
  packageUrl: string;
  /** sha256 hex of the package (packageHash). */
  hash: string;
  badge: ExtensionBadge;
  permissions: ExtensionPermissions;
}

export interface MarketplaceIndex {
  registryVersion: 1;
  name: string;
  extensions: MarketplaceEntry[];
}

export type RegistryFetchBytes = (url: string) => Promise<{ ok: boolean; status: number; bytes(): Promise<Buffer> }>;

const MAX_DOWNLOAD_BYTES = 6 * 1024 * 1024;

const defaultFetchBytes: RegistryFetchBytes = async (url) => {
  // Redirects are followed manually so every hop re-checks the
  // URL rule: an https registry must not bounce the download to
  // http, a credentialed URL, or a private/loopback host. The
  // body is streamed with a hard cap instead of buffering an
  // unbounded download and measuring it afterwards.
  let current = url;
  for (let hop = 0; hop <= 5; hop += 1) {
    if (!urlAllowed(current)) throw new Error(`refusing redirect to ${current}`);
    const response = await fetch(current, { redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { ok: false, status: response.status, bytes: async () => Buffer.alloc(0) };
      current = new URL(location, current).toString();
      continue;
    }
    return {
      ok: response.ok,
      status: response.status,
      bytes: async () => {
        if (!response.body) return Buffer.from(await response.arrayBuffer());
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of response.body) {
          const buf = Buffer.from(chunk as Uint8Array);
          total += buf.length;
          if (total > MAX_DOWNLOAD_BYTES) throw new Error("download is over 6 MB — refused");
          chunks.push(buf);
        }
        return Buffer.concat(chunks);
      },
    };
  }
  throw new Error("too many redirects");
};

function err(code: string, message: string, fix: string, p?: string): ExtensionDiagnostic {
  return { code, severity: "error", message, fix, ...(p ? { path: p } : {}) };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host === "::1") return true;
  if (/^(127|10|0)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  const m = /^172\.(\d+)\./.exec(host);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) return true;
  return false;
}

function urlAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.username || url.password) return false;
    if (url.protocol === "https:") return !isPrivateHost(url.hostname);
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1");
  } catch {
    return false;
  }
}

const SLUG = /^[a-z][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const HASH = /^[0-9a-f]{64}$/;

/** Validate a marketplace index. Collects every problem. */
export function validateMarketplaceIndex(
  raw: unknown,
): { index: MarketplaceIndex | null; diagnostics: ExtensionDiagnostic[] } {
  const diagnostics: ExtensionDiagnostic[] = [];
  if (!isRecord(raw)) {
    return { index: null, diagnostics: [err("KL3158", "The extensions registry index must be a JSON object.", "Publish an index with registryVersion 1 and an extensions array.")] };
  }
  if (raw.registryVersion !== 1) {
    diagnostics.push(err("KL3158", `"registryVersion" must be 1, found ${JSON.stringify(raw.registryVersion)}.`, "Set \"registryVersion\": 1.", "registryVersion"));
  }
  if (!Array.isArray(raw.extensions)) {
    diagnostics.push(err("KL3158", `"extensions" must be an array.`, "List one entry per published extension version.", "extensions"));
    return { index: null, diagnostics };
  }
  const entries: MarketplaceEntry[] = [];
  const seen = new Set<string>();
  raw.extensions.forEach((entry, i) => {
    const at = `extensions[${i}]`;
    if (!isRecord(entry)) {
      diagnostics.push(err("KL3158", `${at} must be an object.`, "Give name, version, author, description, packageUrl, hash and badge.", at));
      return;
    }
    const name = typeof entry.name === "string" ? entry.name.trim() : "";
    const version = typeof entry.version === "string" ? entry.version.trim() : "";
    const author = typeof entry.author === "string" ? entry.author.trim() : "";
    const description = typeof entry.description === "string" ? entry.description.trim() : "";
    const category = typeof entry.category === "string" ? entry.category.trim() : "Other";
    const minKelik = typeof entry.minKelik === "string" ? entry.minKelik.trim() : "3.15";
    const packageUrl = typeof entry.packageUrl === "string" ? entry.packageUrl.trim() : "";
    const hash = typeof entry.hash === "string" ? entry.hash.trim().toLowerCase() : "";
    const badge = entry.badge;
    let bad = false;
    const badField = (field: string, want: string): void => {
      diagnostics.push(err("KL3158", `${at}.${field} ${want}.`, "Fix the registry entry; Studio refuses entries it cannot pin and describe.", at));
      bad = true;
    };
    if (!SLUG.test(name)) badField("name", "must be a lowercase slug");
    if (!SEMVER.test(version)) badField("version", "must be a version like \"1.0.0\"");
    if (author === "") badField("author", "must name the author");
    if (description.length < 10) badField("description", "must describe the extension in at least 10 characters");
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(minKelik)) badField("minKelik", "must be a version like \"3.15\"");
    if (!urlAllowed(packageUrl)) badField("packageUrl", "must be an https URL (http only for localhost)");
    if (!HASH.test(hash)) badField("hash", "must be the package sha256 (64 hex characters) — run kelik extension test to print it");
    if (badge !== "verified" && badge !== "community") badField("badge", "must be \"verified\" or \"community\"");
    const key = `${name}@${version}`;
    if (seen.has(key)) badField("version", `duplicates ${key} — one entry per version`);
    seen.add(key);
    // Permissions are parsed with the manifest validator, never
    // cast: a malformed index entry must not crash or mislead
    // the permissions screen / update diff.
    const permDiagnostics: ExtensionDiagnostic[] = [];
    const permissions = parsePermissions(entry.permissions, permDiagnostics);
    if (permDiagnostics.some((d) => d.severity === "error")) {
      badField("permissions", `is malformed (${permDiagnostics.map((d) => d.message).join("; ")})`);
    }
    if (bad) return;
    entries.push({
      name,
      version,
      author,
      description,
      category,
      minKelik,
      packageUrl,
      hash,
      badge: badge as ExtensionBadge,
      permissions,
    });
  });
  if (diagnostics.some((d) => d.severity === "error")) return { index: null, diagnostics };
  return {
    index: {
      registryVersion: 1,
      name: typeof raw.name === "string" ? raw.name : "Kelik Extensions",
      extensions: entries,
    },
    diagnostics,
  };
}

/** Latest entry per extension name (highest version). */
export function latestEntries(index: MarketplaceIndex): MarketplaceEntry[] {
  const byName = new Map<string, MarketplaceEntry>();
  for (const entry of index.extensions) {
    const current = byName.get(entry.name);
    if (!current || compareVersions(entry.version, current.version) > 0) byName.set(entry.name, entry);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface LoadedIndex {
  index: MarketplaceIndex;
  source: string;
  /** True when served from the on-disk cache (offline). */
  cached: boolean;
  diagnostics: ExtensionDiagnostic[];
}

function cachePath(projectDir: string): string {
  return path.join(projectDir, ".kelik-cache", "extensions-index.json");
}

/**
 * Fetch the marketplace index, caching it under the project.
 * On fetch failure the cached index is served (labelled cached);
 * with no cache the failure is reported, never faked.
 */
export async function loadMarketplaceIndex(options: {
  registryUrl?: string;
  projectDir?: string;
  fetchBytes?: RegistryFetchBytes;
}): Promise<LoadedIndex> {
  const url = options.registryUrl ?? DEFAULT_EXTENSIONS_REGISTRY;
  const fetchBytes = options.fetchBytes ?? defaultFetchBytes;
  const diagnostics: ExtensionDiagnostic[] = [];
  if (!urlAllowed(url)) {
    return {
      index: { registryVersion: 1, name: "Kelik Extensions", extensions: [] },
      source: url,
      cached: false,
      diagnostics: [err("KL3158", `Refusing registry URL ${url}: registries must be https (http only for localhost).`, "Use the https index URL.")],
    };
  }
  try {
    const response = await fetchBytes(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = (await response.bytes()).toString("utf8");
    const parsed = parseExtensionJson(text, "extensions registry index");
    if (parsed.value === null) {
      return { index: { registryVersion: 1, name: "Kelik Extensions", extensions: [] }, source: url, cached: false, diagnostics: parsed.diagnostics };
    }
    const validated = validateMarketplaceIndex(parsed.value);
    if (validated.index === null) {
      return { index: { registryVersion: 1, name: "Kelik Extensions", extensions: [] }, source: url, cached: false, diagnostics: validated.diagnostics };
    }
    if (options.projectDir) {
      try {
        const file = cachePath(options.projectDir);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, text, "utf8");
      } catch {
        /* cache is best-effort */
      }
    }
    return { index: validated.index, source: url, cached: false, diagnostics };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (options.projectDir && existsSync(cachePath(options.projectDir))) {
      try {
        const text = readFileSync(cachePath(options.projectDir), "utf8");
        const parsed = parseExtensionJson(text, "cached extensions registry index");
        const validated = parsed.value !== null ? validateMarketplaceIndex(parsed.value) : { index: null, diagnostics: [] as ExtensionDiagnostic[] };
        if (validated.index !== null) {
          return {
            index: validated.index,
            source: url,
            cached: true,
            diagnostics: [{
              code: "KL3158",
              severity: "warning",
              message: `The registry could not be reached (${message}); showing the last downloaded index. Installs still verify hashes locally.`,
              fix: "Reconnect to refresh the gallery.",
            }],
          };
        }
      } catch {
        /* fall through to the failure below */
      }
    }
    return {
      index: { registryVersion: 1, name: "Kelik Extensions", extensions: [] },
      source: url,
      cached: false,
      diagnostics: [err("KL3158", `Cannot fetch the extensions registry (${message}).`, "Check the connection, or install from a .zip file instead.")],
    };
  }
}

/**
 * Download one marketplace package and pin it to the index hash.
 * A hash mismatch is KL3158 — the bytes are not what CI verified.
 */
export async function fetchMarketplacePackage(
  entry: MarketplaceEntry,
  fetchBytes: RegistryFetchBytes = defaultFetchBytes,
): Promise<{ pkg: ExtensionPackage | null; diagnostics: ExtensionDiagnostic[] }> {
  if (!urlAllowed(entry.packageUrl)) {
    return { pkg: null, diagnostics: [err("KL3158", `Refusing package URL ${entry.packageUrl}: packages must be https.`, "Publish the package over https.")] };
  }
  let data: Buffer;
  try {
    const response = await fetchBytes(entry.packageUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.bytes();
  } catch (e) {
    return { pkg: null, diagnostics: [err("KL3158", `Cannot download "${entry.name}": ${e instanceof Error ? e.message : String(e)}`, "Try again, or install from a .zip file.")] };
  }
  if (data.length > MAX_DOWNLOAD_BYTES) {
    return { pkg: null, diagnostics: [err("KL3158", `The "${entry.name}" download is over 6 MB — refused.`, "Extension packages are small declarative zips.")] };
  }
  const loaded = readZipPackage(data, entry.packageUrl);
  if (loaded.pkg === null) return loaded;
  if (loaded.pkg.hash !== entry.hash) {
    return {
      pkg: null,
      diagnostics: [err(
        "KL3158",
        `The downloaded "${entry.name}" package hash (${loaded.pkg.hash.slice(0, 12)}…) does not match the registry pin (${entry.hash.slice(0, 12)}…) — the bytes are not what the registry verified. Refusing.`,
        "Do not install this download. Report the mismatch to the registry maintainers.",
      )],
    };
  }
  if (loaded.pkg.manifest.name !== entry.name || loaded.pkg.manifest.version !== entry.version) {
    return {
      pkg: null,
      diagnostics: [err(
        "KL3158",
        `The registry lists ${entry.name} ${entry.version} but the package declares ${loaded.pkg.manifest.name} ${loaded.pkg.manifest.version}.`,
        "Fix the registry entry to match the package manifest.",
      )],
    };
  }
  return loaded;
}

/**
 * Permission diff between two manifest versions, for update
 * approval: anything newly granted needs fresh owner approval.
 */
export function permissionDiff(
  before: ExtensionPermissions,
  after: ExtensionPermissions,
): { added: string[]; removed: string[] } {
  const flatten = (p: ExtensionPermissions): Set<string> => {
    const out = new Set<string>();
    for (const t of p.data.read) out.add(`data:read:${t}`);
    for (const t of p.data.write) out.add(`data:write:${t}`);
    for (const d of p.forms.destinations) out.add(`form:${d.name}:${d.kind}:${d.url ?? ""}`);
    if (p.liveData) out.add("live-data");
    for (const h of p.externalLinks) out.add(`link:${h}`);
    for (const h of p.externalMedia) out.add(`media:${h}`);
    if (p.effects.particles > 0) out.add(`particles:${p.effects.particles}`);
    out.add(`budget-bytes:${p.budgets.maxDeltaBytes}`);
    out.add(`budget-requests:${p.budgets.maxExternalRequests}`);
    return out;
  };
  const a = flatten(before);
  const b = flatten(after);
  const added = [...b].filter((x) => {
    if (a.has(x)) return false;
    // Numeric widenings count as added.
    if (x.startsWith("particles:") && before.effects.particles > 0) return after.effects.particles > before.effects.particles;
    if (x.startsWith("budget-bytes:")) return after.budgets.maxDeltaBytes > before.budgets.maxDeltaBytes;
    if (x.startsWith("budget-requests:")) return after.budgets.maxExternalRequests > before.budgets.maxExternalRequests;
    return true;
  });
  const removed = [...a].filter((x) => {
    if (b.has(x)) return false;
    // A numeric token replaced by a larger value is a widening (counted
    // in `added`), not a removal; a smaller value is a narrowing.
    if (x.startsWith("particles:")) return after.effects.particles < before.effects.particles;
    if (x.startsWith("budget-bytes:")) return after.budgets.maxDeltaBytes < before.budgets.maxDeltaBytes;
    if (x.startsWith("budget-requests:")) return after.budgets.maxExternalRequests < before.budgets.maxExternalRequests;
    return true;
  });
  return { added: added.sort(), removed: removed.sort() };
}
