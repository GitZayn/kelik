/**
 * Kelik Client Editor — edit application (spec 3.11, docs/EDITOR.md).
 *
 * Every client edit is applied by mutating the parsed AST and
 * re-printing with the canonical printer. Client values are NEVER
 * concatenated into source text, so a value containing quotes,
 * newlines or grammar keywords (`END PAGE`, `SCRIPT`, …) can only
 * ever become string data — the printer escapes it. This is the
 * editor's source-injection defence (docs/EDITOR-SECURITY.md §2),
 * proven by fuzz tests in tests/editor-security.test.ts.
 *
 * URL-bearing values (URL / SOURCE props, BUSINESS URL, DATA URL
 * fields) are validated against an allowlist before they reach the
 * AST: http, https, mailto, tel, or a relative path. `javascript:`,
 * `data:` and friends are rejected with a coded EditorError.
 */

import { parse } from "../parser.js";
import { print } from "../printer.js";
import type {
  BodyNode,
  DataNode,
  DataRecordNode,
  ProgramNode,
  Prop,
  SourceSpan,
} from "../ast.js";
import { bodyChildren, resolveNodePath } from "./model.js";

const FALLBACK_SPAN: SourceSpan = { line: 1, column: 1, endLine: 1, endColumn: 1 };

/** A rejected edit, with a stable code the UI maps to plain language. */
export class EditorError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* URL validation                                                      */
/* ------------------------------------------------------------------ */

const ALLOWED_URL_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * Validate a client-supplied URL. Returns the value unchanged when
 * allowed; throws EditorError("KE-URL") otherwise. Relative paths
 * (no scheme) and in-page anchors are allowed; protocol-relative
 * `//host` URLs are rejected (they inherit the page scheme and
 * bypass scheme review).
 */
export function validateUrl(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") throw new EditorError("KE-URL", "The link is empty.");
  if (trimmed.startsWith("//")) {
    throw new EditorError("KE-URL", "Links starting with // are not allowed — use the full https:// address.");
  }
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch) {
    const scheme = `${(schemeMatch[1] as string).toLowerCase()}:`;
    if (!ALLOWED_URL_SCHEMES.has(scheme)) {
      throw new EditorError(
        "KE-URL",
        `Links starting with "${scheme}" are not allowed. Use https://, mailto:, tel: or a page on this site.`,
      );
    }
  }
  // Control characters / whitespace inside a URL can smuggle a
  // scheme past naive parsers ("java\tscript:"); reject outright.
  if (/^tel:/i.test(trimmed)) return trimmed.replace(/\s+/g, "");
  if (/[\u0000-\u0020\u007f]/.test(trimmed)) {
    throw new EditorError("KE-URL", "The link contains spaces or hidden characters — please paste it again.");
  }
  return trimmed;
}

const URL_FIELDS = new Set(["URL", "SOURCE", "HREF"]);

/* ------------------------------------------------------------------ */
/* AST helpers                                                         */
/* ------------------------------------------------------------------ */

function parseOrThrow(source: string): ProgramNode {
  const { ast, diagnostics } = parse(source);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (ast === null || ast.page === null || errors.length > 0) {
    throw new EditorError("KE-PARSE", errors[0]?.message ?? "This page could not be read.");
  }
  return ast;
}

function upsertProp(props: Prop[], name: string, value: string, span: SourceSpan): void {
  const existing = props.find((p) => p.name === name);
  if (value === "") {
    const at = props.findIndex((p) => p.name === name);
    if (at !== -1) props.splice(at, 1);
    return;
  }
  if (existing !== undefined) {
    existing.value = value;
    delete existing.token;
    return;
  }
  props.push({ name, value, span });
}

/* ------------------------------------------------------------------ */
/* Text / prop / component-value edits                                 */
/* ------------------------------------------------------------------ */

export interface TextEdit {
  section: number;
  /** `<nodePath>#<field>` from the model. */
  path: string;
  value: string;
}

/**
 * Apply one text edit to a page source. Returns the new source.
 * The value is stored as AST data and printed with proper Kelik
 * escaping — it cannot break out into grammar.
 */
export function applyTextEdit(source: string, edit: TextEdit): string {
  const ast = parseOrThrow(source);
  const section = bodyChildren(ast)[edit.section];
  if (section === undefined) {
    throw new EditorError("KE-PATH", `Section ${edit.section} does not exist on this page.`);
  }
  const hashAt = edit.path.lastIndexOf("#");
  if (hashAt === -1) throw new EditorError("KE-PATH", `Malformed edit path "${edit.path}".`);
  const node = resolveNodePath(section, edit.path.slice(0, hashAt));
  const field = edit.path.slice(hashAt + 1);

  if (field.startsWith("prop:")) {
    const name = field.slice("prop:".length);
    const withProps = node as { props?: Prop[] };
    if (!Array.isArray(withProps.props)) {
      throw new EditorError("KE-PATH", `This item has no ${name} setting to edit.`);
    }
    const value = URL_FIELDS.has(name) ? validateUrl(edit.value) : edit.value;
    upsertProp(withProps.props, name, value, node.span ?? FALLBACK_SPAN);
    return print(ast);
  }

  if (field.startsWith("use:")) {
    const name = field.slice("use:".length);
    if (node.kind !== "Use") {
      throw new EditorError("KE-PATH", "This item is not a component value.");
    }
    const value = URL_FIELDS.has(name.toUpperCase()) ? validateUrl(edit.value) : edit.value;
    upsertProp(node.values, name, value, node.span ?? FALLBACK_SPAN);
    return print(ast);
  }

  if (field !== "text") throw new EditorError("KE-PATH", `Unknown edit field "${field}".`);

  switch (node.kind) {
    case "Leaf":
      node.text = edit.value;
      break;
    case "Form":
      node.title = edit.value;
      break;
    case "Tab":
      node.label = edit.value;
      break;
    case "AccordionItem":
      node.title = edit.value;
      break;
    case "Call":
    case "PayButton":
      node.label = edit.value;
      break;
    case "Plugin":
      node.text = edit.value;
      break;
    case "Link":
    case "Button":
    case "Input":
    case "Video":
    case "Slide": {
      if (node.text !== null && node.text !== undefined) node.text = edit.value;
      else upsertProp(node.props, "TEXT", edit.value, node.span ?? FALLBACK_SPAN);
      break;
    }
    default:
      throw new EditorError("KE-PATH", `Items of type ${node.kind} cannot be edited as text.`);
  }
  return print(ast);
}

/* ------------------------------------------------------------------ */
/* DATA record edits                                                   */
/* ------------------------------------------------------------------ */

export type RecordOp =
  | { op: "add"; values: Record<string, string> }
  | { op: "update"; index: number; values: Record<string, string> }
  | { op: "remove"; index: number };

function findTable(ast: ProgramNode, tableName: string): DataNode {
  const table = ast.page?.data.find((t) => t.name === tableName);
  if (!table) throw new EditorError("KE-DATA", `The list "${tableName}" does not exist.`);
  return table;
}

/**
 * Validate one record against the table schema (server-side mirror
 * of the compiler's 3.10 typed-DATA checks — the panel's own checks
 * are never trusted). Throws EditorError with a plain message.
 */
export function validateRecord(table: DataNode, values: Record<string, string>): void {
  for (const field of table.fields) {
    const raw = values[field.name];
    const value = raw === undefined ? "" : raw.trim();
    if (field.required && value === "") {
      throw new EditorError("KE-DATA", `"${field.name}" needs a value.`);
    }
    if (value === "") continue;
    switch (field.type) {
      case "NUMBER":
      case "MONEY":
        if (!/^-?\d+(\.\d+)?$/.test(value)) {
          throw new EditorError(
            "KE-DATA",
            field.type === "MONEY"
              ? `This price needs a number like 38 or 38.50 — "${value}" is not a number.`
              : `"${field.name}" needs a number like 12 — "${value}" is not a number.`,
          );
        }
        break;
      case "EMAIL":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          throw new EditorError("KE-DATA", `"${value}" does not look like an email address.`);
        }
        break;
      case "TEL":
        if (!/^[+()\-.\s\d]{5,}$/.test(value)) {
          throw new EditorError("KE-DATA", `"${value}" does not look like a phone number.`);
        }
        break;
      case "DATE":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
          throw new EditorError("KE-DATA", `"${field.name}" needs a date like 2026-12-25.`);
        }
        break;
      case "BOOL":
        if (value !== "TRUE" && value !== "FALSE") {
          throw new EditorError("KE-DATA", `"${field.name}" must be TRUE or FALSE.`);
        }
        break;
      case "CHOICE":
        if (field.choices && !field.choices.includes(value)) {
          throw new EditorError(
            "KE-DATA",
            `"${field.name}" must be one of: ${field.choices.join(", ")}.`,
          );
        }
        break;
      case "URL":
      case "IMAGE":
        validateUrl(value);
        break;
      default:
        break;
    }
  }
  for (const key of Object.keys(values)) {
    if (!table.fields.some((f) => f.name === key)) {
      throw new EditorError("KE-DATA", `"${key}" is not a field of this list.`);
    }
  }
}

function toRecord(table: DataNode, values: Record<string, string>): DataRecordNode {
  const record: DataRecordNode = { values: [], span: table.span };
  for (const field of table.fields) {
    const raw = values[field.name];
    if (raw === undefined || raw.trim() === "") continue;
    const value = field.type === "BOOL" ? raw.trim() === "TRUE" : raw.trim();
    record.values.push({
      name: field.name,
      value,
      span: table.span,
      nameSpan: table.span,
      valueSpan: table.span,
    });
  }
  return record;
}

/** Apply a RECORD add/update/remove to the page declaring the table. */
export function applyRecordOp(source: string, tableName: string, op: RecordOp): string {
  const ast = parseOrThrow(source);
  const table = findTable(ast, tableName);
  if (op.op === "add") {
    validateRecord(table, op.values);
    table.records.push(toRecord(table, op.values));
  } else if (op.op === "update") {
    if (table.records[op.index] === undefined) {
      throw new EditorError("KE-DATA", `Row ${op.index + 1} does not exist.`);
    }
    validateRecord(table, op.values);
    table.records[op.index] = toRecord(table, op.values);
  } else {
    if (table.records[op.index] === undefined) {
      throw new EditorError("KE-DATA", `Row ${op.index + 1} does not exist.`);
    }
    table.records.splice(op.index, 1);
  }
  return print(ast);
}

/* ------------------------------------------------------------------ */
/* BUSINESS settings + tokens                                          */
/* ------------------------------------------------------------------ */

/** BUSINESS props the settings form may edit. */
export const BUSINESS_EDITABLE = new Set([
  "NAME",
  "PHONE",
  "EMAIL",
  "HOURS",
  "AREA",
  "URL",
  "TYPE",
  "ADDRESS",
  "PRICERANGE",
]);

export function applyBusinessEdit(source: string, name: string, value: string): string {
  const upper = name.toUpperCase();
  if (!BUSINESS_EDITABLE.has(upper)) {
    throw new EditorError("KE-SETTINGS", `"${name}" cannot be changed here.`);
  }
  const ast = parseOrThrow(source);
  if (ast.page === null) throw new EditorError("KE-PARSE", "This page could not be read.");
  if (ast.page.business === null) {
    ast.page.business = { kind: "Business", props: [], span: FALLBACK_SPAN };
  }
  const checked = upper === "URL" ? validateUrl(value) : value;
  if (upper === "EMAIL" && checked.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(checked.trim())) {
    throw new EditorError("KE-SETTINGS", `"${value}" does not look like an email address.`);
  }
  upsertProp(ast.page.business.props, upper, checked, ast.page.business.span);
  return print(ast);
}

/** Validate a design-token value (colour tokens must be real colours). */
export function validateTokenValue(name: string, value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") throw new EditorError("KE-TOKEN", `The colour "${name}" is empty.`);
  const isColour =
    /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed) ||
    /^(?:rgb|rgba|hsl|hsla)\([\d\s.,%/]+\)$/.test(trimmed) ||
    /^[a-zA-Z]+$/.test(trimmed) ||
    /^linear-gradient\(.+\)$/.test(trimmed) ||
    /^radial-gradient\(.+\)$/.test(trimmed);
  if (!isColour) {
    throw new EditorError("KE-TOKEN", `"${value}" is not a colour the site can use. Pick a colour with the colour picker.`);
  }
  // Gradient stops could smuggle url() — reject any url( anywhere.
  if (/url\s*\(/i.test(trimmed) || /expression\s*\(/i.test(trimmed)) {
    throw new EditorError("KE-TOKEN", "Colours cannot contain url() or expression().");
  }
  return trimmed;
}
