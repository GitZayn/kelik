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
import type { Diagnostic } from "./diagnostics.js";
import type { PluginNode, Prop } from "./ast.js";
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
export type CanvasOp = {
    op: "heading";
    level: 1 | 2 | 3;
    text: string;
} | {
    op: "text";
    text: string;
} | {
    op: "quote";
    text: string;
    attribution?: string;
} | {
    op: "button";
    text: string;
    action?: string;
} | {
    op: "image";
    src: string;
    alt: string;
} | {
    op: "spacer";
    height: number;
};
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
export declare function escapeHtml(s: string): string;
/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export declare function escapeAttr(s: string): string;
/** The helpers instance handed to plugin check/render functions. */
export declare const pluginHelpers: PluginHelpers;
/**
 * Canonical registry key for a command reference: "plugin:" + the
 * UPPERCASE bare name. Accepts "plugin:TESTIMONIAL", "TESTIMONIAL",
 * "plugin:testimonial", ... Returns null when the reference cannot
 * name a plugin command (empty, or a non-plugin namespace).
 */
export declare function canonicalPluginName(name: string): string | null;
/**
 * Build a registry from plugins. Never throws: every shape problem
 * becomes a KL3017 diagnostic and the offending piece is skipped.
 * On duplicate command names the first registration wins.
 */
export declare function createRegistry(plugins?: KelikPlugin[]): PluginRegistry;
