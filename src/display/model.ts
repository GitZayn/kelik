/**
 * Display conditions + popup rules — the pure, testable core.
 *
 * Two declarative engines share one condition vocabulary:
 *
 *  - SHOWWHEN / HIDEWHEN on an element: comma-separated clauses,
 *    all of which must hold (SHOWWHEN) or any of which hides
 *    (HIDEWHEN). Inside a clause, `|` separates alternatives.
 *      SHOWWHEN "page:post, category:news|sport, device:mobile"
 *      HIDEWHEN "user:signed-in, referrer:google.com"
 *    Clause keys: page (home/page/post/single/archive/search/
 *    404/shop/product or a path slug), path, category, tag,
 *    author, user (signed-in/signed-out or a role name), device
 *    (mobile/tablet/desktop), referrer (host text or "direct"),
 *    campaign (utm_campaign value), after / before / date
 *    (ISO dates; date takes "2026-12-01..2026-12-31").
 *
 *  - MODAL popup rules: TRIGGER (load/scroll/element/idle/exit),
 *    FREQUENCY (once/session/always/cap), DEVICE, REFERRER,
 *    SCHEDULE (date-time window) and CLOSEAFTERSUBMIT. The
 *    modal's own SHOWWHEN/HIDEWHEN target where it may appear.
 *
 * Honesty contract: clauses the compiler can decide (page type,
 * path, category, author — from the compile context and HEAD
 * AUTHOR) are resolved at compile time: an element that cannot
 * show on this page is pruned from BOTH targets and the mirror,
 * so visible text and mirror text stay identical. Clauses that
 * depend on the visitor (user, device, referrer, campaign,
 * date) compile to a data attribute the fixed runtime evaluates;
 * the content stays in the HTML source and the canvas mirror
 * exactly like a closed MODAL or a HIDDEN panel, and the
 * condition itself is visible in the markup — nothing is
 * cloaked. A SHOWWHEN element starts hidden and is revealed
 * only when the runtime proves the condition (no-JS visitors do
 * not see content whose condition cannot be checked); a
 * HIDEWHEN element starts visible and is hidden only when the
 * runtime proves the exclusion.
 */

import type { BodyNode, ProgramNode, Prop } from "../ast.js";
import { getProp, walkBody } from "../ast.js";

/** Clause keys a SHOWWHEN/HIDEWHEN condition may use. */
export const DISPLAY_KEYS = [
  "page", "path", "category", "tag", "author",
  "user", "device", "referrer", "campaign",
  "after", "before", "date",
] as const;
export type DisplayKey = (typeof DISPLAY_KEYS)[number];

/** Page types the `page:` clause recognises (a slug also works). */
export const PAGE_TYPES = [
  "home", "page", "post", "single", "archive", "search", "404", "shop", "product",
] as const;

export const DEVICE_KINDS = ["mobile", "tablet", "desktop"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

/** One `key:value|value` clause. Values are lower-cased slugs/text. */
export interface DisplayClause {
  key: DisplayKey;
  values: string[];
}

/** Facts about the page being compiled (known at build time). */
export interface DisplayContext {
  /** e.g. "home", "post", "archive", "404", "shop". */
  pageType?: string;
  /** Site-relative path, e.g. "blog/my-post.html" or "/about". */
  path?: string;
  categories?: string[];
  tags?: string[];
  author?: string;
}

/** Visitor facts, only known in the browser. */
export interface VisitorContext extends DisplayContext {
  /** "signed-in" / "signed-out", plus role names when known. */
  user?: string[];
  device?: DeviceKind;
  /** Referrer host/URL, "" for direct. */
  referrer?: string;
  campaign?: string;
  /** Epoch ms "now" for date clauses (defaults to Date.now()). */
  now?: number;
}

const SLUG_RE = /^[a-z0-9][a-z0-9._/-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?)?$/;

function validDateValue(value: string): boolean {
  return DATE_RE.test(value) && !Number.isNaN(Date.parse(value.replace(" ", "T")));
}

/**
 * Parse a SHOWWHEN/HIDEWHEN value into clauses, or null when
 * malformed (unknown key, empty value, bad device/date/user).
 */
export function parseDisplayCondition(raw: string): DisplayClause[] | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const clauses: DisplayClause[] = [];
  for (const part of trimmed.split(",")) {
    const clause = part.trim();
    const colon = clause.indexOf(":");
    if (colon <= 0) return null;
    const key = clause.slice(0, colon).trim().toLowerCase();
    if (!(DISPLAY_KEYS as readonly string[]).includes(key)) return null;
    const values = clause
      .slice(colon + 1)
      .split("|")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    if (values.length === 0) return null;
    for (const value of values) {
      if (key === "device" && !(DEVICE_KINDS as readonly string[]).includes(value)) return null;
      if ((key === "after" || key === "before") && !validDateValue(value)) return null;
      if (key === "date") {
        const range = value.split("..");
        if (range.length > 2 || range.some((d) => !validDateValue(d))) return null;
        if (range.length === 2 && Date.parse(range[0] as string) > Date.parse(range[1] as string)) return null;
      }
      if (value === "__never__") continue; // internal decided-hide marker
      if (
        (key === "page" || key === "path" || key === "category" || key === "tag" ||
          key === "author" || key === "user" || key === "campaign") &&
        !SLUG_RE.test(value.replace(/\s+/g, "-"))
      ) {
        return null;
      }
      if (key === "referrer" && /[\s<>"']/.test(value)) return null;
    }
    clauses.push({ key: key as DisplayKey, values });
  }
  return clauses.length > 0 ? clauses : null;
}

/** Slug form used for category/tag/author/user comparisons. */
export function displaySlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Normalise a page path for comparison: no leading slash, no .html. */
export function normalisePath(path: string): string {
  return path
    .trim()
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/\.html?$/, "")
    .replace(/\/index$/, "")
    .replace(/\/$/, "");
}

/**
 * Derive a page type from a site-relative path: index → home,
 * 404 → 404, search → search, blog index → archive, a blog post
 * path → post, shop paths → shop/product, anything else → page.
 * Returns undefined when no path is known.
 */
export function pageTypeFromPath(path: string | undefined): string | undefined {
  if (path === undefined || path.trim() === "") return undefined;
  const p = normalisePath(path);
  if (p === "" || p === "index") return "home";
  if (p === "404") return "404";
  if (p === "search") return "search";
  if (p === "blog" || p.endsWith("/archive") || p === "archive") return "archive";
  if (p.startsWith("blog/")) return "post";
  if (p === "shop" || p === "store") return "shop";
  if (p.startsWith("shop/") || p.startsWith("product/") || p.startsWith("products/")) return "product";
  return "page";
}

/** Device kind for a viewport width (the site's own breakpoints). */
export function deviceForWidth(width: number): DeviceKind {
  return width <= 760 ? "mobile" : width <= 1024 ? "tablet" : "desktop";
}

type TriState = boolean | null; // null = cannot decide with this context

function clauseMatches(clause: DisplayClause, ctx: VisitorContext): TriState {
  const { key, values } = clause;
  switch (key) {
    case "page": {
      const type = ctx.pageType?.trim().toLowerCase() ?? pageTypeFromPath(ctx.path);
      const slug = ctx.path !== undefined ? normalisePath(ctx.path) : undefined;
      if (type === undefined && slug === undefined) return null;
      return values.some(
        (v) =>
          v === type ||
          (v === "single" && type === "post") ||
          (v === "post" && type === "single") ||
          (slug !== undefined && (v === slug || v === slug.split("/").pop())),
      );
    }
    case "path": {
      if (ctx.path === undefined) return null;
      const slug = normalisePath(ctx.path);
      return values.some((v) => {
        const want = normalisePath(v);
        return want.endsWith("/*")
          ? slug.startsWith(want.slice(0, -1))
          : slug === want;
      });
    }
    case "category":
    case "tag": {
      const have = key === "category" ? ctx.categories : ctx.tags;
      if (have === undefined) return null;
      const slugs = new Set(have.map(displaySlug));
      return values.some((v) => slugs.has(displaySlug(v)));
    }
    case "author": {
      if (ctx.author === undefined || ctx.author.trim() === "") return null;
      return values.some((v) => displaySlug(v) === displaySlug(ctx.author as string));
    }
    case "user": {
      if (ctx.user === undefined) return null;
      const have = new Set(ctx.user.map(displaySlug));
      return values.some((v) => have.has(displaySlug(v)));
    }
    case "device": {
      if (ctx.device === undefined) return null;
      return values.includes(ctx.device);
    }
    case "referrer": {
      if (ctx.referrer === undefined) return null;
      const ref = ctx.referrer.trim().toLowerCase();
      return values.some((v) => (v === "direct" ? ref === "" : ref.includes(v)));
    }
    case "campaign": {
      if (ctx.campaign === undefined) return null;
      return values.some((v) => displaySlug(v) === displaySlug(ctx.campaign as string));
    }
    case "after":
    case "before":
    case "date": {
      const now = ctx.now ?? Date.now();
      return values.some((v) => {
        if (key === "after") return now >= Date.parse(v.replace(" ", "T"));
        if (key === "before") return now < Date.parse(v.replace(" ", "T"));
        const range = v.split("..");
        const from = Date.parse((range[0] as string).replace(" ", "T"));
        const toRaw = range[1] ?? (range[0] as string);
        // A bare end date covers that whole day.
        const to = Date.parse(toRaw.replace(" ", "T")) + (/^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? 86_400_000 : 0);
        return now >= from && now < to;
      });
    }
  }
}

/**
 * Evaluate SHOWWHEN + HIDEWHEN against a context. Returns true
 * (show), false (hide), or null when a visitor-dependent clause
 * cannot be decided yet. SHOWWHEN clauses must all hold;
 * HIDEWHEN hides when any clause holds. An undecidable
 * HIDEWHEN clause alone does not block showing (the runtime
 * re-checks); an undecidable SHOWWHEN clause blocks a
 * compile-time decision.
 */
export function evaluateDisplay(
  show: DisplayClause[] | null,
  hide: DisplayClause[] | null,
  ctx: VisitorContext,
): TriState {
  let undecided = false;
  for (const clause of show ?? []) {
    const result = clauseMatches(clause, ctx);
    if (result === false) return false;
    if (result === null) undecided = true;
  }
  for (const clause of hide ?? []) {
    const result = clauseMatches(clause, ctx);
    if (result === true) return false;
    if (result === null) undecided = true;
  }
  return undecided ? null : true;
}

/** Clauses the compiler cannot decide with `ctx` (runtime remainder). */
function runtimeRemainder(
  clauses: DisplayClause[] | null,
  ctx: VisitorContext,
): DisplayClause[] {
  return (clauses ?? []).filter((clause) => clauseMatches(clause, ctx) === null);
}

/** Serialise clauses back to the authored syntax. */
export function formatDisplayCondition(clauses: DisplayClause[]): string {
  return clauses.map((c) => `${c.key}:${c.values.join("|")}`).join(", ");
}

/**
 * The data-attribute payload for a runtime-gated element:
 * `{"s":[["device",["mobile"]]],"h":[...]}` — or `{"never":1}`
 * for a modal the compiler proved cannot show on this page
 * (modals are kept in the document so openers keep a target;
 * the runtime refuses to open them).
 */
export function displayAttrValue(
  show: DisplayClause[] | null,
  hide: DisplayClause[] | null,
): string {
  if ((show ?? []).some((c) => c.values.includes("__never__"))) {
    return JSON.stringify({ never: 1 });
  }
  const pack = (clauses: DisplayClause[] | null) =>
    (clauses ?? []).map((c) => [c.key, c.values]);
  const payload: Record<string, unknown> = {};
  if (show && show.length > 0) payload.s = pack(show);
  if (hide && hide.length > 0) payload.h = pack(hide);
  return JSON.stringify(payload);
}

/** True when either prop is present on the element. */
export function hasDisplayProps(props: Prop[] | undefined): boolean {
  if (!props) return false;
  return getProp(props, "SHOWWHEN") !== undefined || getProp(props, "HIDEWHEN") !== undefined;
}

function propClauses(props: Prop[], name: string): DisplayClause[] | null {
  const prop = getProp(props, name);
  if (!prop || typeof prop.value !== "string") return null;
  return parseDisplayCondition(prop.value);
}

function nodeProps(node: BodyNode): Prop[] | null {
  if (node.kind === "Container" || node.kind === "Form") return node.props ?? [];
  if ("props" in node && Array.isArray(node.props)) return node.props;
  return null;
}

/**
 * Resolve display conditions against the compile context,
 * mutating the AST before code generation:
 *
 *  - Decided "hide": the element is pruned (both targets and
 *    the mirror lose it together). MODALs are the exception —
 *    they stay, marked SHOWWHEN "page:__never__" internally via
 *    a `never` payload prop value, so ONCLICK openers keep a
 *    real target and the runtime simply refuses to open it.
 *  - Decided "show": the props are stripped (zero runtime cost).
 *  - Undecided: props are rewritten to the runtime remainder
 *    only, so the emitted data attribute carries just the
 *    visitor-dependent clauses.
 *
 * Returns the number of pruned elements.
 */
export function applyDisplayConditions(ast: ProgramNode, ctx: DisplayContext): number {
  const children = ast.page?.body?.children;
  if (!children) return 0;
  const context: VisitorContext = { ...ctx };
  let pruned = 0;

  const visitList = (nodes: BodyNode[]): BodyNode[] => {
    const out: BodyNode[] = [];
    for (const node of nodes) {
      const props = nodeProps(node);
      let drop = false;
      if (props && hasDisplayProps(props)) {
        const show = propClauses(props, "SHOWWHEN");
        const hide = propClauses(props, "HIDEWHEN");
        // Malformed conditions are semantic errors (KL3179); the
        // compile has already failed, so leave the node alone.
        if (
          (getProp(props, "SHOWWHEN") === undefined || show !== null) &&
          (getProp(props, "HIDEWHEN") === undefined || hide !== null)
        ) {
          const decision = evaluateDisplay(show, hide, context);
          if (decision === false && node.kind !== "Modal") {
            drop = true;
            pruned += 1;
          } else if (decision === true) {
            for (const prop of props) {
              if (prop.name === "SHOWWHEN" || prop.name === "HIDEWHEN") prop.value = "";
            }
            removeEmptyDisplayProps(props);
          } else {
            // Undecided (or a decided-hide modal): keep only the
            // runtime remainder. A decided-hide modal gets an
            // impossible clause so every runtime refuses it.
            const showRest =
              decision === false ? [{ key: "page" as DisplayKey, values: ["__never__"] }] : runtimeRemainder(show, context);
            const hideRest = decision === false ? [] : runtimeRemainder(hide, context);
            rewriteDisplayProp(props, "SHOWWHEN", showRest);
            rewriteDisplayProp(props, "HIDEWHEN", hideRest);
          }
        }
      }
      if (drop) continue;
      // Recurse into child lists.
      if (
        node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" ||
        node.kind === "Modal" || node.kind === "FormStep" || node.kind === "Consent"
      ) {
        node.children = visitList(node.children);
      } else if (node.kind === "Tabs") {
        for (const tab of node.tabs) tab.children = visitList(tab.children);
      } else if (node.kind === "Accordion") {
        for (const item of node.items) item.children = visitList(item.children);
      } else if (node.kind === "Steps") {
        for (const item of node.items) item.children = visitList(item.children);
      }
      out.push(node);
    }
    return out;
  };

  ast.page!.body!.children = visitList(children);
  return pruned;
}

function removeEmptyDisplayProps(props: Prop[]): void {
  for (let i = props.length - 1; i >= 0; i--) {
    const prop = props[i] as Prop;
    if ((prop.name === "SHOWWHEN" || prop.name === "HIDEWHEN") && prop.value === "") {
      props.splice(i, 1);
    }
  }
}

function rewriteDisplayProp(props: Prop[], name: string, clauses: DisplayClause[]): void {
  const prop = getProp(props, name);
  if (clauses.length === 0) {
    if (prop) props.splice(props.indexOf(prop), 1);
    return;
  }
  const value = formatDisplayCondition(clauses);
  if (prop) prop.value = value;
  else {
    const anchor = props[0];
    props.push({
      name,
      value,
      span: anchor?.span ?? { line: 1, column: 1, endLine: 1, endColumn: 1 },
    });
  }
}

/**
 * The display context a compile can know without being told:
 * HEAD AUTHOR, plus the page path the caller supplies (project
 * builds know it; a bare source compile may not). Explicit
 * context values win over derived ones.
 */
export function deriveDisplayContext(
  ast: ProgramNode,
  explicit: DisplayContext | undefined,
  pagePath: string | undefined,
): DisplayContext {
  const headProps = ast.page?.head?.props ?? [];
  const authorProp = getProp(headProps, "AUTHOR");
  const author =
    explicit?.author ??
    (authorProp && typeof authorProp.value === "string" ? authorProp.value : undefined);
  const path = explicit?.path ?? pagePath;
  return {
    ...(explicit?.pageType ?? pageTypeFromPath(path)
      ? { pageType: explicit?.pageType ?? pageTypeFromPath(path) }
      : {}),
    ...(path !== undefined ? { path } : {}),
    ...(explicit?.categories !== undefined ? { categories: explicit.categories } : {}),
    ...(explicit?.tags !== undefined ? { tags: explicit.tags } : {}),
    ...(author !== undefined && author.trim() !== "" ? { author } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Popup triggers + rules (MODAL props)                                */
/* ------------------------------------------------------------------ */

/** One automatic-open trigger. `value` is seconds / percent / element id. */
export interface PopupTrigger {
  kind: "load" | "scroll" | "element" | "idle" | "exit";
  value?: number | string;
}

export interface PopupFrequency {
  kind: "once" | "session" | "always" | "cap";
  /** cap only: maximum opens. */
  cap?: number;
  /** cap only: window in days the cap applies over. */
  days?: number;
}

export interface PopupRules {
  triggers: PopupTrigger[];
  frequency: PopupFrequency;
  devices: DeviceKind[];
  referrers: string[];
  /** Schedule window, epoch ms (either end may be open). */
  scheduleFrom?: number;
  scheduleTo?: number;
  closeAfterSubmit: boolean;
}

export const POPUP_PROP_NAMES = [
  "TRIGGER", "FREQUENCY", "DEVICE", "REFERRER", "SCHEDULE", "CLOSEAFTERSUBMIT",
] as const;

function parseSeconds(raw: string): number | null {
  const m = /^(\d+(?:\.\d+)?)(s|ms)?$/.exec(raw.trim().toLowerCase());
  if (!m) return null;
  const n = Number(m[1]);
  const seconds = m[2] === "ms" ? n / 1000 : n;
  return seconds >= 0 && seconds <= 3600 ? seconds : null;
}

/**
 * Parse a TRIGGER value: comma-separated triggers, any of which
 * opens the popup. "load:5s" (delay after load; bare "load" =
 * immediate), "scroll:50%" (scroll depth), "element:pricing"
 * (that element scrolls into view), "idle:30s" (inactivity),
 * "exit" (exit intent). Null when malformed.
 */
export function parsePopupTriggers(raw: string): PopupTrigger[] | null {
  const triggers: PopupTrigger[] = [];
  for (const part of raw.split(",")) {
    const item = part.trim().toLowerCase();
    if (item === "") return null;
    const colon = item.indexOf(":");
    const kind = colon < 0 ? item : item.slice(0, colon).trim();
    const arg = colon < 0 ? "" : item.slice(colon + 1).trim();
    if (kind === "load") {
      const seconds = arg === "" ? 0 : parseSeconds(arg);
      if (seconds === null) return null;
      triggers.push({ kind, value: seconds });
    } else if (kind === "idle" || kind === "inactivity") {
      const seconds = parseSeconds(arg);
      if (seconds === null || seconds <= 0) return null;
      triggers.push({ kind: "idle", value: seconds });
    } else if (kind === "scroll") {
      const m = /^(\d+(?:\.\d+)?)%?$/.exec(arg);
      if (!m) return null;
      const percent = Number(m[1]);
      if (percent <= 0 || percent > 100) return null;
      triggers.push({ kind, value: percent });
    } else if (kind === "element") {
      const id = arg.replace(/^#/, "");
      if (!/^[a-z][a-z0-9_-]*$/i.test(id)) return null;
      triggers.push({ kind, value: id });
    } else if (kind === "exit" || kind === "exit-intent") {
      if (arg !== "") return null;
      triggers.push({ kind: "exit" });
    } else {
      return null;
    }
  }
  return triggers.length > 0 ? triggers : null;
}

/**
 * Parse FREQUENCY: "once" (ever, per browser), "session" (once
 * per tab session), "always" (every trigger; the default when
 * no TRIGGER is set is click-only), "cap:3" or "cap:3/7d" (at
 * most 3 opens, optionally within a rolling 7-day window).
 */
export function parsePopupFrequency(raw: string): PopupFrequency | null {
  const value = raw.trim().toLowerCase();
  if (value === "once" || value === "session" || value === "always") return { kind: value };
  const m = /^cap:(\d+)(?:\/(\d+)d)?$/.exec(value);
  if (!m) return null;
  const cap = Number(m[1]);
  const days = m[2] === undefined ? undefined : Number(m[2]);
  if (cap < 1 || cap > 100 || (days !== undefined && (days < 1 || days > 365))) return null;
  return { kind: "cap", cap, ...(days !== undefined ? { days } : {}) };
}

/** Parse DEVICE: "mobile", "mobile|tablet", "desktop", … */
export function parsePopupDevices(raw: string): DeviceKind[] | null {
  const devices = raw.split(/[|,]/).map((d) => d.trim().toLowerCase()).filter(Boolean);
  if (devices.length === 0) return null;
  if (!devices.every((d) => (DEVICE_KINDS as readonly string[]).includes(d))) return null;
  return [...new Set(devices)] as DeviceKind[];
}

/** Parse REFERRER: host text alternatives, "direct" for none. */
export function parsePopupReferrers(raw: string): string[] | null {
  const refs = raw.split("|").map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (refs.length === 0 || refs.some((r) => /[\s<>"']/.test(r))) return null;
  return refs;
}

/**
 * Parse SCHEDULE: "2026-12-01..2026-12-31" or datetimes; either
 * end may be omitted ("2026-12-01.." / "..2026-12-31"). A bare
 * end date covers that whole day (visitor local time at runtime;
 * the epoch here is only for validation).
 */
export function parsePopupSchedule(
  raw: string,
): { from?: number; to?: number; fromRaw?: string; toRaw?: string } | null {
  const parts = raw.trim().split("..");
  if (parts.length !== 2) return null;
  const [fromRaw, toRaw] = parts.map((p) => p.trim());
  if (!fromRaw && !toRaw) return null;
  if (fromRaw && !validDateValue(fromRaw)) return null;
  if (toRaw && !validDateValue(toRaw)) return null;
  const from = fromRaw ? Date.parse(fromRaw.replace(" ", "T")) : undefined;
  const to = toRaw
    ? Date.parse(toRaw.replace(" ", "T")) + (/^\d{4}-\d{2}-\d{2}$/.test(toRaw) ? 86_400_000 : 0)
    : undefined;
  if (from !== undefined && to !== undefined && from >= to) return null;
  return {
    ...(from !== undefined ? { from, fromRaw } : {}),
    ...(to !== undefined ? { to, toRaw } : {}),
  };
}

function propString(props: Prop[], name: string): string | undefined {
  const prop = getProp(props, name);
  return prop && typeof prop.value === "string" ? prop.value : undefined;
}

export function propBool(props: Prop[], name: string): boolean {
  const prop = getProp(props, name);
  if (!prop) return false;
  return prop.value === true ||
    (typeof prop.value === "string" && prop.value.trim().toLowerCase() === "true");
}

/** True when the MODAL carries any popup-rule prop. */
export function hasPopupProps(props: Prop[] | undefined): boolean {
  if (!props) return false;
  return POPUP_PROP_NAMES.some((name) => getProp(props, name) !== undefined);
}

/**
 * The popup rules declared on a MODAL, or null when it carries
 * none / a malformed value (semantic analysis reports KL3180;
 * codegen then emits no automatic behaviour).
 */
export function popupRulesFromProps(props: Prop[]): PopupRules | null {
  if (!hasPopupProps(props)) return null;
  const triggerRaw = propString(props, "TRIGGER");
  const triggers = triggerRaw === undefined ? [] : parsePopupTriggers(triggerRaw);
  if (triggers === null) return null;
  const frequencyRaw = propString(props, "FREQUENCY");
  const frequency = frequencyRaw === undefined ? { kind: "always" as const } : parsePopupFrequency(frequencyRaw);
  if (frequency === null) return null;
  const deviceRaw = propString(props, "DEVICE");
  const devices = deviceRaw === undefined ? [] : parsePopupDevices(deviceRaw);
  if (devices === null) return null;
  const referrerRaw = propString(props, "REFERRER");
  const referrers = referrerRaw === undefined ? [] : parsePopupReferrers(referrerRaw);
  if (referrers === null) return null;
  const scheduleRaw = propString(props, "SCHEDULE");
  const schedule = scheduleRaw === undefined ? null : parsePopupSchedule(scheduleRaw);
  if (scheduleRaw !== undefined && schedule === null) return null;
  return {
    triggers,
    frequency,
    devices,
    referrers,
    ...(schedule?.fromRaw !== undefined ? { scheduleFrom: schedule.from } : {}),
    ...(schedule?.toRaw !== undefined ? { scheduleTo: schedule.to } : {}),
    closeAfterSubmit: propBool(props, "CLOSEAFTERSUBMIT"),
  };
}

/**
 * Compact JSON payload for data-kelik-popup / the canvas scene.
 * Schedule ends travel as raw strings so the runtime interprets
 * naive datetimes in the visitor's local time.
 */
export function popupAttrValue(props: Prop[]): string | null {
  const rules = popupRulesFromProps(props);
  if (!rules) return null;
  const scheduleRaw = propString(props, "SCHEDULE");
  const schedule = scheduleRaw === undefined ? null : parsePopupSchedule(scheduleRaw);
  const payload: Record<string, unknown> = {
    t: rules.triggers.map((t) => (t.value === undefined ? [t.kind] : [t.kind, t.value])),
    f: rules.frequency.kind === "cap"
      ? ["cap", rules.frequency.cap, ...(rules.frequency.days ? [rules.frequency.days] : [])]
      : [rules.frequency.kind],
  };
  if (rules.devices.length > 0) payload.d = rules.devices;
  if (rules.referrers.length > 0) payload.r = rules.referrers;
  if (schedule?.fromRaw !== undefined) payload.from = schedule.fromRaw;
  if (schedule?.toRaw !== undefined) payload.to = schedule.toRaw;
  if (rules.closeAfterSubmit) payload.close = 1;
  return JSON.stringify(payload);
}

/**
 * Pure frequency decision, shared by tests and mirrored by the
 * runtimes: given the stored open timestamps for a popup and
 * the current time, may it open again? "session" is decided by
 * session storage in the runtime (one flag), so here it behaves
 * like "once" over the session's timestamps.
 */
export function frequencyAllows(
  frequency: PopupFrequency,
  opens: number[],
  now: number,
): boolean {
  switch (frequency.kind) {
    case "always":
      return true;
    case "once":
    case "session":
      return opens.length === 0;
    case "cap": {
      const cap = frequency.cap ?? 1;
      const window = frequency.days === undefined
        ? opens
        : opens.filter((t) => now - t < frequency.days! * 86_400_000);
      return window.length < cap;
    }
  }
}

/** Every MODAL on the page that carries popup rules (inventory). */
export function popupModals(ast: ProgramNode): { id: string; rules: PopupRules }[] {
  const out: { id: string; rules: PopupRules }[] = [];
  walkBody(ast.page?.body?.children ?? [], (node) => {
    if (node.kind === "Modal") {
      const rules = popupRulesFromProps(node.props);
      if (rules) out.push({ id: node.id, rules });
    }
  });
  return out;
}
