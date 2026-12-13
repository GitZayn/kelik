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
import { safeUrl } from "./safety.js";
/** Escape text-node content: & < > (local copy; codegen has its own). */
export function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function getPropImpl(props, name) {
    return props.find((p) => p.name === name);
}
/** The helpers instance handed to plugin check/render functions. */
export const pluginHelpers = {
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
export function canonicalPluginName(name) {
    const trimmed = name.trim();
    if (trimmed === "")
        return null;
    const colon = trimmed.indexOf(":");
    if (colon >= 0) {
        const prefix = trimmed.slice(0, colon).toLowerCase();
        if (prefix !== "plugin")
            return null;
        const bare = trimmed.slice(colon + 1).toUpperCase();
        return bare === "" ? null : `plugin:${bare}`;
    }
    return `plugin:${trimmed.toUpperCase()}`;
}
const PLUGIN_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;
const COMMAND_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const PROP_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const COMMAND_KINDS = new Set(["block", "leaf", "container"]);
/**
 * Build a registry from plugins. Never throws: every shape problem
 * becomes a KL3017 diagnostic and the offending piece is skipped.
 * On duplicate command names the first registration wins.
 */
export function createRegistry(plugins = []) {
    const diagnostics = [];
    const byKey = new Map();
    const ordered = [];
    const seenPluginNames = new Set();
    const report = (message) => {
        diagnostics.push(error("KL3017", message, spanAt(1, 1)));
    };
    for (const plugin of plugins ?? []) {
        if (plugin === null || typeof plugin !== "object") {
            report("Invalid plugin: expected an object with name, version and commands");
            continue;
        }
        const pluginName = typeof plugin.name === "string" ? plugin.name : "";
        if (!PLUGIN_NAME_PATTERN.test(pluginName)) {
            report(`Invalid plugin name "${String(plugin.name)}": use letters, digits, "-" or "_", starting with a letter`);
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
            if (command === null)
                continue;
            const key = `plugin:${command.name}`;
            if (byKey.has(key)) {
                report(`Duplicate plugin command ${key}: already registered by an earlier plugin; the first registration wins`);
                continue;
            }
            byKey.set(key, command);
            ordered.push(command);
        }
    }
    return {
        get(name) {
            const key = canonicalPluginName(name);
            return key === null ? undefined : byKey.get(key);
        },
        list() {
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
function validateCommand(raw, pluginName, report) {
    if (raw === null || typeof raw !== "object") {
        report(`Plugin "${pluginName}": invalid command entry (expected an object)`);
        return null;
    }
    const rawName = typeof raw.name === "string" ? raw.name : "";
    if (!COMMAND_NAME_PATTERN.test(rawName)) {
        report(`Plugin "${pluginName}": invalid command name "${String(raw.name)}": use uppercase letters, digits and underscores, starting with a letter`);
        return null;
    }
    const name = rawName.toUpperCase();
    const label = `plugin:${name}`;
    if (!COMMAND_KINDS.has(raw.kind)) {
        report(`Plugin "${pluginName}": command ${label} has invalid kind "${String(raw.kind)}": expected "block", "leaf" or "container"`);
        return null;
    }
    if (typeof raw.renderHtml !== "function" || typeof raw.renderCanvas !== "function") {
        report(`Plugin "${pluginName}": command ${label} must provide renderHtml() and renderCanvas() functions`);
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
    const props = [];
    const seenProps = new Set();
    for (const spec of raw.props) {
        if (spec === null || typeof spec !== "object" || typeof spec.name !== "string") {
            report(`Plugin "${pluginName}": command ${label} has a prop spec without a name`);
            continue;
        }
        if (!PROP_NAME_PATTERN.test(spec.name)) {
            report(`Plugin "${pluginName}": command ${label} has invalid prop name "${spec.name}": use letters, digits and underscores, starting with a letter`);
            continue;
        }
        const propName = spec.name.toUpperCase();
        if (spec.type !== "string" && spec.type !== "boolean") {
            report(`Plugin "${pluginName}": command ${label} prop ${propName} has invalid type "${String(spec.type)}": expected "string" or "boolean"`);
            continue;
        }
        if (seenProps.has(propName)) {
            report(`Plugin "${pluginName}": command ${label} declares prop ${propName} twice`);
            continue;
        }
        seenProps.add(propName);
        const normalized = {
            name: propName,
            type: spec.type,
            required: spec.required === true,
        };
        if (Array.isArray(spec.values)) {
            normalized.values = spec.values.filter((v) => typeof v === "string");
        }
        if (typeof spec.description === "string")
            normalized.description = spec.description;
        props.push(normalized);
    }
    const command = {
        name,
        kind: raw.kind,
        props,
        renderHtml: raw.renderHtml,
        renderCanvas: raw.renderCanvas,
    };
    if (typeof raw.description === "string")
        command.description = raw.description;
    if (typeof raw.example === "string")
        command.example = raw.example;
    if (raw.check !== undefined)
        command.check = raw.check;
    return command;
}
//# sourceMappingURL=plugins.js.map