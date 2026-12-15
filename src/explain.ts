/**
 * EXPLAIN mode (spec 2.2, §13.2): a plain-English walkthrough of a
 * Kelik page — what it says, how it is structured, what it costs,
 * and what to fix.
 *
 * `explain(source, options)` returns a structured report (the
 * `kelik explain --json` schema); `renderExplainText(report)`
 * renders the human walkthrough (`kelik explain`). The report is
 * derived entirely from real measurements: the AST, both targets'
 * compiled sizes, the proof record's contrast pairs, and the
 * compiler's own diagnostics. Suggestions come only from checks
 * that actually failed, each with the Kelik snippet that fixes it;
 * a clean page gets none.
 *
 * Explain is best-effort: a file with compile errors still gets a
 * walkthrough of whatever the parser recovered, plus plain-English
 * guidance for each diagnostic.
 */

import {
  getProp,
  walkBody,
  type BodyNode,
  type FormNode,
  type PageNode,
  type ProgramNode,
  type Prop,
  type PropBlockNode,
} from "./ast.js";
import { compile, pageTarget, resolveTarget, largestContributors, type Target } from "./compiler.js";
import type { Diagnostic } from "./diagnostics.js";
import { renderFixDiff } from "./diff.js";
import { pageEditEnabled } from "./edit.js";
import { ERROR_CODES } from "./grammar.js";
import { formConfig } from "./forms.js";
import { DEFAULT_LANG, tr } from "./i18n/index.js";
import type { KelikPlugin } from "./plugins.js";
import {
  contrastPair,
  contrastRatio,
  formatBytes,
  headingsOk,
  pageBudgetBytes,
  pageRequestBudget,
  type ContrastPair,
} from "./proof.js";
import { interactionInventory } from "./interactions/model.js";
import { a11yReport } from "./a11y.js";

/* ------------------------------------------------------------------ */
/* Report schema (spec 2.2 §13.2 — stable, additive)                   */
/* ------------------------------------------------------------------ */

export interface ExplainOutlineEntry {
  level: number;
  text: string;
}

export interface ExplainBlock {
  kind: string;
  summary: string;
}

export interface ExplainField {
  name: string;
  type: string;
  required: boolean;
}

export interface ExplainForm {
  title: string | null;
  fields: ExplainField[];
  submitLabel: string | null;
}

export interface ExplainLink {
  text: string;
  url: string;
  external: boolean;
  emptyText: boolean;
  duplicate: boolean;
}

export interface ExplainImage {
  source: string;
  alt: string | null;
  width: string | null;
  height: string | null;
}

export interface ExplainContrast {
  pair: string;
  fg: string;
  bg: string;
  ratio: number | null;
  ok: boolean | null;
}

export interface ExplainCheck {
  id: string;
  pass: boolean;
  detail: string;
}

export interface ExplainA11yIssue {
  severity: string;
  code: string;
  message: string;
  line: number;
}

export interface ExplainSuggestion {
  id: string;
  message: string;
  fix: string;
}

export interface ExplainDiagnostic {
  severity: string;
  code: string;
  message: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  guidance: string;
  fix?: Diagnostic["fix"];
  /**
   * "Yours → fixed" snippet (spec 3.10): the offending lines and
   * the lines the machine fix produces, rendered by src/diff.ts.
   * Present only when the diagnostic carries a fix.
   */
  diff?: string;
  lang?: string;
  fallback?: boolean;
}

export interface ExplainDataField {
  name: string;
  type: string;
  private: boolean;
  required: boolean;
}

export interface ExplainDataTable {
  name: string;
  repo: string | null;
  visibility: string;
  submit: string;
  fields: ExplainDataField[];
}

export interface ExplainReport {
  file: string;
  title: string | null;
  description: string | null;
  target: Target;
  targetSource: "flag" | "head" | "default";
  edit: boolean;
  sizes: { html: number | null; canvas: number | null };
  budget: { limit: number; used: number | null; ok: boolean | null } | null;
  /** Request budget (spec 3.10): external requests used vs the REQUESTS limit. */
  requestBudget: { limit: number; used: number | null; ok: boolean | null } | null;
  outline: ExplainOutlineEntry[];
  blocks: ExplainBlock[];
  stats: {
    paragraphs: number;
    words: number;
    readingTimeMinutes: number;
    lists: number;
    listItems: number;
    tables: { rows: number; cols: number }[];
    codeBlocks: number;
    images: number;
  };
  forms: ExplainForm[];
  /** Kelik Data (spec 3.3): GitHub-backed tables declared on the page. */
  data: { account: boolean; tables: ExplainDataTable[] };
  links: { internal: number; external: number; items: ExplainLink[] };
  images: ExplainImage[];
  style: {
    background: string | null;
    color: string | null;
    font: string | null;
    size: string | null;
    rules: { selector: string; props: Record<string, string> }[];
    contrast: ExplainContrast[];
  };
  /** Safe interactions (spec 3.7): kinds used, element count, declared ids. */
  interactions: { kinds: string[]; count: number; ids: string[] };
  /** Accessibility report (spec 3.7): compile-time a11y findings. */
  accessibility: { errors: number; warnings: number; issues: ExplainA11yIssue[] };
  checks: ExplainCheck[];
  suggestions: ExplainSuggestion[];
  diagnostics: ExplainDiagnostic[];
  lang: string;
}

export interface ExplainOptions {
  /** Display name for the file (default "<input>"). */
  file?: string;
  /** Locale for headings and diagnostics (default "en"). */
  lang?: string;
  /** Explicit target override (the CLI --target flag). */
  target?: Target;
  plugins?: KelikPlugin[];
  /** Project default budget in bytes (kelik.json "budget"). */
  defaultBudget?: number | null;
  /** Project default request budget (kelik.json "requestBudget", spec 3.10). */
  defaultRequestBudget?: number | null;
  /** Kelik Data repository visibility from kelik.json (spec 3.3). */
  dataRepos?: Record<string, "public" | "private">;
}

/* ------------------------------------------------------------------ */
/* AST helpers                                                         */
/* ------------------------------------------------------------------ */

function propString(props: Prop[], name: string): string | null {
  const prop = getProp(props, name);
  return prop !== undefined && typeof prop.value === "string" ? prop.value : null;
}

function propBool(props: Prop[], name: string): boolean {
  const prop = getProp(props, name);
  if (prop === undefined) return false;
  return prop.value === true || (typeof prop.value === "string" && prop.value.trim().toUpperCase() === "TRUE");
}

function buttonLabel(node: PropBlockNode): string {
  return node.text ?? propString(node.props, "TEXT") ?? "Button";
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

function excerpt(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

interface Collected {
  outline: ExplainOutlineEntry[];
  paragraphs: number;
  words: number;
  lists: number;
  listItems: number;
  tables: { rows: number; cols: number }[];
  codeBlocks: number;
  images: ExplainImage[];
  links: ExplainLink[];
  forms: ExplainForm[];
  hasHeading: boolean;
  hasLink: boolean;
  hasButton: boolean;
  hasCode: boolean;
  hasSidebar: boolean;
  hasHeaderBand: boolean;
}

function collectForm(form: FormNode): ExplainForm {
  const fields: ExplainField[] = [];
  let submitLabel: string | null = null;
  walkBody(form.children, (node) => {
    if (node.kind === "Input") {
      fields.push({
        name: propString(node.props, "NAME") ?? "",
        type: (propString(node.props, "TYPE") ?? "TEXT").toUpperCase(),
        required: propBool(node.props, "REQUIRED"),
      });
    }
    if (node.kind === "Button" && submitLabel === null) {
      const action = (propString(node.props, "ACTION") ?? "").toUpperCase();
      if (action === "SUBMIT_FORM") submitLabel = buttonLabel(node);
    }
  });
  return { title: form.title, fields, submitLabel };
}

function collect(page: PageNode): Collected {
  const out: Collected = {
    outline: [],
    paragraphs: 0,
    words: 0,
    lists: 0,
    listItems: 0,
    tables: [],
    codeBlocks: 0,
    images: [],
    links: [],
    forms: [],
    hasHeading: false,
    hasLink: false,
    hasButton: false,
    hasCode: false,
    hasSidebar: false,
    hasHeaderBand: false,
  };
  const children = page.body?.children ?? [];
  const styleRules = new Map(
    (page.style?.rules ?? []).map((r) => [r.selector.toUpperCase(), r.props]),
  );
  out.hasHeaderBand =
    styleRules.has("HEADER") && propString(styleRules.get("HEADER") as Prop[], "BACKGROUND") !== null;

  const linkCounts = new Map<string, number>();
  walkBody(children, (node) => {
    switch (node.kind) {
      case "Leaf": {
        if (node.tag === "H1" || node.tag === "H2" || node.tag === "H3") {
          out.outline.push({ level: Number(node.tag[1]), text: node.text });
          out.hasHeading = true;
        }
        if (node.tag === "P") out.paragraphs += 1;
        if (node.tag === "CODE") {
          out.codeBlocks += 1;
          out.hasCode = true;
        } else {
          out.words += countWords(node.text);
        }
        break;
      }
      case "Container": {
        if (node.tag === "LIST") {
          out.lists += 1;
          out.listItems += node.children.filter((c) => c.kind === "Leaf" && c.tag === "ITEM").length;
        }
        if (node.tag === "SIDEBAR") out.hasSidebar = true;
        if (node.tag === "TABLE") {
          const rows = node.children.filter((c) => c.kind === "Container" && c.tag === "ROW");
          const cols = rows.reduce(
            (max, row) =>
              Math.max(max, (row as { children: BodyNode[] }).children.filter((c) => c.kind === "Leaf" && c.tag === "CELL").length),
            0,
          );
          out.tables.push({ rows: rows.length, cols });
        }
        break;
      }
      case "Form": {
        out.forms.push(collectForm(node));
        break;
      }
      case "Image": {
        out.images.push({
          source: propString(node.props, "SOURCE") ?? "",
          alt: propString(node.props, "ALT"),
          width: propString(node.props, "WIDTH"),
          height: propString(node.props, "HEIGHT"),
        });
        break;
      }
      case "Link": {
        const text = propString(node.props, "TEXT") ?? "";
        const url = propString(node.props, "URL") ?? "";
        out.hasLink = true;
        out.words += countWords(text === "" ? url : text);
        const key = `${url}\n${text}`;
        linkCounts.set(key, (linkCounts.get(key) ?? 0) + 1);
        out.links.push({
          text,
          url,
          external: /^(https?|mailto|tel):/i.test(url.trim()),
          emptyText: text.trim() === "",
          duplicate: false,
        });
        break;
      }
      case "Button": {
        out.hasButton = true;
        out.words += countWords(buttonLabel(node));
        break;
      }
      default:
        break;
    }
  });
  for (const link of out.links) {
    link.duplicate = (linkCounts.get(`${link.url}\n${link.text}`) ?? 0) > 1;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Block summaries                                                     */
/* ------------------------------------------------------------------ */

function descendantCounts(node: BodyNode): {
  headings: string[];
  paragraphs: number;
  links: number;
  images: number;
  buttons: number;
  items: number;
} {
  const counts = { headings: [] as string[], paragraphs: 0, links: 0, images: 0, buttons: 0, items: 0 };
  walkBody([node], (n) => {
    if (n.kind === "Leaf") {
      if (n.tag === "H1" || n.tag === "H2" || n.tag === "H3") counts.headings.push(n.text);
      if (n.tag === "P") counts.paragraphs += 1;
      if (n.tag === "ITEM") counts.items += 1;
    }
    if (n.kind === "Link") counts.links += 1;
    if (n.kind === "Image") counts.images += 1;
    if (n.kind === "Button") counts.buttons += 1;
  });
  return counts;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function summariseBlock(node: BodyNode): ExplainBlock {
  const counts = descendantCounts(node);
  const firstHeading = counts.headings[0];
  switch (node.kind) {
    case "Leaf": {
      if (node.tag === "H1") return { kind: "H1", summary: `The main heading: "${excerpt(node.text)}".` };
      if (node.tag === "H2") return { kind: "H2", summary: `A section heading: "${excerpt(node.text)}".` };
      if (node.tag === "H3") return { kind: "H3", summary: `A sub-heading: "${excerpt(node.text)}".` };
      if (node.tag === "P")
        return { kind: "P", summary: `A paragraph of ${countWords(node.text)} ${plural(countWords(node.text), "word", "words")}: "${excerpt(node.text)}".` };
      if (node.tag === "CODE") {
        const lines = node.text.split("\n").length;
        return { kind: "CODE", summary: `A code block with ${lines} ${plural(lines, "line", "lines")}.` };
      }
      return { kind: node.tag, summary: `A ${node.tag.toLowerCase()} line: "${excerpt(node.text)}".` };
    }
    case "Container": {
      const parts: string[] = [];
      if (counts.paragraphs > 0) parts.push(`${counts.paragraphs} ${plural(counts.paragraphs, "paragraph", "paragraphs")}`);
      if (counts.links > 0) parts.push(`${counts.links} ${plural(counts.links, "link", "links")}`);
      if (counts.images > 0) parts.push(`${counts.images} ${plural(counts.images, "image", "images")}`);
      if (counts.buttons > 0) parts.push(`${counts.buttons} ${plural(counts.buttons, "button", "buttons")}`);
      if (counts.items > 0) parts.push(`${counts.items} list ${plural(counts.items, "item", "items")}`);
      const headed = firstHeading !== undefined ? ` headed "${excerpt(firstHeading)}"` : "";
      const detail = `${headed}${parts.length > 0 ? `${headed === "" ? " with" : ", with"} ${parts.join(", ")}` : ""}`;
      const names: Record<string, string> = {
        HEADER: "A header at the top of the page",
        NAV: "A navigation bar",
        SIDEBAR: "A sidebar for chapter navigation",
        MAIN: "The main content area",
        SECTION: "A content section",
        FOOTER: "A footer at the bottom of the page",
        DIV: "A grouped block of content",
        LIST: "A list",
        TABLE: "A data table",
        ROW: "A table row",
        COLUMNS: "A row of side-by-side columns",
        CAROUSEL: "An image carousel with arrows, dots and auto-advance",
      };
      return { kind: node.tag, summary: `${names[node.tag] ?? "A block"}${detail}.` };
    }
    case "Form": {
      const form = collectForm(node);
      const title = form.title === null ? "An untitled form" : `A form titled "${excerpt(form.title)}"`;
      const submit =
        form.submitLabel === null ? "no submit button" : `a "${excerpt(form.submitLabel)}" submit button`;
      const config = formConfig(node);
      const delivery = config.configured
        ? ` Submissions are delivered to ${config.web3forms ? "your inbox via Web3Forms" : config.endpoint}.`
        : config.endpoint !== null
          ? " It has an endpoint but is not fully configured, so it will not send yet."
          : " It has no ACTION, so it does not deliver enquiries anywhere yet.";
      return {
        kind: "FORM",
        summary: `${title} with ${form.fields.length} ${plural(form.fields.length, "field", "fields")} and ${submit}.${delivery}`,
      };
    }
    case "Image": {
      const alt = propString(node.props, "ALT");
      const source = propString(node.props, "SOURCE") ?? "";
      return {
        kind: "IMAGE",
        summary: `An image from ${source === "" ? "(no source)" : source}${alt === null ? " with no alt text" : `, described as "${excerpt(alt)}"`}.`,
      };
    }
    case "Link": {
      const text = propString(node.props, "TEXT") ?? "";
      const url = propString(node.props, "URL") ?? "";
      return { kind: "LINK", summary: `A link "${excerpt(text === "" ? url : text)}" to ${url === "" ? "(no URL)" : url}.` };
    }
    case "Button":
      return { kind: "BUTTON", summary: `A button labelled "${excerpt(buttonLabel(node))}".` };
    case "Input": {
      const name = propString(node.props, "NAME") ?? "";
      const type = (propString(node.props, "TYPE") ?? "TEXT").toUpperCase();
      return { kind: "INPUT", summary: `A ${type} field named "${excerpt(name)}" outside a form.` };
    }
    case "Video": {
      const source = propString(node.props, "SOURCE") ?? "";
      return { kind: "VIDEO", summary: `A video from ${source === "" ? "(no source)" : source}.` };
    }
    case "Audio": {
      const source = propString(node.props, "SOURCE") ?? "";
      const title = propString(node.props, "TITLE");
      return { kind: "AUDIO", summary: `An audio player${title ? ` for "${excerpt(title)}"` : ""} from ${source === "" ? "(no source)" : source}.` };
    }
    case "Slide": {
      const alt = propString(node.props, "ALT");
      const caption = propString(node.props, "CAPTION");
      return {
        kind: "SLIDE",
        summary: `A carousel slide${caption ? ` captioned "${excerpt(caption)}"` : ""}${alt === null ? " with no alt text" : `, described as "${excerpt(alt)}"`}.`,
      };
    }
    case "Plugin":
      return { kind: node.name, summary: `A ${node.name} plugin block.` };
    case "DataTable": {
      const editable = propBool(node.props, "EDITABLE");
      const live = propBool(node.props, "LIVE");
      const rowcall = propString(node.props, "ROWCALL");
      return {
        kind: "DATATABLE",
        summary: `A ${live ? "live-updating " : ""}table of "${node.table}" records${editable ? " with add, edit and delete controls for signed-in users" : " (read-only)"}${rowcall ? `, with a per-row "${rowcall}" action button` : ""}.`,
      };
    }
    case "DataForm": {
      const submit = (propString(node.props, "SUBMIT") ?? "").toLowerCase();
      return {
        kind: "DATAFORM",
        summary: `A form that adds "${node.table}" records${
          submit === "pr"
            ? " by opening a Pull Request for the owner to approve"
            : submit === "queue"
              ? " into a moderation queue the owner approves"
              : " directly"
        }.`,
      };
    }
    case "Call":
      return {
        kind: "CALL",
        summary: `A button that runs the "${node.action}" action (one atomic database operation).`,
      };
    case "PayButton":
      return {
        kind: "PAYBUTTON",
        summary: "A pay button that opens Stripe checkout for this order. Card details are handled by Stripe, never by this page.",
      };
    case "Include":
      return { kind: "INCLUDE", summary: `Content included from the partial "${node.path}".` };
    case "Slot":
      return { kind: "SLOT", summary: `The "${node.name}" slot where page content goes in a layout.` };
    case "Pages":
      return { kind: "PAGES", summary: "Navigation generated from the project page list." };
    case "Agent":
      return {
        kind: "AGENT",
        summary: `An agent task "${node.name}": the visitor's own Kelik agent (model brain, screen, mouse and keyboard) works toward the declared goal using only the declared tools, capped steps, risky steps confirmed. Nothing runs from the page itself.`,
      };
    case "Custom":
      return {
        kind: "CUSTOM",
        summary: `A custom-code block "${node.name}" — unverified author HTML/CSS/JS running in a sandboxed iframe (allow-scripts only); Kelik guarantees cover the rest of the page, not this block.`,
      };
    default:
      // Interaction constructs (audit milestone) get a generic
      // summary until that milestone adds their own cases.
      return { kind: node.kind.toUpperCase(), summary: `A ${node.kind} block.` };
  }
}

/* ------------------------------------------------------------------ */
/* Style + contrast                                                    */
/* ------------------------------------------------------------------ */

function manualContrast(page: PageNode, collected: Collected): ContrastPair[] {
  const global = page.style?.props ?? [];
  const rule = (selector: string): Prop[] =>
    page.style?.rules.find((r) => r.selector.toUpperCase() === selector)?.props ?? [];
  const bg = propString(global, "BACKGROUND") ?? "#ffffff";
  const fg = propString(global, "COLOR") ?? "#000000";
  const pairs: ContrastPair[] = [contrastPair("text", fg, bg)];
  if (collected.hasHeading) pairs.push(contrastPair("heading", propString(rule("H1"), "COLOR") ?? fg, bg));
  if (collected.hasLink) pairs.push(contrastPair("link", propString(rule("LINK"), "COLOR") ?? "#0000ee", bg));
  if (collected.hasButton)
    pairs.push(
      contrastPair(
        "button",
        propString(rule("BUTTON"), "COLOR") ?? "#000000",
        propString(rule("BUTTON"), "BACKGROUND") ?? "#efefef",
      ),
    );
  if (collected.hasCode)
    pairs.push(
      contrastPair("code", propString(rule("CODE"), "COLOR") ?? fg, propString(rule("CODE"), "BACKGROUND") ?? "#ffffff"),
    );
  if (collected.hasHeaderBand)
    pairs.push(
      contrastPair(
        "header",
        propString(rule("HEADER"), "COLOR") ?? "#ffffff",
        propString(rule("HEADER"), "BACKGROUND") ?? bg,
      ),
    );
  if (collected.hasSidebar)
    pairs.push(
      contrastPair(
        "sidebar",
        propString(rule("SIDEBAR"), "COLOR") ?? fg,
        propString(rule("SIDEBAR"), "BACKGROUND") ?? "#E7E9EB",
      ),
    );
  return pairs;
}

/** A text colour that passes 4.5:1 on `bg` (black or white, whichever is stronger). */
function passingColour(bg: string): string {
  const black = contrastRatio("#000000", bg) ?? 0;
  const white = contrastRatio("#ffffff", bg) ?? 0;
  return black >= white ? "#000000" : "#FFFFFF";
}

const PAIR_SELECTORS: Record<string, string> = {
  text: "",
  heading: "H1",
  link: "LINK",
  button: "BUTTON",
  "button-dark": "BUTTON",
  code: "CODE",
  header: "HEADER",
  sidebar: "SIDEBAR",
};

/* ------------------------------------------------------------------ */
/* Diagnostic guidance                                                 */
/* ------------------------------------------------------------------ */

const GUIDANCE: Record<string, string> = {
  KL1001: "Add the closing double quote before the end of the line.",
  KL1002: "Remove the unexpected character; sizes and values must be quoted strings, e.g. \"16px\".",
  KL1003: "Use only the escapes \\\" \\\\ and \\n inside strings.",
  KL2001: "Check the line against the grammar (kelik grammar): a required token is missing or misplaced.",
  KL2002: "Close every open block with END (named closers like END BODY are clearest); the diagnostic's fix appends them.",
  KL2003: "Remove the stray END, or add the block it was meant to close.",
  KL2004: "Give the command its quoted string on the same line, e.g. H1 \"Heading\".",
  KL2005: "Make the END name match the innermost open block.",
  KL2006: "Wrap the page in exactly one PAGE ... END PAGE block.",
  KL2007: "Keep one PAGE block per file; move extra content into it or into another file.",
  KL3001: "Use a known command in this position — the message suggests the closest match; kelik grammar lists them all.",
  KL3002: "Add the missing required property to the block (the fix inserts a placeholder — replace it with the real value).",
  KL3003: "Use an http:, https:, mailto:, tel: or relative URL.",
  KL3004: "Use ACTION \"OPEN_CONTACT\" or \"SUBMIT_FORM\"; SUBMIT_FORM only works on a button inside a FORM.",
  KL3005: "Remove the duplicate block; a page has at most one HEAD, STYLE, BODY and SCRIPT.",
  KL3006: "Remove the unknown property, or check its spelling against kelik grammar.",
  KL3007: "Remove the duplicate property line; the first value wins.",
  KL3008: "Use one of TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE, TIME for the INPUT TYPE.",
  KL3009: "Add TITLE \"...\" to HEAD — it is the browser-tab and search-result title.",
  KL3010: "Give the property a value of the right kind (string vs TRUE/FALSE) and within its allowed values.",
  KL3011: "Move the INPUT inside a FORM so it can submit.",
  KL3012: "Add a BODY ... END BODY block with the page content.",
  KL3013: "Rename one INPUT so every NAME produces a unique field id.",
  KL3014: "Add ALT \"...\" describing the image (ALT \"\" only for purely decorative images).",
  KL3015: "Register the plugin in kelik.json, or correct the plugin command name.",
  KL3016: "Update the // kelik: X.Y header to the version you target, or run kelik migrate for guidance.",
  KL3017: "Fix the plugin definition (shape, duplicate command, or a throwing check()).",
  KL3019: "Remove < > { } ; url( or expression( from the style value.",
  KL3020: "Move the command to its proper place: CELL in ROW, ROW in TABLE, SIDEBAR as a direct child of BODY holding H3 and LINK.",
  KL3025: "Fix the layout structure: COLUMNS holds 2–4 DIV/SECTION columns, CAROUSEL holds SLIDE blocks, SLIDE belongs in a CAROUSEL, and only HEADER can be STICKY.",
  KL3026: "Use a valid size: IMAGE RADIUS/WIDTH/HEIGHT and LETTERSPACING take px/em/rem/%; the page-level STYLE WIDTH is a px value between 480px and 1600px.",
  KL3027: "Add BGALT \"…\" next to BACKGROUNDIMAGE so the hero background has an accessible description.",
  KL3021: "Write the budget as a size such as \"20KB\" (decimal units; KiB/MiB are binary).",
  KL3022: "Shrink the largest contributors named in the message (document parts and local files both count toward page weight), add any referenced local file the build could not measure, or raise the BUDGET.",
  KL3023: "The page is close to its budget: trim content or raise the BUDGET before it fails.",
  KL3024: "Set TARGET to \"html\" or \"canvas\".",
  KL3047: "Point the interaction at an element that exists: give the target ID \"...\" (or fix the spelling — the fix suggests the closest id), and remember OPEN/CLOSE only work on a MODAL.",
  KL3048: "Fix the interaction syntax: verbs are TOGGLE, SHOW, HIDE, OPEN, CLOSE, COPY, SHARE; TABS holds TAB blocks, ACCORDION holds ITEM blocks; COUNTDOWN takes an ISO date; SHOWIF belongs inside a FORM.",
  KL3049: "Wire the element up: open the MODAL from a BUTTON with ONCLICK \"OPEN <id>\", or remove the unused ID/MODAL.",
  KL3050: "Reorder the headings so levels descend one at a time (H1, then H2, then H3) — the fix renames the offending heading.",
  KL3051: "Darken the text colour (or lighten the background) until the pair reaches 4.5:1 — the message names a passing colour.",
  KL3052: "Make the tap target at least 44px tall (more PADDING or a larger HEIGHT/SIZE) so it is easy to tap on a phone.",
  KL3053: "Add a MAIN landmark around the page content, and give repeated NAV/HEADER/FOOTER landmarks an ARIA \"...\" label so screen readers can tell them apart.",
  KL3054: "Give the control a real accessible name: visible TEXT, or ARIA \"...\" describing what it does (not \"click here\").",
  KL3055: "Fix the FONT block: SOURCE is a local woff2/woff/ttf/otf file or \"google:Family:400,700\"; WEIGHT is 100-900 or \"variable\".",
  KL3062: "Run kelik assets so the image gets responsive variants in kelik-assets.json; until then the original file is served as-is.",
  KL3077: "Make the RECORD value match its FIELD type (number, date, URL, image path, money, true/false), or change the FIELD type.",
  KL3078: "Add the missing required field to the RECORD (the fix inserts a placeholder — replace it with the real value).",
  KL3079: "Rename the RECORD entry to a declared FIELD name, or declare the field with FIELD.",
  KL3080: "Add FIELD declarations to the DATA block so records and field uses are type-checked.",
  KL3081: "Use one of the declared CHOICE/ENUM values, or add the value to the FIELD declaration.",
  KL3082: "Remove the duplicate field line from the RECORD; each field appears once per record.",
  KL3083: "Make the FILTER value match the field's declared type (status filters take pending, approved, rejected or paid).",
  KL3084: "Give the INPUT a descriptive NAME — it becomes the field's visible label.",
  KL3085: "Self-host or remove the external contributors named in the message, or raise the REQUESTS budget (or RELAXED with a reason).",
  KL3086: "The budget is exceeded but explicitly relaxed; the reason is recorded in the proof. Shrink the page or raise the budget to remove the warning.",
  KL3087: "Write the request budget as a count such as \"3\".",
  KL3088: "Add a reason: BUDGET \"100KB\" RELAXED \"why this page may exceed its budget\".",
  KL3089: "Add SEND \"<destination>\" to the INPUT, naming a DESTINATION declared on the FORM (or \"action\" for the ACTION endpoint).",
  KL3090: "Send the field to a declared DESTINATION (or \"action\"); declare new endpoints with DESTINATION \"name\" \"https://…\".",
  KL3091: "Fix the DESTINATION: names are lowercase slugs (\"action\" is reserved) and endpoints are https URLs or \"web3forms\".",
  KL3092: "Route at least one field to the destination with SEND, or remove the DESTINATION.",
  KL3093: "Use a valid colour: #RGB, #RRGGBB, rgb()/rgba()/hsl()/hsla() with valid components, or a CSS named colour — the fix suggests the nearest valid form.",
  KL3094: "Point the link at a page that exists in the project (the fix suggests the closest page), or add the missing page.",
  KL3095: "The link target could not be verified from this file alone; compile the whole project (kelik build) to check local links, or fix the path.",
  KL3100: "Use a known effect and options: EFFECT PARTICLES, REVEAL, PARALLAX or GRADIENT with the options listed in docs/EFFECTS.md.",
  KL3101: "Fix the effect option value named in the message (count, colour, speed, stagger, depth or angle).",
  KL3102: "Lower the particle COUNT to the budget (160 per effect, 320 per page), or record RELAXED \"reason\" on the effect.",
  KL3103: "The particle budget is exceeded but explicitly relaxed; lower the COUNT to remove the warning.",
  KL3104: "Add a reason: RELAXED \"why this page may exceed the particle budget\".",
  KL3105: "Move the EFFECT line inside the SECTION, HEADER, FOOTER or DIV it decorates.",
  KL3106: "Remove the duplicate EFFECT line; each effect kind appears once per container.",
  KL3107: "Give the effect something to act on (children to reveal, or a background/gradient layer to move), or remove the EFFECT line.",
  KL3108: "Pick gradient colours that keep the text above them readable (the fix suggests a passing shade).",
  KL3109: "Write the COUNTER value as a number (\"9.7\"), DURATION in milliseconds up to 10000, DECIMALS 0-3.",
  KL3110: "Fix the video option named in the message (a video/poster URL, BYTES as a number, LIGHTBOX/ONVIEW as true/false).",
  KL3111: "Compress the video under 6 MB (short, muted, low bitrate) so autoplay stays fast.",
  KL3112: "Write TABS AUTO as an interval in milliseconds between 2000 and 60000, e.g. AUTO \"5000\".",
  KL3113: "Build the wizard with FORM STEPS and at least two STEP blocks, each with fields; the submit button goes in the last STEP; PILLS fields need 2+ OPTIONS.",
  KL3114: "Put MEGA on a NAV with links inside (DIV columns, one FEATURED card); FEATURED only works inside a MEGA NAV.",
  KL3115: "Put the sticky-split on a SECTION with at least two element children — the first sticks, the rest scroll.",
  KL3116: "Keep one CONSENT and one BACKTOTOP per page; PRIVACYURL must be a valid URL.",
  KL3117: "STEPS holds STEP \"Title\" blocks and MOSAIC holds IMAGE tiles; add at least one of each.",
  KL3160: "SHOP holds PRODUCT and DISCOUNT blocks only, each with a quoted SKU/code.",
  KL3161: "Fix the product: NAME and a PRICE like \"12.50\" are required, STOCK is whole units, SKUs are unique.",
  KL3162: "CHECKOUTPRICE must equal PRICE — the price shown is the price charged. Remove CHECKOUTPRICE or make them match.",
  KL3163: "Use a real checkout route: STRIPE https://buy.stripe.com/..., PAYPAL https://paypal.me/..., WHATSAPP international digits, ORDERS an https endpoint. Never put a secret key in source.",
  KL3164: "Add products and at least one checkout route (STRIPE, PAYPAL, WHATSAPP or COD TRUE) so checkout is never a dead button.",
  KL3165: "Each DISCOUNT needs exactly one of PERCENT (1-100) or AMOUNT, with unique codes.",
  KL3166: "Remove the secret key from site config. Secret keys stay in your own backend/hosting environment — a site carries only hosted payment links or publishable keys.",
  KL3167: "Fix the variable product: every ATTRIBUTE needs VALUES, and each VARIATION must choose one value for every attribute, with its own PRICE and whole-unit STOCK.",
  KL3168: "Fix the shipping method: NAME, TYPE flat/free/pickup/weight, money props like \"4.99\", 2-letter country codes, and PERKG on weight methods.",
  KL3169: "Fix the tax setup: TAX needs NAME and a percent RATE like \"20\"; TAXDISPLAY is \"incl\" or \"excl\".",
  KL3170: "Fix the checkout field: LABEL is required, TYPE is text/email/tel/textarea/select/checkbox/date, and select fields need OPTIONS.",
  KL3171: "Fix the display currency: FXRATE keyed by a 3-letter ISO code with SYMBOL and a positive merchant-set RATE.",
  KL3173: "Nothing to fix: the CUSTOM block is sandboxed and unverified by design — review its code yourself, because Kelik guarantees cover the rest of the page, not this block.",
  KL3174: "Remove the secret key or script URL from the CUSTOM code. Sandboxed code still ships in the page; secrets stay in your own backend/hosting environment.",
  KL3175: 'Fix the CUSTOM block: CUSTOM "name", optional HEIGHT "320px" / TITLE "...", INPUT "name" declarations, and exactly one CODE "..." line.',
  KL3172: "Fix the product extra named in the message: sale price below price, whole-gram WEIGHT, known TYPE/TAXSTATUS, real linked SKUs, and downloadable products need a DOWNLOAD file id plus a shop DOWNLOADS endpoint.",
  KL3118: "Give the HOVERREVEAL card exactly one CARDOVERLAY child DIV with the revealed content.",
  KL3119: "Put PEEK on a CAROUSEL: CAROUSEL PEEK (or PEEK \"true\").",
  KL3181: "Put FULLBLEED on a SECTION: FULLBLEED \"true\" (or bare SECTION FULLBLEED); PADDING \"0\" lets the inner content run edge-to-edge too.",
  KL3182: "Put CONTROLS on a CAROUSEL: CONTROLS \"overlay\" for arrows/dots over the slides, CONTROLS \"below\" (default) under them.",
  KL3183: "Fix the global custom CSS named in the message: paste rules directly (no @import or external url()), remove any script URL/markup/secret, and close every brace, bracket, quote and comment. Edit it in Studio under Appearance → Customizer / Global Styles.",
  KL3120: "Add a heading or paragraph for the word-by-word reveal, or drop WORDS for a whole-element reveal.",
  KL3121: "Bind to a table the page declares: add a DATA \"name\" block, or fix the BIND table name.",
  KL3122: "Use a {field} placeholder that matches a FIELD on the bound table, or add the FIELD to the DATA block.",
  KL3123: "Give the live collection a public read route: set kelik.json \"live\" (backend + repo/url), or point \"live.readUrl\" at a public endpoint serving <table>.json.",
  KL3124: "Remove the protected field from the template: live content publishes only public fields (never PRIVATE, ENCRYPTED, OWNER or PASSWORD).",
  KL3125: "Make the collection publicly readable: record the GitHub repository public (REPO \"public\" / kelik db create), or add PUBLIC TRUE to the Supabase/SQL table.",
  KL3126: "Fix the TEMPLATE: give it at least one row node (heading, text, image, link, button, container), keep placeholders in text or URL/SOURCE/ALT-style props, and keep TEMPLATE inside BIND.",
  KL3127: "Write LIVE TRUE/FALSE, and REFRESH as \"0\" or a whole number of seconds from 15 to 3600.",
  KL3128: "Declare FIELDs on the live table so fetched rows can be validated, and add RECORD seeds so the baked snapshot shows real content before the first fetch.",
  KL3129: "Move the BIND outside the FORM: live content renders as page content, not as a form field.",
  KL4001: "Make kelik.json valid JSON.",
  KL4002: "Correct the kelik.json field value named in the message.",
};

function guidanceFor(diagnostic: Diagnostic): string {
  if (diagnostic.fix !== undefined) {
    return `${diagnostic.fix.description}, then run kelik check again to confirm.`;
  }
  const known = GUIDANCE[diagnostic.code];
  if (known !== undefined) return known;
  const meaning = ERROR_CODES.find((e) => e.code === diagnostic.code)?.meaning;
  return meaning !== undefined
    ? `Fix this problem: ${meaning}`
    : "Fix the problem at the reported line, then run kelik check again.";
}

function toExplainDiagnostic(diagnostic: Diagnostic, source?: string): ExplainDiagnostic {
  const out: ExplainDiagnostic = {
    severity: diagnostic.severity,
    code: diagnostic.code,
    message: diagnostic.message,
    line: diagnostic.span.line,
    column: diagnostic.span.column,
    endLine: diagnostic.span.endLine,
    endColumn: diagnostic.span.endColumn,
    guidance: guidanceFor(diagnostic),
  };
  if (diagnostic.fix !== undefined) {
    out.fix = diagnostic.fix;
    // Spec 3.10: show the lines the fix changes ("yours → fixed").
    // Spans into INCLUDE partials point at another source text, so
    // their diff is skipped (renderFixDiff returns null there).
    if (source !== undefined && diagnostic.span.file === undefined) {
      const diff = renderFixDiff(source, diagnostic, "  ");
      if (diff !== null) out.diff = diff;
    }
  }
  if (diagnostic.lang !== undefined) {
    out.lang = diagnostic.lang;
    out.fallback = diagnostic.fallback ?? false;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The explain pipeline                                                */
/* ------------------------------------------------------------------ */

export function explain(source: string, options: ExplainOptions = {}): ExplainReport {
  const lang = options.lang ?? DEFAULT_LANG;
  const file = options.file ?? "<input>";
  const plugins = options.plugins ?? [];

  const resolved = compile(source, {
    target: options.target,
    plugins,
    defaultBudget: options.defaultBudget,
    defaultRequestBudget: options.defaultRequestBudget,
    lang,
    dataRepos: options.dataRepos,
  });
  const ast: ProgramNode | null = resolved.ast;
  const page = ast?.page ?? null;

  const target: Target = resolveTarget(ast, options.target);
  const targetSource: ExplainReport["targetSource"] =
    options.target !== undefined ? "flag" : pageTarget(ast) !== null ? "head" : "default";

  const sizeOf = (t: Target): number | null => {
    const result = compile(source, { target: t, plugins, edit: false, dataRepos: options.dataRepos });
    return result.bytes > 0 ? result.bytes : null;
  };
  const sizes = { html: sizeOf("html"), canvas: sizeOf("canvas") };

  const budgetLimit = (ast !== null ? pageBudgetBytes(ast) : null) ?? options.defaultBudget ?? null;
  const used = sizes[target];
  const budget =
    budgetLimit === null
      ? null
      : { limit: budgetLimit, used, ok: used === null ? null : used <= budgetLimit };
  const requestBudgetLimit =
    (ast !== null ? pageRequestBudget(ast) : null) ?? options.defaultRequestBudget ?? null;
  const requestsUsed = resolved.proof?.requests ?? null;
  const requestBudget =
    requestBudgetLimit === null
      ? null
      : {
          limit: requestBudgetLimit,
          used: requestsUsed,
          ok: requestsUsed === null ? null : requestsUsed <= requestBudgetLimit,
        };

  const headProps = page?.head?.props ?? [];
  const title = propString(headProps, "TITLE") ?? page?.name ?? null;
  const description = propString(headProps, "DESCRIPTION");

  const collected: Collected =
    page !== null
      ? collect(page)
      : {
          outline: [],
          paragraphs: 0,
          words: 0,
          lists: 0,
          listItems: 0,
          tables: [],
          codeBlocks: 0,
          images: [],
          links: [],
          forms: [],
          hasHeading: false,
          hasLink: false,
          hasButton: false,
          hasCode: false,
          hasSidebar: false,
          hasHeaderBand: false,
        };

  const blocks: ExplainBlock[] = (page?.body?.children ?? []).map(summariseBlock);

  const contrastPairs: ContrastPair[] =
    resolved.proof !== null
      ? resolved.proof.a11y.contrast
      : page !== null
        ? manualContrast(page, collected)
        : [];
  const contrast: ExplainContrast[] = contrastPairs.map(([pair, fg, bg, ratio, ok]) => ({
    pair,
    fg,
    bg,
    ratio,
    ok,
  }));

  const styleProps = page?.style?.props ?? [];
  const style: ExplainReport["style"] = {
    background: propString(styleProps, "BACKGROUND"),
    color: propString(styleProps, "COLOR"),
    font: propString(styleProps, "FONT"),
    size: propString(styleProps, "SIZE"),
    rules: (page?.style?.rules ?? []).map((rule) => ({
      selector: rule.selector.toUpperCase(),
      props: Object.fromEntries(
        rule.props.map((p) => [p.name, typeof p.value === "string" ? p.value : String(p.value)]),
      ),
    })),
    contrast,
  };

  /* Checks ------------------------------------------------------- */

  const levels = collected.outline.map((o) => o.level);
  const h1Count = levels.filter((l) => l === 1).length;
  const headingOrderOk = levels.length > 0 && headingsOk(levels);
  let headingDetail: string;
  if (levels.length === 0) {
    headingDetail = "The page has no headings; add an H1 so readers and search engines can find the topic.";
  } else if (levels[0] !== 1) {
    headingDetail = `The first heading is H${levels[0]} ("${excerpt(collected.outline[0]?.text ?? "")}"), not H1.`;
  } else {
    const skipAt = levels.findIndex((l, i) => i > 0 && l > (levels[i - 1] as number) + 1);
    headingDetail =
      skipAt === -1
        ? "Headings descend one level at a time (H1, then H2, then H3)."
        : `H${levels[skipAt - 1]} jumps straight to H${levels[skipAt]} at "${excerpt(collected.outline[skipAt]?.text ?? "")}", skipping a level.`;
  }

  const imagesWithAlt = collected.images.filter((i) => i.alt !== null).length;
  const failingContrast = contrast.filter((c) => c.ok === false);
  const emptyLinks = collected.links.filter((l) => l.emptyText);
  const imagesWithoutWidth = collected.images.filter((i) => i.width === null);
  const formsWithoutSubmit = collected.forms.filter((f) => f.submitLabel === null);
  const emailNotRequired = collected.forms.flatMap((f) =>
    f.fields.filter((field) => field.type === "EMAIL" && !field.required).map((field) => ({ form: f, field })),
  );

  // Spec 3.7: safe-interaction inventory + accessibility report.
  const inventory = ast !== null ? interactionInventory(ast) : null;
  const a11y = ast !== null ? a11yReport(ast) : null;
  const interactionErrors = resolved.diagnostics.filter(
    (d) => d.severity === "error" && (d.code === "KL3047" || d.code === "KL3048"),
  );
  const a11yIssues: ExplainA11yIssue[] = (a11y?.issues ?? []).map((issue) => ({
    severity: issue.severity,
    code: issue.code,
    message: issue.message,
    line: issue.span.line,
  }));
  const a11yErrors = a11yIssues.filter((i) => i.severity === "error").length;
  const a11yWarnings = a11yIssues.length - a11yErrors;

  const checks: ExplainCheck[] = [
    {
      id: "title-present",
      pass: title !== null && title.trim() !== "",
      detail:
        title !== null && title.trim() !== ""
          ? `Title is "${excerpt(title)}".`
          : "No TITLE in HEAD (and no PAGE name to fall back on).",
    },
    {
      id: "description-present",
      pass: description !== null && description.trim() !== "",
      detail:
        description !== null && description.trim() !== ""
          ? `Description is "${excerpt(description)}".`
          : "No DESCRIPTION in HEAD; search engines will invent the snippet.",
    },
    {
      id: "single-h1",
      pass: h1Count === 1,
      detail:
        h1Count === 1
          ? "Exactly one H1."
          : h1Count === 0
            ? "No H1 on the page."
            : `${h1Count} H1 headings; a page should have one main heading.`,
    },
    { id: "heading-order", pass: headingOrderOk, detail: headingDetail },
    {
      id: "alt-coverage",
      pass: imagesWithAlt === collected.images.length,
      detail:
        collected.images.length === 0
          ? "No images on this page."
          : `${imagesWithAlt} of ${collected.images.length} ${plural(collected.images.length, "image has", "images have")} ALT text.`,
    },
    {
      id: "contrast",
      pass: failingContrast.length === 0,
      detail:
        failingContrast.length === 0
          ? "Every measured colour pair meets WCAG 4.5:1."
          : failingContrast
              .map((c) => `${c.pair} text ${c.fg} on ${c.bg} is ${c.ratio}:1 (needs 4.5:1)`)
              .join("; ") + ".",
    },
    {
      id: "link-text",
      pass: emptyLinks.length === 0,
      detail:
        emptyLinks.length === 0
          ? "Every link has visible text."
          : `${emptyLinks.length} ${plural(emptyLinks.length, "link has", "links have")} no TEXT, so the URL itself is shown.`,
    },
    {
      id: "image-dimensions",
      pass: imagesWithoutWidth.length === 0,
      detail:
        collected.images.length === 0
          ? "No images on this page."
          : imagesWithoutWidth.length === 0
            ? "Every image declares a WIDTH."
            : `${imagesWithoutWidth.length} ${plural(imagesWithoutWidth.length, "image has", "images have")} no WIDTH, so the layout can shift while it loads.`,
    },
    {
      id: "form-submit",
      pass: formsWithoutSubmit.length === 0,
      detail:
        collected.forms.length === 0
          ? "No forms on this page."
          : formsWithoutSubmit.length === 0
            ? "Every form has a SUBMIT_FORM button."
            : `${formsWithoutSubmit.length} ${plural(formsWithoutSubmit.length, "form has", "forms have")} no SUBMIT_FORM button.`,
    },
    {
      id: "budget",
      pass: budget === null ? true : budget.ok !== false,
      detail:
        budget === null
          ? `No BUDGET set; html is ${sizes.html === null ? "unknown" : formatBytes(sizes.html)}, canvas is ${sizes.canvas === null ? "unknown" : formatBytes(sizes.canvas)}.`
          : budget.used === null
            ? `BUDGET is ${formatBytes(budget.limit)} but the page does not compile yet, so its size is unknown.`
            : budget.ok
              ? `${formatBytes(budget.used)} of the ${formatBytes(budget.limit)} budget used (${formatBytes(budget.limit - budget.used)} to spare).`
              : `${formatBytes(budget.used)} exceeds the ${formatBytes(budget.limit)} budget by ${formatBytes(budget.used - budget.limit)}.`,
    },
    {
      id: "request-budget",
      pass: requestBudget === null ? true : requestBudget.ok !== false,
      detail:
        requestBudget === null
          ? "No REQUESTS budget set; external requests are counted in the proof but not limited."
          : requestBudget.used === null
            ? `REQUESTS budget is ${requestBudget.limit} but the page does not compile yet, so its request count is unknown.`
            : requestBudget.ok
              ? `${requestBudget.used} of ${requestBudget.limit} external requests used.`
              : `${requestBudget.used} external requests exceed the REQUESTS budget of ${requestBudget.limit}.`,
    },
    {
      id: "mirror",
      pass: true,
      detail:
        target === "canvas"
          ? "Canvas target: the page is indexable via its semantic mirror, whose text is identical to the canvas content and proof-verifiable; ranking equivalence with the html target is under measurement, not claimed."
          : "Html target: native semantic HTML, no mirror needed and no hidden-text risk.",
    },
    {
      id: "interactions",
      pass: interactionErrors.length === 0,
      detail:
        inventory === null || inventory.count === 0
          ? "No safe interactions on this page (no tabs, accordion, modal, countdown, open-hours, toggle, copy, share or conditional fields)."
          : interactionErrors.length === 0
            ? `${inventory.count} interactive ${plural(inventory.count, "element", "elements")} (${inventory.kinds.join(", ")}) — all targets resolve; no arbitrary JavaScript runs.`
            : `${interactionErrors.length} interaction ${plural(interactionErrors.length, "error", "errors")} (KL3047/KL3048) — see Diagnostics.`,
    },
    {
      id: "accessibility",
      pass: a11yErrors === 0,
      detail:
        a11yIssues.length === 0
          ? "No accessibility issues: alt text, heading order, contrast, tap targets, landmarks and accessible names all pass (run kelik a11y for the full report)."
          : `${a11yErrors} ${plural(a11yErrors, "error", "errors")} and ${a11yWarnings} ${plural(a11yWarnings, "warning", "warnings")} — first: ${a11yIssues[0]?.code} ${a11yIssues[0]?.message} (line ${a11yIssues[0]?.line}). Run kelik a11y for fixes.`,
    },
    ...((page?.data ?? []).length === 0
      ? []
      : [
          {
            id: "data-encryption",
            pass: !(page?.data ?? []).some(
              (t) =>
                (propString(t.props, "REPO") ?? "private").toLowerCase() === "public" &&
                t.fields.some((f) => f.private),
            ),
            detail: (() => {
              const tables = page?.data ?? [];
              const privCount = tables.reduce((n, t) => n + t.fields.filter((f) => f.private).length, 0);
              const unsafe = tables.filter(
                (t) =>
                  (propString(t.props, "REPO") ?? "private").toLowerCase() === "public" &&
                  t.fields.some((f) => f.private),
              );
              if (unsafe.length > 0)
                return `Table(s) ${unsafe.map((t) => `"${t.name}"`).join(", ")} declare PRIVATE fields in a public repository — the build fails (KL3033) until the repository is private.`;
              return privCount === 0
                ? "No PRIVATE fields declared; table values are stored as plain JSON in GitHub."
                : `${privCount} PRIVATE ${plural(privCount, "field is", "fields are")} encrypted in the browser (AES-GCM, key from the sign-in password via PBKDF2) before storage; GitHub only ever sees ciphertext.`;
            })(),
          },
        ]),
  ];

  /* Suggestions ---------------------------------------------------- */

  const suggestions: ExplainSuggestion[] = [];
  const add = (suggestion: ExplainSuggestion): void => {
    if (suggestions.length < 5) suggestions.push(suggestion);
  };

  if (page === null) {
    const first = resolved.diagnostics.find((d) => d.severity === "error");
    add({
      id: "fix-errors",
      message: `The file has no readable PAGE block, so there is nothing to walk through yet. ${first !== undefined ? guidanceFor(first) : "Start with a PAGE block."}`,
      fix: 'PAGE "Home"\nBODY\n    H1 "Hello"\nEND BODY\nEND PAGE',
    });
  } else {
    if (title === null || title.trim() === "") {
      add({
        id: "missing-title",
        message:
          "The page has no TITLE, so browsers and search results fall back to a generic name. Add a title that says what the page is.",
        fix: 'HEAD\n    TITLE "Your page title"\nEND HEAD',
      });
    }
    if (description === null || description.trim() === "") {
      add({
        id: "missing-description",
        message:
          "There is no DESCRIPTION, so Google invents the search snippet from page text. A written description is the snippet you control.",
        fix: 'HEAD\n    DESCRIPTION "One sentence that sells this page in search results"\nEND HEAD',
      });
    }
    if (h1Count === 0) {
      add({
        id: "no-h1",
        message:
          "The page has no H1, so its main topic is unclear to readers, screen readers and search engines. Make the main heading an H1.",
        fix: 'H1 "Your main heading"',
      });
    } else if (h1Count > 1) {
      const extra = collected.outline.filter((o) => o.level === 1)[1];
      add({
        id: "multiple-h1",
        message: `The page has ${h1Count} H1 headings; one main heading keeps the outline (and search signals) clear. Demote the extra H1${extra !== undefined ? ` "${excerpt(extra.text)}"` : ""} to H2.`,
        fix: `H2 "${extra !== undefined ? excerpt(extra.text, 40) : "Section heading"}"`,
      });
    } else if (!headingOrderOk) {
      const skipAt = levels.findIndex((l, i) => i > 0 && l > (levels[i - 1] as number) + 1);
      const skipped = skipAt === -1 ? null : collected.outline[skipAt];
      add({
        id: "heading-skip",
        message: `Heading levels skip: ${headingDetail} Screen-reader users navigate by heading level, so levels should descend one at a time.`,
        fix:
          skipped !== null
            ? `H${(levels[skipAt - 1] as number) + 1} "${excerpt(skipped.text, 40)}"`
            : 'H2 "Section heading"',
      });
    }
    if (failingContrast.length > 0) {
      const worst = failingContrast.reduce((a, b) => ((a.ratio ?? 99) <= (b.ratio ?? 99) ? a : b));
      const selector = PAIR_SELECTORS[worst.pair] ?? "";
      const colour = passingColour(worst.bg);
      add({
        id: "low-contrast",
        message: `The ${worst.pair} colour pair ${worst.fg} on ${worst.bg} measures ${worst.ratio}:1, below the WCAG 4.5:1 minimum for body text — some readers will struggle to read it. ${colour} on the same background passes.`,
        fix:
          selector === ""
            ? `STYLE\n    COLOR "${colour}"\nEND STYLE`
            : `STYLE\n    ${selector}\n        COLOR "${colour}"\n    END\nEND STYLE`,
      });
    }
    const firstMissingAlt = collected.images.find((i) => i.alt === null);
    if (firstMissingAlt !== undefined) {
      add({
        id: "missing-alt",
        message: `The image ${firstMissingAlt.source} has no ALT text, so screen readers and search engines cannot tell what it shows. Describe it (or ALT "" if purely decorative).`,
        fix: `IMAGE\n    SOURCE "${firstMissingAlt.source}"\n    ALT "Describe this image"\nEND`,
      });
    }
    if (imagesWithoutWidth.length > 0) {
      const image = imagesWithoutWidth[0] as ExplainImage;
      add({
        id: "image-no-width",
        message: `The image ${image.source} declares no WIDTH, so the page layout shifts when it loads. Reserving its width keeps text still.`,
        fix: `IMAGE\n    SOURCE "${image.source}"\n    ALT "${image.alt ?? "Describe this image"}"\n    WIDTH "600px"\nEND`,
      });
    }
    if (emptyLinks.length > 0) {
      const link = emptyLinks[0] as ExplainLink;
      add({
        id: "empty-link-text",
        message: `A link to ${link.url} has no TEXT, so visitors see a raw URL and screen readers announce the address. Give it words that say where it goes.`,
        fix: `LINK\n    TEXT "Describe the destination"\n    URL "${link.url}"\nEND`,
      });
    }
    if (emailNotRequired.length > 0) {
      const { field } = emailNotRequired[0] as { form: ExplainForm; field: ExplainField };
      add({
        id: "form-email-not-required",
        message: `The email field "${field.name}" is not REQUIRED, so the form can be submitted with no way to reply. Mark it required.`,
        fix: `INPUT\n    TYPE "EMAIL"\n    NAME "${field.name}"\n    REQUIRED TRUE\nEND`,
      });
    }
    if (formsWithoutSubmit.length > 0) {
      add({
        id: "form-no-submit",
        message:
          "A form has no SUBMIT_FORM button, so visitors cannot send it. Add a submit button inside the form.",
        fix: 'BUTTON\n    TEXT "Submit"\n    ACTION "SUBMIT_FORM"\nEND',
      });
    }
    if (budget !== null && budget.used !== null && budget.ok === false) {
      const raisedKb = Math.ceil(budget.used / 5000) * 5;
      add({
        id: "over-budget",
        message: `The ${target} output is ${formatBytes(budget.used)}, over the ${formatBytes(budget.limit)} budget by ${formatBytes(budget.used - budget.limit)}. Largest contributors: ${largestContributors(resolved.parts)}. Trim those, or raise the budget deliberately.`,
        fix: `HEAD\n    BUDGET "${raisedKb}KB"\nEND HEAD`,
      });
    } else if (budget !== null && budget.used !== null && budget.used >= budget.limit * 0.9) {
      const raisedKb = Math.ceil(budget.used / 5000) * 5 + 5;
      add({
        id: "near-budget",
        message: `The ${target} output uses ${formatBytes(budget.used)} of its ${formatBytes(budget.limit)} budget — only ${formatBytes(budget.limit - budget.used)} of headroom. One more section will break the budget; trim now or raise it deliberately.`,
        fix: `HEAD\n    BUDGET "${raisedKb}KB"\nEND HEAD`,
      });
    }
    const seoCritical =
      description !== null &&
      description.trim() !== "" &&
      collected.outline.length >= 2 &&
      collected.paragraphs >= 2;
    if (target === "canvas" && seoCritical) {
      add({
        id: "canvas-for-seo",
        message:
          "This page looks SEO-critical (a written description, a heading outline and real paragraphs) but targets canvas. Canvas pages are indexable via the mirror, but ranking equivalence with html is under measurement — the html target is the safe choice when search matters.",
        fix: 'HEAD\n    TARGET "html"\nEND HEAD',
      });
    }
  }

  return {
    file,
    title,
    description,
    target,
    targetSource,
    edit: pageEditEnabled(ast),
    sizes,
    budget,
    requestBudget,
    outline: collected.outline,
    blocks,
    stats: {
      paragraphs: collected.paragraphs,
      words: collected.words,
      readingTimeMinutes: Math.max(1, Math.round(collected.words / 200)),
      lists: collected.lists,
      listItems: collected.listItems,
      tables: collected.tables,
      codeBlocks: collected.codeBlocks,
      images: collected.images.length,
    },
    forms: collected.forms,
    data: {
      account: page?.account !== null && page?.account !== undefined,
      tables: (page?.data ?? []).map((table) => ({
        name: table.name,
        repo: table.repo,
        visibility: (propString(table.props, "REPO") ?? "private").toLowerCase(),
        submit: (propString(table.props, "SUBMIT") ?? "direct").toLowerCase(),
        fields: table.fields.map((f) => ({
          name: f.name,
          type: f.type,
          private: f.private,
          required: f.required,
        })),
      })),
    },
    links: {
      internal: collected.links.filter((l) => !l.external).length,
      external: collected.links.filter((l) => l.external).length,
      items: collected.links,
    },
    images: collected.images,
    style,
    interactions: {
      kinds: inventory?.kinds ?? [],
      count: inventory?.count ?? 0,
      ids: (inventory?.ids ?? []).map((d) => d.id),
    },
    accessibility: { errors: a11yErrors, warnings: a11yWarnings, issues: a11yIssues },
    checks,
    suggestions,
    diagnostics: resolved.diagnostics.map((d) => toExplainDiagnostic(d, source)),
    lang,
  };
}

/* ------------------------------------------------------------------ */
/* Human rendering                                                     */
/* ------------------------------------------------------------------ */

function targetWhy(report: ExplainReport): string {
  const origin =
    report.targetSource === "flag"
      ? "chosen by --target"
      : report.targetSource === "head"
        ? 'pinned by HEAD TARGET'
        : "the default";
  return report.target === "html"
    ? `html (${origin}: native semantics, smallest output, recommended for SEO-critical pages)`
    : `canvas (${origin}: identical compiler-controlled rendering; indexable via mirror, ranking equivalence under measurement)`;
}

export function renderExplainText(report: ExplainReport): string {
  const lang = report.lang;
  const lines: string[] = [];
  const heading = (id: string): void => {
    lines.push("", `## ${tr(lang, id)}`, "");
  };

  lines.push(`# ${tr(lang, "explain.title", { file: report.file })}`);

  heading("explain.pageSummary");
  lines.push(`- Title: ${report.title === null ? "(no title)" : `"${report.title}"`}`);
  lines.push(
    `- Description: ${report.description === null || report.description.trim() === "" ? tr(lang, "explain.noDescription") : `"${report.description}"`}`,
  );
  lines.push(`- Target: ${targetWhy(report)}`);
  if (report.edit) {
    lines.push("- Edit mode: on (HEAD EDIT TRUE) — compiles emit an editable canvas page.");
  }
  if (report.budget === null) {
    lines.push(
      `- Sizes: html ${report.sizes.html === null ? "does not compile yet" : formatBytes(report.sizes.html)}, canvas ${report.sizes.canvas === null ? "does not compile yet" : formatBytes(report.sizes.canvas)} (no BUDGET set).`,
    );
  } else if (report.budget.used === null) {
    lines.push(`- Budget: ${formatBytes(report.budget.limit)} set, but the page does not compile yet.`);
  } else {
    lines.push(
      `- Budget: ${formatBytes(report.budget.used)} of ${formatBytes(report.budget.limit)} used — ${report.budget.ok ? "within budget" : "OVER BUDGET"} (${report.budget.ok ? `${formatBytes(report.budget.limit - report.budget.used)} to spare` : `${formatBytes(report.budget.used - report.budget.limit)} over`}). Sizes: html ${report.sizes.html === null ? "n/a" : formatBytes(report.sizes.html)}, canvas ${report.sizes.canvas === null ? "n/a" : formatBytes(report.sizes.canvas)}.`,
    );
  }
  lines.push(
    `- Reading: ${report.stats.paragraphs} ${plural(report.stats.paragraphs, "paragraph", "paragraphs")}, about ${report.stats.words} words — roughly ${report.stats.readingTimeMinutes} ${plural(report.stats.readingTimeMinutes, "minute", "minutes")} to read.`,
  );

  heading("explain.structure");
  if (report.blocks.length === 0) {
    lines.push("The page body is empty (or could not be read).");
  } else {
    for (const block of report.blocks) lines.push(`- ${block.summary}`);
  }
  const extras: string[] = [];
  if (report.stats.lists > 0)
    extras.push(`${report.stats.lists} ${plural(report.stats.lists, "list", "lists")} (${report.stats.listItems} items)`);
  for (const table of report.stats.tables) extras.push(`a table of ${table.rows} rows × ${table.cols} columns`);
  if (report.stats.codeBlocks > 0)
    extras.push(`${report.stats.codeBlocks} code ${plural(report.stats.codeBlocks, "block", "blocks")}`);
  if (report.stats.images > 0) extras.push(`${report.stats.images} ${plural(report.stats.images, "image", "images")}`);
  if (extras.length > 0) lines.push(`- In total: ${extras.join(", ")}.`);

  heading("explain.outline");
  if (report.outline.length === 0) {
    lines.push(tr(lang, "explain.noHeadings"));
  } else {
    for (const entry of report.outline) {
      lines.push(`${"  ".repeat(entry.level - 1)}- H${entry.level} ${entry.text}`);
    }
  }

  heading("explain.forms");
  if (report.forms.length === 0) {
    lines.push(tr(lang, "explain.noForms"));
  } else {
    report.forms.forEach((form, i) => {
      lines.push(`- Form ${i + 1}${form.title === null ? "" : ` "${form.title}"`}:`);
      for (const field of form.fields) {
        lines.push(`  - ${field.name} (${field.type}${field.required ? ", required" : ", optional"})`);
      }
      lines.push(
        `  - Submit button: ${form.submitLabel === null ? "none — the form cannot be sent" : `"${form.submitLabel}"`}`,
      );
    });
  }

  if (report.data.tables.length > 0) {
    heading("explain.data");
    lines.push(
      report.data.account
        ? "- Sign-in: GitHub (ACCOUNT block) — visitors sign in with a GitHub token and a password; the token stays in their browser, encrypted."
        : "- Sign-in: none declared (no ACCOUNT block) — public-repository reads and Pull-Request submissions only.",
    );
    for (const table of report.data.tables) {
      const priv = table.fields.filter((f) => f.private).map((f) => f.name);
      lines.push(
        `- Table "${table.name}" in ${table.repo ?? "(no repository)"} (${table.visibility} repository, submissions: ${table.submit}): ${table.fields.map((f) => `${f.name} ${f.type}${f.private ? " PRIVATE" : ""}${f.required ? " REQUIRED" : ""}`).join(", ")}.`,
      );
      lines.push(
        priv.length > 0
          ? `  - PRIVATE fields (${priv.join(", ")}) are encrypted in the browser (AES-GCM, password-derived key) before anything is stored on GitHub.`
          : "  - No PRIVATE fields: values are stored as plain JSON in the repository.",
      );
    }
  }

  heading("explain.links");
  if (report.links.items.length === 0) {
    lines.push(tr(lang, "explain.noLinks"));
  } else {
    lines.push(`- ${report.links.internal} internal, ${report.links.external} external.`);
    for (const link of report.links.items) {
      const flags = [
        link.external ? "external" : "internal",
        ...(link.emptyText ? ["no link text"] : []),
        ...(link.duplicate ? ["duplicate"] : []),
      ];
      lines.push(`- "${link.text === "" ? link.url : link.text}" → ${link.url} (${flags.join(", ")})`);
    }
  }

  heading("explain.style");
  const styleBits: string[] = [];
  if (report.style.background !== null) styleBits.push(`background ${report.style.background}`);
  if (report.style.color !== null) styleBits.push(`text ${report.style.color}`);
  if (report.style.font !== null) styleBits.push(`font ${report.style.font}`);
  if (report.style.size !== null) styleBits.push(`base size ${report.style.size}`);
  lines.push(
    styleBits.length > 0
      ? `- Theme: ${styleBits.join(", ")}.`
      : "- Theme: compiler defaults (black text on white, system font).",
  );
  for (const rule of report.style.rules) {
    const props = Object.entries(rule.props)
      .map(([k, v]) => `${k.toLowerCase()} ${v}`)
      .join(", ");
    lines.push(`- ${rule.selector}: ${props}.`);
  }
  for (const pair of report.style.contrast) {
    lines.push(
      `- Contrast (${pair.pair}): ${pair.fg} on ${pair.bg} = ${pair.ratio === null ? "unknown" : `${pair.ratio}:1`} ${pair.ok === null ? "(not measurable)" : pair.ok ? "(passes 4.5:1)" : "(FAILS 4.5:1)"}.`,
    );
  }

  heading("explain.interactions");
  if (report.interactions.count === 0) {
    lines.push("- None: this page ships no interaction runtime.");
  } else {
    lines.push(
      `- ${report.interactions.count} interactive ${plural(report.interactions.count, "element", "elements")}: ${report.interactions.kinds.join(", ")}.`,
    );
    if (report.interactions.ids.length > 0) {
      lines.push(`- Element ids: ${report.interactions.ids.join(", ")}.`);
    }
    lines.push(
      "- Safety: interactions are declarative (TOGGLE/SHOW/HIDE/OPEN/CLOSE/COPY/SHARE, tabs, accordion, modal, countdown, open-hours, conditional fields) compiled to a fixed runtime — no author JavaScript ever runs, and all content stays in the HTML source / canvas mirror.",
    );
  }

  heading("explain.accessibility");
  if (report.accessibility.issues.length === 0) {
    lines.push("- No issues: alt text, heading order, contrast, tap targets, landmarks and accessible names pass.");
  } else {
    lines.push(
      `- ${report.accessibility.errors} ${plural(report.accessibility.errors, "error", "errors")}, ${report.accessibility.warnings} ${plural(report.accessibility.warnings, "warning", "warnings")} (run kelik a11y for the full report with fixes):`,
    );
    for (const issue of report.accessibility.issues) {
      lines.push(`  - ${issue.severity} ${issue.code} (line ${issue.line}): ${issue.message}`);
    }
  }

  heading("explain.checks");
  for (const check of report.checks) {
    lines.push(`- ${check.pass ? "PASS" : "FAIL"} ${check.id}: ${check.detail}`);
  }

  heading("explain.suggestions");
  if (report.suggestions.length === 0) {
    lines.push(tr(lang, "explain.noSuggestions"));
  } else {
    report.suggestions.forEach((suggestion, i) => {
      lines.push(`${i + 1}. ${suggestion.message}`);
      lines.push("   Fix:");
      for (const fixLine of suggestion.fix.split("\n")) lines.push(`     ${fixLine}`);
    });
  }

  heading("explain.diagnostics");
  if (report.diagnostics.length === 0) {
    lines.push(tr(lang, "explain.noDiagnostics"));
  } else {
    for (const diagnostic of report.diagnostics) {
      lines.push(
        `- ${diagnostic.severity} ${diagnostic.code} (line ${diagnostic.line}): ${diagnostic.message}`,
      );
      lines.push(`  ${tr(lang, "explain.whatToDo")}: ${diagnostic.guidance}`);
      if (diagnostic.diff !== undefined) lines.push(diagnostic.diff);
    }
  }

  return `${lines.join("\n")}\n`;
}
