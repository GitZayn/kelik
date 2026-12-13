/**
 * Business integrations (spec 3.5): Google Analytics 4 (HEAD
 * ANALYTICS) and schema.org LocalBusiness JSON-LD (BUSINESS
 * block). Both targets emit the same snippets from these helpers,
 * and the proof record claims them so `kelik verify` can check
 * the emitted document carries what the source declared.
 */

import { getProp, type ProgramNode } from "./ast.js";
import { stableStringify } from "./proof.js";
import { headExtrasClaim, type HeadExtrasClaim } from "./head-extras.js";
import { globalCssClaim, type GlobalCssClaim } from "./global-css.js";

/**
 * The page's analytics provider: a GA4 measurement ID, "vercel"
 * (Vercel Web Analytics + Speed Insights, first-party scripts
 * served by the hosting platform — no cookies), or null when
 * absent/invalid.
 */
export function analyticsId(ast: ProgramNode): string | null {
  const prop = ast.page?.head ? getProp(ast.page.head.props, "ANALYTICS") : undefined;
  if (!prop || typeof prop.value !== "string") return null;
  const id = prop.value.trim();
  if (/^vercel$/i.test(id)) return "vercel";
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
  const published = publishedIso(ast);
  let out = `<link rel="canonical" href="${escapeAttr(url)}">`;
  out += `<meta property="og:type" content="${published ? "article" : "website"}">`;
  if (published) out += `<meta property="article:published_time" content="${escapeAttr(published)}">`;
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
 * Article meta for a PUBLISHED page without CANONICAL (spec 3.13):
 * og:type article + article:published_time. With CANONICAL the
 * canonical/social block above carries them instead.
 */
export function articleTags(ast: ProgramNode): string {
  const head = ast.page?.head;
  if (!head) return "";
  const canonical = getProp(head.props, "CANONICAL");
  if (canonical && typeof canonical.value === "string" && /^https:\/\/[^\s"<>]+$/i.test(canonical.value.trim())) return "";
  const published = publishedIso(ast);
  if (!published) return "";
  return `<meta property="og:type" content="article"><meta property="article:published_time" content="${escapeAttr(published)}">`;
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
  if (id === "vercel") {
    // Vercel Web Analytics + Speed Insights: first-party deferred
    // scripts the platform serves at /_vercel/... (enable both in
    // the Vercel project dashboard). Cookieless, so no consent
    // gate is required; with a CONSENT banner they still wait
    // for Accept, like GA4.
    if (!gated) {
      return (
        `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script>` +
        `<script defer src="/_vercel/insights/script.js"></script>` +
        `<script>window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments)};</script>` +
        `<script defer src="/_vercel/speed-insights/script.js"></script>`
      );
    }
    return (
      `<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};` +
      `window.si=window.si||function(){(window.siq=window.siq||[]).push(arguments)};` +
      `window.kelikLoadAnalytics=function(){if(window.__kelikAnalyticsLoaded)return;window.__kelikAnalyticsLoaded=1;` +
      `["/_vercel/insights/script.js","/_vercel/speed-insights/script.js"].forEach(function(u){var s=document.createElement('script');s.defer=true;s.src=u;document.head.appendChild(s)})};` +
      `try{if(window.localStorage&&localStorage.getItem('kelik-consent')==='accepted')window.kelikLoadAnalytics()}catch(e){}</script>`
    );
  }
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

/**
 * The page's article publication instant (spec 3.13), normalised
 * to a full ISO datetime, or null when HEAD PUBLISHED is absent
 * or malformed (semantic analysis reports KL3131 for malformed).
 */
export function publishedIso(ast: ProgramNode): string | null {
  const head = ast.page?.head;
  if (!head) return null;
  const prop = getProp(head.props, "PUBLISHED");
  if (!prop || typeof prop.value !== "string") return null;
  const value = prop.value.trim();
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

export interface ArticleLd {
  /** JSON-LD payload (compact, sorted keys, `<` escaped). */
  json: string;
  headline: string;
  datePublished: string;
}

/**
 * Build the schema.org BlogPosting JSON-LD (spec 3.13) from HEAD
 * PUBLISHED + TITLE/DESCRIPTION/AUTHOR/CANONICAL/OGIMAGE. Returns
 * null when PUBLISHED is absent or invalid — a page only claims
 * to be an article when it declares a real publication date.
 */
export function articleJsonLd(ast: ProgramNode, title: string, description?: string): ArticleLd | null {
  const published = publishedIso(ast);
  if (published === null) return null;
  const head = ast.page?.head;
  const text = (name: string): string | undefined => {
    if (!head) return undefined;
    const prop = getProp(head.props, name);
    return prop && typeof prop.value === "string" && prop.value.trim() !== ""
      ? prop.value.trim()
      : undefined;
  };
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    datePublished: published,
  };
  if (description) ld.description = description;
  const author = text("AUTHOR");
  if (author) ld.author = { "@type": "Person", name: author };
  const canonical = text("CANONICAL");
  if (canonical && /^https:\/\/[^\s"<>]+$/i.test(canonical)) ld.mainEntityOfPage = canonical;
  const image = text("OGIMAGE");
  if (image && /^https:\/\/[^\s"<>]+$/i.test(image)) ld.image = image;
  const business = ast.page?.business;
  if (business) {
    const nameProp = getProp(business.props, "NAME");
    if (nameProp && typeof nameProp.value === "string" && nameProp.value.trim() !== "") {
      ld.publisher = { "@type": "Organization", name: nameProp.value.trim() };
    }
  }
  return { json: stableStringify(ld).replace(/</g, "\\u003c"), headline: title, datePublished: published };
}

export interface ProofIntegrationsClaim {
  /** GA4 measurement ID, when declared. */
  analytics?: string;
  /** BUSINESS schema claim, when declared. */
  business?: { type: string; name: string };
  /** BlogPosting schema claim (spec 3.13), when PUBLISHED is declared. */
  article?: { headline: string; datePublished: string };
  /** Custom head links/meta + footer extras claim (spec 3.20.4). */
  headExtras?: HeadExtrasClaim;
  /** Site-wide custom CSS claim (unverified owner CSS). */
  globalCss?: GlobalCssClaim;
}

export function proofIntegrationsClaim(ast: ProgramNode): ProofIntegrationsClaim | undefined {
  const claim: ProofIntegrationsClaim = {};
  const id = analyticsId(ast);
  if (id) claim.analytics = id;
  const business = businessJsonLd(ast);
  if (business) claim.business = { type: business.type, name: business.name };
  const titleProp = ast.page?.head ? getProp(ast.page.head.props, "TITLE") : undefined;
  const title = titleProp && typeof titleProp.value === "string" ? titleProp.value : "";
  const descProp = ast.page?.head ? getProp(ast.page.head.props, "DESCRIPTION") : undefined;
  const article = articleJsonLd(ast, title, descProp && typeof descProp.value === "string" ? descProp.value : undefined);
  if (article) claim.article = { headline: article.headline, datePublished: article.datePublished };
  const extras = headExtrasClaim(ast);
  if (extras) claim.headExtras = extras;
  const globalCss = globalCssClaim(ast);
  if (globalCss) claim.globalCss = globalCss;
  return claim.analytics !== undefined || claim.business !== undefined || claim.article !== undefined || claim.headExtras !== undefined || claim.globalCss !== undefined
    ? claim
    : undefined;
}
