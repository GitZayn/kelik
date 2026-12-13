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
 */

export function cleanPagePath(pagePath: string): string {
  let p = String(pagePath || "").trim().replace(/\\/g, "/").replace(/^\.?\//, "").replace(/^\/+/, "");
  p = p.split(/[?#]/)[0] as string;
  if (p === "" || p === "index" || p === "index.html" || p === "index.htm") return "";
  p = p.replace(/\/index\.html?$/i, "/").replace(/\.html?$/i, "/");
  if (!p.endsWith("/")) p += "/";
  return p;
}

/** Output file for a page path: "about.html" -> "about/index.html". */
export function pageOutputPath(pagePath: string): string {
  const clean = cleanPagePath(pagePath);
  return clean === "" ? "index.html" : `${clean}index.html`;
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
  if (clean === "") return null;
  return `${clean.replace(/\/$/, "")}.html`;
}

function splitSuffix(url: string): { path: string; suffix: string } {
  const m = /^([^?#]*)([?#][\s\S]*)?$/.exec(url);
  return { path: m?.[1] ?? url, suffix: m?.[2] ?? "" };
}

function cleanUrlPath(path: string): string {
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
  const depth = clean === "" ? 0 : 1;
  // Proof-sealed JSON configs (live snapshot/data schema) must
  // stay byte-identical or verify recomputes a different hash.
  const protectedBlocks: string[] = [];
  const shielded = html.replace(
    /<script type="application\/json" id="kelik-(?:live|data)-config">[\s\S]*?<\/script>|<!--kelik-proof:[\s\S]*?-->|<meta name="kelik-proof" content='[^']*'>/g,
    (block) => {
      protectedBlocks.push(block);
      return `\u0000KELIK-PROTECTED-${protectedBlocks.length - 1}\u0000`;
    },
  );
  let out = shielded.replace(
    /\b(href|src|action|poster|data-src|background)\s*=\s*(["'])([^"']*)\2/gi,
    (_m, attr: string, quote: string, value: string) =>
      `${attr}=${quote}${rewriteReference(value, depth)}${quote}`,
  );
  out = out.replace(/\bsrcset\s*=\s*(["'])([^"']*)\1/gi, (_m, quote: string, value: string) =>
    `srcset=${quote}${rewriteSrcset(value, depth)}${quote}`,
  );
  // CSS url(...) references (backgrounds, fonts).
  out = out.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (_m, quote: string, value: string) =>
    `url(${quote}${rewriteReference(value.trim(), depth)}${quote})`,
  );
  // Canonical + social URLs are this site's own addresses:
  // clean their .html ending even though they are absolute.
  out = out.replace(
    /(<link[^>]+rel=["']canonical["'][^>]*href=["'])([^"']+)(["'])/gi,
    (_m, pre: string, value: string, post: string) => `${pre}${cleanAbsoluteHref(value)}${post}`,
  );
  out = out.replace(
    /(<meta[^>]+(?:property|name)=["'](?:og:url|twitter:url)["'][^>]*content=["'])([^"']+)(["'])/gi,
    (_m, pre: string, value: string, post: string) => `${pre}${cleanAbsoluteHref(value)}${post}`,
  );
  // Embedded config page links: only href-keyed values and
  // absolute JSON-LD urls. Bare quoted .html strings are data
  // (snapshot rows proof-hashed as authored) — never rewritten.
  out = out.replace(/"href"\s*:\s*"([^"]+)"/g, (m, value: string) =>
    `"href":"${rewriteReference(value, depth)}"`,
  );
  out = out.replace(/"url"\s*:\s*"(https?:\/\/[^"]+\.html?(?:[?#][^"]*)?)"/g, (m, value: string) =>
    `"url":"${cleanAbsoluteHref(value)}"`,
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
