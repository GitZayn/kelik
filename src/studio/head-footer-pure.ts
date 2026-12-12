/**
 * Kelik Studio — Head & Footer pure source model (spec 3.20.4), browser-safe.
 *
 * The visual layer over the LINK/META/FOOTERLINK/FOOTERTEXT HEAD
 * constructs: users add their own head links (SEO, verification,
 * feeds, icons), meta tags, footer links and footer text without
 * touching source. Site-wide entries live in the layout HEAD
 * (every page inherits them); per-page entries live in that
 * page's HEAD and win on the same identity. With no layout, a
 * site-wide save writes every page. Every save goes through the
 * build gate — a refused change leaves sources untouched.
 */

import { parse, parseLayoutFile } from "../parser.js";
import { headExtras, validateHeadExtras, type HeadExtras } from "../head-extras.js";

export interface HeadFooterData {
  links: { rel: string; href: string; type: string }[];
  meta: { kind: "name" | "property"; key: string; content: string }[];
  footerLinks: { label: string; href: string }[];
  footerText: string[];
}

export const HEAD_FOOTER_EMPTY: HeadFooterData = { links: [], meta: [], footerLinks: [], footerText: [] };

function extrasToData(extras: HeadExtras): HeadFooterData {
  return {
    links: extras.links.map((l) => ({ rel: l.rel, href: l.href, type: l.type ?? "" })),
    meta: extras.meta.map((m) => ({ kind: m.kind, key: m.key, content: m.content })),
    footerLinks: extras.footerLinks.map((l) => ({ label: l.label, href: l.href })),
    footerText: [...extras.footerText],
  };
}

/** Read head/footer extras from one source file's HEAD. Layout
 * files parse as a LAYOUT block; its HEAD is read the same way. */
export function headFooterFromSource(source: string): HeadFooterData {
  const { ast } = parse(source);
  if (ast?.page) return extrasToData(headExtras(ast));
  const { layout } = parseLayoutFile(source);
  if (!layout) return { ...HEAD_FOOTER_EMPTY };
  return extrasToData(headExtras({ page: layout } as never));
}

function quoted(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
}

export function headFooterLines(data: HeadFooterData, indent = "    "): string[] {
  const lines: string[] = [];
  for (const link of data.links) {
    lines.push(
      `${indent}LINK ${quoted(link.rel)} ${quoted(link.href)}${link.type ? ` ${quoted(link.type)}` : ""}`,
    );
  }
  for (const meta of data.meta) {
    lines.push(`${indent}META ${quoted(`${meta.kind}:${meta.key}`)} ${quoted(meta.content)}`);
  }
  for (const link of data.footerLinks) {
    lines.push(`${indent}FOOTERLINK ${quoted(link.label)} ${quoted(link.href)}`);
  }
  for (const text of data.footerText) {
    lines.push(`${indent}FOOTERTEXT ${quoted(text)}`);
  }
  return lines;
}

const EXTRA_LINE = /^\s*(LINK|META|FOOTERLINK|FOOTERTEXT)\s+"/;

/**
 * Rewrite one source file's HEAD extras: existing extra lines are
 * removed, the new set is inserted at the end of HEAD (a HEAD
 * block is created after PAGE/LAYOUT when missing). All other
 * source is preserved byte-for-byte outside those lines.
 */
export function applyHeadFooterToSource(source: string, data: HeadFooterData): string {
  const lines = source.split("\n");
  const headStart = lines.findIndex((l) => /^\s*HEAD\s*$/.test(l));
  const kept = lines.filter((l) => !EXTRA_LINE.test(l));
  const extra = headFooterLines(data);
  if (headStart === -1) {
    const opener = kept.findIndex((l) => /^\s*(PAGE|LAYOUT)\b/.test(l));
    const insertAt = opener === -1 ? 0 : opener + 1;
    const block = ["  HEAD", ...extra, "  END"];
    kept.splice(insertAt, 0, ...block);
    return kept.join("\n");
  }
  // Re-find HEAD in kept lines, insert before its END.
  const start = kept.findIndex((l) => /^\s*HEAD\s*$/.test(l));
  let depth = 0;
  let end = -1;
  for (let i = start; i < kept.length; i += 1) {
    const line = kept[i] as string;
    if (/^\s*(HEAD|STYLE|BODY|PAGE|LAYOUT|SECTION|HEADER|FOOTER|MAIN|DIV|FORM|SHOP|DATA|ACCOUNT|BUSINESS|STYLES|COMPONENT)\b/.test(line) && !/^\s*END\b/.test(line)) depth += 1;
    if (/^\s*END\b/.test(line)) {
      depth -= 1;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end === -1) end = kept.length;
  kept.splice(end, 0, ...extra);
  return kept.join("\n");
}

/** Validate Studio input with the same rules as the compiler. */
export function validateHeadFooterData(data: HeadFooterData): string[] {
  const source = [
    'PAGE "Check"',
    "  HEAD",
    '    TITLE "Check"',
    ...headFooterLines(data),
    "  END",
    "  BODY",
    "    MAIN",
    '      H1 "Check"',
    "    END",
    "  END",
    "END PAGE",
  ].join("\n");
  const { ast } = parse(source);
  if (!ast?.page) return ["The head/footer entries could not be read."];
  return validateHeadExtras(headExtras(ast), false).map((p) => p.message);
}

