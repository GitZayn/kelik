/**
 * Kelik Data (spec 3.3) — schema model shared by the compiler, the
 * generated runtime, the CLI and the tests.
 *
 * A DATA table is stored in its GitHub repository as two files:
 *   schema.json       — every table's fields (written by `kelik db`)
 *   data/<table>.json — the records
 *
 * PRIVATE field values are stored as AES-GCM ciphertext objects
 * ({ k: "aes-gcm", iv, ct }); everything else is plain JSON. The
 * compiler enforces that PRIVATE fields never target a public
 * repository (KL3033) and the runtime re-checks the repository's
 * real visibility before writing.
 */

import { getProp, type DataNode, type DataViewNode, type PageNode } from "../ast.js";
import { sha256 } from "../proof.js";

export interface DataFieldSchema {
  name: string;
  type: string;
  private: boolean;
  required: boolean;
}

export interface DataTableSchema {
  name: string;
  repo: string;
  visibility: "private" | "public";
  submit: "direct" | "pr";
  fields: DataFieldSchema[];
}

/** One stored record. PRIVATE values are ciphertext objects once sealed. */
export interface DataRecord {
  id: string;
  created: string;
  updated: string;
  fields: Record<string, unknown>;
}

export interface TableFile {
  kelikData: 1;
  table: string;
  records: DataRecord[];
}

export interface EncryptedValue {
  k: "aes-gcm";
  iv: string;
  ct: string;
}

export function isEncryptedValue(value: unknown): value is EncryptedValue {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as EncryptedValue).k === "aes-gcm" &&
    typeof (value as EncryptedValue).iv === "string" &&
    typeof (value as EncryptedValue).ct === "string"
  );
}

/**
 * Static text of the generated data panels. These strings are the
 * ONLY data-related text in the proof/mirror token stream: dynamic
 * records are never claimed as static content. The HTML renderer,
 * the canvas mirror and the AST token walker all read them from
 * here so the three can never drift apart.
 */
export const DATA_STRINGS = {
  noteTable: "Records load live from GitHub. Private fields stay locked until you sign in.",
  noteFormDirect: "This form saves your entry to GitHub. Private fields are encrypted before they are stored.",
  noteFormPr: "Submissions are reviewed by the owner before they appear.",
  loading: "Loading records…",
  submitDefault: "Submit",
  addRecord: "Add record",
  locked: "Locked",
  offline: "Offline — showing last synced records.",
  signInToView: "Sign in to view these records.",
  noRecords: "No records yet.",
} as const;

/** "first_name" → "First name"; "phone" → "Phone". */
export function labelFor(fieldName: string): string {
  const spaced = fieldName.replace(/[_-]+/g, " ").trim();
  return spaced === "" ? fieldName : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Default DATATABLE/DATAFORM heading when no TITLE prop is given. */
export function defaultTitle(tableName: string): string {
  return labelFor(tableName);
}

export function dataViewTitle(view: DataViewNode): string {
  const title = getProp(view.props, "TITLE");
  return title !== undefined && typeof title.value === "string" && title.value.trim() !== ""
    ? title.value
    : defaultTitle(view.table);
}

/** Effective SUBMIT mode: view prop, else table prop, else "direct". */
export function effectiveSubmitMode(view: DataViewNode, table: DataTableSchema | undefined): "direct" | "pr" {
  const own = getProp(view.props, "SUBMIT");
  if (own !== undefined && typeof own.value === "string") {
    return own.value.trim().toLowerCase() === "pr" ? "pr" : "direct";
  }
  return table?.submit ?? "direct";
}

export function dataViewEditable(view: DataViewNode): boolean {
  const prop = getProp(view.props, "EDITABLE");
  return (
    prop?.value === true ||
    (typeof prop?.value === "string" && prop.value.trim().toUpperCase() === "TRUE")
  );
}

export function dataFormButton(view: DataViewNode): string {
  const button = getProp(view.props, "BUTTON");
  return button !== undefined && typeof button.value === "string" && button.value.trim() !== ""
    ? button.value
    : DATA_STRINGS.submitDefault;
}

/**
 * The static visible-text tokens of a data view, in render order:
 * heading, note, field labels, then the submit button (form) or the
 * loading line (table). Renderers emit exactly this text; token
 * walkers push exactly this list.
 */
export function dataViewLabels(view: DataViewNode, table: DataTableSchema | undefined): string[] {
  const labels: string[] = [dataViewTitle(view)];
  if (view.kind === "DataTable") {
    labels.push(DATA_STRINGS.noteTable);
  } else {
    labels.push(effectiveSubmitMode(view, table) === "pr" ? DATA_STRINGS.noteFormPr : DATA_STRINGS.noteFormDirect);
  }
  for (const field of table?.fields ?? []) labels.push(labelFor(field.name));
  if (view.kind === "DataForm") labels.push(dataFormButton(view));
  else labels.push(DATA_STRINGS.loading);
  return labels;
}

/** Extract the data schema from a page AST (declaration order). */
export function extractDataSchema(page: PageNode): DataTableSchema[] {
  return page.data.map((table: DataNode) => {
    const repoProp = getProp(table.props, "REPO");
    const submitProp = getProp(table.props, "SUBMIT");
    return {
      name: table.name,
      repo: table.repo ?? "",
      visibility:
        typeof repoProp?.value === "string" && repoProp.value.trim().toLowerCase() === "public"
          ? "public"
          : "private",
      submit:
        typeof submitProp?.value === "string" && submitProp.value.trim().toLowerCase() === "pr"
          ? "pr"
          : "direct",
      fields: table.fields.map((f) => ({
        name: f.name,
        type: f.type.toUpperCase(),
        private: f.private,
        required: f.required,
      })),
    };
  });
}

export function dataSchemaByName(tables: DataTableSchema[]): Map<string, DataTableSchema> {
  return new Map(tables.map((t) => [t.name, t]));
}

/** Stable JSON: object keys sorted recursively, arrays kept in order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The schema object hashed into the proof record and written to schema.json. */
export function tableSchemaObject(table: DataTableSchema): Record<string, unknown> {
  return {
    fields: table.fields.map((f) => ({
      name: f.name,
      type: f.type,
      private: f.private,
      required: f.required,
    })),
    submit: table.submit,
    visibility: table.visibility,
  };
}

export function tableSchemaHash(table: DataTableSchema): string {
  return sha256(canonicalJson(tableSchemaObject(table)));
}

/** The proof-record data claim for a set of tables (spec 3.3). */
export function proofDataClaim(tables: DataTableSchema[]): { tables: { name: string; repo: string; schema: string; priv: number; submit: "direct" | "pr" }[] } {
  return {
    tables: tables.map((t) => ({
      name: t.name,
      repo: t.repo,
      schema: tableSchemaHash(t),
      priv: t.fields.filter((f) => f.private).length,
      submit: t.submit,
    })),
  };
}

/** schema.json content for a set of tables (deterministic). */
export function schemaFileJson(tables: DataTableSchema[]): string {
  const sorted = [...tables].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const obj: Record<string, unknown> = { kelikData: 1, tables: {} };
  const tablesObj = obj.tables as Record<string, unknown>;
  for (const table of sorted) tablesObj[table.name] = tableSchemaObject(table);
  return `${JSON.stringify(obj, null, 2)}\n`;
}

export function emptyTableFile(table: DataTableSchema): TableFile {
  return { kelikData: 1, table: table.name, records: [] };
}

export function tableFileJson(file: TableFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Parse a data/<table>.json file; tolerant of missing/odd shapes. */
export function parseTableFile(text: string, tableName: string): TableFile {
  try {
    const parsed = JSON.parse(text) as Partial<TableFile>;
    const records = Array.isArray(parsed.records)
      ? parsed.records.filter(
          (r): r is DataRecord =>
            typeof r === "object" &&
            r !== null &&
            typeof (r as DataRecord).id === "string" &&
            typeof (r as DataRecord).fields === "object" &&
            (r as DataRecord).fields !== null,
        )
      : [];
    return {
      kelikData: 1,
      table: typeof parsed.table === "string" ? parsed.table : tableName,
      records: records.map((r) => ({
        id: r.id,
        created: typeof r.created === "string" ? r.created : "",
        updated: typeof r.updated === "string" ? r.updated : "",
        fields: r.fields,
      })),
    };
  } catch {
    return { kelikData: 1, table: tableName, records: [] };
  }
}

/**
 * Merge two record lists by id: the copy with the newer `updated`
 * wins (ISO strings compare lexicographically). Result is sorted by
 * (created, id) so merged output is deterministic. Used by the
 * SHA-conflict retry: refetch, merge the local change in, retry.
 */
export function mergeRecords(a: DataRecord[], b: DataRecord[]): DataRecord[] {
  const byId = new Map<string, DataRecord>();
  for (const record of [...a, ...b]) {
    const existing = byId.get(record.id);
    if (existing === undefined || record.updated >= existing.updated) {
      byId.set(record.id, record);
    }
  }
  return [...byId.values()].sort((x, y) =>
    x.created !== y.created ? (x.created < y.created ? -1 : 1) : x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
  );
}

/**
 * Light record validation shared by CLI/tests (the browser runtime
 * carries the same rules inline): required fields present, EMAIL
 * looks like an email, NUMBER parses, DATE is YYYY-MM-DD.
 */
export function validateRecordValues(
  table: DataTableSchema,
  values: Record<string, unknown>,
): string[] {
  const errors: string[] = [];
  for (const field of table.fields) {
    const raw = values[field.name];
    const text = raw === undefined || raw === null ? "" : String(raw).trim();
    if (field.required && text === "") {
      errors.push(`${labelFor(field.name)} is required`);
      continue;
    }
    if (text === "") continue;
    if (field.type === "EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be an email address`);
    }
    if (field.type === "NUMBER" && Number.isNaN(Number(text))) {
      errors.push(`${labelFor(field.name)} must be a number`);
    }
    if (field.type === "DATE" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      errors.push(`${labelFor(field.name)} must be a date (YYYY-MM-DD)`);
    }
  }
  return errors;
}

/** Records whose PRIVATE fields are not yet sealed (PR submissions awaiting owner sign-in). */
export function countUnsealed(table: DataTableSchema, records: DataRecord[]): number {
  const privateNames = table.fields.filter((f) => f.private).map((f) => f.name);
  if (privateNames.length === 0) return 0;
  return records.filter((r) =>
    privateNames.some((name) => {
      const v = r.fields[name];
      return v !== undefined && v !== "" && !isEncryptedValue(v);
    }),
  ).length;
}
