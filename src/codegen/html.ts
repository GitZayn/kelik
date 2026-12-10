/**
 * HTML generation: one self-contained, minified document.
 *
 * Every piece of user text passes through escapeHtml / escapeAttr —
 * raw user text is never emitted. SCRIPT blocks are ignored in v1.0
 * (their lines are reserved for a future release; see ast.ts).
 */

import type {
  BodyNode,
  ContainerTag,
  LeafTag,
  PluginNode,
  ProgramNode,
  Prop,
  PropBlockNode,
} from "../ast.js";
import { getProp } from "../ast.js";
import type { PluginRegistry } from "../plugins.js";
import {
  BADGE_URL,
  assembleWithProof,
  byteLen,
  contrastPairsHtml,
  extractResourceUrls,
  extractTokens,
  pageBadge,
  pageBudgetBytes,
  proofCommentTag,
  proofMetaTag,
  type AssembledDocument,
} from "../proof.js";

/** Helpers handed to plugin renderers. */
export interface PluginHelpers {
  escapeHtml: (text: string) => string;
  escapeAttr: (text: string) => string;
  getProp: typeof getProp;
}

export const pluginHelpers: PluginHelpers = { escapeHtml, escapeAttr, getProp };

/** Resolve a plugin command by its full or bare name. */
export function pluginCommand(registry: PluginRegistry | undefined, node: PluginNode) {
  if (!registry) return undefined;
  return registry.get(node.name) ?? registry.get(node.name.replace(/^plugin:/i, ""));
}

/** Escape text-node content: & < > */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export function escapeAttr(text: string): string {
  return escapeHtml(text)
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Case-insensitive property lookup returning a string value. */
function propString(props: Prop[], name: string): string | undefined {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return undefined;
  return typeof prop.value === "string" ? prop.value : undefined;
}

function propTruthy(props: Prop[], name: string): boolean {
  const prop = props.find((p) => p.name.toUpperCase() === name);
  if (!prop) return false;
  if (prop.value === true) return true;
  return typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE";
}

/**
 * Block URL schemes that execute script. Everything else (http,
 * https, mailto, tel, fragments, relative paths, data:image) passes
 * through and is attribute-escaped at emission.
 */
function safeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^(javascript|vbscript)\s*:/i.test(trimmed)) return "#";
  if (/^data\s*:\s*text\/html/i.test(trimmed)) return "#";
  return trimmed;
}

const LANGUAGES: Record<string, string> = {
  english: "en",
  urdu: "ur",
  arabic: "ar",
  german: "de",
  spanish: "es",
  french: "fr",
};

function langCode(language: string | undefined): string {
  if (!language) return "en";
  const value = language.trim().toLowerCase();
  const mapped = LANGUAGES[value];
  if (mapped) return mapped;
  if (/^[a-z]{2}$/.test(value)) return value;
  return "en";
}

const LEAF_TAGS: Record<LeafTag, string> = {
  H1: "h1",
  H2: "h2",
  H3: "h3",
  P: "p",
  TEXT: "span",
  ITEM: "li",
  CODE: "pre",
  CELL: "span",
};

const CONTAINER_TAGS: Record<ContainerTag, string> = {
  HEADER: "header",
  NAV: "nav",
  MAIN: "main",
  SECTION: "section",
  FOOTER: "footer",
  DIV: "div",
  LIST: "ul",
  TABLE: "table",
  SIDEBAR: "aside",
  ROW: "tr",
};

const INPUT_TYPES: Record<string, string> = {
  TEXT: "text",
  EMAIL: "email",
  PASSWORD: "password",
  NUMBER: "number",
  TEL: "tel",
  DATE: "date",
  URL: "url",
  SEARCH: "search",
};

interface RenderContext {
  /** Input ids already used, so duplicates get a numeric suffix. */
  usedIds: Set<string>;
  registry?: PluginRegistry;
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "field";
}

function uniqueId(ctx: RenderContext, base: string): string {
  let id = base;
  let n = 2;
  while (ctx.usedIds.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  ctx.usedIds.add(id);
  return id;
}

function dimension(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = value.trim().replace(/px$/i, "");
  return cleaned === "" ? undefined : cleaned;
}

function renderPropBlock(node: PropBlockNode, inForm: boolean, ctx: RenderContext): string {
  const props = node.props;
  switch (node.kind) {
    case "Image": {
      const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
      const alt = propString(props, "ALT") ?? "";
      let html = `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async"`;
      const width = dimension(propString(props, "WIDTH"));
      if (width) html += ` width="${escapeAttr(width)}"`;
      const height = dimension(propString(props, "HEIGHT"));
      if (height) html += ` height="${escapeAttr(height)}"`;
      return html + ">";
    }
    case "Link": {
      const url = safeUrl(propString(props, "URL") ?? "#");
      const text = propString(props, "TEXT") ?? node.text ?? propString(props, "URL") ?? "Link";
      const active = propTruthy(props, "ACTIVE") ? ` class="active" aria-current="page"` : "";
      return `<a href="${escapeAttr(url)}"${active}>${escapeHtml(text)}</a>`;
    }
    case "Button": {
      const action = (propString(props, "ACTION") ?? "").trim().toUpperCase();
      const type = inForm && action === "SUBMIT_FORM" ? "submit" : "button";
      const actionAttr = action ? ` data-kelik-action="${escapeAttr(action)}"` : "";
      const dark =
        (propString(props, "VARIANT") ?? "").trim().toLowerCase() === "dark"
          ? ` class="dark"`
          : "";
      const text = propString(props, "TEXT") ?? node.text ?? "Button";
      return `<button type="${type}"${dark}${actionAttr}>${escapeHtml(text)}</button>`;
    }
    case "Input": {
      const name = propString(props, "NAME") ?? "field";
      const id = uniqueId(ctx, `f-${slugify(name)}`);
      const type = INPUT_TYPES[(propString(props, "TYPE") ?? "TEXT").trim().toUpperCase()] ?? "text";
      const placeholder = propString(props, "PLACEHOLDER");
      let html = `<label for="${escapeAttr(id)}">${escapeHtml(name)}</label>`;
      html += `<input id="${escapeAttr(id)}" type="${type}" name="${escapeAttr(name)}"`;
      if (placeholder) html += ` placeholder="${escapeAttr(placeholder)}"`;
      if (propTruthy(props, "REQUIRED")) html += " required";
      return html + ">";
    }
    case "Video": {
      const src = safeUrl(propString(props, "SOURCE") ?? propString(props, "SRC") ?? "");
      return `<video controls src="${escapeAttr(src)}"></video>`;
    }
  }
}

function renderNode(node: BodyNode, inForm: boolean, ctx: RenderContext): string {
  switch (node.kind) {
    case "Leaf": {
      if (node.tag === "CODE") {
        return `<pre><code>${escapeHtml(node.text)}</code></pre>`;
      }
      const tag = LEAF_TAGS[node.tag];
      return `<${tag}>${escapeHtml(node.text)}</${tag}>`;
    }
    case "Container": {
      if (node.tag === "TABLE") {
        const rowNodes = node.children.filter(
          (c) => c.kind === "Container" && c.tag === "ROW",
        );
        if (rowNodes.length > 0) {
          const rows = rowNodes
            .map((row, ri) => {
              const cellTag = ri === 0 ? "th" : "td";
              const cells =
                row.kind === "Container"
                  ? row.children
                      .filter((c) => c.kind === "Leaf")
                      .map(
                        (c) =>
                          `<${cellTag}>${escapeHtml(c.kind === "Leaf" ? c.text : "")}</${cellTag}>`,
                      )
                      .join("")
                  : "";
              return `<tr>${cells}</tr>`;
            })
            .join("");
          return `<table>${rows}</table>`;
        }
      }
      const tag = CONTAINER_TAGS[node.tag];
      const inner = node.children.map((c) => renderNode(c, inForm, ctx)).join("");
      return `<${tag}>${inner}</${tag}>`;
    }
    case "Form": {
      const title = node.title ? `<h2>${escapeHtml(node.title)}</h2>` : "";
      const inner = node.children.map((c) => renderNode(c, true, ctx)).join("");
      return `<form class="kelik-form" id="contact">${title}${inner}</form>`;
    }
    case "Plugin": {
      const command = pluginCommand(ctx.registry, node);
      // Unknown plugin command: render nothing (semantic analysis
      // reports KL3015 upstream, so codegen only sees this when
      // called directly without the semantic phase).
      if (!command) return "";
      const rendered = command.renderHtml(node, pluginHelpers);
      const children = node.children.map((c) => renderNode(c, inForm, ctx)).join("");
      return rendered + children;
    }
    default:
      return renderPropBlock(node, inForm, ctx);
  }
}

/**
 * Visible-text tokens of the page from the AST side, mirroring
 * renderNode's semantics exactly (same fallbacks, same table
 * handling), for the proof record's mirror-equivalence hash.
 */
export function astVisibleTokens(
  ast: ProgramNode,
  registry?: PluginRegistry,
  badgeText?: string | null,
): string[] {
  const tokens: string[] = [];
  const walk = (node: BodyNode): void => {
    switch (node.kind) {
      case "Leaf":
        tokens.push(node.text);
        return;
      case "Container": {
        if (node.tag === "TABLE") {
          const rows = node.children.filter(
            (c) => c.kind === "Container" && c.tag === "ROW",
          );
          if (rows.length > 0) {
            for (const row of rows) {
              if (row.kind !== "Container") continue;
              for (const cell of row.children) {
                if (cell.kind === "Leaf") tokens.push(cell.text);
              }
            }
            return;
          }
        }
        for (const child of node.children) walk(child);
        return;
      }
      case "Form":
        if (node.title) tokens.push(node.title);
        for (const child of node.children) walk(child);
        return;
      case "Plugin": {
        const command = pluginCommand(registry, node);
        if (command) tokens.push(...extractTokens(command.renderHtml(node, pluginHelpers)));
        for (const child of node.children) walk(child);
        return;
      }
      case "Image":
        tokens.push(propString(node.props, "ALT") ?? "");
        return;
      case "Link":
        tokens.push(
          propString(node.props, "TEXT") ?? node.text ?? propString(node.props, "URL") ?? "Link",
        );
        return;
      case "Button":
        tokens.push(propString(node.props, "TEXT") ?? node.text ?? "Button");
        return;
      case "Input":
        tokens.push(propString(node.props, "NAME") ?? "field");
        return;
      case "Video":
        return;
    }
  };
  for (const child of ast.page?.body?.children ?? []) walk(child);
  if (badgeText) tokens.push(badgeText);
  return tokens;
}

export interface HtmlBuildOptions {
  badgeText?: string | null;
  proofJson?: string;
}

/** Assemble the HTML-target document (proof payloads inserted verbatim). */
export function assembleHtml(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
  options: HtmlBuildOptions = {},
): { doc: string; body: string } {
  const page = ast.page;
  const headProps = page?.head?.props ?? [];

  const title = propString(headProps, "TITLE") ?? page?.name ?? "Kelik Website";
  const lang = langCode(propString(headProps, "LANGUAGE"));
  const description = propString(headProps, "DESCRIPTION");
  const author = propString(headProps, "AUTHOR");

  let html = `<!DOCTYPE html><html lang="${lang}"><head>`;
  html += `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
  html += `<title>${escapeHtml(title)}</title>`;
  if (description) html += `<meta name="description" content="${escapeAttr(description)}">`;
  if (author) html += `<meta name="author" content="${escapeAttr(author)}">`;
  // Proof record (spec 1.2): mirrored in a meta tag and a comment.
  html += proofMetaTag(options.proofJson ?? "");
  html += proofCommentTag(options.proofJson ?? "");
  if (css) html += `<style>${css}</style>`;
  html += "</head><body>";

  const ctx: RenderContext = { usedIds: new Set(), registry };
  const children = page?.body?.children ?? [];
  let body = children.map((c) => renderNode(c, false, ctx)).join("");
  if (options.badgeText) {
    body += `<footer class="kelik-badge"><a href="${BADGE_URL}">${escapeHtml(options.badgeText)}</a></footer>`;
  }
  html += body;

  // The runtime is a fixed compiler-owned string (see js.ts); it
  // never contains user text, so it is emitted verbatim.
  if (js) html += `<script>${js}</script>`;
  html += "</body></html>";
  return { doc: html, body };
}

/** Full HTML-target generation: document + proof record + byte parts. */
export function generateHtmlFull(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
  budgetBytes?: number | null,
): AssembledDocument {
  return assembleWithProof({
    target: "html",
    budgetBytes: budgetBytes !== undefined ? budgetBytes : pageBudgetBytes(ast),
    badge: pageBadge(ast),
    build: (badgeText, proofJson) => {
      const { doc, body } = assembleHtml(ast, css, js, registry, { badgeText, proofJson });
      return {
        doc,
        visibleTokens: astVisibleTokens(ast, registry, badgeText),
        mirrorTokens: extractTokens(body),
        contrast: contrastPairsHtml(css, body),
        a11yFragment: body,
        resourceUrls: extractResourceUrls(body),
        parts: {
          css: css ? byteLen(`<style>${css}</style>`) : 0,
          js: js ? byteLen(`<script>${js}</script>`) : 0,
          body: byteLen(body),
        },
      };
    },
  });
}

export function generateHtml(
  ast: ProgramNode,
  css: string,
  js: string,
  registry?: PluginRegistry,
): string {
  return generateHtmlFull(ast, css, js, registry).doc;
}
