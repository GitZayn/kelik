/**
 * Head & footer extras (spec 3.20.4): user-managed <link> and
 * <meta> tags plus footer links/text, declared in HEAD so they
 * live in Kelik source — per page, or per site via the layout
 * HEAD (page entries merge over layout entries, page wins on the
 * same identity). Everything is validated before it can ship:
 * https-only head links, an allowlist of rel values (never
 * stylesheet/import/script-bearing rels), no meta refresh or
 * charset/viewport overrides, no duplicate canonical, and footer
 * text is plain text (escaped), never raw HTML. The proof record
 * claims the extras so `kelik verify` recomputes them.
 */

import type { Prop, ProgramNode } from "./ast.js";

export interface HeadLink {
  rel: string;
  href: string;
  type?: string;
  prop: Prop;
}

export interface HeadMeta {
  kind: "name" | "property";
  key: string;
  content: string;
  prop: Prop;
}

export interface FooterLink {
  label: string;
  href: string;
  prop: Prop;
}

export interface HeadExtras {
  links: HeadLink[];
  meta: HeadMeta[];
  footerLinks: FooterLink[];
  footerText: string[];
  footerTextProps: Prop[];
}

/** rel values a user link may carry. Script/style-bearing rels
 * (stylesheet, import, modulepreload, preload-as-script) are
 * refused: custom code belongs in a CUSTOM block, marked
 * unverified, never smuggled through a <link>. */
export const HEAD_LINK_RELS: ReadonlySet<string> = new Set([
  "canonical",
  "alternate",
  "author",
  "help",
  "license",
  "next",
  "prev",
  "search",
  "me",
  "webmention",
  "pingback",
  "dns-prefetch",
  "preconnect",
  "icon",
  "apple-touch-icon",
  "manifest",
  "amphtml",
  "archives",
  "bookmark",
  "tag",
]);

/** Meta keys Kelik itself owns or that are unsafe to override. */
const RESERVED_META: ReadonlySet<string> = new Set([
  "charset",
  "viewport",
  "refresh",
  "content-type",
  "x-ua-compatible",
  "kelik-proof",
]);

export const HEAD_EXTRAS_LIMIT = 50;

function propsOf(ast: ProgramNode, name: string): Prop[] {
  return (ast.page?.head?.props ?? []).filter((p) => p.name === name);
}

/** Read the declared extras from HEAD (unvalidated shapes are
 * dropped here; semantic analysis reports them as KL3176). */
export function headExtras(ast: ProgramNode): HeadExtras {
  const links: HeadLink[] = [];
  for (const prop of propsOf(ast, "LINK")) {
    if (typeof prop.arg !== "string" || typeof prop.value !== "string") continue;
    links.push({
      rel: prop.arg.trim().toLowerCase(),
      href: prop.value.trim(),
      ...(typeof prop.arg2 === "string" && prop.arg2.trim() !== "" ? { type: prop.arg2.trim() } : {}),
      prop,
    });
  }
  const meta: HeadMeta[] = [];
  for (const prop of propsOf(ast, "META")) {
    if (typeof prop.arg !== "string" || typeof prop.value !== "string") continue;
    const parsed = parseMetaKey(prop.arg);
    if (!parsed) continue;
    meta.push({ kind: parsed.kind, key: parsed.key, content: prop.value, prop });
  }
  const footerLinks: FooterLink[] = [];
  for (const prop of propsOf(ast, "FOOTERLINK")) {
    if (typeof prop.arg !== "string" || typeof prop.value !== "string") continue;
    footerLinks.push({ label: prop.arg.trim(), href: prop.value.trim(), prop });
  }
  const footerTextProps = propsOf(ast, "FOOTERTEXT").filter(
    (p) => typeof p.value === "string" && (p.value as string).trim() !== "",
  );
  const footerText = footerTextProps.map((p) => (p.value as string).trim());
  return { links, meta, footerLinks, footerText, footerTextProps };
}

export function parseMetaKey(raw: string): { kind: "name" | "property"; key: string } | null {
  const text = raw.trim();
  const match = /^(name|property):(.+)$/i.exec(text);
  if (match) {
    const key = (match[2] as string).trim().toLowerCase();
    return key === "" ? null : { kind: (match[1] as string).toLowerCase() as "name" | "property", key };
  }
  if (text === "" || text.includes(":")) {
    // A bare og:/twitter:/article: key is a property by convention.
    if (/^(og|twitter|article|fb|music|video|book|profile):/i.test(text)) {
      return { kind: "property", key: text.toLowerCase() };
    }
    return text === "" ? null : { kind: "name", key: text.toLowerCase() };
  }
  return { kind: "name", key: text.toLowerCase() };
}

export interface HeadExtraProblem {
  message: string;
  prop: Prop;
}

function httpsUrlOk(href: string): boolean {
  if (/[\s"'<>\\]/.test(href)) return false;
  try {
    const url = new URL(href);
    return url.protocol === "https:" && url.username === "" && url.password === "" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

function footerHrefOk(href: string): boolean {
  if (/[\s"'<>\\]/.test(href) || href === "") return false;
  if (httpsUrlOk(href)) return true;
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(href)) return true;
  if (/^tel:\+?[0-9][0-9\s-]*$/i.test(href)) return true;
  // Site-relative page link: /about, about.html, #section — never
  // protocol-relative (//host) or a scheme we do not allow.
  if (href.startsWith("//")) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return false;
  return /^[#./a-zA-Z0-9_~%!$&()*+,;=:@?-]+$/.test(href);
}

/** Validate declared extras. Returns every problem found; the
 * caller reports them as KL3176 errors. `hasCanonicalProp` is
 * true when HEAD CANONICAL is also declared. */
export function validateHeadExtras(extras: HeadExtras, hasCanonicalProp: boolean): HeadExtraProblem[] {
  const problems: HeadExtraProblem[] = [];
  const bad = (message: string, prop: Prop) => problems.push({ message, prop });

  if (extras.links.length > HEAD_EXTRAS_LIMIT) {
    bad(`Too many LINK lines in HEAD (max ${HEAD_EXTRAS_LIMIT})`, (extras.links[HEAD_EXTRAS_LIMIT] as HeadLink).prop);
  }
  if (extras.meta.length > HEAD_EXTRAS_LIMIT) {
    bad(`Too many META lines in HEAD (max ${HEAD_EXTRAS_LIMIT})`, (extras.meta[HEAD_EXTRAS_LIMIT] as HeadMeta).prop);
  }
  if (extras.footerLinks.length > HEAD_EXTRAS_LIMIT) {
    bad(`Too many FOOTERLINK lines in HEAD (max ${HEAD_EXTRAS_LIMIT})`, (extras.footerLinks[HEAD_EXTRAS_LIMIT] as FooterLink).prop);
  }

  const seenLinks = new Set<string>();
  let canonicalCount = hasCanonicalProp ? 1 : 0;
  for (const link of extras.links) {
    if (!HEAD_LINK_RELS.has(link.rel)) {
      bad(
        `LINK rel "${link.rel}" is not allowed: use one of ${[...HEAD_LINK_RELS].join(", ")}. Stylesheets and scripts belong in STYLE or a CUSTOM block, never a <link>`,
        link.prop,
      );
    }
    if (!httpsUrlOk(link.href)) {
      bad(`LINK "${link.rel}" href "${link.href}" must be an absolute https URL without credentials`, link.prop);
    }
    if (link.type !== undefined && !/^[a-z]+\/[a-z0-9.+-]+$/i.test(link.type)) {
      bad(`LINK "${link.rel}" type "${link.type}" is not a MIME type such as "application/rss+xml"`, link.prop);
    }
    if (link.rel === "canonical") {
      canonicalCount += 1;
      if (canonicalCount > 1) {
        bad(
          "Duplicate canonical: a page has exactly one canonical URL — remove the extra LINK \"canonical\" (or the CANONICAL line)",
          link.prop,
        );
      }
    }
    const identity = `${link.rel} ${link.href}`;
    if (seenLinks.has(identity)) bad(`Duplicate LINK "${link.rel}" "${link.href}" in HEAD`, link.prop);
    seenLinks.add(identity);
  }

  const seenMeta = new Set<string>();
  for (const meta of extras.meta) {
    if (!/^[a-z][a-z0-9_.:-]*$/i.test(meta.key)) {
      bad(`META key "${meta.key}" is malformed: use letters, digits, "-", "_", "." or ":"`, meta.prop);
    }
    if (RESERVED_META.has(meta.key)) {
      bad(
        `META "${meta.key}" is reserved: Kelik owns charset/viewport and meta refresh is refused (it can redirect visitors away)`,
        meta.prop,
      );
    }
    if (/[<>\n\r]/.test(meta.content) || meta.content.length > 500) {
      bad(`META "${meta.key}" content must be plain text up to 500 characters, no markup`, meta.prop);
    }
    const identity = `${meta.kind}:${meta.key}`;
    if (seenMeta.has(identity)) bad(`Duplicate META ${identity} in HEAD: keep one value per key`, meta.prop);
    seenMeta.add(identity);
  }

  const seenFooter = new Set<string>();
  for (const link of extras.footerLinks) {
    if (link.label === "" || link.label.length > 80 || /[<>]/.test(link.label)) {
      bad("FOOTERLINK label must be plain text, 1–80 characters", link.prop);
    }
    if (!footerHrefOk(link.href)) {
      bad(
        `FOOTERLINK "${link.label}" href "${link.href}" must be an https URL, a mailto:/tel: link, or a site-relative page link`,
        link.prop,
      );
    }
    const identity = `${link.label} ${link.href}`;
    if (seenFooter.has(identity)) bad(`Duplicate FOOTERLINK "${link.label}" "${link.href}"`, link.prop);
    seenFooter.add(identity);
  }
  extras.footerText.forEach((text, i) => {
    if (text.length > 300 || /[<>]/.test(text)) {
      bad("FOOTERTEXT must be plain text up to 300 characters, no markup", extras.footerTextProps[i] as Prop);
    }
  });
  return problems;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The <link>/<meta> tags for HEAD, in declared order. Invalid
 * entries are skipped (semantic analysis already refused them). */
export function headExtrasTags(ast: ProgramNode): string {
  const extras = headExtras(ast);
  let out = "";
  for (const link of extras.links) {
    if (!HEAD_LINK_RELS.has(link.rel) || !httpsUrlOk(link.href)) continue;
    out += `<link rel="${escapeAttr(link.rel)}" href="${escapeAttr(link.href)}"`;
    if (link.type && /^[a-z]+\/[a-z0-9.+-]+$/i.test(link.type)) out += ` type="${escapeAttr(link.type)}"`;
    out += ">";
  }
  for (const meta of extras.meta) {
    if (RESERVED_META.has(meta.key) || /[<>\n\r]/.test(meta.content)) continue;
    out += `<meta ${meta.kind}="${escapeAttr(meta.key)}" content="${escapeAttr(meta.content)}">`;
  }
  return out;
}

/** Footer links/text block appended at the end of the page body.
 * Plain text only, escaped; external links get rel="noopener". */
export function footerExtrasHtml(ast: ProgramNode): string {
  const extras = headExtras(ast);
  const links = extras.footerLinks.filter((l) => footerHrefOk(l.href) && l.label !== "");
  if (links.length === 0 && extras.footerText.length === 0) return "";
  let out = `<footer class="kelik-footer-extras">`;
  if (links.length > 0) {
    out += `<nav aria-label="Footer">` +
      links
        .map((l) => {
          const external = /^https:/i.test(l.href);
          return `<a href="${escapeAttr(l.href)}"${external ? ` rel="noopener"` : ""}>${escapeHtml(l.label)}</a>`;
        })
        .join("") +
      `</nav>`;
  }
  for (const text of extras.footerText) out += `<p>${escapeHtml(text)}</p>`;
  out += `</footer>`;
  return out;
}

export interface HeadExtrasClaim {
  links: { rel: string; href: string; type?: string }[];
  meta: { kind: string; key: string; content: string }[];
  footerLinks: { label: string; href: string }[];
  footerText: string[];
}

export function headExtrasClaim(ast: ProgramNode): HeadExtrasClaim | undefined {
  const extras = headExtras(ast);
  if (
    extras.links.length === 0 &&
    extras.meta.length === 0 &&
    extras.footerLinks.length === 0 &&
    extras.footerText.length === 0
  ) {
    return undefined;
  }
  return {
    links: extras.links.map((l) => ({ rel: l.rel, href: l.href, ...(l.type ? { type: l.type } : {}) })),
    meta: extras.meta.map((m) => ({ kind: m.kind, key: m.key, content: m.content })),
    footerLinks: extras.footerLinks.map((l) => ({ label: l.label, href: l.href })),
    footerText: [...extras.footerText],
  };
}
