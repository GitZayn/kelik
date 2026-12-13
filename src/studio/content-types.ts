/**
 * Kelik Studio — custom content types, taxonomies and fields
 * (pure, browser-safe).
 *
 * Beyond pages and posts, an owner can define their own content
 * types — "Properties", "Team members", "Recipes" — each with
 * the features it supports, its own taxonomies (hierarchical
 * like categories, or flat like tags) and typed custom fields.
 * Entries are validated against that schema before they can be
 * saved, listed/searched/filtered here, and given archive and
 * single permalinks.
 *
 * Storage: the whole store is one JSON shape kept in this
 * website's own selected database (or the labelled local-only
 * store), exactly like posts/comments/users. There is no
 * central registry and nothing leaves the website. This module
 * decides shapes and validity, and carries the row mapping +
 * parameterised SQL for the auto-created content tables
 * (auto-tables.ts) plus a local-store fallback; the caller
 * owns the connection. Build-time archive/single page
 * generation lives in entry-pages.ts.
 *
 * Field types include the composite three: "group" (a named
 * bundle of sub-fields), "repeater" (rows of sub-fields,
 * min/max rows) and "relationship" (a reference — or, with
 * `multiple`, references — to entries of another (or the same)
 * content type, existence-checked against the store).
 */

export const CONTENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Slugs the built-in screens already own. */
export const RESERVED_CONTENT_SLUGS = new Set([
  "post", "posts", "page", "pages", "media", "attachment", "comment",
  "comments", "user", "users", "menu", "menus", "widget", "widgets",
  "theme", "themes", "pattern", "patterns", "shop", "product",
  "products", "order", "orders", "booking", "settings", "dashboard",
  "admin", "api", "search", "author", "category", "tag",
]);

/* ------------------------------------------------------------------ */
/* Schema shapes                                                       */
/* ------------------------------------------------------------------ */

export type FieldType =
  | "text" | "number" | "date" | "select" | "bool" | "url" | "media"
  | "group" | "repeater" | "relationship";

/** A stored field value: scalar, group object, repeater rows,
 *  or relationship reference(s) (entry id or slug). */
export type FieldScalar = string | number | boolean;
export interface FieldValueObject {
  [name: string]: FieldValue;
}
export type FieldValue =
  | FieldScalar
  | FieldValueObject
  | FieldValueObject[]
  | string[];

/** Admin catalogue: every field type with its plain-English hint. */
export const FIELD_TYPE_CATALOGUE: {
  type: FieldType; label: string; hint: string; composite: boolean;
}[] = [
  { type: "text", label: "Text", hint: "A line or paragraph of text.", composite: false },
  { type: "number", label: "Number", hint: "A number, optionally between a minimum and maximum.", composite: false },
  { type: "date", label: "Date", hint: "A calendar date.", composite: false },
  { type: "select", label: "Choice", hint: "One value chosen from a list you define.", composite: false },
  { type: "bool", label: "Yes / No", hint: "A tick box.", composite: false },
  { type: "url", label: "Link", hint: "A web address (https://, mailto:, tel: or a site path).", composite: false },
  { type: "media", label: "Media file", hint: "A file from the media library.", composite: false },
  { type: "group", label: "Group", hint: "A named bundle of sub-fields kept together.", composite: true },
  { type: "repeater", label: "Repeater", hint: "Rows of sub-fields the owner can add again and again.", composite: true },
  { type: "relationship", label: "Relationship", hint: "A link to an entry of another content type.", composite: true },
];

/** Deepest group/repeater nesting accepted in a field schema. */
export const MAX_FIELD_DEPTH = 3;
/** Most rows a repeater value may hold, whatever maxRows says. */
export const MAX_REPEATER_ROWS = 200;

export interface CustomFieldDef {
  /** Machine name, e.g. "price" — a slug with underscores allowed. */
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Allowed values for type "select". */
  options?: string[];
  /** Bounds for type "number". */
  min?: number;
  max?: number;
  /** Longest accepted text (type "text"). Default 2000. */
  maxLength?: number;
  /** Sub-fields for type "group" / "repeater" (required there). */
  subFields?: CustomFieldDef[];
  /** Row bounds for type "repeater". */
  minRows?: number;
  maxRows?: number;
  /** Target content-type slug for type "relationship". */
  relatedType?: string;
  /** Type "relationship": true = many references, false = one. */
  multiple?: boolean;
  defaultValue?: FieldValue;
  hint?: string;
}

export interface TaxonomyTerm {
  slug: string;
  label: string;
  /** Parent term slug — hierarchical taxonomies only. */
  parent?: string;
}

export interface TaxonomyDef {
  slug: string;
  label: string;
  /** true = tree with parents (categories); false = flat (tags). */
  hierarchical: boolean;
  terms: TaxonomyTerm[];
}

export type ContentSupport =
  | "title" | "body" | "excerpt" | "cover" | "author" | "comments" | "revisions";

export interface ContentTypeDef {
  slug: string;
  label: string;
  singular?: string;
  supports: ContentSupport[];
  /** Taxonomy slugs attached to this type. */
  taxonomies: string[];
  fields: CustomFieldDef[];
  /** Whether an archive (listing) page exists for this type. */
  hasArchive: boolean;
  /** URL base; defaults to the slug. */
  permalinkBase: string;
}

/** What an owner supplies to register a type (taxonomies may be inline). */
export interface RegisterContentTypeInput {
  slug: string;
  label: string;
  singular?: string;
  supports?: ContentSupport[];
  taxonomies?: (string | TaxonomyDef)[];
  fields?: CustomFieldDef[];
  hasArchive?: boolean;
  permalinkBase?: string;
}

export type EntryStatus = "draft" | "published";

export interface ContentEntry {
  id: string;
  typeSlug: string;
  slug: string;
  title: string;
  status: EntryStatus;
  /** Body in the same safe formatting subset as post bodies. */
  body?: string;
  excerpt?: string;
  /** Media-library path (assets/…) or an https image address. */
  cover?: string;
  coverAlt?: string;
  /** Custom field values, keyed by field name. */
  values: Record<string, FieldValue>;
  /** Term slugs per taxonomy slug. */
  terms: Record<string, string[]>;
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentStore {
  version: 1;
  types: ContentTypeDef[];
  taxonomies: TaxonomyDef[];
  entries: ContentEntry[];
}

export function emptyContentStore(): ContentStore {
  return { version: 1, types: [], taxonomies: [], entries: [] };
}

export interface ContentProblem {
  /** Field name / taxonomy slug / type slug the problem belongs to. */
  where: string;
  message: string;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const FIELD_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const FIELD_TYPES: FieldType[] = [
  "text", "number", "date", "select", "bool", "url", "media",
  "group", "repeater", "relationship",
];
const SUPPORTS: ContentSupport[] = [
  "title", "body", "excerpt", "cover", "author", "comments", "revisions",
];

function slugProblem(kind: string, slug: string): string | null {
  if (!CONTENT_SLUG_PATTERN.test(slug)) {
    return `The ${kind} slug "${slug}" must be lowercase words joined by hyphens, like "team-members".`;
  }
  if (slug.length > 40) return `The ${kind} slug "${slug}" is too long (40 characters at most).`;
  return null;
}

export function validateFieldDef(field: CustomFieldDef, depth = 0): ContentProblem[] {
  const problems: ContentProblem[] = [];
  const where = field.name || "(unnamed field)";
  if (!FIELD_NAME_PATTERN.test(field.name)) {
    problems.push({ where, message: `Field name "${field.name}" must start with a letter and use lowercase letters, numbers and underscores.` });
  }
  if (!field.label?.trim()) {
    problems.push({ where, message: `Field "${field.name}" needs a label people will see.` });
  }
  if (!FIELD_TYPES.includes(field.type)) {
    problems.push({ where, message: `Field "${field.name}" has an unknown type "${String(field.type)}".` });
    return problems;
  }
  if (field.type === "select" && (!field.options || field.options.filter((o) => o.trim()).length === 0)) {
    problems.push({ where, message: `Choice field "${field.name}" needs at least one option to choose from.` });
  }
  if (field.type === "number" && field.min !== undefined && field.max !== undefined && field.min > field.max) {
    problems.push({ where, message: `Number field "${field.name}" has a minimum above its maximum.` });
  }
  if (field.type === "group" || field.type === "repeater") {
    if (depth >= MAX_FIELD_DEPTH) {
      problems.push({
        where,
        message: `Field "${field.name}" nests groups/repeaters more than ${MAX_FIELD_DEPTH} levels deep — flatten it so owners can still fill it in.`,
      });
    }
    const subs = field.subFields ?? [];
    if (subs.length === 0) {
      problems.push({
        where,
        message: `${field.type === "group" ? "Group" : "Repeater"} field "${field.name}" needs at least one sub-field inside it.`,
      });
    }
    const seen = new Set<string>();
    for (const sub of subs) {
      if (seen.has(sub.name)) {
        problems.push({ where: sub.name, message: `Sub-field "${sub.name}" is defined twice inside "${field.name}".` });
      }
      seen.add(sub.name);
      for (const p of validateFieldDef(sub, depth + 1)) {
        problems.push({ where: p.where, message: `Inside "${field.label}": ${p.message}` });
      }
    }
  } else if (field.subFields !== undefined && field.subFields.length > 0) {
    problems.push({ where, message: `Field "${field.name}" is a ${field.type}, so it cannot hold sub-fields — make it a group or repeater for that.` });
  }
  if (field.type === "repeater") {
    for (const [key, bound] of [["minRows", field.minRows], ["maxRows", field.maxRows]] as const) {
      if (bound !== undefined && (!Number.isInteger(bound) || bound < 0)) {
        problems.push({ where, message: `Repeater "${field.name}" has an invalid ${key === "minRows" ? "minimum" : "maximum"} row count.` });
      }
    }
    if (field.minRows !== undefined && field.maxRows !== undefined && field.minRows > field.maxRows) {
      problems.push({ where, message: `Repeater "${field.name}" needs at least ${field.minRows} rows but allows at most ${field.maxRows}.` });
    }
    if (field.maxRows !== undefined && field.maxRows > MAX_REPEATER_ROWS) {
      problems.push({ where, message: `Repeater "${field.name}" allows more than ${MAX_REPEATER_ROWS} rows — cap it lower.` });
    }
  }
  if (field.type === "relationship") {
    if (!field.relatedType || !CONTENT_SLUG_PATTERN.test(field.relatedType)) {
      problems.push({ where, message: `Relationship field "${field.name}" must name the content type it links to.` });
    } else if (RESERVED_CONTENT_SLUGS.has(field.relatedType)) {
      problems.push({ where, message: `Relationship field "${field.name}" links to "${field.relatedType}", which is a built-in screen, not a content type.` });
    }
  } else if (field.relatedType !== undefined) {
    problems.push({ where, message: `Field "${field.name}" is a ${field.type}, so it cannot name a related type — make it a relationship for that.` });
  }
  if (field.defaultValue !== undefined) {
    const check = validateFieldValue({ ...field, required: false }, field.defaultValue);
    if (check) problems.push({ where, message: `Default value for "${field.name}" is not valid: ${check}` });
  }
  return problems;
}

/** Every relationship target named by a field list (nested too). */
export function relationshipTargets(fields: CustomFieldDef[]): { field: string; relatedType: string }[] {
  const out: { field: string; relatedType: string }[] = [];
  const walk = (list: CustomFieldDef[]) => {
    for (const field of list) {
      if (field.type === "relationship" && field.relatedType) {
        out.push({ field: field.name, relatedType: field.relatedType });
      }
      if (field.subFields) walk(field.subFields);
    }
  };
  walk(fields);
  return out;
}

export function validateTaxonomyDef(def: TaxonomyDef): ContentProblem[] {
  const problems: ContentProblem[] = [];
  const bad = slugProblem("taxonomy", def.slug);
  if (bad) problems.push({ where: def.slug, message: bad });
  if (!def.label.trim()) {
    problems.push({ where: def.slug, message: `Taxonomy "${def.slug}" needs a label.` });
  }
  const seen = new Set<string>();
  for (const term of def.terms) {
    const termBad = slugProblem("term", term.slug);
    if (termBad) problems.push({ where: def.slug, message: termBad });
    if (seen.has(term.slug)) {
      problems.push({ where: def.slug, message: `Term "${term.slug}" appears twice in "${def.label}".` });
    }
    seen.add(term.slug);
    if (!term.label.trim()) {
      problems.push({ where: def.slug, message: `Term "${term.slug}" needs a label.` });
    }
    if (term.parent && !def.hierarchical) {
      problems.push({
        where: def.slug,
        message: `"${def.label}" is a flat list (like tags), so term "${term.slug}" cannot have a parent. Make it hierarchical for a tree.`,
      });
    }
  }
  for (const term of def.terms) {
    if (!term.parent) continue;
    if (!seen.has(term.parent)) {
      problems.push({ where: def.slug, message: `Term "${term.slug}" names a parent "${term.parent}" that does not exist.` });
      continue;
    }
    // Cycle check: walk parents up.
    const chain = new Set<string>([term.slug]);
    let cursor: TaxonomyTerm | undefined = term;
    while (cursor?.parent) {
      if (chain.has(cursor.parent)) {
        problems.push({ where: def.slug, message: `Terms in "${def.label}" form a loop at "${cursor.parent}" — a term cannot be its own ancestor.` });
        break;
      }
      chain.add(cursor.parent);
      cursor = def.terms.find((t) => t.slug === cursor?.parent);
    }
  }
  return problems;
}

export function validateContentTypeDef(
  def: ContentTypeDef,
  knownTaxonomies: ReadonlySet<string>,
  /** When given, relationship targets must be registered (or self). */
  knownContentTypes?: ReadonlySet<string>,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  const bad = slugProblem("content type", def.slug);
  if (bad) problems.push({ where: def.slug, message: bad });
  if (RESERVED_CONTENT_SLUGS.has(def.slug)) {
    problems.push({ where: def.slug, message: `"${def.slug}" is already used by a built-in screen. Choose a different slug.` });
  }
  if (!def.label.trim()) {
    problems.push({ where: def.slug, message: `Content type "${def.slug}" needs a label.` });
  }
  const baseBad = slugProblem("permalink base", def.permalinkBase);
  if (baseBad) problems.push({ where: def.slug, message: baseBad });
  for (const support of def.supports) {
    if (!SUPPORTS.includes(support)) {
      problems.push({ where: def.slug, message: `Unknown support "${String(support)}" on "${def.label}".` });
    }
  }
  for (const tax of def.taxonomies) {
    if (!knownTaxonomies.has(tax)) {
      problems.push({ where: def.slug, message: `"${def.label}" uses taxonomy "${tax}", which is not registered.` });
    }
  }
  const fieldNames = new Set<string>();
  for (const field of def.fields) {
    if (fieldNames.has(field.name)) {
      problems.push({ where: field.name, message: `Field "${field.name}" is defined twice on "${def.label}".` });
    }
    fieldNames.add(field.name);
    problems.push(...validateFieldDef(field));
  }
  if (knownContentTypes) {
    for (const { field, relatedType } of relationshipTargets(def.fields)) {
      if (relatedType !== def.slug && !knownContentTypes.has(relatedType)) {
        problems.push({
          where: field,
          message: `Relationship field "${field}" links to content type "${relatedType}", which is not registered yet. Register "${relatedType}" first, then add the field.`,
        });
      }
    }
  }
  return problems;
}

/** Store context for relationship existence checks. */
export interface FieldValueContext {
  store?: ContentStore;
  /** Id of the entry being saved (direct self-links are refused). */
  selfEntryId?: string;
  /** Type + slug of the entry being saved (slug self-links too). */
  selfTypeSlug?: string;
  selfSlug?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0);
}

interface Normalised {
  present: boolean;
  value?: FieldValue;
  problems: string[];
}

/**
 * Validate + normalise one value (recursively for group /
 * repeater / relationship). Strings are trimmed, sub-field
 * defaults fill gaps, relationship references are de-duplicated,
 * empty optional parts are dropped.
 */
function normaliseFieldValue(
  field: CustomFieldDef,
  value: unknown,
  context: FieldValueContext,
  path: string,
): Normalised {
  const label = path === "" ? field.label : `${path} › ${field.label}`;
  if (isEmptyValue(value)) {
    if (field.type === "repeater" && (field.minRows ?? 0) > 0) {
      return { present: false, problems: [`"${label}" needs at least ${field.minRows} row${field.minRows === 1 ? "" : "s"}.`] };
    }
    return {
      present: false,
      problems: field.required ? [`"${label}" is required.`] : [],
    };
  }
  switch (field.type) {
    case "text": {
      if (typeof value !== "string") return { present: false, problems: [`"${label}" must be text.`] };
      const max = field.maxLength ?? 2000;
      if (value.length > max) return { present: false, problems: [`"${label}" is too long (${max} characters at most).`] };
      return { present: true, value: value.trim(), problems: [] };
    }
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return { present: false, problems: [`"${label}" must be a number.`] };
      }
      if (field.min !== undefined && value < field.min) return { present: false, problems: [`"${label}" must be at least ${field.min}.`] };
      if (field.max !== undefined && value > field.max) return { present: false, problems: [`"${label}" must be at most ${field.max}.`] };
      return { present: true, value, problems: [] };
    }
    case "date": {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return { present: false, problems: [`"${label}" must be a date like 2026-12-13.`] };
      }
      const parsed = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
        return { present: false, problems: [`"${label}" is not a real calendar date.`] };
      }
      return { present: true, value, problems: [] };
    }
    case "select": {
      if (typeof value !== "string" || !(field.options ?? []).includes(value)) {
        return { present: false, problems: [`"${label}" must be one of: ${(field.options ?? []).join(", ")}.`] };
      }
      return { present: true, value, problems: [] };
    }
    case "bool":
      return typeof value === "boolean"
        ? { present: true, value, problems: [] }
        : { present: false, problems: [`"${label}" must be yes or no.`] };
    case "url": {
      if (typeof value !== "string") return { present: false, problems: [`"${label}" must be a web address.`] };
      const url = value.trim();
      if (/^(javascript|data|vbscript):/i.test(url)) {
        return { present: false, problems: [`"${label}" cannot be that kind of link — it is refused for safety.`] };
      }
      if (!/^(https?:\/\/|mailto:|tel:|\/)/i.test(url)) {
        return { present: false, problems: [`"${label}" must start with https://, http://, mailto:, tel: or /.`] };
      }
      return { present: true, value: url, problems: [] };
    }
    case "media": {
      if (typeof value !== "string") return { present: false, problems: [`"${label}" must be a media-library file.`] };
      const mediaPath = value.trim();
      if (/^(javascript|data):/i.test(mediaPath) || mediaPath.includes("..")) {
        return { present: false, problems: [`"${label}" must be a file from the media library.`] };
      }
      return { present: true, value: mediaPath, problems: [] };
    }
    case "group": {
      if (!isPlainObject(value)) {
        return { present: false, problems: [`"${label}" must be a group of values (${(field.subFields ?? []).map((f) => f.label).join(", ")}).`] };
      }
      const inner = normaliseFieldObject(field.subFields ?? [], value, context, label);
      if (inner.problems.length > 0) return { present: false, problems: inner.problems };
      if (Object.keys(inner.values).length === 0) {
        return field.required
          ? { present: false, problems: [`"${label}" is required.`] }
          : { present: false, problems: [] };
      }
      return { present: true, value: inner.values, problems: [] };
    }
    case "repeater": {
      if (!Array.isArray(value)) {
        return { present: false, problems: [`"${label}" must be a list of rows.`] };
      }
      const problems: string[] = [];
      const min = field.minRows ?? 0;
      const max = Math.min(field.maxRows ?? MAX_REPEATER_ROWS, MAX_REPEATER_ROWS);
      if (value.length < min) problems.push(`"${label}" needs at least ${min} row${min === 1 ? "" : "s"} (it has ${value.length}).`);
      if (value.length > max) problems.push(`"${label}" allows at most ${max} rows (it has ${value.length}).`);
      const rows: FieldValueObject[] = [];
      value.forEach((row, i) => {
        if (!isPlainObject(row)) {
          problems.push(`"${label}" row ${i + 1} must be a set of values.`);
          return;
        }
        const inner = normaliseFieldObject(field.subFields ?? [], row, context, `${label} row ${i + 1}`);
        problems.push(...inner.problems);
        rows.push(inner.values);
      });
      if (problems.length > 0) return { present: false, problems };
      return { present: true, value: rows, problems: [] };
    }
    case "relationship": {
      const refs = field.multiple ? value : [value];
      if (!Array.isArray(refs) || refs.some((r) => typeof r !== "string" || r.trim() === "")) {
        return {
          present: false,
          problems: [`"${label}" must ${field.multiple ? "be a list of linked entries" : "link to one entry"}.`],
        };
      }
      const clean = [...new Set((refs as string[]).map((r) => r.trim()))];
      const problems: string[] = [];
      if (context.store && field.relatedType) {
        const target = getContentType(context.store, field.relatedType);
        if (!target) {
          problems.push(`"${label}" links to content type "${field.relatedType}", which is not registered.`);
        } else {
          for (const ref of clean) {
            const hit = getEntry(context.store, field.relatedType, ref);
            const isSelf =
              (context.selfEntryId !== undefined &&
                (ref === context.selfEntryId || hit?.id === context.selfEntryId)) ||
              (context.selfTypeSlug === field.relatedType && ref === context.selfSlug);
            if (isSelf) {
              problems.push(`"${label}" cannot link an entry to itself.`);
            } else if (!hit) {
              problems.push(`"${label}" links to "${ref}", which is not a ${target.singular ?? target.label} entry.`);
            }
          }
        }
      } else if (context.selfEntryId && clean.includes(context.selfEntryId)) {
        problems.push(`"${label}" cannot link an entry to itself.`);
      }
      if (problems.length > 0) return { present: false, problems };
      return { present: true, value: field.multiple ? clean : (clean[0] as string), problems: [] };
    }
    default:
      return { present: false, problems: [`"${label}" has an unknown type.`] };
  }
}

function normaliseFieldObject(
  fields: CustomFieldDef[],
  input: Record<string, unknown>,
  context: FieldValueContext,
  path: string,
): { values: FieldValueObject; problems: string[] } {
  const problems: string[] = [];
  const values: FieldValueObject = {};
  const known = new Set(fields.map((f) => f.name));
  for (const key of Object.keys(input)) {
    if (!known.has(key)) {
      problems.push(path === "" ? `"${key}" is not a field here.` : `"${key}" is not a sub-field of "${path}".`);
    }
  }
  for (const field of fields) {
    let value = input[field.name];
    if (isEmptyValue(value) && field.defaultValue !== undefined) value = field.defaultValue;
    const result = normaliseFieldValue(field, value, context, path);
    problems.push(...result.problems);
    if (result.present) values[field.name] = result.value as FieldValue;
  }
  return { values, problems };
}

/** Validate one value against its field. Returns a message, or null. */
export function validateFieldValue(
  field: CustomFieldDef,
  value: unknown,
  context: FieldValueContext = {},
): string | null {
  const result = normaliseFieldValue(field, value, context, "");
  return result.problems.length > 0 ? result.problems.join(" ") : null;
}

/**
 * Validate + normalise a values object against a type's fields.
 * Unknown keys are problems (the store is typed), defaults fill
 * gaps, strings are trimmed, groups/repeaters normalise
 * recursively and relationship references are checked against
 * the store when one is supplied.
 */
export function validateEntryValues(
  type: ContentTypeDef,
  input: Record<string, unknown>,
  context: FieldValueContext = {},
): { ok: boolean; problems: ContentProblem[]; values: Record<string, FieldValue> } {
  const known = new Set(type.fields.map((f) => f.name));
  const problems: ContentProblem[] = [];
  for (const key of Object.keys(input)) {
    if (!known.has(key)) {
      problems.push({ where: key, message: `"${key}" is not a field of "${type.label}".` });
    }
  }
  const values: Record<string, FieldValue> = {};
  for (const field of type.fields) {
    let value = input[field.name];
    if (isEmptyValue(value) && field.defaultValue !== undefined) value = field.defaultValue;
    const result = normaliseFieldValue(field, value, context, "");
    for (const message of result.problems) problems.push({ where: field.name, message });
    if (result.present) values[field.name] = result.value as FieldValue;
  }
  return { ok: problems.length === 0, problems, values };
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

function cloneStore(store: ContentStore): ContentStore {
  return JSON.parse(JSON.stringify(store)) as ContentStore;
}

function fail(problems: ContentProblem[]): never {
  throw new Error(problems.map((p) => p.message).join(" "));
}

export function getContentType(store: ContentStore, slug: string): ContentTypeDef | null {
  return store.types.find((t) => t.slug === slug) ?? null;
}

export function getTaxonomy(store: ContentStore, slug: string): TaxonomyDef | null {
  return store.taxonomies.find((t) => t.slug === slug) ?? null;
}

export function registerTaxonomy(store: ContentStore, def: TaxonomyDef): ContentStore {
  const problems = validateTaxonomyDef(def);
  if (getTaxonomy(store, def.slug)) {
    problems.push({ where: def.slug, message: `Taxonomy "${def.slug}" is already registered.` });
  }
  if (problems.length > 0) fail(problems);
  const next = cloneStore(store);
  next.taxonomies.push({ ...def, terms: def.terms.map((t) => ({ ...t })) });
  return next;
}

/**
 * Register a content type. Taxonomies may be named (already
 * registered) or given inline, in which case they are
 * registered in the same step. Refused as a whole on any
 * problem — nothing is half-registered.
 */
export function registerContentType(
  store: ContentStore,
  input: RegisterContentTypeInput,
): ContentStore {
  const next = cloneStore(store);
  const taxonomySlugs: string[] = [];
  for (const tax of input.taxonomies ?? []) {
    if (typeof tax === "string") {
      taxonomySlugs.push(tax);
    } else {
      if (!getTaxonomy(next, tax.slug)) {
        const problems = validateTaxonomyDef(tax);
        if (problems.length > 0) fail(problems);
        next.taxonomies.push({ ...tax, terms: tax.terms.map((t) => ({ ...t })) });
      }
      taxonomySlugs.push(tax.slug);
    }
  }
  const def: ContentTypeDef = {
    slug: input.slug,
    label: input.label,
    singular: input.singular,
    supports: input.supports ?? ["title", "body", "excerpt", "cover"],
    taxonomies: [...new Set(taxonomySlugs)],
    fields: JSON.parse(JSON.stringify(input.fields ?? [])) as CustomFieldDef[],
    hasArchive: input.hasArchive ?? true,
    permalinkBase: input.permalinkBase ?? input.slug,
  };
  const problems = validateContentTypeDef(
    def,
    new Set(next.taxonomies.map((t) => t.slug)),
    new Set(next.types.map((t) => t.slug)),
  );
  if (getContentType(next, def.slug)) {
    problems.push({ where: def.slug, message: `Content type "${def.slug}" is already registered.` });
  }
  const baseClash = next.types.find((t) => t.permalinkBase === def.permalinkBase);
  if (baseClash) {
    problems.push({
      where: def.slug,
      message: `The URL base "/${def.permalinkBase}/" is already used by "${baseClash.label}". Two types cannot share one address.`,
    });
  }
  if (problems.length > 0) fail(problems);
  next.types.push(def);
  return next;
}

/** Add a term to a taxonomy (parent rules enforced). */
export function addTerm(store: ContentStore, taxonomySlug: string, term: TaxonomyTerm): ContentStore {
  const tax = getTaxonomy(store, taxonomySlug);
  if (!tax) throw new Error(`Taxonomy "${taxonomySlug}" is not registered.`);
  const updated: TaxonomyDef = { ...tax, terms: [...tax.terms, term] };
  const problems = validateTaxonomyDef(updated);
  if (problems.length > 0) fail(problems);
  const next = cloneStore(store);
  const target = next.taxonomies.find((t) => t.slug === taxonomySlug) as TaxonomyDef;
  target.terms.push({ ...term });
  return next;
}

/** A term plus every descendant slug (hierarchical filtering). */
export function termAndDescendants(tax: TaxonomyDef, slug: string): string[] {
  const out = [slug];
  let frontier = [slug];
  while (frontier.length > 0) {
    const children = tax.terms
      .filter((t) => t.parent !== undefined && frontier.includes(t.parent))
      .map((t) => t.slug)
      .filter((s) => !out.includes(s));
    out.push(...children);
    frontier = children;
  }
  return out;
}

export interface TermNode extends TaxonomyTerm {
  depth: number;
  children: TermNode[];
}

/** Terms as a tree for pickers (flat taxonomies: one level). */
export function termTree(tax: TaxonomyDef): TermNode[] {
  const nodes = new Map<string, TermNode>(
    tax.terms.map((t) => [t.slug, { ...t, depth: 0, children: [] }]),
  );
  const roots: TermNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent ? nodes.get(node.parent) : undefined;
    if (parent && tax.hierarchical) parent.children.push(node);
    else roots.push(node);
  }
  const setDepth = (list: TermNode[], depth: number) => {
    for (const node of list) {
      node.depth = depth;
      node.children.sort((a, b) => a.label.localeCompare(b.label));
      setDepth(node.children, depth + 1);
    }
  };
  roots.sort((a, b) => a.label.localeCompare(b.label));
  setDepth(roots, 0);
  return roots;
}

/* ------------------------------------------------------------------ */
/* Entries CRUD                                                        */
/* ------------------------------------------------------------------ */

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug === "" ? "entry" : slug;
}

function requireType(store: ContentStore, typeSlug: string): ContentTypeDef {
  const type = getContentType(store, typeSlug);
  if (!type) throw new Error(`Content type "${typeSlug}" is not registered.`);
  return type;
}

function checkTerms(
  store: ContentStore,
  type: ContentTypeDef,
  terms: Record<string, string[]>,
): ContentProblem[] {
  const problems: ContentProblem[] = [];
  for (const [taxSlug, slugs] of Object.entries(terms)) {
    if (!type.taxonomies.includes(taxSlug)) {
      problems.push({ where: taxSlug, message: `"${type.label}" does not use taxonomy "${taxSlug}".` });
      continue;
    }
    const tax = getTaxonomy(store, taxSlug);
    for (const slug of slugs) {
      if (!tax?.terms.some((t) => t.slug === slug)) {
        problems.push({ where: taxSlug, message: `Term "${slug}" does not exist in "${tax?.label ?? taxSlug}".` });
      }
    }
  }
  return problems;
}

export interface EntryInput {
  title: string;
  slug?: string;
  status?: EntryStatus;
  body?: string;
  excerpt?: string;
  cover?: string;
  coverAlt?: string;
  values?: Record<string, unknown>;
  terms?: Record<string, string[]>;
  author?: string;
}

let entryCounter = 0;

export function createEntry(
  store: ContentStore,
  typeSlug: string,
  input: EntryInput,
  options: { now?: Date; id?: string } = {},
): { store: ContentStore; entry: ContentEntry } {
  const type = requireType(store, typeSlug);
  const title = input.title.trim();
  const problems: ContentProblem[] = [];
  if (type.supports.includes("title") && title === "") {
    problems.push({ where: "title", message: `A ${type.singular ?? type.label} entry needs a title.` });
  }
  const slug = input.slug?.trim() || slugifyTitle(title);
  const slugBad = slugProblem("entry", slug);
  if (slugBad) problems.push({ where: "slug", message: slugBad });
  if (store.entries.some((e) => e.typeSlug === typeSlug && e.slug === slug)) {
    problems.push({
      where: "slug",
      message: `Another ${type.singular ?? type.label} already uses the address "/${type.permalinkBase}/${slug}/".`,
    });
  }
  const body = (input.body ?? "").trim();
  const excerpt = (input.excerpt ?? "").trim();
  const cover = (input.cover ?? "").trim();
  const coverAlt = (input.coverAlt ?? "").trim();
  if (body.length > 100_000) problems.push({ where: "body", message: "The body is too long (100,000 characters at most)." });
  if (excerpt.length > 1000) problems.push({ where: "excerpt", message: "The excerpt is too long (1,000 characters at most)." });
  if (coverAlt.length > 300) problems.push({ where: "coverAlt", message: "The cover alt text is too long (300 characters at most)." });
  if (cover !== "") {
    const coverProblem = validateFieldValue(
      { name: "cover", label: "Cover", type: "media" },
      cover,
    );
    if (coverProblem) problems.push({ where: "cover", message: coverProblem });
  }
  const checked = validateEntryValues(type, input.values ?? {}, {
    store,
    selfEntryId: options.id,
    selfTypeSlug: typeSlug,
    selfSlug: slug,
  });
  problems.push(...checked.problems);
  problems.push(...checkTerms(store, type, input.terms ?? {}));
  if (problems.length > 0) fail(problems);
  const at = (options.now ?? new Date()).toISOString();
  entryCounter += 1;
  const entry: ContentEntry = {
    id: options.id ?? `entry-${Date.parse(at)}-${entryCounter}`,
    typeSlug,
    slug,
    title,
    status: input.status ?? "draft",
    ...(body !== "" ? { body } : {}),
    ...(excerpt !== "" ? { excerpt } : {}),
    ...(cover !== "" ? { cover } : {}),
    ...(coverAlt !== "" ? { coverAlt } : {}),
    values: checked.values,
    terms: Object.fromEntries(
      Object.entries(input.terms ?? {}).map(([k, v]) => [k, [...new Set(v)]]),
    ),
    author: (input.author ?? "").trim(),
    createdAt: at,
    updatedAt: at,
  };
  const next = cloneStore(store);
  next.entries.push(entry);
  return { store: next, entry };
}

export function getEntry(store: ContentStore, typeSlug: string, slugOrId: string): ContentEntry | null {
  return (
    store.entries.find((e) => e.typeSlug === typeSlug && (e.slug === slugOrId || e.id === slugOrId)) ??
    null
  );
}

export function updateEntry(
  store: ContentStore,
  typeSlug: string,
  slugOrId: string,
  patch: Partial<EntryInput>,
  now: Date = new Date(),
): { store: ContentStore; entry: ContentEntry } {
  const type = requireType(store, typeSlug);
  const existing = getEntry(store, typeSlug, slugOrId);
  if (!existing) throw new Error(`No ${type.singular ?? type.label} entry "${slugOrId}" exists.`);
  const merged: EntryInput = {
    title: patch.title ?? existing.title,
    slug: patch.slug ?? existing.slug,
    status: patch.status ?? existing.status,
    body: patch.body ?? existing.body,
    excerpt: patch.excerpt ?? existing.excerpt,
    cover: patch.cover ?? existing.cover,
    coverAlt: patch.coverAlt ?? existing.coverAlt,
    values: patch.values ?? existing.values,
    terms: patch.terms ?? existing.terms,
    author: patch.author ?? existing.author,
  };
  // Reuse create-time validation by checking against a store
  // without this entry (so its own slug does not clash).
  const without: ContentStore = {
    ...cloneStore(store),
    entries: store.entries.filter((e) => e.id !== existing.id),
  };
  const { entry } = createEntry(without, typeSlug, merged, {
    now,
    id: existing.id,
  });
  entry.createdAt = existing.createdAt;
  const next = cloneStore(store);
  next.entries = next.entries.map((e) => (e.id === existing.id ? entry : e));
  return { store: next, entry };
}

export function deleteEntry(store: ContentStore, typeSlug: string, slugOrId: string): ContentStore {
  const existing = getEntry(store, typeSlug, slugOrId);
  if (!existing) throw new Error(`Entry "${slugOrId}" does not exist.`);
  const next = cloneStore(store);
  next.entries = next.entries.filter((e) => e.id !== existing.id);
  return next;
}

export interface EntryQuery {
  query?: string;
  status?: EntryStatus | "all";
  /** Filter to a term (descendants included when hierarchical). */
  term?: { taxonomy: string; slug: string };
  author?: string;
  sort?: "newest" | "oldest" | "title";
}

/** List entries of one type: search, status, term and author filters. */
export function listEntries(store: ContentStore, typeSlug: string, query: EntryQuery = {}): ContentEntry[] {
  requireType(store, typeSlug);
  const status = query.status ?? "all";
  const words = (query.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  let termSlugs: Set<string> | null = null;
  if (query.term) {
    const tax = getTaxonomy(store, query.term.taxonomy);
    termSlugs = new Set(
      tax && tax.hierarchical
        ? termAndDescendants(tax, query.term.slug)
        : [query.term.slug],
    );
  }
  const shown = store.entries.filter((entry) => {
    if (entry.typeSlug !== typeSlug) return false;
    if (status !== "all" && entry.status !== status) return false;
    if (query.author && entry.author.toLowerCase() !== query.author.trim().toLowerCase()) return false;
    if (query.term && termSlugs) {
      const mine = entry.terms[query.term.taxonomy] ?? [];
      if (!mine.some((s) => termSlugs.has(s))) return false;
    }
    if (words.length === 0) return true;
    const haystack = [
      entry.title, entry.slug, entry.author, entry.excerpt ?? "",
      JSON.stringify(entry.values),
      ...Object.values(entry.terms).flat(),
    ].join("\n").toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
  const sort = query.sort ?? "newest";
  return shown.sort((a, b) => {
    if (sort === "title") return a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug);
    if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt) || a.slug.localeCompare(b.slug);
    return b.createdAt.localeCompare(a.createdAt) || a.slug.localeCompare(b.slug);
  });
}

/* ------------------------------------------------------------------ */
/* Permalinks                                                          */
/* ------------------------------------------------------------------ */

/** Archive (listing) address, or null when the type has none. */
export function archivePermalink(type: ContentTypeDef): string | null {
  return type.hasArchive ? `/${type.permalinkBase}/` : null;
}

export function entryPermalink(type: ContentTypeDef, entry: ContentEntry): string {
  return `/${type.permalinkBase}/${entry.slug}/`;
}

export function termPermalink(tax: TaxonomyDef, term: TaxonomyTerm): string {
  return `/${tax.slug}/${term.slug}/`;
}

/* ------------------------------------------------------------------ */
/* Persisted shape                                                     */
/* ------------------------------------------------------------------ */

/**
 * Read the persisted store. Anything unreadable becomes an
 * empty store with the problems named — never a silent
 * half-load presented as the owner's data.
 */
export function parseContentStore(value: unknown): { store: ContentStore; problems: ContentProblem[] } {
  if (value === null || value === undefined) return { store: emptyContentStore(), problems: [] };
  if (typeof value !== "object" || Array.isArray(value)) {
    return {
      store: emptyContentStore(),
      problems: [{ where: "store", message: "The saved content-types data is not readable, so nothing was loaded." }],
    };
  }
  const raw = value as Record<string, unknown>;
  const store: ContentStore = {
    version: 1,
    types: Array.isArray(raw.types) ? (raw.types as ContentTypeDef[]) : [],
    taxonomies: Array.isArray(raw.taxonomies) ? (raw.taxonomies as TaxonomyDef[]) : [],
    entries: Array.isArray(raw.entries) ? (raw.entries as ContentEntry[]) : [],
  };
  const problems: ContentProblem[] = [];
  const taxSlugs = new Set(store.taxonomies.map((t) => t.slug));
  for (const tax of store.taxonomies) problems.push(...validateTaxonomyDef(tax));
  const typeSlugs = new Set(store.types.map((t) => t.slug));
  for (const type of store.types) problems.push(...validateContentTypeDef(type, taxSlugs, typeSlugs));
  for (const entry of store.entries) {
    const type = getContentType(store, entry.typeSlug);
    if (!type) {
      problems.push({ where: entry.slug, message: `Entry "${entry.slug}" belongs to unregistered type "${entry.typeSlug}".` });
      continue;
    }
    problems.push(...validateEntryValues(type, entry.values ?? {}, {
      store, selfEntryId: entry.id, selfTypeSlug: entry.typeSlug, selfSlug: entry.slug,
    }).problems);
  }
  return { store, problems };
}

export function serialiseContentStore(store: ContentStore): string {
  return `${JSON.stringify(store, null, 2)}\n`;
}

/* ------------------------------------------------------------------ */
/* Admin model: edit/delete types, duplicate/status, relationships    */
/* ------------------------------------------------------------------ */

/**
 * Edit a registered type (label, supports, taxonomies, fields,
 * archive, permalink base). The slug is the identity and cannot
 * change. Refused as a whole when the new schema would make an
 * existing entry invalid — the owner fixes entries first, data
 * is never silently dropped.
 */
export function updateContentType(
  store: ContentStore,
  slug: string,
  patch: Partial<Omit<RegisterContentTypeInput, "slug">>,
): ContentStore {
  const existing = requireType(store, slug);
  const next = cloneStore(store);
  const taxonomySlugs: string[] = [];
  for (const tax of patch.taxonomies ?? existing.taxonomies) {
    if (typeof tax === "string") {
      taxonomySlugs.push(tax);
    } else {
      if (!getTaxonomy(next, tax.slug)) {
        const problems = validateTaxonomyDef(tax);
        if (problems.length > 0) fail(problems);
        next.taxonomies.push({ ...tax, terms: tax.terms.map((t) => ({ ...t })) });
      }
      taxonomySlugs.push(tax.slug);
    }
  }
  const def: ContentTypeDef = {
    slug,
    label: patch.label ?? existing.label,
    singular: patch.singular ?? existing.singular,
    supports: patch.supports ?? existing.supports,
    taxonomies: [...new Set(taxonomySlugs)],
    fields: JSON.parse(JSON.stringify(patch.fields ?? existing.fields)) as CustomFieldDef[],
    hasArchive: patch.hasArchive ?? existing.hasArchive,
    permalinkBase: patch.permalinkBase ?? existing.permalinkBase,
  };
  const problems = validateContentTypeDef(
    def,
    new Set(next.taxonomies.map((t) => t.slug)),
    new Set(next.types.map((t) => t.slug)),
  );
  const baseClash = next.types.find((t) => t.slug !== slug && t.permalinkBase === def.permalinkBase);
  if (baseClash) {
    problems.push({
      where: slug,
      message: `The URL base "/${def.permalinkBase}/" is already used by "${baseClash.label}". Two types cannot share one address.`,
    });
  }
  if (problems.length > 0) fail(problems);
  // Existing entries must still validate under the new schema.
  const trial: ContentStore = {
    ...next,
    types: next.types.map((t) => (t.slug === slug ? def : t)),
  };
  const entryProblems: ContentProblem[] = [];
  for (const entry of trial.entries.filter((e) => e.typeSlug === slug)) {
    const checked = validateEntryValues(def, entry.values ?? {}, {
      store: trial, selfEntryId: entry.id, selfTypeSlug: slug, selfSlug: entry.slug,
    });
    for (const p of checked.problems) {
      entryProblems.push({ where: entry.slug, message: `Entry "${entry.title}" would break: ${p.message}` });
    }
    entryProblems.push(...checkTerms(trial, def, entry.terms ?? {}));
  }
  if (entryProblems.length > 0) fail(entryProblems);
  next.types = next.types.map((t) => (t.slug === slug ? def : t));
  return next;
}

/**
 * Delete a content type. Refused while entries exist (unless
 * `force`, which deletes them too) and while another type's
 * relationship field points at it. Taxonomies are kept.
 */
export function deleteContentType(
  store: ContentStore,
  slug: string,
  options: { force?: boolean } = {},
): ContentStore {
  const type = requireType(store, slug);
  const problems: ContentProblem[] = [];
  const mine = store.entries.filter((e) => e.typeSlug === slug);
  if (mine.length > 0 && !options.force) {
    problems.push({
      where: slug,
      message: `"${type.label}" still has ${mine.length} ${mine.length === 1 ? "entry" : "entries"}. Delete the entries first, or confirm deleting everything.`,
    });
  }
  for (const other of store.types) {
    if (other.slug === slug) continue;
    for (const { field } of relationshipTargets(other.fields).filter((r) => r.relatedType === slug)) {
      problems.push({
        where: field,
        message: `"${other.label}" field "${field}" links to "${type.label}" — remove that field before deleting the type.`,
      });
    }
  }
  if (problems.length > 0) fail(problems);
  const next = cloneStore(store);
  next.types = next.types.filter((t) => t.slug !== slug);
  next.entries = next.entries.filter((e) => e.typeSlug !== slug);
  return next;
}

/** Delete a taxonomy; refused while a type uses it or entries carry its terms. */
export function deleteTaxonomy(store: ContentStore, slug: string): ContentStore {
  const tax = getTaxonomy(store, slug);
  if (!tax) throw new Error(`Taxonomy "${slug}" is not registered.`);
  const users = store.types.filter((t) => t.taxonomies.includes(slug));
  if (users.length > 0) {
    throw new Error(
      `"${tax.label}" is used by ${users.map((t) => `"${t.label}"`).join(", ")} — detach it there before deleting.`,
    );
  }
  const next = cloneStore(store);
  next.taxonomies = next.taxonomies.filter((t) => t.slug !== slug);
  return next;
}

/** Duplicate an entry as a draft with a fresh slug ("-copy", "-copy-2", …). */
export function duplicateEntry(
  store: ContentStore,
  typeSlug: string,
  slugOrId: string,
  now: Date = new Date(),
): { store: ContentStore; entry: ContentEntry } {
  const existing = getEntry(store, typeSlug, slugOrId);
  if (!existing) throw new Error(`Entry "${slugOrId}" does not exist.`);
  let slug = `${existing.slug}-copy`;
  for (let n = 2; store.entries.some((e) => e.typeSlug === typeSlug && e.slug === slug); n += 1) {
    slug = `${existing.slug}-copy-${n}`;
  }
  return createEntry(store, typeSlug, {
    title: `${existing.title} (copy)`,
    slug,
    status: "draft",
    body: existing.body,
    excerpt: existing.excerpt,
    cover: existing.cover,
    coverAlt: existing.coverAlt,
    values: JSON.parse(JSON.stringify(existing.values)) as Record<string, unknown>,
    terms: JSON.parse(JSON.stringify(existing.terms)) as Record<string, string[]>,
    author: existing.author,
  }, { now });
}

export function setEntryStatus(
  store: ContentStore,
  typeSlug: string,
  slugOrId: string,
  status: EntryStatus,
  now: Date = new Date(),
): { store: ContentStore; entry: ContentEntry } {
  if (status !== "draft" && status !== "published") {
    throw new Error(`Unknown entry status "${String(status)}" — use draft or published.`);
  }
  return updateEntry(store, typeSlug, slugOrId, { status }, now);
}

/**
 * Resolve a relationship value to its entries, in reference
 * order. Missing targets are skipped (validation catches them
 * at save time); `publishedOnly` is the rendering gate.
 */
export function resolveRelationship(
  store: ContentStore,
  field: CustomFieldDef,
  value: FieldValue | undefined,
  options: { publishedOnly?: boolean } = {},
): ContentEntry[] {
  if (field.type !== "relationship" || !field.relatedType || value === undefined) return [];
  const refs = Array.isArray(value) ? value : [value];
  const out: ContentEntry[] = [];
  for (const ref of refs) {
    if (typeof ref !== "string") continue;
    const hit = getEntry(store, field.relatedType, ref);
    if (!hit) continue;
    if (options.publishedOnly && hit.status !== "published") continue;
    if (!out.some((e) => e.id === hit.id)) out.push(hit);
  }
  return out;
}

/** Picker options for a relationship field (admin model). */
export function relationshipOptions(
  store: ContentStore,
  relatedType: string,
  query = "",
): { id: string; slug: string; title: string; status: EntryStatus }[] {
  return listEntries(store, relatedType, { query, sort: "title" }).map((e) => ({
    id: e.id, slug: e.slug, title: e.title, status: e.status,
  }));
}

/* ------------------------------------------------------------------ */
/* Database wiring: rows, parameterised SQL, local store              */
/*                                                                     */
/* The website's own database holds three auto-created tables        */
/* (auto-tables.ts: content_types / content_taxonomies /             */
/* content_entries). Each row keeps indexed columns for admin        */
/* lists plus the full JSON in `data`, the same shape discipline     */
/* as pages/posts. Supabase uses the same rows over PostgREST        */
/* (upsert) with the paste-ready DDL from supabaseAutoTablesSql.     */
/* ------------------------------------------------------------------ */

export type ContentSqlDialect = "mysql" | "postgres";

export interface ContentRows {
  types: Record<string, string | null>[];
  taxonomies: Record<string, string | null>[];
  entries: Record<string, string | null>[];
}

export function contentStoreToRows(store: ContentStore): ContentRows {
  return {
    types: store.types.map((t) => ({
      id: t.slug,
      slug: t.slug,
      label: t.label,
      data: JSON.stringify(t),
      created_at: "",
      updated_at: null,
    })),
    taxonomies: store.taxonomies.map((t) => ({
      id: t.slug,
      slug: t.slug,
      label: t.label,
      data: JSON.stringify(t),
      created_at: "",
      updated_at: null,
    })),
    entries: store.entries.map((e) => ({
      id: e.id,
      type_slug: e.typeSlug,
      slug: e.slug,
      title: e.title,
      status: e.status,
      data: JSON.stringify(e),
      created_at: e.createdAt,
      updated_at: e.updatedAt,
    })),
  };
}

function rowData(row: Record<string, unknown>): unknown {
  const data = row.data;
  if (typeof data === "string") {
    try { return JSON.parse(data) as unknown; } catch { return null; }
  }
  return data ?? null;
}

/** Rebuild the store from database rows; unreadable rows are named. */
export function contentStoreFromRows(rows: {
  types?: Record<string, unknown>[];
  taxonomies?: Record<string, unknown>[];
  entries?: Record<string, unknown>[];
}): { store: ContentStore; problems: ContentProblem[] } {
  const problems: ContentProblem[] = [];
  const collect = (list: Record<string, unknown>[] | undefined, kind: string): unknown[] => {
    const out: unknown[] = [];
    for (const row of list ?? []) {
      const data = rowData(row);
      if (data === null || typeof data !== "object") {
        problems.push({
          where: String(row.id ?? row.slug ?? kind),
          message: `A saved ${kind} row could not be read, so it was not loaded.`,
        });
        continue;
      }
      out.push(data);
    }
    return out;
  };
  const parsed = parseContentStore({
    version: 1,
    types: collect(rows.types, "content type"),
    taxonomies: collect(rows.taxonomies, "taxonomy"),
    entries: collect(rows.entries, "entry"),
  });
  return { store: parsed.store, problems: [...problems, ...parsed.problems] };
}

const CONTENT_TABLE_COLUMNS: Record<keyof ContentRows, string[]> = {
  types: ["id", "slug", "label", "data", "created_at", "updated_at"],
  taxonomies: ["id", "slug", "label", "data", "created_at", "updated_at"],
  entries: ["id", "type_slug", "slug", "title", "status", "data", "created_at", "updated_at"],
};

const CONTENT_TABLE_NAMES: Record<keyof ContentRows, string> = {
  types: "content_types",
  taxonomies: "content_taxonomies",
  entries: "content_entries",
};

function contentTableName(prefix: string, key: keyof ContentRows): string {
  const clean = prefix === "" ? "kelik_" : prefix;
  if (!/^[a-z][a-z0-9_]*$/i.test(clean)) {
    throw new Error(`Table prefix "${prefix}" is not a safe SQL identifier.`);
  }
  return `${clean}${CONTENT_TABLE_NAMES[key]}`;
}

export interface ContentSqlStatement {
  describe: string;
  sql: string;
  params: unknown[];
}

function placeholders(dialect: ContentSqlDialect, count: number): string {
  return dialect === "mysql"
    ? Array.from({ length: count }, () => "?").join(", ")
    : Array.from({ length: count }, (_, i) => `$${i + 1}`).join(", ");
}

function qident(dialect: ContentSqlDialect, name: string): string {
  return dialect === "mysql" ? `\`${name}\`` : name;
}

/**
 * Replace-all sync statements for the content tables (the same
 * discipline as sqlReplaceRows): DELETE then parameterised
 * INSERTs. Identifiers come only from the allowlist above and
 * the validated prefix; every value is a bound parameter.
 * Run inside a transaction where the driver supports one.
 */
export function contentStoreReplaceStatements(
  dialect: ContentSqlDialect,
  prefix: string,
  store: ContentStore,
): ContentSqlStatement[] {
  const rows = contentStoreToRows(store);
  const statements: ContentSqlStatement[] = [];
  for (const key of ["entries", "types", "taxonomies"] as (keyof ContentRows)[]) {
    statements.push({
      describe: `Clear ${CONTENT_TABLE_NAMES[key]}`,
      sql: `DELETE FROM ${qident(dialect, contentTableName(prefix, key))}`,
      params: [],
    });
  }
  for (const key of ["types", "taxonomies", "entries"] as (keyof ContentRows)[]) {
    const columns = CONTENT_TABLE_COLUMNS[key];
    const sql =
      `INSERT INTO ${qident(dialect, contentTableName(prefix, key))} ` +
      `(${columns.map((c) => qident(dialect, c)).join(", ")}) VALUES (${placeholders(dialect, columns.length)})`;
    for (const row of rows[key]) {
      statements.push({
        describe: `Save ${CONTENT_TABLE_NAMES[key]} row ${String(row.id)}`,
        sql,
        params: columns.map((c) => row[c] ?? null),
      });
    }
  }
  return statements;
}

/** SELECT statements that read the whole content store back. */
export function contentStoreReadQueries(
  dialect: ContentSqlDialect,
  prefix: string,
): { key: keyof ContentRows; sql: string }[] {
  return (Object.keys(CONTENT_TABLE_COLUMNS) as (keyof ContentRows)[]).map((key) => ({
    key,
    sql:
      `SELECT ${CONTENT_TABLE_COLUMNS[key].map((c) => qident(dialect, c)).join(", ")} ` +
      `FROM ${qident(dialect, contentTableName(prefix, key))}`,
  }));
}

export interface ContentSqlExecutor {
  query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
}

/** Save the store into the website's own MySQL/Postgres database. */
export async function saveContentStoreSql(
  executor: ContentSqlExecutor,
  dialect: ContentSqlDialect,
  prefix: string,
  store: ContentStore,
): Promise<{ statements: number }> {
  const statements = contentStoreReplaceStatements(dialect, prefix, store);
  for (const statement of statements) {
    await executor.query(statement.sql, statement.params);
  }
  return { statements: statements.length };
}

/** Load the store from the website's own MySQL/Postgres database. */
export async function loadContentStoreSql(
  executor: ContentSqlExecutor,
  dialect: ContentSqlDialect,
  prefix: string,
): Promise<{ store: ContentStore; problems: ContentProblem[] }> {
  const rows: { types?: Record<string, unknown>[]; taxonomies?: Record<string, unknown>[]; entries?: Record<string, unknown>[] } = {};
  for (const query of contentStoreReadQueries(dialect, prefix)) {
    rows[query.key] = await executor.query(query.sql, []);
  }
  return contentStoreFromRows(rows);
}

/* ---------------- Local store (labelled local-only) ---------------- */

export interface ContentStoreBacking {
  read(): string | null;
  write(text: string): void;
}

export interface LocalContentStore {
  kind: "local";
  /** Honest label for the UI: this never leaves the device. */
  label: string;
  load(): { store: ContentStore; problems: ContentProblem[] };
  save(store: ContentStore): void;
}

/**
 * Local-only persistence (no database connected yet): one JSON
 * document in the supplied backing (a file, localStorage, or —
 * by default — memory). Saving an invalid store is refused.
 */
export function createLocalContentStore(backing?: ContentStoreBacking): LocalContentStore {
  let memory: string | null = null;
  const io: ContentStoreBacking = backing ?? {
    read: () => memory,
    write: (text) => { memory = text; },
  };
  return {
    kind: "local",
    label: "Local only — saved on this device, not in a database",
    load() {
      const raw = io.read();
      if (raw === null || raw.trim() === "") return { store: emptyContentStore(), problems: [] };
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        return {
          store: emptyContentStore(),
          problems: [{ where: "store", message: "The saved local content-types data is not readable, so nothing was loaded." }],
        };
      }
      return parseContentStore(parsed);
    },
    save(store: ContentStore) {
      const { problems } = parseContentStore(JSON.parse(serialiseContentStore(store)) as unknown);
      if (problems.length > 0) fail(problems);
      io.write(serialiseContentStore(store));
    },
  };
}
