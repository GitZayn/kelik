/**
 * Engine project I/O + in-memory project compilation (spec 3.6).
 *
 * The engine works on a file map (project-relative POSIX path →
 * content) so generation, repair and QA are testable without disk.
 * This module converts between disk and the map, and compiles a
 * whole project from the map using the same expansion resolvers
 * the CLI uses (INCLUDE/LAYOUT/tokens/styles/pages).
 */
// Kelik Studio browser shim: disk project I/O is CLI-only;
// the pure file-map compiler (buildProject) below is unaffected.
const existsSync = () => false;
const mkdirSync = () => { throw new Error("Kelik Studio browser build: mkdirSync needs a filesystem — use the kelik CLI"); };
const readFileSync = () => { throw new Error("Kelik Studio browser build: readFileSync needs a filesystem — use the kelik CLI"); };
const readdirSync = () => { throw new Error("Kelik Studio browser build: readdirSync needs a filesystem — use the kelik CLI"); };
const statSync = () => { throw new Error("Kelik Studio browser build: statSync needs a filesystem — use the kelik CLI"); };
const writeFileSync = () => { throw new Error("Kelik Studio browser build: writeFileSync needs a filesystem — use the kelik CLI"); };
// Kelik Studio browser shim: the POSIX path subset the engine's
// pure file-map logic uses (buildProject resolves INCLUDE/LAYOUT
// paths with path.posix). Disk paths never reach a real filesystem.
const __kelikPath = (() => {
  const sep = "/";
  const normalize = (input) => {
    const absolute = input.startsWith("/");
    const parts = [];
    for (const part of input.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") {
        if (parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
        else if (!absolute) parts.push("..");
      } else {
        parts.push(part);
      }
    }
    const joined = parts.join("/");
    if (absolute) return "/" + joined;
    return joined === "" ? "." : joined;
  };
  const join = (...parts) => normalize(parts.filter((part) => part !== "").join("/"));
  const dirname = (input) => {
    const normalized = normalize(input);
    const at = normalized.lastIndexOf("/");
    if (at === -1) return ".";
    if (at === 0) return "/";
    return normalized.slice(0, at);
  };
  const basename = (input, ext) => {
    const normalized = normalize(input);
    let base = normalized.slice(normalized.lastIndexOf("/") + 1);
    if (ext && base.endsWith(ext)) base = base.slice(0, -ext.length);
    return base;
  };
  const extname = (input) => {
    const base = basename(input);
    const at = base.lastIndexOf(".");
    return at <= 0 ? "" : base.slice(at);
  };
  const relative = (from, to) => {
    const fromParts = normalize(from).split("/").filter((part) => part !== "." && part !== "");
    const toParts = normalize(to).split("/").filter((part) => part !== "." && part !== "");
    let shared = 0;
    while (shared < fromParts.length && shared < toParts.length && fromParts[shared] === toParts[shared]) {
      shared += 1;
    }
    const parts = [...Array(fromParts.length - shared).fill(".."), ...toParts.slice(shared)];
    return parts.length === 0 ? "." : parts.join("/");
  };
  const resolve = (...parts) => {
    const joined = parts.filter((part) => part !== "").join("/");
    return normalize(joined.startsWith("/") ? joined : "/" + joined);
  };
  const posix = { sep, normalize, join, dirname, basename, extname, relative, resolve };
  return { ...posix, posix };
})();
const path = __kelikPath;
import { compile } from "../compiler.js";
import { error, hasErrors, spanAt } from "../diagnostics.js";
import { defaultLayoutName, tagComponentFile } from "../expand.js";
import { parseComponentFile, parseStylesFile } from "../parser.js";
import { parseBudget, parseRequestBudget } from "../proof.js";
import { parseProjectJson, projectDataRepos, } from "../project.js";
/**
 * Binary assets (images, fonts, media) travel through the text
 * file map as base64 behind this marker. Reading them as utf8
 * (the old behaviour) corrupted every byte >= 0x80, so QA served
 * invalid JPEGs and reported every image broken, and deploy
 * wrote corrupted copies. Anything that materialises a file
 * (writeProjectFiles, the QA server, deploy) decodes the marker.
 */
export const BINARY_PREFIX = "\u0000kelik-binary-base64:";
const BINARY_EXT = /\.(png|jpe?g|webp|gif|ico|avif|bmp|woff2?|ttf|otf|eot|pdf|mp4|webm|mp3|wav)$/i;
export function isBinaryPath(name) {
    return BINARY_EXT.test(name);
}
export function encodeBinary(bytes) {
    return BINARY_PREFIX + bytes.toString("base64");
}
/** Bytes for a file-map entry, or null when it is plain text. */
export function decodeBinary(content) {
    return content.startsWith(BINARY_PREFIX)
        ? Uint8Array.from(atob(content.slice(BINARY_PREFIX.length)), (ch) => ch.charCodeAt(0))
        : null;
}
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "qa"]);
/** Read a project directory into a file map (binary assets base64-marked). */
export function readProjectFiles(dir) {
    const files = {};
    const walk = (current) => {
        for (const entry of readdirSync(current, { withFileTypes: true })) {
            if (entry.isDirectory()) {
                if (!SKIP_DIRS.has(entry.name))
                    walk(path.join(current, entry.name));
                continue;
            }
            if (!entry.isFile())
                continue;
            const absolute = path.join(current, entry.name);
            const relative = path.relative(dir, absolute).split(path.sep).join("/");
            files[relative] = isBinaryPath(relative)
                ? encodeBinary(readFileSync(absolute))
                : readFileSync(absolute, "utf8");
        }
    };
    walk(dir);
    return files;
}
/** Write a file map to disk under `dir`, creating directories. */
export function writeProjectFiles(dir, files) {
    const written = [];
    for (const [relative, content] of Object.entries(files)) {
        const absolute = path.join(dir, relative);
        mkdirSync(path.dirname(absolute), { recursive: true });
        const bytes = decodeBinary(content);
        if (bytes)
            writeFileSync(absolute, bytes);
        else
            writeFileSync(absolute, content, "utf8");
        written.push(relative);
    }
    return written.sort();
}
/** Parse kelik.json from a file map with engine defaults. */
export function projectConfig(files) {
    const fallback = {
        name: "kelik-project",
        entry: files["index.kelik"] !== undefined ? "index.kelik" : "main.kelik",
        outDir: "dist",
        target: null,
        layouts: {},
        components: {},
        tokens: {},
        styles: null,
        pages: [],
        budget: null,
        requestBudget: null,
        live: null,
        dataRepos: {},
    };
    const raw = files["kelik.json"];
    if (raw === undefined)
        return fallback;
    let parsed;
    try {
        parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    }
    catch {
        return fallback;
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
        return fallback;
    const record = parsed;
    const config = { ...fallback };
    if (typeof record.name === "string" && record.name.trim() !== "")
        config.name = record.name.trim();
    if (typeof record.entry === "string" && record.entry.trim() !== "")
        config.entry = record.entry.trim();
    if (typeof record.outDir === "string" && record.outDir.trim() !== "")
        config.outDir = record.outDir.trim();
    if (record.target === "html" || record.target === "canvas")
        config.target = record.target;
    if (record.layouts !== null && typeof record.layouts === "object" && !Array.isArray(record.layouts)) {
        config.layouts = Object.fromEntries(Object.entries(record.layouts).filter((entry) => typeof entry[1] === "string"));
    }
    if (record.tokens !== null && typeof record.tokens === "object" && !Array.isArray(record.tokens)) {
        config.tokens = Object.fromEntries(Object.entries(record.tokens).filter((entry) => typeof entry[1] === "string"));
    }
    if (typeof record.styles === "string" && record.styles.trim() !== "")
        config.styles = record.styles.trim();
    if (Array.isArray(record.pages)) {
        config.pages = record.pages.filter((p) => p !== null &&
            typeof p === "object" &&
            typeof p.file === "string" &&
            typeof p.path === "string" &&
            typeof p.label === "string");
    }
    if (record.forms !== null && typeof record.forms === "object" && !Array.isArray(record.forms)) {
        const key = record.forms.web3formsKey;
        if (typeof key === "string" && key.trim() !== "")
            config.web3formsKey = key.trim();
    }
    if (typeof record.budget === "string")
        config.budget = parseBudget(record.budget);
    else if (typeof record.budget === "number" && Number.isFinite(record.budget) && record.budget >= 0) {
        config.budget = Math.floor(record.budget);
    }
    const parsedProject = parseProjectJson(raw).project;
    config.components = parsedProject.components;
    config.live = parsedProject.live;
    config.dataRepos = projectDataRepos(parsedProject);
    if (typeof record.requestBudget === "string")
        config.requestBudget = parseRequestBudget(record.requestBudget);
    else if (typeof record.requestBudget === "number" &&
        Number.isFinite(record.requestBudget) &&
        record.requestBudget >= 0) {
        config.requestBudget = Math.floor(record.requestBudget);
    }
    return config;
}
function resolveFrom(files, relative) {
    const source = files[relative];
    return source === undefined ? null : { source, file: relative };
}
/**
 * Load installed registry components (kelik.json "components")
 * from the file map — the in-memory twin of the registry's
 * disk loader (loadInstalledComponents). Without this, QA /
 * repair / deploy compiled template pages with no COMPONENT
 * map and every USE of a shipped component (Hero, Pricing, …)
 * failed KL3070 "unknown component", even though `kelik build`
 * (which loads them from disk) succeeded. Parsed fresh on each
 * call so pages never share mutable component nodes.
 */
export function loadComponentsFromFiles(files, config) {
    const components = [];
    const diagnostics = [];
    for (const [name, record] of Object.entries(config.components)) {
        const relative = path.posix.normalize(record.file.split("\\").join("/"));
        const source = files[relative];
        if (source === undefined) {
            diagnostics.push(error("KL3070", `Installed component "${name}" is missing: ${record.file} was recorded in kelik.json but the file does not exist — reinstall it with kelik add ${name}`, spanAt(1, 1)));
            continue;
        }
        const parsed = parseComponentFile(source);
        for (const d of parsed.diagnostics) {
            if (d.span.file === undefined)
                d.span.file = record.file;
            diagnostics.push(d);
        }
        if (parsed.components.length === 0 && !hasErrors(parsed.diagnostics)) {
            diagnostics.push(error("KL3070", `Installed component "${name}" (${record.file}) contains no COMPONENT block`, spanAt(1, 1)));
        }
        for (const component of parsed.components) {
            tagComponentFile(component, record.file);
            components.push(component);
        }
    }
    return { components, diagnostics };
}
/** Build ExpandOptions backed by a file map (mirrors the CLI's disk resolvers). */
export function expandOptionsFromFiles(files, config, pagePath) {
    const pages = config.pages.map((p) => ({ file: p.file, path: p.path, label: p.label }));
    return {
        resolveInclude: (includePath, fromFile) => {
            const base = fromFile ? path.posix.dirname(fromFile) : ".";
            const joined = path.posix.normalize(path.posix.join(base, includePath));
            return resolveFrom(files, joined) ?? resolveFrom(files, includePath);
        },
        resolveLayout: (name) => {
            const rel = config.layouts[name] ?? `layouts/${name}.kelik`;
            return resolveFrom(files, rel);
        },
        defaultLayout: defaultLayoutName(config.layouts, resolveFrom(files, "layouts/main.kelik") !== null),
        tokens: config.tokens,
        projectStyles: (() => {
            if (!config.styles)
                return null;
            const resolved = resolveFrom(files, config.styles);
            if (!resolved)
                return null;
            const parsed = parseStylesFile(resolved.source);
            if (parsed.styles) {
                for (const def of parsed.styles.classes) {
                    if (def.span.file === undefined)
                        def.span.file = resolved.file;
                    if (def.nameSpan.file === undefined)
                        def.nameSpan.file = resolved.file;
                }
            }
            return parsed.styles;
        })(),
        pages,
        pagePath,
        web3formsKey: config.web3formsKey,
        // Spec 3.10: installed registry components join every page's
        // COMPONENT map, exactly as the CLI's disk resolvers do.
        ...(() => {
            const installed = loadComponentsFromFiles(files, config);
            return {
                externalComponents: installed.components,
                externalComponentDiagnostics: installed.diagnostics,
            };
        })(),
    };
}
/** Compile every page of a project file map. Never throws. */
export function buildProject(files) {
    const config = projectConfig(files);
    const pageList = config.pages.length > 0
        ? config.pages
        : [{ file: config.entry, path: "index.html", label: config.name }];
    const pages = [];
    for (const page of pageList) {
        const source = files[page.file];
        if (source === undefined)
            continue;
        const result = compile(source, {
            target: config.target ?? undefined,
            // Full project-relative path: INCLUDE resolves relative to the page's folder (src/partials/...), basename broke that.
            sourceName: page.file,
            defaultBudget: config.budget,
            defaultRequestBudget: config.requestBudget,
            expand: { ...expandOptionsFromFiles(files, config, page.path), sourceFile: page.file },
            live: config.live,
            dataRepos: config.dataRepos,
        });
        pages.push({ file: page.file, path: page.path, result });
    }
    const ok = pages.length > 0 &&
        pages.every((p) => p.result.html !== null && !p.result.diagnostics.some((d) => d.severity === "error"));
    return { config, pages, ok };
}
/** True when `dir` exists and is a directory. */
export function isDirectory(dir) {
    try {
        return statSync(dir).isDirectory();
    }
    catch {
        return false;
    }
}
export { existsSync };
