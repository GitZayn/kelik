/**
 * Kelik Studio — simple-start page fill (server-only).
 *
 * Two ways a beginner fills a page without writing Kelik source:
 *
 *  1. Import from URL: fetch one public web page, extract what is
 *     actually on it (title, headings, paragraphs, links, images,
 *     nav, footer text) and turn that — and only that — into Kelik
 *     page sections: header / hero / text / image / button /
 *     footer. Nothing is invented: no prices, reviews, claims or
 *     alt text that the source page did not carry. Images stay as
 *     source URLs with their extracted alt text.
 *  2. Describe: one plain sentence about the business becomes
 *     hero / services / about / contact sections built from the
 *     owner's own words only. Facts the sentence does not state
 *     (prices, reviews, opening hours, …) are never made up; what
 *     could not be found is reported as a warning instead.
 *
 * Header/footer rule (same as the shared layout, expand.ts): a
 * page never carries a second header/footer. When the website's
 * shared layout already provides one, or the page already has its
 * own top-level HEADER/FOOTER, the existing chrome is kept and
 * only the content between it is filled. Imported/described
 * header/footer sections are used only when neither exists.
 * Existing SHOP and FORM blocks survive a fill untouched.
 *
 * SSRF guard for the URL fetch (the address is owner-supplied,
 * but a hosted Studio must not be aimable at internal services):
 *  - http/https only, no embedded credentials, standard ports
 *    only (80 for http, 443 for https).
 *  - localhost, *.localhost/.local/.internal/.home/.lan/.intranet,
 *    single-label hostnames and cloud metadata hostnames refused.
 *  - IP literals checked against private/reserved ranges
 *    (IPv4 + IPv6, including ::ffff: mapped and 6to4/NAT64
 *    embedded IPv4).
 *  - Hostnames are DNS-resolved first; if ANY answer is
 *    private/reserved the fetch is refused, and the connection
 *    is pinned to a validated address (custom lookup) so a
 *    rebinding second resolution cannot swap in a private IP.
 *    TLS still uses the real hostname for SNI/certificate checks.
 *  - Every redirect hop is re-validated and re-resolved the same
 *    way; redirects are capped. Total time and body size are
 *    capped; only HTML responses are read; no cookies or auth
 *    headers are ever sent.
 *
 * This module imports Node http/https/dns: it runs in the Studio
 * backend / hosted API only, never in the browser UI.
 */

import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { decodeEntities } from "./migration-import.js";
import {
  blockEndLine,
  blockText,
  findBlocks,
  indentFragment,
  quoteKelik,
} from "./source-blocks.js";

export class UrlImportError extends Error {
  readonly code = "KE-IMPORT";
  constructor(message: string) {
    super(message);
    this.name = "UrlImportError";
  }
}

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_REDIRECTS = 5;
export const IMPORT_TIMEOUT_MS = 10_000;

/* ------------------------------------------------------------------ */
/* SSRF guard                                                          */
/* ------------------------------------------------------------------ */

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? nums : null;
}

/** True for private, loopback, link-local, CGNAT, documentation, multicast and reserved IPv4. */
export function isPrivateOrReservedIpv4(ip: string): boolean {
  const p = ipv4Parts(ip);
  if (!p) return true; // unparseable is treated as unsafe
  const [a, b, c] = p as [number, number, number, number];
  return (
    a === 0 || // "this host" / software
    a === 10 || // private
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // CGNAT shared address space
    (a === 169 && b === 254) || // link-local, incl. cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 0 && c === 0) || // IETF special registry
    (a === 192 && b === 0 && c === 2) || // TEST-NET-1
    (a === 192 && b === 88 && c === 99) || // 6to4 relay (deprecated)
    (a === 192 && b === 168) || // private
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 198 && b === 51 && c === 100) || // TEST-NET-2
    (a === 203 && b === 0 && c === 113) || // TEST-NET-3
    a >= 224 // multicast + reserved + broadcast
  );
}

/** Expand an IPv6 literal to eight 16-bit groups, or null. */
function ipv6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] as string;
  // Embedded dotted IPv4 tail (::ffff:127.0.0.1).
  const v4Tail = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  if (v4Tail) {
    const p = ipv4Parts(v4Tail[1] as string);
    if (!p) return null;
    const hi = ((p[0] as number) << 8) | (p[1] as number);
    const lo = ((p[2] as number) << 8) | (p[3] as number);
    text = `${text.slice(0, v4Tail.index)}${hi.toString(16)}:${lo.toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const parseSide = (side: string): number[] | null => {
    if (side === "") return [];
    const groups: number[] = [];
    for (const part of side.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(parseInt(part, 16));
    }
    return groups;
  };
  const left = parseSide(halves[0] as string);
  const right = halves.length === 2 ? parseSide(halves[1] as string) : [];
  if (left === null || right === null) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array.from({ length: missing }, () => 0), ...right];
}

function embeddedIpv4(hi: number, lo: number): string {
  return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
}

/** True for loopback/ULA/link-local/multicast/documentation IPv6 and embedded private IPv4. */
export function isPrivateOrReservedIp(ip: string): boolean {
  const family = isIP(ip.replace(/^\[|\]$/g, ""));
  if (family === 4) return isPrivateOrReservedIpv4(ip);
  if (family !== 6) return true;
  const g = ipv6Groups(ip);
  if (!g) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
    number, number, number, number, number, number, number, number,
  ];
  if (g.every((n) => n === 0)) return true; // :: unspecified
  if (g.slice(0, 7).every((n) => n === 0) && g7 === 1) return true; // ::1 loopback
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g0 & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // 100::/64 discard
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // documentation
  // ::ffff:a.b.c.d IPv4-mapped — judge the embedded address.
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff)
    return isPrivateOrReservedIpv4(embeddedIpv4(g6, g7));
  // 64:ff9b::/96 NAT64 and 2002::/16 6to4 embed an IPv4 address.
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0)
    return isPrivateOrReservedIpv4(embeddedIpv4(g6, g7));
  if (g0 === 0x2002) return isPrivateOrReservedIpv4(embeddedIpv4(g1, g2));
  return false;
}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost", ".local", ".internal", ".home", ".lan", ".intranet", ".corp",
];

/** True when a hostname names a local/internal target, before any DNS lookup. */
export function isBlockedImportHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "") return true;
  if (isIP(host)) return isPrivateOrReservedIp(host);
  if (host === "localhost" || host === "metadata.google.internal") return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  // A single label ("intranet", "router") only resolves inside a
  // local network — public pages always have a dotted domain.
  if (!host.includes(".")) return true;
  return false;
}

/**
 * Validate an owner-supplied import address. A bare domain gets
 * https:// added. Throws UrlImportError with a plain-English
 * reason; returns the parsed URL when the address is a public
 * http/https page address on a standard port.
 */
export function validateImportUrl(raw: string): URL {
  let text = raw.trim();
  if (text === "") throw new UrlImportError("Paste the web address of the page to import first.");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new UrlImportError("That does not look like a web address. Paste the full address, like https://example.co.uk.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new UrlImportError("Only public web pages (http:// or https://) can be imported.");
  if (url.username !== "" || url.password !== "")
    throw new UrlImportError("That address contains a username or password. Paste the plain public address instead.");
  const standardPort = url.protocol === "https:" ? "443" : "80";
  if (url.port !== "" && url.port !== standardPort)
    throw new UrlImportError("That address uses a non-standard port, so it cannot be imported. Paste the normal public address of the page.");
  if (isBlockedImportHost(url.hostname))
    throw new UrlImportError("That address points at a local or private network, so it cannot be imported. Paste a public web page address.");
  url.hash = "";
  return url;
}

/* ------------------------------------------------------------------ */
/* Fetch (SSRF-guarded, size/time/redirect limited)                    */
/* ------------------------------------------------------------------ */

export interface ImportFetchOptions {
  /**
   * Injectable transport for tests. When a custom fetch is given
   * it is trusted as the transport (tests use fixtures, no
   * network) and DNS pinning is skipped unless resolveHost is
   * also given. Production passes neither and gets the pinned,
   * DNS-validated Node transport below.
   */
  fetchFn?: typeof fetch;
  /** Injectable DNS resolver for tests: hostname → IP addresses. */
  resolveHost?: (hostname: string) => Promise<string[]>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
}

export interface FetchedPage {
  /** Final URL after redirects. */
  url: string;
  html: string;
  contentType: string;
  redirects: number;
}

interface RawResponse {
  status: number;
  header(name: string): string | null;
  body: Buffer;
}

async function resolvePublicAddresses(
  hostname: string,
  options: ImportFetchOptions,
): Promise<string[] | null> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return [host]; // already range-checked by validateImportUrl
  if (!options.resolveHost && options.fetchFn) return null; // trusted test transport
  let addresses: string[];
  try {
    addresses = options.resolveHost
      ? await options.resolveHost(host)
      : (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
  } catch {
    throw new UrlImportError(`Studio could not find ${host}. Check the address is spelled correctly and the site is online.`);
  }
  if (addresses.length === 0)
    throw new UrlImportError(`Studio could not find ${host}. Check the address is spelled correctly and the site is online.`);
  // Any private answer poisons the name (rebinding defence).
  if (addresses.some((address) => isPrivateOrReservedIp(address)))
    throw new UrlImportError("That address points at a local or private network, so it cannot be imported. Paste a public web page address.");
  return addresses;
}

function readBodyWithCap(
  chunks: AsyncIterable<Buffer | Uint8Array>,
  maxBytes: number,
  onOverflow: () => void,
): Promise<Buffer> {
  return (async () => {
    const parts: Buffer[] = [];
    let total = 0;
    for await (const chunk of chunks) {
      total += chunk.byteLength;
      if (total > maxBytes) {
        onOverflow();
        throw new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand.");
      }
      parts.push(Buffer.from(chunk));
    }
    return Buffer.concat(parts);
  })();
}

async function fetchViaFetchFn(
  url: URL,
  options: ImportFetchOptions,
  deadline: number,
  maxBytes: number,
): Promise<RawResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, deadline - Date.now()));
  try {
    const res = await (options.fetchFn as typeof fetch)(url.toString(), {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: { accept: "text/html,application/xhtml+xml", "user-agent": "KelikStudio-Import/1.0" },
    });
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > maxBytes)
      throw new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand.");
    const body = res.body
      ? await readBodyWithCap(res.body as AsyncIterable<Uint8Array>, maxBytes, () => controller.abort())
      : Buffer.from(await res.arrayBuffer());
    if (body.byteLength > maxBytes)
      throw new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand.");
    return { status: res.status, header: (name) => res.headers.get(name), body };
  } catch (err) {
    if (err instanceof UrlImportError) throw err;
    if (controller.signal.aborted)
      throw new UrlImportError("That page took too long to answer, so the import stopped. Check the site loads, then try again.");
    throw new UrlImportError("Studio could not load that page. Check the address and that the site is online, then try again.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One request over Node http/https with the connection pinned to
 * a DNS-validated address. The hostname still drives Host, TLS
 * SNI and certificate verification — only the resolved IP is
 * fixed, so DNS cannot change its answer between check and use.
 */
function fetchPinned(
  url: URL,
  addresses: string[],
  deadline: number,
  maxBytes: number,
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const address = addresses[0] as string;
    const family = isIP(address);
    const requestFn = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = requestFn(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port === "" ? undefined : Number(url.port),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        agent: false,
        servername: isIP(url.hostname.replace(/^\[|\]$/g, "")) ? undefined : url.hostname,
        headers: {
          accept: "text/html,application/xhtml+xml",
          "user-agent": "KelikStudio-Import/1.0",
          "accept-encoding": "identity",
        },
        lookup: (_host, lookupOptions, callback) => {
          if (lookupOptions.all) callback(null, [{ address, family }]);
          else callback(null, address, family);
        },
      },
      (res) => {
        const declared = Number(res.headers["content-length"] ?? "0");
        if (declared > maxBytes) {
          req.destroy();
          reject(new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand."));
          return;
        }
        readBodyWithCap(res, maxBytes, () => req.destroy())
          .then((body) =>
            resolve({
              status: res.statusCode ?? 0,
              header: (name) => {
                const value = res.headers[name.toLowerCase()];
                return Array.isArray(value) ? value.join(", ") : value ?? null;
              },
              body,
            }),
          )
          .catch(reject);
      },
    );
    const remaining = Math.max(1, deadline - Date.now());
    const timer = setTimeout(() => {
      req.destroy();
      reject(new UrlImportError("That page took too long to answer, so the import stopped. Check the site loads, then try again."));
    }, remaining);
    req.on("error", () => {
      clearTimeout(timer);
      reject(new UrlImportError("Studio could not load that page. Check the address and that the site is online, then try again."));
    });
    req.on("close", () => clearTimeout(timer));
    req.end();
  });
}

/** Undo a content-encoding the server applied anyway, size-capped. */
function decompressBody(body: Buffer, encoding: string, maxBytes: number): Buffer {
  const kind = encoding.toLowerCase().trim();
  if (kind === "" || kind === "identity") return body;
  try {
    const options = { maxOutputLength: maxBytes + 1 };
    const out =
      kind === "gzip" || kind === "x-gzip"
        ? gunzipSync(body, options)
        : kind === "deflate"
          ? inflateSync(body, options)
          : kind === "br"
            ? brotliDecompressSync(body, options)
            : null;
    if (out === null)
      throw new UrlImportError("That page was sent in a compressed form Studio could not read, so it could not be imported.");
    if (out.byteLength > maxBytes)
      throw new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand.");
    return out;
  } catch (err) {
    if (err instanceof UrlImportError) throw err;
    throw new UrlImportError("That page is too large to import (over 2 MB of HTML). Import a smaller page, or copy the text in by hand.");
  }
}

function decodeHtml(body: Buffer, contentType: string): string {
  const charset = /charset=([a-z0-9._-]+)/i.exec(contentType)?.[1]?.toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return body.toString("utf8");
  }
}

/**
 * Fetch one public page for import. Redirects (max 5 by default)
 * are followed manually so every hop passes the SSRF guard; the
 * whole chain shares one deadline (10s) and the final body is
 * capped (2 MB) and must be HTML.
 */
export async function fetchPublicPage(
  rawUrl: string,
  options: ImportFetchOptions = {},
): Promise<FetchedPage> {
  const timeoutMs = options.timeoutMs ?? IMPORT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_IMPORT_BYTES;
  const maxRedirects = options.maxRedirects ?? MAX_IMPORT_REDIRECTS;
  const deadline = Date.now() + timeoutMs;
  let url = validateImportUrl(rawUrl);
  let redirects = 0;
  for (;;) {
    if (Date.now() >= deadline)
      throw new UrlImportError("That page took too long to answer, so the import stopped. Check the site loads, then try again.");
    const addresses = await resolvePublicAddresses(url.hostname, options);
    const res = options.fetchFn
      ? await fetchViaFetchFn(url, options, deadline, maxBytes)
      : await fetchPinned(url, addresses as string[], deadline, maxBytes);
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.header("location");
      if (!location)
        throw new UrlImportError("That page redirected without saying where to, so it could not be imported.");
      redirects += 1;
      if (redirects > maxRedirects)
        throw new UrlImportError("That address redirected too many times, so the import stopped. Paste the final page address instead.");
      let next: URL;
      try {
        next = new URL(location, url);
      } catch {
        throw new UrlImportError("That page redirected to an address Studio could not read, so it could not be imported.");
      }
      url = validateImportUrl(next.toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300)
      throw new UrlImportError(`That page answered with an error (${res.status}), so there was nothing to import. Open it in a browser to check it loads.`);
    const contentType = (res.header("content-type") ?? "").toLowerCase();
    const body = decompressBody(res.body, res.header("content-encoding") ?? "", maxBytes);
    const looksHtml = /^\s*(<!doctype\s+html|<html[\s>])/i.test(body.subarray(0, 512).toString("utf8"));
    if (
      contentType !== "" &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    )
      throw new UrlImportError("That address is not a web page (it returned a file or data instead), so it cannot be imported as a page.");
    if (contentType === "" && !looksHtml)
      throw new UrlImportError("That address did not return a readable web page, so it cannot be imported.");
    return { url: url.toString(), html: decodeHtml(body, contentType), contentType, redirects };
  }
}

/* ------------------------------------------------------------------ */
/* Extraction (fixture-testable, no network, no DOM)                   */
/* ------------------------------------------------------------------ */

export interface ExtractedLink {
  text: string;
  url: string;
}

export interface ExtractedImage {
  src: string;
  alt: string;
}

export type ContentBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "image"; src: string; alt: string }
  | { kind: "link"; text: string; url: string; button: boolean }
  | { kind: "list"; items: string[] };

export interface ExtractedPage {
  /** Final page URL the content came from. */
  url: string;
  title: string;
  description: string;
  /** Brand/header lines (text only, in order). */
  headerText: string[];
  navLinks: ExtractedLink[];
  headings: { level: number; text: string }[];
  paragraphs: string[];
  links: ExtractedLink[];
  images: ExtractedImage[];
  footerText: string[];
  footerLinks: ExtractedLink[];
  /** Main content in document order (header/nav/footer removed). */
  blocks: ContentBlock[];
  warnings: string[];
}

const MAX_HEADINGS = 40;
const MAX_PARAGRAPHS = 60;
const MAX_IMAGES = 24;
const MAX_LINKS = 60;
const MAX_LIST_ITEMS = 24;

function cleanText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function attr(attrs: string, name: string): string {
  const match = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*"([^"]*)"|(?:^|\\s)${name}\\s*=\\s*'([^']*)'|(?:^|\\s)${name}\\s*=\\s*([^\\s>]+)`,
    "i",
  ).exec(attrs);
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
}

/** Resolve a link/image target against the page; null when unsafe/unusable. */
function resolveTarget(raw: string, base: string, kinds: "link" | "image"): string | null {
  const value = raw.trim();
  if (value === "") return null;
  if (/^(javascript|data|vbscript|blob|file):/i.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return null;
  }
  if (kinds === "image") {
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  } else if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) {
    return null;
  }
  return url.toString();
}

function extractLinks(html: string, base: string): ExtractedLink[] {
  const links: ExtractedLink[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const text = cleanText(match[2] as string);
    const url = resolveTarget(attr(match[1] as string, "href"), base, "link");
    if (text === "" || url === null) continue;
    const key = `${text}\n${url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ text: text.slice(0, 120), url });
    if (links.length >= MAX_LINKS) break;
  }
  return links;
}

/** Largest candidate in a srcset (by width descriptor), else the first. */
function srcsetPick(srcset: string): string {
  let best = "";
  let bestWidth = -1;
  for (const candidate of srcset.split(",")) {
    const parts = candidate.trim().split(/\s+/);
    const url = parts[0] ?? "";
    if (url === "") continue;
    const width = /^(\d+)w$/.exec(parts[1] ?? "")?.[1];
    const value = width ? Number(width) : 0;
    if (value > bestWidth) { bestWidth = value; best = url; }
  }
  return best;
}

function imageFromTag(attrs: string, base: string): ExtractedImage | null {
  const width = attr(attrs, "width");
  const height = attr(attrs, "height");
  if ((width === "1" || width === "0") && (height === "1" || height === "0")) return null;
  const srcAttr = attr(attrs, "src");
  const lazy = attr(attrs, "data-src") || attr(attrs, "data-lazy-src") ||
    srcsetPick(attr(attrs, "data-srcset"));
  // Lazy-loaded images carry a placeholder in src (data URI,
  // spacer/blank gif) and the real photo in data-src/srcset.
  const placeholder = srcAttr === "" || srcAttr.startsWith("data:") ||
    /(?:placeholder|spacer|blank|transparent|1x1|pixel)\.[a-z]+(?:\?|$)/i.test(srcAttr);
  let raw = placeholder && lazy !== "" ? lazy : srcAttr || lazy;
  if (raw === "" || raw.startsWith("data:")) {
    raw = srcsetPick(attr(attrs, "srcset") || attr(attrs, "data-srcset"));
  }
  const src = resolveTarget(raw, base, "image");
  if (src === null) return null;
  return { src, alt: attr(attrs, "alt").slice(0, 300) };
}

const CTA_TEXT =
  /^(book|call|contact|get started|get a quote|request|order|buy|enquire|inquire|sign up|join|apply|reserve|schedule|start|learn more|find out more|message|whatsapp|email us|talk to us)\b/i;

function isButtonLink(attrs: string, text: string): boolean {
  const marker = `${attr(attrs, "class")} ${attr(attrs, "id")} ${attr(attrs, "role")}`;
  if (/\b(btn|button|cta)\b/i.test(marker) || /button/i.test(marker)) return true;
  return text.length <= 40 && CTA_TEXT.test(text);
}

/** Remove a region (header/nav/footer/…) and return [removedHtml, rest]. */
function takeRegions(html: string, tag: string): [string[], string] {
  const regions: string[] = [];
  const rest = html.replace(
    new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi"),
    (_m, inner: string) => {
      regions.push(inner);
      return " ";
    },
  );
  return [regions, rest];
}

function textLines(html: string): string[] {
  const lines: string[] = [];
  for (const match of html.matchAll(/<(?:p|li|span|div|h[1-6])\b[^>]*>([\s\S]*?)<\/(?:p|li|span|div|h[1-6])>/gi)) {
    const text = cleanText(match[1] as string);
    if (text !== "" && text.length <= 300 && !lines.includes(text)) lines.push(text);
  }
  if (lines.length === 0) {
    const text = cleanText(html);
    if (text !== "") lines.push(text.slice(0, 300));
  }
  return lines.slice(0, 8);
}

/**
 * Extract the readable content of one HTML page. Scripts, styles,
 * forms and embeds are dropped (never carried over); links and
 * images are resolved to absolute source URLs; unsafe schemes
 * (javascript:/data:/…) are removed. Nothing is rewritten or
 * invented — text is the page's own, whitespace-normalised.
 */
export function extractPage(html: string, pageUrl: string): ExtractedPage {
  const warnings: string[] = [];
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  let description = "";
  for (const match of html.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = match[1] as string;
    if (/^(description|og:description)$/i.test(attr(attrs, "name") || attr(attrs, "property"))) {
      description = attr(attrs, "content").slice(0, 300);
      if (description !== "") break;
    }
  }
  const hadForm = /<form\b/i.test(html);
  // <base href> re-roots every relative link/image on the page.
  let effectiveBase = pageUrl;
  const baseHref = /<base\b([^>]*)>/i.exec(html)?.[1];
  if (baseHref) {
    try {
      const resolved = new URL(attr(baseHref, "href"), pageUrl);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        effectiveBase = resolved.toString();
      }
    } catch { /* keep the page URL as base */ }
  }

  let work = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|object|embed|svg|template|head|form|select|textarea|button)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(input|link|meta)\b[^>]*>/gi, " ");
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(work)?.[1];
  if (body !== undefined) work = body;
  // <picture><source srcset><img …></picture>: keep the best source
  // candidate with the img's alt text, as one ordinary image.
  work = work.replace(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi, (_m, inner: string) => {
    const imgAttrs = /<img\b([^>]*)>/i.exec(inner)?.[1] ?? "";
    const sourceSrcset = /<source\b([^>]*)>/i.exec(inner)?.[1];
    const candidate = sourceSrcset ? srcsetPick(attr(sourceSrcset, "srcset")) : "";
    const alt = attr(imgAttrs, "alt");
    const src = candidate || attr(imgAttrs, "src") || attr(imgAttrs, "data-src");
    return src === "" ? " " : `<img src="${src.replace(/"/g, "&quot;")}" alt="${alt.replace(/"/g, "&quot;")}">`;
  });

  const [headers, afterHeader] = takeRegions(work, "header");
  const [footers, afterFooter] = takeRegions(afterHeader, "footer");
  const [navs, main] = takeRegions(afterFooter, "nav");

  const headerHtml = headers.join("\n");
  const footerHtml = footers.join("\n");
  const navLinks = extractLinks(navs.join("\n"), effectiveBase);
  const headerLinks = extractLinks(headerHtml, effectiveBase);
  const footerLinks = extractLinks(footerHtml, effectiveBase);
  const headerText = textLines(
    headerHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " "),
  ).filter((line) => !headerLinks.some((l) => l.text === line));

  /* Main content, in document order. A token inside an already
     consumed span (a link inside a paragraph, a paragraph inside
     a list item) is not emitted twice. */
  const blocks: ContentBlock[] = [];
  const seenParagraphs = new Set<string>();
  const seenImages = new Set<string>();
  let headings = 0;
  let paragraphs = 0;
  let images = 0;
  let links = 0;
  let truncated = false;
  let consumedUntil = -1;
  // Headings/paragraphs/quotes may be unclosed in real-world HTML
  // (<h1>Title<p>Text<p>More): content runs to the close tag or
  // the next block-level start, whichever comes first. Tables
  // (price lists) become list blocks, one item per row.
  const blockStop = String.raw`(?=<p\b|<h[1-6]\b|<ul\b|<ol\b|<div\b|<section\b|<article\b|<table\b|<blockquote\b|<\/(?:div|section|article|main|body)>|$)`;
  const tokenRe = new RegExp(
    String.raw`<h([1-6])\b[^>]*>([\s\S]*?)(?:<\/h\1>|${blockStop})` +
    String.raw`|<p\b[^>]*>([\s\S]*?)(?:<\/p>|${blockStop})` +
    String.raw`|<blockquote\b[^>]*>([\s\S]*?)(?:<\/blockquote>|${blockStop})` +
    String.raw`|<ul\b[^>]*>([\s\S]*?)<\/ul>|<ol\b[^>]*>([\s\S]*?)<\/ol>` +
    String.raw`|<table\b[^>]*>([\s\S]*?)<\/table>` +
    String.raw`|<img\b([^>]*)>|<a\b([^>]*)>([\s\S]*?)<\/a>`,
    "gi",
  );
  for (const match of main.matchAll(tokenRe)) {
    const at = match.index ?? 0;
    if (at < consumedUntil) continue;
    consumedUntil = at + match[0].length;
    const [, level, headingHtml, pHtml, quoteHtml, ulHtml, olHtml, tableHtml, imgAttrs, aAttrs, aHtml] = match;
    if (level !== undefined) {
      const text = cleanText(headingHtml as string);
      if (text === "") continue;
      if (headings >= MAX_HEADINGS) { truncated = true; continue; }
      headings += 1;
      blocks.push({ kind: "heading", level: Number(level), text: text.slice(0, 300) });
    } else if (pHtml !== undefined || quoteHtml !== undefined) {
      const text = cleanText((pHtml ?? quoteHtml) as string);
      if (text === "" || seenParagraphs.has(text)) continue;
      if (paragraphs >= MAX_PARAGRAPHS) { truncated = true; continue; }
      seenParagraphs.add(text);
      paragraphs += 1;
      blocks.push({ kind: "paragraph", text: text.slice(0, 2000) });
    } else if (ulHtml !== undefined || olHtml !== undefined) {
      const items: string[] = [];
      for (const item of ((ulHtml ?? olHtml) as string).matchAll(/<li\b[^>]*>([\s\S]*?)(?:<\/li>|(?=<li\b)|$)/gi)) {
        const text = cleanText(item[1] as string);
        if (text !== "" && !items.includes(text)) items.push(text.slice(0, 300));
        if (items.length >= MAX_LIST_ITEMS) break;
      }
      if (items.length > 0) blocks.push({ kind: "list", items });
    } else if (tableHtml !== undefined) {
      const items: string[] = [];
      for (const row of tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const cells = [...(row[1] as string).matchAll(/<t[hd]\b[^>]*>([\s\S]*?)(?:<\/t[hd]>|(?=<t[hd]\b)|$)/gi)]
          .map((cell) => cleanText(cell[1] as string))
          .filter(Boolean);
        const text = cells.join(" — ");
        if (text !== "" && !items.includes(text)) items.push(text.slice(0, 300));
        if (items.length >= MAX_LIST_ITEMS) break;
      }
      if (items.length > 0) blocks.push({ kind: "list", items });
    } else if (imgAttrs !== undefined) {
      const image = imageFromTag(imgAttrs, effectiveBase);
      if (!image || seenImages.has(image.src)) continue;
      if (images >= MAX_IMAGES) { truncated = true; continue; }
      seenImages.add(image.src);
      images += 1;
      blocks.push({ kind: "image", ...image });
    } else if (aAttrs !== undefined) {
      const inner = aHtml as string;
      const text = cleanText(inner);
      const url = resolveTarget(attr(aAttrs, "href"), effectiveBase, "link");
      if (text === "") {
        // Image wrapped in a link: keep the image, drop the wrapper.
        const img = /<img\b([^>]*)>/i.exec(inner);
        const image = img ? imageFromTag(img[1] as string, effectiveBase) : null;
        if (image && !seenImages.has(image.src) && images < MAX_IMAGES) {
          seenImages.add(image.src);
          images += 1;
          blocks.push({ kind: "image", ...image });
        }
        continue;
      }
      if (url === null) continue;
      if (links >= MAX_LINKS) { truncated = true; continue; }
      links += 1;
      blocks.push({
        kind: "link",
        text: text.slice(0, 120),
        url,
        button: isButtonLink(aAttrs, text),
      });
    }
  }

  // Div-soup pages (text in plain divs/spans, no headings or
  // paragraphs at all) still carry readable content: take the
  // text lines in order — first as the heading, rest as
  // paragraphs — instead of reporting "built with JavaScript".
  if (!blocks.some((b) => b.kind === "heading" || b.kind === "paragraph")) {
    const lines = textLines(main).filter((line) => line.length >= 3);
    if (lines.length > 0) {
      blocks.unshift(
        { kind: "heading", level: 1, text: (lines[0] as string).slice(0, 300) },
        ...lines.slice(1).map((line) => ({ kind: "paragraph" as const, text: line.slice(0, 2000) })),
      );
      warnings.push("That page kept its text in plain boxes rather than headings and paragraphs, so it was imported as plain text — check the order and add headings in the Builder.");
    }
  }

  const firstH1 = blocks.find(
    (b): b is Extract<ContentBlock, { kind: "heading" }> => b.kind === "heading" && b.level === 1,
  );
  const title = cleanText(titleTag) || firstH1?.text || new URL(pageUrl).hostname;
  if (truncated)
    warnings.push("The page had more content than one Kelik page should carry, so the longest lists were trimmed. Check nothing important is missing.");
  if (hadForm)
    warnings.push("The old page had a form. Forms are not imported — add a Kelik form block and point it at your own inbox or endpoint.");
  const missingAlt = blocks.filter((b) => b.kind === "image" && b.alt === "").length;
  if (missingAlt > 0)
    warnings.push(`${missingAlt} image${missingAlt === 1 ? " has" : "s have"} no alt text on the old page. Add alt text in the Builder so screen readers can describe ${missingAlt === 1 ? "it" : "them"}.`);

  return {
    url: pageUrl,
    title: title.slice(0, 200),
    description,
    headerText,
    navLinks: navLinks.length > 0 ? navLinks : headerLinks,
    headings: blocks
      .filter((b): b is Extract<ContentBlock, { kind: "heading" }> => b.kind === "heading")
      .map((b) => ({ level: b.level, text: b.text })),
    paragraphs: blocks
      .filter((b): b is Extract<ContentBlock, { kind: "paragraph" }> => b.kind === "paragraph")
      .map((b) => b.text),
    links: blocks
      .filter((b): b is Extract<ContentBlock, { kind: "link" }> => b.kind === "link")
      .map((b) => ({ text: b.text, url: b.url })),
    images: blocks
      .filter((b): b is Extract<ContentBlock, { kind: "image" }> => b.kind === "image")
      .map((b) => ({ src: b.src, alt: b.alt })),
    footerText: textLines(footerHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, " ")),
    footerLinks,
    blocks,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Page fill model                                                     */
/* ------------------------------------------------------------------ */

export type FillSectionKind =
  | "hero" | "text" | "image" | "button" | "services" | "about" | "contact";

export interface FillSection {
  kind: FillSectionKind;
  /** Kelik body fragment: exactly one SECTION, unindented. */
  source: string;
}

export interface PageFill {
  kind: "import-url" | "describe-page";
  title: string;
  description: string;
  /** HEADER fragment, or null when the source carried none. */
  header: string | null;
  sections: FillSection[];
  /** FOOTER fragment, or null when the source carried none. */
  footer: string | null;
  warnings: string[];
  /** Counts/facts for the UI summary line. */
  summary: Record<string, number | string>;
}

const q = quoteKelik;

function buttonLines(text: string, url: string, onDark = false): string[] {
  return [
    "    LINK",
    `        TEXT ${q(text)}`,
    `        URL ${q(url)}`,
    `        BACKGROUND ${q(onDark ? "#F59E0B" : "#0B3D66")}`,
    `        COLOR ${q(onDark ? "#1A1A1A" : "#FFFFFF")}`,
    '        PADDING "16px 24px"',
    '        RADIUS "8px"',
    "    END LINK",
  ];
}

function plainLinkLines(text: string, url: string): string[] {
  return ["    LINK", `        TEXT ${q(text)}`, `        URL ${q(url)}`, "    END LINK"];
}

function imageLines(src: string, alt: string): string[] {
  return [
    "    IMAGE",
    `        SOURCE ${q(src)}`,
    `        ALT ${q(alt)}`,
    '        RADIUS "16px"',
    "    END IMAGE",
  ];
}

function sectionSource(kind: FillSectionKind, lines: string[]): FillSection {
  return { kind, source: ["SECTION", ...lines, "END SECTION"].join("\n") };
}

function headerSource(brand: string, navLinks: ExtractedLink[]): string | null {
  if (brand === "" && navLinks.length === 0) return null;
  const lines = ["HEADER"];
  if (brand !== "") lines.push(`    TEXT ${q(brand)}`);
  if (navLinks.length > 0) {
    lines.push("    NAV", '        ARIA "Main"');
    for (const link of navLinks.slice(0, 10)) {
      lines.push(
        "        LINK",
        `            TEXT ${q(link.text)}`,
        `            URL ${q(link.url)}`,
        "        END LINK",
      );
    }
    lines.push("    END NAV");
  }
  lines.push("END HEADER");
  return lines.join("\n");
}

function footerSource(text: string[], links: ExtractedLink[]): string | null {
  if (text.length === 0 && links.length === 0) return null;
  const lines = ["FOOTER"];
  for (const line of text.slice(0, 6)) lines.push(`    P ${q(line)}`);
  for (const link of links.slice(0, 10)) lines.push(...plainLinkLines(link.text, link.url));
  lines.push("END FOOTER");
  return lines.join("\n");
}

/**
 * Turn extracted page content into Kelik sections: header, hero
 * (first H1/title + first paragraph + first button link + a
 * leading image), then the remaining blocks in document order
 * grouped under their headings, then footer. Only extracted
 * words, links and image URLs appear — nothing is added.
 */
export function importedPageFill(extracted: ExtractedPage): PageFill {
  const warnings = [...extracted.warnings];
  const blocks = [...extracted.blocks];
  const take = (predicate: (b: ContentBlock) => boolean): ContentBlock | null => {
    const index = blocks.findIndex(predicate);
    return index === -1 ? null : (blocks.splice(index, 1)[0] as ContentBlock);
  };

  const h1 = take((b) => b.kind === "heading" && b.level === 1) as
    | Extract<ContentBlock, { kind: "heading" }>
    | null;
  const heroTitle = h1?.text || extracted.title;
  const heroParagraph = take((b) => b.kind === "paragraph") as
    | Extract<ContentBlock, { kind: "paragraph" }>
    | null;
  const heroButton = take((b) => b.kind === "link" && b.button) as
    | Extract<ContentBlock, { kind: "link" }>
    | null;
  // A leading image (before the second heading) belongs to the hero.
  let heroImage: Extract<ContentBlock, { kind: "image" }> | null = null;
  const firstImageAt = blocks.findIndex((b) => b.kind === "image");
  const secondHeadingAt = blocks.findIndex((b) => b.kind === "heading");
  if (firstImageAt !== -1 && (secondHeadingAt === -1 || firstImageAt < secondHeadingAt)) {
    heroImage = blocks.splice(firstImageAt, 1)[0] as Extract<ContentBlock, { kind: "image" }>;
  }

  const heroLines = [
    '    BACKGROUND "#0B3D66"',
    '    COLOR "#FFFFFF"',
    '    PADDING "64px 24px"',
    '    ALIGN "center"',
    `    H1 ${q(heroTitle)}`,
  ];
  if (heroParagraph) heroLines.push(`    P ${q(heroParagraph.text)}`);
  if (heroImage) heroLines.push(...imageLines(heroImage.src, heroImage.alt));
  if (heroButton) heroLines.push(...buttonLines(heroButton.text, heroButton.url, true));
  const sections: FillSection[] = [sectionSource("hero", heroLines)];

  // Remaining blocks, grouped under their headings, order kept.
  let current: string[] = [];
  let currentKind: FillSectionKind = "text";
  const flush = () => {
    if (current.length === 0) return;
    sections.push(sectionSource(currentKind, ['    PADDING "48px 24px"', ...current]));
    current = [];
    currentKind = "text";
  };
  for (const block of blocks) {
    if (block.kind === "heading") {
      flush();
      const tag = block.level <= 2 ? "H2" : "H3";
      current.push(`    ${tag} ${q(block.text)}`);
    } else if (block.kind === "paragraph") {
      current.push(`    P ${q(block.text)}`);
    } else if (block.kind === "list") {
      current.push("    LIST");
      for (const item of block.items) current.push(`        ITEM ${q(item)}`);
      current.push("    END LIST");
    } else if (block.kind === "image") {
      if (current.length === 0) currentKind = "image";
      current.push(...imageLines(block.src, block.alt));
    } else if (block.kind === "link") {
      if (current.length === 0 && block.button) currentKind = "button";
      current.push(
        ...(block.button ? buttonLines(block.text, block.url) : plainLinkLines(block.text, block.url)),
      );
    }
    if (sections.length >= 30) {
      warnings.push("Only the first 30 sections were imported. Split the rest across other pages if you need it.");
      current = [];
      break;
    }
  }
  flush();

  const brand = extracted.headerText[0] ?? "";
  const header = headerSource(brand, extracted.navLinks);
  const footer = footerSource(extracted.footerText, extracted.footerLinks);
  if (header === null)
    warnings.push("No header or menu was found on the old page, so none was added. Your site header stays as it is.");
  if (footer === null)
    warnings.push("No footer text was found on the old page, so none was added. Your site footer stays as it is.");
  if (extracted.images.length > 0)
    warnings.push("Images still load from the old site's addresses. Re-upload them to your media library before the old site closes, or they will break.");
  const sourceHost = new URL(extracted.url).hostname;
  const oldSiteLinks = [...extracted.navLinks, ...extracted.links, ...extracted.footerLinks]
    .filter((l) => /^https?:/i.test(l.url) && new URL(l.url).hostname === sourceHost).length;
  if (oldSiteLinks > 0)
    warnings.push(`${oldSiteLinks} link${oldSiteLinks === 1 ? "" : "s"} still point${oldSiteLinks === 1 ? "s" : ""} at the old site. Update them to your new pages when those exist.`);

  return {
    kind: "import-url",
    title: extracted.title,
    description: extracted.description,
    header,
    sections,
    footer,
    warnings,
    summary: {
      sourceUrl: extracted.url,
      headings: extracted.headings.length,
      paragraphs: extracted.paragraphs.length,
      images: extracted.images.length,
      links: extracted.links.length + extracted.navLinks.length,
      sections: sections.length,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Describe: one plain sentence → sections, owner's words only         */
/* ------------------------------------------------------------------ */

export interface DescribedFacts {
  name: string;
  trade: string;
  location: string;
  services: string[];
  phone: string;
  email: string;
  postcode: string;
}

const NAME_WORD = "[A-Z][\\w&'’.-]*";
const NAME_RE = new RegExp(`${NAME_WORD}(?:\\s+(?:${NAME_WORD}|&)){0,4}`);

function firstMatch(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    const value = (match?.[1] ?? "").trim().replace(/[.,;]+$/, "");
    if (value !== "") return value;
  }
  return "";
}

/** Pull stated facts out of the owner's sentence. Unstated = "". */
export function describeFacts(sentence: string, nameHint = ""): DescribedFacts {
  const text = sentence.replace(/\s+/g, " ").trim();
  const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(text)?.[0] ?? "";
  const phone =
    [...text.replace(email, " ").matchAll(/\+?\d[\d\s()-]{5,}\d/g)]
      .map((m) => m[0].trim())
      .find((candidate) => {
        const digits = candidate.replace(/\D/g, "").length;
        return digits >= 7 && digits <= 15;
      }) ?? "";
  const postcode = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.exec(text)?.[0]?.toUpperCase() ?? "";

  const name =
    nameHint.trim() ||
    firstMatch(text, [
      new RegExp(`\\b(?:called|named)\\s+(${NAME_RE.source})`),
      new RegExp(`^(${NAME_RE.source})\\s+is\\s+(?:a|an|the)\\b`),
      new RegExp(`\\b(?:we are|i am|i'm|this is)\\s+(${NAME_RE.source})`),
      new RegExp(`\\b(?:i run|we run|i own|we own)\\s+(${NAME_RE.source})`),
    ]);

  const trade = firstMatch(text, [
    /\b(?:is|are|run|runs|own|owns)\s+(?:a|an)\s+([a-z][a-z' -]{2,40}?)(?:\s+in\s+[A-Z]|\s+offering\b|\s+providing\b|\s+based\b|,|\.|$)/i,
    /^(?:a|an)\s+([a-z][a-z' -]{2,40}?)(?:\s+in\s+[A-Z]|\s+offering\b|,|\.|$)/i,
  ]).replace(/\s+/g, " ");

  const location = firstMatch(text, [
    /\b(?:based in|located in|situated in)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /\bin\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)(?=\s+(?:offering|providing|and|with)\b|,|\.|$)/,
  ]).replace(/\s+(?:And|With|Offering|Providing)$/i, "");

  let services: string[] = [];
  const servicesText = firstMatch(text, [
    /\b(?:offering|offers|offer|providing|provides|provide|specialising in|specializing in|services include|we do|including)\s+([^.;]+)/i,
  ]);
  if (servicesText !== "") {
    services = servicesText
      .replace(/\s+(?:in|based in|located in)\s+[A-Z][\w\s]*$/, "")
      .replace(/\b(?:call|phone|email|contact)\b[\s\S]*$/i, "")
      .split(/\s*,\s*|\s+and\s+|\s*&\s*/)
      .map((item) =>
        item.trim().replace(/^(?:a|an|the)\s+/i, "").replace(/[.,;]+$/, "").trim(),
      )
      .filter((item) => item.length >= 2 && item.length <= 60 && !/@/.test(item) && !/\d{5,}/.test(item))
      .slice(0, 8);
  }

  return { name, trade, location, services, phone, email, postcode };
}

function capitalise(text: string): string {
  return text === "" ? "" : text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Build hero/services/about/contact from one plain sentence.
 * Section headings are structure; every body line is the owner's
 * own words or a stated fact (name, trade, place, phone, email).
 * No prices, reviews, hours or claims are invented — missing
 * pieces are omitted and named in warnings.
 */
export function describedPageFill(sentence: string, options: { name?: string } = {}): PageFill {
  const text = sentence.replace(/\s+/g, " ").trim();
  if (text.length < 12)
    throw new UrlImportError("Describe the business in one sentence first — for example: \"A driving school in Luton offering automatic lessons and intensive courses.\"");
  if (text.length > 2000)
    throw new UrlImportError("That description is too long. Keep it to a sentence or two — you can add more sections in the Builder afterwards.");
  const facts = describeFacts(text, options.name ?? "");
  const warnings: string[] = [];
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const heroTitle =
    facts.name ||
    (facts.trade !== ""
      ? capitalise(facts.trade) + (facts.location !== "" ? ` in ${facts.location}` : "")
      : (sentences[0] as string).replace(/[.!?]+$/, "").slice(0, 90));

  const sections: FillSection[] = [
    sectionSource("hero", [
      '    BACKGROUND "#0B3D66"',
      '    COLOR "#FFFFFF"',
      '    PADDING "64px 24px"',
      '    ALIGN "center"',
      `    H1 ${q(heroTitle)}`,
      `    P ${q(sentences[0] as string)}`,
      ...(facts.phone !== ""
        ? buttonLines(`Call ${facts.phone}`, `tel:${facts.phone.replace(/[\s()-]/g, "")}`, true)
        : []),
    ]),
  ];

  if (facts.services.length > 0) {
    sections.push(
      sectionSource("services", [
        '    PADDING "48px 24px"',
        '    H2 "Services"',
        "    LIST",
        ...facts.services.map((item) => `        ITEM ${q(capitalise(item))}`),
        "    END LIST",
      ]),
    );
  } else {
    warnings.push("No services were named in the sentence, so no Services section was added. Add one in the Builder, or describe again with \"offering …\".");
  }

  const aboutLines: string[] = [];
  for (const extra of sentences.slice(1)) aboutLines.push(`    P ${q(extra)}`);
  if (aboutLines.length === 0 && (facts.trade !== "" || facts.location !== "")) {
    const fragment = [
      facts.name !== "" ? facts.name : "",
      facts.trade !== "" ? `${facts.name !== "" ? "is a" : "A"} ${facts.trade}` : "",
      facts.location !== "" ? `in ${facts.location}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    if (fragment !== "") aboutLines.push(`    P ${q(`${capitalise(fragment)}.`)}`);
  }
  if (aboutLines.length > 0) {
    sections.push(
      sectionSource("about", ['    PADDING "48px 24px"', '    H2 "About"', ...aboutLines]),
    );
  } else {
    warnings.push("There was not enough in the sentence for an About section. Add one in the Builder in your own words.");
  }

  const contactLines: string[] = [];
  if (facts.phone !== "")
    contactLines.push(...buttonLines(`Call ${facts.phone}`, `tel:${facts.phone.replace(/[\s()-]/g, "")}`));
  if (facts.email !== "")
    contactLines.push(...plainLinkLines(facts.email, `mailto:${facts.email}`));
  if (facts.location !== "" || facts.postcode !== "")
    contactLines.push(`    P ${q([facts.location, facts.postcode].filter(Boolean).join(" "))}`);
  if (contactLines.length > 0) {
    sections.push(
      sectionSource("contact", ['    PADDING "48px 24px"', '    H2 "Contact"', ...contactLines]),
    );
  } else {
    warnings.push("No phone, email or place was in the sentence, so no Contact section was added. Visitors need a way to reach you — add one in the Builder.");
  }
  if (facts.name === "")
    warnings.push("No business name was found in the sentence. Add your name to the header and hero in the Builder.");

  const brand = facts.name || heroTitle;
  return {
    kind: "describe-page",
    title: heroTitle,
    description: (sentences[0] as string).slice(0, 300),
    header: headerSource(brand, []),
    sections,
    footer: footerSource([brand], []),
    warnings,
    summary: {
      name: facts.name,
      trade: facts.trade,
      location: facts.location,
      services: facts.services.length,
      sections: sections.length,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Fill a page (header/footer rule + preserve shop/form)               */
/* ------------------------------------------------------------------ */

export interface FillPageOptions {
  /** Shared layout already provides a HEADER on every page. */
  sharedHeader?: boolean;
  /** Shared layout already provides a FOOTER on every page. */
  sharedFooter?: boolean;
}

export interface FilledPage {
  source: string;
  warnings: string[];
  /** Where the header/footer came from. */
  chrome: "imported" | "kept-existing" | "shared-layout" | "mixed" | "none";
  sectionKinds: FillSectionKind[];
}

interface TopBlock {
  keyword: string;
  start: number;
  end: number;
  indent: string;
  text: string;
}

/** Top-level BODY children that are blocks (HEADER, MAIN, SHOP, …). */
function topLevelBlocks(source: string): { bodyStart: number; bodyEnd: number; blocks: TopBlock[] } | null {
  const lines = source.split("\n");
  const bodyStart = lines.findIndex((line) => /^\s*BODY\s*$/.test(line));
  if (bodyStart === -1) return null;
  const bodyEnd = blockEndLine(lines, bodyStart);
  if (bodyEnd === -1) return null;
  const candidates: TopBlock[] = [];
  for (const keyword of ["HEADER", "FOOTER", "MAIN", "SECTION", "DIV", "SHOP", "FORM", "NAV"]) {
    for (const range of findBlocks(source, keyword)) {
      if (range.start > bodyStart && range.end < bodyEnd) {
        candidates.push({
          keyword,
          start: range.start,
          end: range.end,
          indent: range.indent,
          text: blockText(source, range),
        });
      }
    }
  }
  if (candidates.length === 0) return { bodyStart, bodyEnd, blocks: [] };
  const topIndent = Math.min(...candidates.map((c) => c.indent.length));
  const blocks = candidates
    .filter((c) => c.indent.length === topIndent)
    .sort((a, b) => a.start - b.start)
    // Drop anything nested inside an earlier top-level block.
    .filter((c, i, all) => !all.slice(0, i).some((p) => c.start > p.start && c.end < p.end));
  return { bodyStart, bodyEnd, blocks };
}

/**
 * True when the page body carries real content beyond the blank
 * starter placeholder — the API asks for risk confirmation
 * before a fill replaces it.
 */
export function pageHasRealContent(source: string): boolean {
  const found = topLevelBlocks(source);
  if (!found) return source.trim() !== "";
  const content = found.blocks.filter((b) => !["HEADER", "FOOTER"].includes(b.keyword));
  if (content.length === 0) return false;
  const text = content.map((b) => b.text).join("\n");
  const meaningful = text
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        /^(H1|H2|H3|P|TEXT|ITEM)\s+"/.test(line) &&
        !line.includes("Start writing here, or add a section from the palette."),
    );
  // A lone H1 matching the page title is the blank starter.
  return meaningful.length > 1 || content.some((b) => ["SHOP", "FORM"].includes(b.keyword));
}

function updateHead(source: string, title: string, description: string): string {
  let next = source.replace(/^(\s*PAGE)\s+"(?:[^"\\]|\\.)*"/m, `$1 ${q(title)}`);
  if (/^\s*TITLE\s+"/m.test(next)) {
    next = next.replace(/^(\s*TITLE)\s+"(?:[^"\\]|\\.)*"/m, `$1 ${q(title)}`);
  }
  if (description !== "") {
    if (/^\s*DESCRIPTION\s+"/m.test(next)) {
      next = next.replace(/^(\s*DESCRIPTION)\s+"(?:[^"\\]|\\.)*"/m, `$1 ${q(description)}`);
    } else if (/^\s*TITLE\s+"/m.test(next)) {
      next = next.replace(/^([ \t]*TITLE\s+"(?:[^"\\]|\\.)*")$/m, `$1\n    DESCRIPTION ${q(description)}`);
    }
  }
  return next;
}

/**
 * Fill a page with a PageFill. With no existing source a complete
 * page is assembled (header / MAIN sections / footer). With an
 * existing page only the BODY content is replaced: the shared
 * layout's chrome wins first, then the page's own HEADER/FOOTER,
 * then the fill's; HEAD, STYLES, DATA, ACCOUNT, BUSINESS and
 * other page-level blocks stay byte-for-byte, and SHOP/FORM
 * blocks inside BODY are carried over after the new sections.
 */
export function fillPageSource(
  existingSource: string | null,
  fill: PageFill,
  options: FillPageOptions = {},
): FilledPage {
  const warnings = [...fill.warnings];
  const main = [
    "MAIN",
    ...fill.sections.map((s) => indentFragment(s.source, "    ")),
    "END MAIN",
  ].join("\n");

  if (existingSource === null || existingSource.trim() === "") {
    const parts: string[] = [];
    if (fill.header && !options.sharedHeader) parts.push(fill.header);
    parts.push(main);
    if (fill.footer && !options.sharedFooter) parts.push(fill.footer);
    const body = parts.map((part) => indentFragment(part, "    ")).join("\n");
    const source = [
      `PAGE ${q(fill.title)}`,
      "HEAD",
      `    TITLE ${q(fill.title)}`,
      ...(fill.description !== "" ? [`    DESCRIPTION ${q(fill.description)}`] : []),
      "END HEAD",
      "BODY",
      body,
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    return {
      source,
      warnings,
      chrome:
        options.sharedHeader || options.sharedFooter
          ? "shared-layout"
          : fill.header || fill.footer
            ? "imported"
            : "none",
      sectionKinds: fill.sections.map((s) => s.kind),
    };
  }

  const found = topLevelBlocks(existingSource);
  if (!found)
    throw new UrlImportError("This page's source has no BODY block, so it cannot be filled automatically. Fix the page source first, or fill a different page.");
  const existingHeader = found.blocks.find((b) => b.keyword === "HEADER") ?? null;
  const existingFooter = found.blocks.find((b) => b.keyword === "FOOTER") ?? null;
  const preserved = found.blocks.filter((b) => ["SHOP", "FORM"].includes(b.keyword));

  const useHeader = options.sharedHeader
    ? null
    : existingHeader
      ? existingHeader.text
      : fill.header;
  const useFooter = options.sharedFooter
    ? null
    : existingFooter
      ? existingFooter.text
      : fill.footer;
  if ((options.sharedHeader && fill.header) || (options.sharedFooter && fill.footer))
    warnings.push("Your website already has the same header/footer on every page, so the imported one was not duplicated. Edit the shared layout once to change it everywhere.");
  else if ((existingHeader && fill.header) || (existingFooter && fill.footer))
    warnings.push("This page already had its own header/footer, so it was kept and only the content between was filled.");
  if (preserved.length > 0)
    warnings.push(`The page's existing ${preserved.map((b) => b.keyword.toLowerCase()).join(" and ")} block${preserved.length === 1 ? " was" : "s were"} kept after the new sections.`);

  const bodyIndent = (existingSource.split("\n")[found.bodyStart] as string).match(/^\s*/)?.[0] ?? "";
  const childIndent = `${bodyIndent}    `;
  const parts: string[] = [];
  if (useHeader) parts.push(useHeader);
  parts.push(main);
  for (const block of preserved) parts.push(block.text);
  if (useFooter) parts.push(useFooter);
  const bodyLines = parts
    .map((part) => indentFragment(part, childIndent))
    .join("\n")
    .split("\n");

  const lines = existingSource.split("\n");
  lines.splice(found.bodyStart + 1, found.bodyEnd - found.bodyStart - 1, ...bodyLines);
  const source = updateHead(lines.join("\n"), fill.title, fill.description);

  const chromeSources = [
    options.sharedHeader || options.sharedFooter ? "shared" : "",
    existingHeader || existingFooter ? "existing" : "",
    (!options.sharedHeader && !existingHeader && fill.header) ||
    (!options.sharedFooter && !existingFooter && fill.footer)
      ? "imported"
      : "",
  ].filter(Boolean);
  return {
    source,
    warnings,
    chrome:
      chromeSources.length > 1
        ? "mixed"
        : chromeSources[0] === "shared"
          ? "shared-layout"
          : chromeSources[0] === "existing"
            ? "kept-existing"
            : chromeSources[0] === "imported"
              ? "imported"
              : "none",
    sectionKinds: fill.sections.map((s) => s.kind),
  };
}

/* ------------------------------------------------------------------ */
/* Convenience: fetch + extract + fill / describe + fill               */
/* ------------------------------------------------------------------ */

export interface SimpleStartResult extends FilledPage {
  fill: PageFill;
  extracted: ExtractedPage | null;
}

export async function importFromUrl(
  rawUrl: string,
  options: ImportFetchOptions & FillPageOptions & { existingSource?: string | null } = {},
): Promise<SimpleStartResult> {
  const fetched = await fetchPublicPage(rawUrl, options);
  const extracted = extractPage(fetched.html, fetched.url);
  if (extracted.headings.length === 0 && extracted.paragraphs.length === 0)
    throw new UrlImportError("No readable headings or text were found on that page — it may be built entirely with JavaScript. Copy the text in by hand, or import a different page.");
  const fill = importedPageFill(extracted);
  const filled = fillPageSource(options.existingSource ?? null, fill, options);
  return { ...filled, fill, extracted };
}

export function describePage(
  sentence: string,
  options: FillPageOptions & { existingSource?: string | null; name?: string } = {},
): SimpleStartResult {
  const fill = describedPageFill(sentence, { name: options.name });
  const filled = fillPageSource(options.existingSource ?? null, fill, options);
  return { ...filled, fill, extracted: null };
}
