/**
 * Clean public URLs (Zain, 2026-12-13): visitors never see a
 * file extension. A page authored/project-listed as
 * "about.html" is published at "/about/" (output file
 * "about/index.html"); "blog/post.html" -> "/blog/post/".
 * Home stays "/" ("index.html"). Internal .html links are
 * rewritten to the clean form and relative references are
 * rebased one folder deeper, because the published page now
 * lives inside its own folder. External URLs, assets with
 * other extensions, anchors, mailto:/tel:/data: are untouched
 * apart from that depth rebase for relative references.
 * One exception: the host error document stays "404.html" at the
 * site root (static hosts look for exactly that file and serve it
 * with a 404 status); publishing it as "404/index.html" plus a
 * redirect page at "404.html" would turn every missing URL into a
 * 200 refresh to /404/.
 */

export function cleanPagePath(pagePath: string): string {
  let p = String(pagePath || "").trim().replace(/\\/g, "/").replace(/^\.?\//, "").replace(/^\/+/, "");
  p = p.split(/[?#]/)[0] as string;
  if (p === "" || p === "index" || p === "index.html" || p === "index.htm") return "";
  if (/^404\.html?$/i.test(p)) return "404.html";
  p = p.replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/");
  if (!p.endsWith("/")) p += "/";
  return p;
}

/** Output file for a page path: "about.html" -> "about/index.html". */
export function pageOutputPath(pagePath: string): string {
  const clean = cleanPagePath(pagePath);
  if (clean === "") return "index.html";
  if (clean === "404.html") return "404.html";
  return `${clean}index.html`;
}

/** Public href (site-relative, no leading slash) for a page. */
export function cleanPageHref(pagePath: string): string {
  return cleanPagePath(pagePath) || "./";
}

/** Absolute clean URL for sitemap/canonical/RSS. */
export function cleanAbsoluteUrl(origin: string, pagePath: string): string {
  const base = String(origin || "").trim().replace(/\/+$/, "");
  const clean = cleanPagePath(pagePath);
  return clean === "" ? `${base}/` : `${base}/${clean}`;
}

/** Old .html address for a page, for a static redirect page. */
export function legacyPagePath(pagePath: string): string | null {
  const clean = cleanPagePath(pagePath);
  if (clean === "" || clean === "404.html") return null;
  return `${clean.replace(/\/$/, "")}.html`;
}

function splitSuffix(url: string): { path: string; suffix: string } {
  const m = /^([^?#]*)([?#][\s\S]*)?$/.exec(url);
  return { path: m?.[1] ?? url, suffix: m?.[2] ?? "" };
}

function cleanUrlPath(path: string): string {
  if (/(^|\/)404\.html?$/i.test(path)) return path;
  if (/(^|\/)index\.html?$/i.test(path)) return path.replace(/index\.html?$/i, "");
  if (/\.html?$/i.test(path)) return `${path.replace(/\.html?$/i, "")}/`;
  return path;
}

/**
 * Rewrite one authored reference for the clean published page.
 * `depth` is how many folders deeper the published page sits
 * than its authored .html location (1 for a normal page, 0 for
 * home). Relative references gain that many "../" so assets and
 * links keep resolving; .html page targets become clean.
 */
export function rewriteReference(url: string, depth: number): string {
  const raw = String(url ?? "");
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.startsWith("#")) return raw;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) {
    // Absolute URL: only clean a canonical-style .html path when
    // it is clearly a page address is unsafe for external sites,
    // so leave absolute URLs alone here; canonical/og tags are
    // handled explicitly in rewriteCleanUrls.
    return raw;
  }
  const { path, suffix } = splitSuffix(trimmed);
  if (path === "") return raw;
  const cleaned = cleanUrlPath(path);
  if (cleaned.startsWith("/")) return cleaned + suffix;
  const prefix = "../".repeat(Math.max(0, depth));
  const rebased = prefix + cleaned.replace(/^\.\//, "");
  return (rebased === "" ? "./" : rebased) + suffix;
}

function rewriteSrcset(value: string, depth: number): string {
  return value
    .split(",")
    .map((part) => {
      const bits = part.trim().split(/\s+/);
      if (!bits[0]) return part;
      bits[0] = rewriteReference(bits[0], depth);
      return bits.join(" ");
    })
    .join(", ");
}

/** Shield every balanced `"rows":[...]` JSON array in `html`. */
function shieldRowsArrays(html: string, protect: (block: string) => string): string {
  let out = "";
  let i = 0;
  const marker = '"rows":[';
  for (;;) {
    const at = html.indexOf(marker, i);
    if (at === -1) return out + html.slice(i);
    let j = at + marker.length;
    let depth = 1;
    let inString = false;
    let escaped = false;
    while (j < html.length && depth > 0) {
      const ch = html[j] as string;
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === "[" || ch === "{") depth += 1;
      else if (ch === "]" || ch === "}") depth -= 1;
      j += 1;
    }
    if (depth !== 0) return out + html.slice(i); // unbalanced: leave as-is
    out += html.slice(i, at) + protect(html.slice(at, j));
    i = j;
  }
}

/**
 * Rewrite a generated document for clean URLs. Runs inside
 * codegen assembly (before the proof is sealed) so byte counts
 * and the proof describe the exact published document.
 * `pagePath` is the authored/project path ("about.html",
 * "blog/post.html", "index.html"); unknown/home = depth 0,
 * links still cleaned.
 */
export function rewriteCleanUrls(html: string, pagePath?: string | null): string {
  const clean = pagePath ? cleanPagePath(pagePath) : "";
  // Home and the root 404.html error document publish at their
  // authored depth; every other page sits one folder deeper.
  const depth = clean === "" || clean === "404.html" ? 0 : 1;
  // Proof-sealed JSON configs (live snapshot/data schema) must
  // stay byte-identical or verify recomputes a different hash.
  const protectedBlocks: string[] = [];
  const protect = (block: string): string => {
    protectedBlocks.push(block);
    return `\u0000KELIK-PROTECTED-${protectedBlocks.length - 1}\u0000`;
  };
  let shielded = html.replace(
    /<script type="application\/json" id="kelik-(?:live|data)-config">[\s\S]*?<\/script>|<!--kelik-proof:[\s\S]*?-->|<meta name="kelik-proof" content='[^']*'>/g,
    protect,
  );
  // Canvas scene snapshot rows ("rows":[{...},...] inside bind
  // nodes) are proof-hashed as authored: a data field that
  // happens to be named url/photo/src is data, not a page
  // reference, and rewriting it breaks verify's live claim.
  // Shield each balanced rows array; scene href/src keys
  // outside rows still rebase below.
  shielded = shieldRowsArrays(shielded, protect);
  let out = shielded.replace(
    /\b(href|src|action|poster|data-src|background)\s*=\s*(["'])([^"']*)\2/gi,
    (_m, attr: string, quote: string, value: string) =>
      `${attr}=${quote}${rewriteReference(value, depth)}${quote}`,
  );
  out = out.replace(/\bsrcset\s*=\s*(["'])([^"']*)\1/gi, (_m, quote: string, value: string) =>
    `srcset=${quote}${rewriteSrcset(value, depth)}${quote}`,
  );
  // CSS url(...) references (backgrounds, fonts) — only where
  // CSS actually lives: <style> blocks and style attributes.
  // A document-wide url(...) match also hits JavaScript such as
  // URL.revokeObjectURL(a.href), rewriting it into a syntax
  // error that kills the whole inline script (the Try Kelik
  // playground sat on "Loading the Kelik compiler…" forever).
  const rewriteCssUrls = (css: string): string =>
    css.replace(/(?<![\w-])url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (_m, quote: string, value: string) =>
      `url(${quote}${rewriteReference(value.trim(), depth)}${quote})`,
    );
  out = out.replace(
    /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (_m, open: string, css: string, close: string) => `${open}${rewriteCssUrls(css)}${close}`,
  );
  out = out.replace(
    /\bstyle\s*=\s*(["'])([^"']*)\1/gi,
    (_m, quote: string, css: string) => `style=${quote}${rewriteCssUrls(css)}${quote}`,
  );
  // Canonical, hreflang/next/prev and social URLs are this
  // site's own addresses: clean their .html ending even though
  // they are absolute, whatever order the attributes were
  // written in (href before rel, content before property).
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = /\brel\s*=\s*(["'])([^"']*)\1/i.exec(tag)?.[2]?.toLowerCase() ?? "";
    if (!["canonical", "alternate", "next", "prev"].includes(rel)) return tag;
    return tag.replace(
      /(\bhref\s*=\s*)(["'])([^"']+)\2/i,
      (_m, pre: string, quote: string, value: string) =>
        `${pre}${quote}${/^https?:\/\//i.test(value) ? cleanAbsoluteHref(value) : value}${quote}`,
    );
  });
  out = out.replace(/<meta\b[^>]*>/gi, (tag) => {
    const key =
      /\b(?:property|name)\s*=\s*(["'])([^"']*)\1/i.exec(tag)?.[2]?.toLowerCase() ?? "";
    if (key !== "og:url" && key !== "twitter:url") return tag;
    return tag.replace(
      /(\bcontent\s*=\s*)(["'])([^"']+)\2/i,
      (_m, pre: string, quote: string, value: string) =>
        `${pre}${quote}${/^https?:\/\//i.test(value) ? cleanAbsoluteHref(value) : value}${quote}`,
    );
  });
  // Embedded config references (canvas scene, shop config):
  // URL-bearing keys only, so relative scene/shop images are
  // rebased one folder deeper like attribute references and
  // page links become clean. Bare quoted .html strings are data
  // (snapshot rows proof-hashed as authored) — never rewritten.
  out = out.replace(
    /"(href|src|poster|photo|cover|img|image|privacy)"\s*:\s*"([^"]*)"/g,
    (_m, key: string, value: string) => `"${key}":"${rewriteReference(value, depth)}"`,
  );
  out = out.replace(
    /"(url|@id|item|mainEntityOfPage)"\s*:\s*"([^"]+)"/g,
    (_m, key: string, value: string) =>
      `"${key}":"${/^https?:\/\//i.test(value) ? cleanAbsoluteHref(value) : rewriteReference(value, depth)}"`,
  );
  // Canvas responsive-variant lists: "vars":[["images/a.jpg",400],…]
  out = out.replace(/"vars"\s*:\s*\[((?:\[[^\]]*\],?)*)\]/g, (_m, inner: string) =>
    `"vars":[${inner.replace(/\["([^"]+)"/g, (_e, value: string) => `["${rewriteReference(value, depth)}"`)}]`,
  );
  protectedBlocks.forEach((block, index) => {
    out = out.split(`\u0000KELIK-PROTECTED-${index}\u0000`).join(block);
  });
  return out;
}

export function cleanAbsoluteHref(url: string): string {
  const { path, suffix } = splitSuffix(String(url || "").trim());
  return cleanUrlPath(path) + suffix;
}

/** Static redirect page for an old .html address -> clean URL. */
export function legacyRedirectHtml(pagePath: string): string | null {
  const legacy = legacyPagePath(pagePath);
  if (!legacy) return null;
  const target = `${legacy.split("/").pop()?.replace(/\.html?$/i, "")}/`;
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Page moved</title>",
    `<link rel="canonical" href="${target}">`,
    `<meta http-equiv="refresh" content="0; url=${target}">`,
    '<meta name="robots" content="noindex">',
    "</head>",
    "<body>",
    `<p>This page has moved to <a href="${target}">${target}</a>.</p>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
