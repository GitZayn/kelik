/**
 * Kelik plugin system: register new `plugin:NAME` commands without
 * forking the compiler.
 *
 * A plugin is a plain object (see KelikPlugin) listing commands.
 * Each command declares its props, an optional semantic check, and
 * two renderers — one per target. The compiler pipeline treats
 * plugin commands as first-class citizens:
 *
 *   parse     `plugin:NAME` becomes a PluginNode (generic parse;
 *             the registry only tells the parser leaf vs block form)
 *   analyze   unknown command → KL3015; prop specs enforced
 *             (KL3002/KL3006/KL3010); command.check() runs
 *   codegen   renderHtml() output is inserted into the HTML target;
 *             renderCanvas() ops join the canvas scene AND its
 *             semantic mirror (same strings, anti-cloaking holds)
 *   grammar   buildGrammarJson(registry) merges plugin commands, so
 *             agents discover them alongside core commands
 *
 * TRUST MODEL — read this before writing a plugin:
 * Plugins are local code running with compiler-level trust, exactly
 * like a build script. The compiler does NOT sandbox them and does
 * NOT sanitize renderHtml() output: whatever string a plugin returns
 * is inserted into the page as-is. Therefore a plugin MUST escape
 * every piece of user text it interpolates, using the helpers it is
 * handed (helpers.escapeHtml for text, helpers.escapeAttr for
 * attribute values, helpers.safeUrl for href/src URLs — attribute
 * escaping alone does not stop a javascript: href). This raw-emit
 * trust applies ONLY to programmatic plugins loaded as local code;
 * declarative extension packages (docs/PLUGINS.md) run no code and
 * cannot emit raw HTML. renderCanvas() ops are data, not markup, so
 * they need no escaping — the canvas generator JSON-escapes them.
 * Only load plugins from sources you trust, the same rule as any
 * code you run locally.
 *
 * Registry creation never throws. A malformed plugin (bad command
 * name, duplicate command, missing renderer, ...) is reported as a
 * KL3017 diagnostic in registry.diagnostics, the offending command
 * is skipped, and analyze() surfaces the diagnostics so compile()
 * fails loudly instead of silently dropping content.
 */

import { error, spanAt } from "./diagnostics.js";
import type { Diagnostic } from "./diagnostics.js";
import type { PluginNode, Prop } from "./ast.js";
import { safeUrl } from "./safety.js";

/**
 * Specification of one property a command accepts.
 * (Defined here because plugin commands carry them; grammar.ts
 * reuses this shape for core commands so buildGrammarJson can
 * merge both with one code path.)
 */
export interface PropSpec {
  /** Property name in canonical UPPERCASE, e.g. "QUOTE". */
  name: string;
  /** Value kind: quoted string or TRUE/FALSE boolean. */
  type: "string" | "boolean";
  /** When true, omitting the prop is error KL3002. */
  required: boolean;
  /** Optional allowlist of string values (case-insensitive). */
  values?: string[];
  /** One-line description for grammar.json / agent tooling. */
  description?: string;
}

/** Escaping + lookup helpers handed to plugin check/render functions. */
export interface PluginHelpers {
  /** Escape text-node content: & < > */
  escapeHtml(s: string): string;
  /** Escape a double-quoted attribute value: escapeHtml plus " and '. */
  escapeAttr(s: string): string;
  /**
   * Allowlist a URL for href/src: http/https/mailto/tel and
   * relative paths pass; javascript:/data:/protocol-relative
   * hosts become "#". Always pair with escapeAttr at emission.
   */
  safeUrl(url: string): string;
  /** Look up a property by name (first occurrence wins). */
  getProp(props: Prop[], name: string): Prop | undefined;
}

/**
 * One drawing instruction for the canvas target. Plugin renderers
 * return ops; the canvas generator turns them into scene nodes that
 * feed BOTH the drawn canvas and the semantic mirror, so plugin
 * content stays indexable and accessible.
 */
export type CanvasOp =
  | { op: "heading"; level: 1 | 2 | 3; text: string }
  | { op: "text"; text: string }
  | { op: "quote"; text: string; attribution?: string }
  | { op: "button"; text: string; action?: string }
  | { op: "image"; src: string; alt: string }
  | { op: "spacer"; height: number };

export type PluginCommandKind = "block" | "leaf" | "container";

export interface PluginCommand {
  /**
   * Bare command name, canonical UPPERCASE letters/digits/underscore
   * (e.g. "TESTIMONIAL"). Written in source as `plugin:TESTIMONIAL`.
   * Registration is case-insensitive; the canonical form is stored.
   */
  name: string;
  /**
   * "leaf": inline text form only (`plugin:BADGE "New"`).
   * "block": prop lines until END.
   * "container": prop lines and/or child body nodes until END.
   * (Block and container parse identically; the kind documents
   * intent for grammar.json and agents.)
   */
  kind: PluginCommandKind;
  props: PropSpec[];
  /** One-line description for grammar.json / agent tooling. */
  description?: string;
  /** Example Kelik source using this command, for agents. */
  example?: string;
  /**
   * Optional extra semantic checks. Returned diagnostics are merged
   * into the compile result. Use node.span / prop spans so agents
   * can locate the problem; attach a fix when one is mechanical.
   */
  check?(node: PluginNode, helpers: PluginHelpers): Diagnostic[];
  /**
   * HTML target rendering. Output is inserted AS-IS — escape all
   * user text with helpers.escapeHtml / helpers.escapeAttr.
   * Child nodes are rendered by the compiler after this output.
   */
  renderHtml(node: PluginNode, helpers: PluginHelpers): string;
  /**
   * Canvas target rendering as data ops (no escaping needed).
   * Child nodes are rendered by the compiler after these ops.
   */
  renderCanvas(node: PluginNode, helpers: PluginHelpers): CanvasOp[];
}

export interface KelikPlugin {
  /** Plugin identifier, e.g. "testimonial". */
  name: string;
  /** Plugin version, e.g. "1.0.0". */
  version: string;
  commands: PluginCommand[];
}

export interface PluginRegistry {
  /**
   * Look up a command by "plugin:NAME", "NAME", or any case mix.
   * Returns undefined when no plugin registered that name.
   */
  get(name: string): PluginCommand | undefined;
  /** All registered commands, in registration order. */
  list(): PluginCommand[];
  /** The plugins that were passed to createRegistry. */
  plugins: KelikPlugin[];
  /**
   * Validation problems found while building the registry (KL3017).
   * analyze() merges these into the compile diagnostics.
   */
  diagnostics: Diagnostic[];
}

/** Escape text-node content: & < > (local copy; codegen has its own). */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function getPropImpl(props: Prop[], name: string): Prop | undefined {
  return props.find((p) => p.name === name);
}

/** The helpers instance handed to plugin check/render functions. */
export const pluginHelpers: PluginHelpers = {
  escapeHtml,
  escapeAttr,
  safeUrl,
  getProp: getPropImpl,
};

/**
 * Canonical registry key for a command reference: "plugin:" + the
 * UPPERCASE bare name. Accepts "plugin:TESTIMONIAL", "TESTIMONIAL",
 * "plugin:testimonial", ... Returns null when the reference cannot
 * name a plugin command (empty, or a non-plugin namespace).
 */
export function canonicalPluginName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return null;
  const colon = trimmed.indexOf(":");
  if (colon >= 0) {
    const prefix = trimmed.slice(0, colon).toLowerCase();
    if (prefix !== "plugin") return null;
    const bare = trimmed.slice(colon + 1).toUpperCase();
    return bare === "" ? null : `plugin:${bare}`;
  }
  return `plugin:${trimmed.toUpperCase()}`;
}

const PLUGIN_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;
const COMMAND_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const PROP_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const COMMAND_KINDS: ReadonlySet<string> = new Set(["block", "leaf", "container"]);

/**
 * Build a registry from plugins. Never throws: every shape problem
 * becomes a KL3017 diagnostic and the offending piece is skipped.
 * On duplicate command names the first registration wins.
 */
export function createRegistry(plugins: KelikPlugin[] = []): PluginRegistry {
  const diagnostics: Diagnostic[] = [];
  const byKey = new Map<string, PluginCommand>();
  const ordered: PluginCommand[] = [];
  const seenPluginNames = new Set<string>();

  const report = (message: string): void => {
    diagnostics.push(error("KL3017", message, spanAt(1, 1)));
  };

  for (const plugin of plugins ?? []) {
    if (plugin === null || typeof plugin !== "object") {
      report("Invalid plugin: expected an object with name, version and commands");
      continue;
    }
    const pluginName = typeof plugin.name === "string" ? plugin.name : "";
    if (!PLUGIN_NAME_PATTERN.test(pluginName)) {
      report(
        `Invalid plugin name "${String(plugin.name)}": use letters, digits, "-" or "_", starting with a letter`,
      );
      continue;
    }
    if (typeof plugin.version !== "string" || plugin.version.trim() === "") {
      report(`Plugin "${pluginName}" has no version: set a version string such as "1.0.0"`);
      continue;
    }
    if (!Array.isArray(plugin.commands)) {
      report(`Plugin "${pluginName}" has no commands array`);
      continue;
    }
    if (seenPluginNames.has(pluginName.toLowerCase())) {
      report(`Duplicate plugin name "${pluginName}": plugin names must be unique`);
      continue;
    }
    seenPluginNames.add(pluginName.toLowerCase());

    for (const raw of plugin.commands) {
      const command = validateCommand(raw, pluginName, report);
      if (command === null) continue;
      const key = `plugin:${command.name}`;
      if (byKey.has(key)) {
        report(
          `Duplicate plugin command ${key}: already registered by an earlier plugin; the first registration wins`,
        );
        continue;
      }
      byKey.set(key, command);
      ordered.push(command);
    }
  }

  return {
    get(name: string): PluginCommand | undefined {
      const key = canonicalPluginName(name);
      return key === null ? undefined : byKey.get(key);
    },
    list(): PluginCommand[] {
      return [...ordered];
    },
    plugins: [...(plugins ?? [])],
    diagnostics,
  };
}

/**
 * Validate one command's shape. Returns a normalized copy (canonical
 * UPPERCASE name and prop names) or null when the command is
 * unusable. Individual bad props are dropped with a diagnostic.
 */
function validateCommand(
  raw: PluginCommand,
  pluginName: string,
  report: (message: string) => void,
): PluginCommand | null {
  if (raw === null || typeof raw !== "object") {
    report(`Plugin "${pluginName}": invalid command entry (expected an object)`);
    return null;
  }
  const rawName = typeof raw.name === "string" ? raw.name : "";
  if (!COMMAND_NAME_PATTERN.test(rawName)) {
    report(
      `Plugin "${pluginName}": invalid command name "${String(raw.name)}": use uppercase letters, digits and underscores, starting with a letter`,
    );
    return null;
  }
  const name = rawName.toUpperCase();
  const label = `plugin:${name}`;

  if (!COMMAND_KINDS.has(raw.kind)) {
    report(
      `Plugin "${pluginName}": command ${label} has invalid kind "${String(raw.kind)}": expected "block", "leaf" or "container"`,
    );
    return null;
  }
  if (typeof raw.renderHtml !== "function" || typeof raw.renderCanvas !== "function") {
    report(
      `Plugin "${pluginName}": command ${label} must provide renderHtml() and renderCanvas() functions`,
    );
    return null;
  }
  if (raw.check !== undefined && typeof raw.check !== "function") {
    report(`Plugin "${pluginName}": command ${label} check must be a function when present`);
    return null;
  }
  if (!Array.isArray(raw.props)) {
    report(`Plugin "${pluginName}": command ${label} props must be an array of PropSpec`);
    return null;
  }

  const props: PropSpec[] = [];
  const seenProps = new Set<string>();
  for (const spec of raw.props) {
    if (spec === null || typeof spec !== "object" || typeof spec.name !== "string") {
      report(`Plugin "${pluginName}": command ${label} has a prop spec without a name`);
      continue;
    }
    if (!PROP_NAME_PATTERN.test(spec.name)) {
      report(
        `Plugin "${pluginName}": command ${label} has invalid prop name "${spec.name}": use letters, digits and underscores, starting with a letter`,
      );
      continue;
    }
    const propName = spec.name.toUpperCase();
    if (spec.type !== "string" && spec.type !== "boolean") {
      report(
        `Plugin "${pluginName}": command ${label} prop ${propName} has invalid type "${String(spec.type)}": expected "string" or "boolean"`,
      );
      continue;
    }
    if (seenProps.has(propName)) {
      report(`Plugin "${pluginName}": command ${label} declares prop ${propName} twice`);
      continue;
    }
    seenProps.add(propName);
    const normalized: PropSpec = {
      name: propName,
      type: spec.type,
      required: spec.required === true,
    };
    if (Array.isArray(spec.values)) {
      normalized.values = spec.values.filter((v): v is string => typeof v === "string");
    }
    if (typeof spec.description === "string") normalized.description = spec.description;
    props.push(normalized);
  }

  const command: PluginCommand = {
    name,
    kind: raw.kind,
    props,
    renderHtml: raw.renderHtml,
    renderCanvas: raw.renderCanvas,
  };
  if (typeof raw.description === "string") command.description = raw.description;
  if (typeof raw.example === "string") command.example = raw.example;
  if (raw.check !== undefined) command.check = raw.check;
  return command;
}
