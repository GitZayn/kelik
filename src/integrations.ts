/**
 * Business integrations (spec 3.5): Google Analytics 4 (HEAD
 * ANALYTICS) and schema.org LocalBusiness JSON-LD (BUSINESS
 * block). Both targets emit the same snippets from these helpers,
 * and the proof record claims them so `kelik verify` can check
 * the emitted document carries what the source declared.
 */

import { getProp, type ProgramNode } from "./ast.js";
import { stableStringify } from "./proof.js";

/** The page's GA4 measurement ID, or null when absent/invalid. */
export function analyticsId(ast: ProgramNode): string | null {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "ANALYTICS") : undefined;
  if (!prop || typeof prop.value !== "string") return null;
  const id = prop.value.trim();
  return /^G-[A-Z0-9]{4,}$/i.test(id) ? id : null;
}

/** Escape a value for an HTML attribute (local copy; codegen has its own). */
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Canonical + social tags (spec 3.9): HEAD CANONICAL emits
 * <link rel="canonical"> and the Open Graph / Twitter tags derived
 * from TITLE, DESCRIPTION and the optional OGIMAGE. Returns "" when
 * CANONICAL is absent or not an absolute https URL (semantic
 * analysis reports KL3042 for a malformed value).
 */
export function canonicalTags(ast: ProgramNode, title: string, description?: string): string {
  const head = ast.page?.head;
  if (!head) return "";
  const prop = getProp(head.props, "CANONICAL");
  if (!prop || typeof prop.value !== "string") return "";
  const url = prop.value.trim();
  if (!/^https:\/\/[^\s"<>]+$/i.test(url)) return "";
  const imageProp = getProp(head.props, "OGIMAGE");
  const image =
    imageProp && typeof imageProp.value === "string" && /^https:\/\/[^\s"<>]+$/i.test(imageProp.value.trim())
      ? imageProp.value.trim()
      : null;
  let out = `<link rel="canonical" href="${escapeAttr(url)}">`;
  out += `<meta property="og:type" content="website">`;
  out += `<meta property="og:url" content="${escapeAttr(url)}">`;
  out += `<meta property="og:title" content="${escapeAttr(title)}">`;
  if (description) out += `<meta property="og:description" content="${escapeAttr(description)}">`;
  if (image) out += `<meta property="og:image" content="${escapeAttr(image)}">`;
  out += `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`;
  out += `<meta name="twitter:title" content="${escapeAttr(title)}">`;
  if (description) out += `<meta name="twitter:description" content="${escapeAttr(description)}">`;
  if (image) out += `<meta name="twitter:image" content="${escapeAttr(image)}">`;
  return out;
}

/**
 * The standard gtag.js snippet for a measurement ID. When the
 * page carries a CONSENT banner (spec 3.11), analytics is gated:
 * the snippet only defines kelikLoadAnalytics() and loads gtag
 * when a stored "accepted" choice exists — the banner's Accept
 * button calls it. The measurement ID stays in the document so
 * `kelik verify` can still check the integration claim.
 */
export function analyticsScript(id: string, gated = false): string {
  if (!gated) {
    return (
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>` +
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}');</script>`
    );
  }
  return (
    `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}` +
    `window.kelikLoadAnalytics=function(){if(window.__kelikAnalyticsLoaded)return;window.__kelikAnalyticsLoaded=1;var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${id}';document.head.appendChild(s);gtag('js',new Date());gtag('config','${id}')};` +
    `try{if(window.localStorage&&localStorage.getItem('kelik-consent')==='accepted')window.kelikLoadAnalytics()}catch(e){}</script>`
  );
}

export interface BusinessLd {
  /** JSON-LD payload (compact, sorted keys, `<` escaped). */
  json: string;
  type: string;
  name: string;
}

/** Build the LocalBusiness JSON-LD from the BUSINESS block, if any. */
export function businessJsonLd(ast: ProgramNode): BusinessLd | null {
  const business = ast.page?.business;
  if (!business) return null;
  const text = (name: string): string | undefined => {
    const prop = getProp(business.props, name);
    return prop && typeof prop.value === "string" && prop.value.trim() !== ""
      ? prop.value.trim()
      : undefined;
  };
  const name = text("NAME");
  if (name === undefined) return null;
  const type = text("TYPE") ?? "LocalBusiness";
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": type,
    name,
  };
  const phone = text("PHONE");
  if (phone) ld.telephone = phone;
  const email = text("EMAIL");
  if (email) ld.email = email;
  const url = text("URL");
  if (url) ld.url = url;
  const price = text("PRICE");
  if (price) ld.priceRange = price;
  const area = text("AREA");
  if (area) {
    ld.areaServed = area
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
  }
  const hours = text("HOURS");
  if (hours) {
    const parts = hours
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    ld.openingHours = parts.length === 1 ? parts[0] : parts;
  }
  return { json: stableStringify(ld).replace(/</g, "\\u003c"), type, name };
}

export interface ProofIntegrationsClaim {
  /** GA4 measurement ID, when declared. */
  analytics?: string;
  /** BUSINESS schema claim, when declared. */
  business?: { type: string; name: string };
}

export function proofIntegrationsClaim(ast: ProgramNode): ProofIntegrationsClaim | undefined {
  const claim: ProofIntegrationsClaim = {};
  const id = analyticsId(ast);
  if (id) claim.analytics = id;
  const business = businessJsonLd(ast);
  if (business) claim.business = { type: business.type, name: business.name };
  return claim.analytics !== undefined || claim.business !== undefined ? claim : undefined;
}
