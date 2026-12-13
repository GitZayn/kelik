/**
 * Project file support: an optional `kelik.json` in the project
 * directory. A missing file is fine — sensible defaults apply and
 * no diagnostic is produced.
 *
 *   {
 *     "name": "my-site",
 *     "entry": "main.kelik",
 *     "outDir": "dist"
 *   }
 */
// Kelik Studio browser shim: kelik.json disk loading is CLI-only;
// parseProjectJson (pure) is what the browser graph uses.
const existsSync = () => false;
const readFileSync = () => { throw new Error("Kelik Studio browser build: readFileSync needs a filesystem — use the kelik CLI"); };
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
import { error, spanAt } from "./diagnostics.js";
import { parseBudget, parseRequestBudget } from "./proof.js";
import { isLiveUrlAllowed } from "./live/model.js";
import { isLiveApiUrlAllowed } from "./live/api-runtime.js";
import { isSupabaseSecretKey } from "./data/schema.js";
const PROJECT_FILE = "kelik.json";
function defaultProject(dir) {
    const resolved = path.resolve(dir);
    const name = path.basename(resolved) || "kelik-project";
    const mainEntry = path.join(resolved, "main.kelik");
    const indexEntry = path.join(resolved, "index.kelik");
    const entry = existsSync(mainEntry)
        ? "main.kelik"
        : existsSync(indexEntry)
            ? "index.kelik"
            : "main.kelik";
    return {
        name,
        entry,
        outDir: "dist",
        target: null,
        plugins: [],
        budget: null,
        requestBudget: null,
        data: null,
        layouts: {},
        tokens: {},
        styles: null,
        pages: [],
        forms: null,
        supabase: null,
        sql: null,
        live: null,
        components: {},
        registry: null,
        admin: false,
        adminBackend: null,
        blog: null,
        theme: null,
        extensions: {},
        database: null,
    };
}
function describeType(value) {
    if (value === null)
        return "null";
    if (Array.isArray(value))
        return "an array";
    return `a ${typeof value}`;
}
export function loadProject(dir) {
    const defaults = defaultProject(dir);
    const filePath = path.join(dir, PROJECT_FILE);
    let raw;
    try {
        raw = readFileSync(filePath, "utf8");
    }
    catch (err) {
        const code = err.code;
        if (code === "ENOENT" || code === "ENOTDIR") {
            return { project: defaults, diagnostics: [] };
        }
        const message = err instanceof Error ? err.message : String(err);
        return {
            project: defaults,
            diagnostics: [
                error("KL4001", `Cannot read ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
            ],
        };
    }
    return parseProjectJson(raw, dir);
}
/**
 * Parse kelik.json content already in memory (spec 3.11: the live
 * admin backend reads the project from the GitHub repo, not disk).
 * `dir` only seeds defaults (project name / entry file).
 */
export function parseProjectJson(raw, dir = ".") {
    const defaults = defaultProject(dir);
    let parsed;
    try {
        parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            project: defaults,
            diagnostics: [
                error("KL4001", `Invalid JSON in ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
            ],
        };
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {
            project: defaults,
            diagnostics: [
                error("KL4002", `${PROJECT_FILE} must contain a JSON object, found ${describeType(parsed)}`, spanAt(1, 1)),
            ],
        };
    }
    const record = parsed;
    const project = { ...defaults };
    const diagnostics = [];
    for (const field of ["name", "entry", "outDir"]) {
        const value = record[field];
        if (value === undefined)
            continue;
        if (typeof value !== "string" || value.trim() === "") {
            diagnostics.push(error("KL4002", `"${field}" in ${PROJECT_FILE} must be a non-empty string, found ${describeType(value)}`, spanAt(1, 1)));
            continue;
        }
        project[field] = value.trim();
    }
    const target = record.target;
    if (target !== undefined) {
        if (target === "canvas" || target === "html") {
            project.target = target;
        }
        else {
            diagnostics.push(error("KL4002", `"target" in ${PROJECT_FILE} must be "canvas" or "html", found ${describeType(target)}`, spanAt(1, 1)));
        }
    }
    const plugins = record.plugins;
    if (plugins !== undefined) {
        if (Array.isArray(plugins) &&
            plugins.every((p) => typeof p === "string" && p.trim() !== "")) {
            project.plugins = plugins.map((p) => p.trim());
        }
        else {
            diagnostics.push(error("KL4002", `"plugins" in ${PROJECT_FILE} must be an array of non-empty strings, found ${describeType(plugins)}`, spanAt(1, 1)));
        }
    }
    const budget = record.budget;
    if (budget !== undefined) {
        const parsed = typeof budget === "string"
            ? parseBudget(budget)
            : typeof budget === "number" && budget > 0
                ? Math.round(budget)
                : null;
        if (parsed === null) {
            diagnostics.push(error("KL4002", `"budget" in ${PROJECT_FILE} must be a size such as "20KB" (or a byte count), found ${describeType(budget)}`, spanAt(1, 1)));
        }
        else {
            project.budget = parsed;
        }
    }
    const requestBudget = record.requestBudget;
    if (requestBudget !== undefined) {
        const parsed = typeof requestBudget === "string"
            ? parseRequestBudget(requestBudget)
            : typeof requestBudget === "number" && Number.isInteger(requestBudget) && requestBudget >= 0
                ? requestBudget
                : null;
        if (parsed === null) {
            diagnostics.push(error("KL4002", `"requestBudget" in ${PROJECT_FILE} must be a whole number of external requests such as 3, found ${describeType(requestBudget)}`, spanAt(1, 1)));
        }
        else {
            project.requestBudget = parsed;
        }
    }
    const data = record.data;
    if (data !== undefined) {
        project.data = parseProjectData(data, diagnostics);
    }
    const layouts = record.layouts;
    if (layouts !== undefined) {
        if (layouts !== null &&
            typeof layouts === "object" &&
            !Array.isArray(layouts) &&
            Object.values(layouts).every((v) => typeof v === "string" && v.trim() !== "")) {
            project.layouts = Object.fromEntries(Object.entries(layouts).map(([k, v]) => [k, v.trim()]));
        }
        else {
            diagnostics.push(error("KL4002", `"layouts" in ${PROJECT_FILE} must be an object mapping layout names to file paths`, spanAt(1, 1)));
        }
    }
    const tokens = record.tokens;
    if (tokens !== undefined) {
        if (tokens !== null &&
            typeof tokens === "object" &&
            !Array.isArray(tokens) &&
            Object.values(tokens).every((v) => typeof v === "string")) {
            project.tokens = { ...tokens };
        }
        else {
            diagnostics.push(error("KL4002", `"tokens" in ${PROJECT_FILE} must be an object mapping token names to string values`, spanAt(1, 1)));
        }
    }
    const styles = record.styles;
    if (styles !== undefined) {
        if (typeof styles === "string" && styles.trim() !== "") {
            project.styles = styles.trim();
        }
        else {
            diagnostics.push(error("KL4002", `"styles" in ${PROJECT_FILE} must be a path to a styles file such as "styles.kelik"`, spanAt(1, 1)));
        }
    }
    const pages = record.pages;
    if (pages !== undefined) {
        const parsedPages = parseProjectPages(pages, diagnostics);
        if (parsedPages !== null)
            project.pages = parsedPages;
    }
    const forms = record.forms;
    if (forms !== undefined) {
        if (forms !== null && typeof forms === "object" && !Array.isArray(forms)) {
            const formsRecord = forms;
            const key = formsRecord.web3formsKey;
            if (key === undefined || (typeof key === "string" && key.trim() !== "")) {
                project.forms = key === undefined ? {} : { web3formsKey: key.trim() };
            }
            else {
                diagnostics.push(error("KL4002", `"forms.web3formsKey" in ${PROJECT_FILE} must be a non-empty string`, spanAt(1, 1)));
            }
        }
        else {
            diagnostics.push(error("KL4002", `"forms" in ${PROJECT_FILE} must be an object`, spanAt(1, 1)));
        }
    }
    const supabase = record.supabase;
    if (supabase !== undefined) {
        if (supabase !== null && typeof supabase === "object" && !Array.isArray(supabase)) {
            const sb = supabase;
            const url = sb.url;
            const anonKey = sb.anonKey;
            if (typeof url === "string" && url.trim() !== "" &&
                typeof anonKey === "string" && anonKey.trim() !== "" &&
                isSupabaseSecretKey(anonKey)) {
                // kelik.json is committed and its anonKey is compiled
                // into pages: a service_role key here would publish full
                // database access. Refuse it like source-level KL3030.
                diagnostics.push(error("KL3140", `"supabase.anonKey" in ${PROJECT_FILE} is a Supabase secret (service-role) key — it bypasses row-level security and would be published with the page. Use the anon/public key, and rotate the secret key in the Supabase dashboard now.`, spanAt(1, 1)));
            }
            else if (typeof url === "string" && url.trim() !== "" &&
                typeof anonKey === "string" && anonKey.trim() !== "") {
                project.supabase = { url: url.trim().replace(/\/+$/, ""), anonKey: anonKey.trim() };
            }
            else {
                diagnostics.push(error("KL4002", `"supabase" in ${PROJECT_FILE} needs non-empty "url" and "anonKey" strings (the anon/public key — never the service_role secret)`, spanAt(1, 1)));
            }
        }
        else {
            diagnostics.push(error("KL4002", `"supabase" in ${PROJECT_FILE} must be an object { url, anonKey }`, spanAt(1, 1)));
        }
    }
    const sql = record.sql;
    if (sql !== undefined) {
        if (sql !== null && typeof sql === "object" && !Array.isArray(sql)) {
            const sq = sql;
            const apiUrl = sq.apiUrl;
            // Only apiUrl may live here: any other key (password,
            // apiSecret, database_url, …) is refused rather than
            // silently kept in a committed/published-adjacent file.
            const secretKey = Object.keys(sq).find((k) => k !== "apiUrl");
            if (secretKey) {
                diagnostics.push(error("KL3140", `\"sql.${secretKey}\" in ${PROJECT_FILE} is a secret — remove it. Only the public sql.apiUrl belongs in kelik.json; database credentials live in the API environment.`, spanAt(1, 1)));
            }
            else if (typeof apiUrl === "string" && isLiveApiUrlAllowed(apiUrl.trim())) {
                project.sql = { apiUrl: apiUrl.trim().replace(/\/+$/, "") };
            }
            else {
                diagnostics.push(error("KL4002", `"sql" in ${PROJECT_FILE} needs a public https "apiUrl" (http only for localhost; the generated API's public base URL — never a database connection string)`, spanAt(1, 1)));
            }
        }
        else {
            diagnostics.push(error("KL4002", `"sql" in ${PROJECT_FILE} must be an object { apiUrl }`, spanAt(1, 1)));
        }
    }
    const live = record.live;
    if (live !== undefined) {
        if (live !== null && typeof live === "object" && !Array.isArray(live)) {
            const lv = live;
            const backend = lv.backend;
            const str = (key) => typeof lv[key] === "string" && lv[key].trim() !== "" ? lv[key].trim() : undefined;
            if (backend !== "supabase" &&
                backend !== "github" &&
                backend !== "mysql" &&
                backend !== "postgres" &&
                backend !== "local") {
                diagnostics.push(error("KL4002", `"live.backend" in ${PROJECT_FILE} must be "supabase", "github", "mysql", "postgres" or "local"`, spanAt(1, 1)));
            }
            else {
                const repo = str("repo");
                const url = str("url");
                const readUrl = str("readUrl");
                let valid = true;
                if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
                    diagnostics.push(error("KL4002", `"live.repo" in ${PROJECT_FILE} must be "owner/repo"`, spanAt(1, 1)));
                    valid = false;
                }
                const liveAnon = str("anonKey");
                if (liveAnon !== undefined && isSupabaseSecretKey(liveAnon)) {
                    diagnostics.push(error("KL3140", `"live.anonKey" in ${PROJECT_FILE} is a Supabase secret (service-role) key — it bypasses row-level security and would be published with the page. Use the anon/public key, and rotate the secret key in the Supabase dashboard now.`, spanAt(1, 1)));
                    valid = false;
                }
                for (const [key, value] of [["url", url], ["readUrl", readUrl]]) {
                    if (value !== undefined && !isLiveUrlAllowed(value)) {
                        diagnostics.push(error("KL4002", `"live.${key}" in ${PROJECT_FILE} must be an https URL (http is allowed only for localhost)`, spanAt(1, 1)));
                        valid = false;
                    }
                }
                if (valid) {
                    project.live = {
                        backend,
                        ...(repo ? { repo } : {}),
                        ...(str("branch") ? { branch: str("branch") } : {}),
                        ...(url ? { url: url.replace(/\/+$/, "") } : {}),
                        ...(str("anonKey") ? { anonKey: str("anonKey") } : {}),
                        ...(readUrl ? { readUrl: readUrl.replace(/\/+$/, "") } : {}),
                    };
                }
            }
        }
        else {
            diagnostics.push(error("KL4002", `"live" in ${PROJECT_FILE} must be an object { backend: "supabase" | "github" | "mysql" | "postgres" | "local", ... }`, spanAt(1, 1)));
        }
    }
    const database = record.database;
    if (database !== undefined) {
        const parsedDatabase = parseProjectDatabase(database, diagnostics);
        if (parsedDatabase !== null)
            project.database = parsedDatabase;
    }
    const components = record.components;
    if (components !== undefined) {
        const parsedComponents = parseProjectComponents(components, diagnostics);
        if (parsedComponents !== null)
            project.components = parsedComponents;
    }
    const registry = record.registry;
    if (registry !== undefined) {
        if (typeof registry === "string" && registry.trim() !== "") {
            project.registry = registry.trim();
        }
        else {
            diagnostics.push(error("KL4002", `"registry" in ${PROJECT_FILE} must be a non-empty registry index URL string`, spanAt(1, 1)));
        }
    }
    const admin = record.admin;
    if (admin !== undefined) {
        if (typeof admin === "boolean") {
            project.admin = admin;
        }
        else {
            diagnostics.push(error("KL4002", `"admin" in ${PROJECT_FILE} must be true or false`, spanAt(1, 1)));
        }
    }
    const adminBackend = record.adminBackend;
    if (adminBackend !== undefined) {
        if (adminBackend !== null &&
            typeof adminBackend === "object" &&
            !Array.isArray(adminBackend)) {
            const backend = adminBackend;
            const type = backend.type;
            if (type === "github") {
                const owner = backend.owner;
                const repo = backend.repo;
                const branch = backend.branch;
                if (typeof owner === "string" && owner.trim() !== "" &&
                    typeof repo === "string" && repo.trim() !== "") {
                    project.adminBackend = {
                        type: "github",
                        owner: owner.trim(),
                        repo: repo.trim(),
                        branch: typeof branch === "string" && branch.trim() !== "" ? branch.trim() : "main",
                        apiUrl: typeof backend.apiUrl === "string" ? backend.apiUrl.trim() : undefined,
                    };
                }
                else {
                    diagnostics.push(error("KL4002", `"adminBackend" github needs "owner" and "repo" strings`, spanAt(1, 1)));
                }
            }
            else if (type === "supabase") {
                diagnostics.push(error("KL4002", `"adminBackend" type "supabase" is not available yet — use "github"`, spanAt(1, 1)));
            }
            else {
                diagnostics.push(error("KL4002", `"adminBackend" type must be "github"`, spanAt(1, 1)));
            }
        }
        else {
            diagnostics.push(error("KL4002", `"adminBackend" in ${PROJECT_FILE} must be an object { type: "github", owner, repo }`, spanAt(1, 1)));
        }
    }
    const blog = record.blog;
    if (blog !== undefined) {
        project.blog = parseProjectBlog(blog, diagnostics);
    }
    const theme = record.theme;
    if (theme !== undefined) {
        project.theme = parseProjectTheme(theme, diagnostics);
    }
    const extensions = record.extensions;
    if (extensions !== undefined) {
        const parsedExtensions = parseProjectExtensions(extensions, diagnostics);
        if (parsedExtensions !== null)
            project.extensions = parsedExtensions;
    }
    return { project, diagnostics };
}
function parseProjectBlog(blog, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL3130", message, spanAt(1, 1)));
        return null;
    };
    if (blog === null || typeof blog !== "object" || Array.isArray(blog)) {
        return fail(`"blog" in ${PROJECT_FILE} must be an object { title, description?, path?, author?, siteUrl? } (spec 3.13)`);
    }
    const record = blog;
    const title = record.title;
    if (typeof title !== "string" || title.trim() === "") {
        return fail(`"blog.title" in ${PROJECT_FILE} must be a non-empty string such as "News & tips"`);
    }
    const str = (key) => {
        const value = record[key];
        if (value === undefined)
            return undefined;
        if (typeof value !== "string" || value.trim() === "")
            return null;
        return value.trim();
    };
    const description = str("description");
    const pathValue = str("path");
    const author = str("author");
    const siteUrl = str("siteUrl");
    if (description === null || pathValue === null || author === null || siteUrl === null) {
        return fail(`"blog" optional fields in ${PROJECT_FILE} (description, path, author, siteUrl) must be non-empty strings when present`);
    }
    const rawBlogPath = (pathValue ?? "blog/").replace(/^\/+/, "");
    const blogPath = rawBlogPath.endsWith("/") ? `${rawBlogPath.slice(0, -1)}.html` : rawBlogPath.includes(".") ? rawBlogPath : `${rawBlogPath}.html`;
    if (!/^[a-z0-9][a-z0-9\-/]*\.html$/i.test(blogPath) || blogPath.includes("..")) {
        return fail(`"blog.path" in ${PROJECT_FILE} must be a clean relative path such as "blog/" (the old "blog.html" spelling is still accepted and published clean)`);
    }
    if (siteUrl !== undefined && !/^https:\/\/[^\s"<>]+$/i.test(siteUrl)) {
        return fail(`"blog.siteUrl" in ${PROJECT_FILE} must be an absolute https URL such as "https://example.co.uk"`);
    }
    return {
        title: title.trim(),
        ...(description ? { description } : {}),
        path: blogPath,
        ...(author ? { author } : {}),
        ...(siteUrl ? { siteUrl: siteUrl.replace(/\/+$/, "") } : {}),
    };
}
function parseProjectTheme(theme, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL4002", message, spanAt(1, 1)));
        return null;
    };
    if (theme === null || typeof theme !== "object" || Array.isArray(theme)) {
        return fail(`"theme" in ${PROJECT_FILE} must be an object { id, name } written by Kelik Studio (spec 3.13)`);
    }
    const record = theme;
    const id = record.id;
    const name = record.name;
    if (typeof id !== "string" || id.trim() === "" || typeof name !== "string" || name.trim() === "") {
        return fail(`"theme" in ${PROJECT_FILE} needs non-empty string "id" and "name"`);
    }
    const appliedAt = record.appliedAt;
    if (appliedAt !== undefined && typeof appliedAt !== "string") {
        return fail(`"theme.appliedAt" in ${PROJECT_FILE} must be an ISO timestamp string when present`);
    }
    return {
        id: id.trim(),
        name: name.trim(),
        ...(appliedAt ? { appliedAt } : {}),
    };
}
function parseProjectExtensions(extensions, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL4002", message, spanAt(1, 1)));
        return null;
    };
    if (extensions === null || typeof extensions !== "object" || Array.isArray(extensions)) {
        return fail(`"extensions" in ${PROJECT_FILE} must be an object mapping extension names to {version, settings} records (spec 3.13)`);
    }
    const out = {};
    for (const [name, value] of Object.entries(extensions)) {
        if (value === null || typeof value !== "object" || Array.isArray(value)) {
            return fail(`"extensions.${name}" in ${PROJECT_FILE} must be an object {version, settings}`);
        }
        const entry = value;
        const version = entry.version;
        if (typeof version !== "string" || version.trim() === "") {
            return fail(`"extensions.${name}" in ${PROJECT_FILE} needs a non-empty string "version"`);
        }
        const settings = {};
        const rawSettings = entry.settings;
        if (rawSettings !== undefined) {
            if (rawSettings === null || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
                return fail(`"extensions.${name}.settings" in ${PROJECT_FILE} must be an object mapping setting names to string values`);
            }
            for (const [key, settingValue] of Object.entries(rawSettings)) {
                if (typeof settingValue !== "string") {
                    return fail(`"extensions.${name}.settings.${key}" in ${PROJECT_FILE} must be a string`);
                }
                settings[key] = settingValue;
            }
        }
        out[name] = { version: version.trim(), settings };
    }
    return out;
}
function parseProjectDatabase(database, diagnostics) {
    const fail = (code, message) => {
        diagnostics.push(error(code, message, spanAt(1, 1)));
        return null;
    };
    if (database === null || typeof database !== "object" || Array.isArray(database)) {
        return fail("KL4002", `"database" in ${PROJECT_FILE} must be an object { backend, ... } (spec 3.14)`);
    }
    const entry = database;
    // A secret in kelik.json is a hard error (KL3140): the file is
    // committed and published-adjacent; passwords live server-side.
    for (const key of ["password", "serviceKey", "service_role", "token", "secret"]) {
        if (key in entry) {
            return fail("KL3140", `"database.${key}" in ${PROJECT_FILE} is a secret — remove it. Database passwords live only in the Studio credential store or the API environment, never in kelik.json.`);
        }
    }
    const backend = entry.backend;
    if (backend !== "github" &&
        backend !== "supabase" &&
        backend !== "mysql" &&
        backend !== "postgres" &&
        backend !== "local") {
        return fail("KL4002", `"database.backend" in ${PROJECT_FILE} must be "github", "supabase", "mysql", "postgres" or "local"`);
    }
    const str = (key) => typeof entry[key] === "string" && entry[key].trim() !== ""
        ? entry[key].trim()
        : undefined;
    const out = { backend };
    if (backend === "mysql" || backend === "postgres") {
        const prefix = str("tablePrefix") ?? "kelik_";
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(prefix)) {
            return fail("KL3141", `"database.tablePrefix" in ${PROJECT_FILE} may only contain letters, numbers and underscores (max 32 characters, starting with a letter or underscore)`);
        }
        out.tablePrefix = prefix;
        out.host = str("host") ?? "localhost";
        out.database = str("database");
        out.username = str("username");
        const port = entry.port;
        if (port !== undefined) {
            if (!Number.isInteger(port) || port < 1 || port > 65535) {
                return fail("KL4002", `"database.port" in ${PROJECT_FILE} must be a port number between 1 and 65535`);
            }
            out.port = port;
        }
        if (entry.ssl !== undefined) {
            if (typeof entry.ssl !== "boolean") {
                return fail("KL4002", `"database.ssl" in ${PROJECT_FILE} must be true or false`);
            }
            out.ssl = entry.ssl;
        }
    }
    if (backend === "github") {
        const repo = str("repo");
        if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
            return fail("KL4002", `"database.repo" in ${PROJECT_FILE} must be "owner/repo"`);
        }
        out.repo = repo;
    }
    if (backend === "supabase") {
        const url = str("url");
        if (url !== undefined && !isLiveUrlAllowed(url)) {
            return fail("KL4002", `"database.url" in ${PROJECT_FILE} must be an https URL`);
        }
        out.url = url?.replace(/\/+$/, "");
    }
    out.installedAt = str("installedAt");
    out.lastSync = str("lastSync");
    return out;
}
function parseProjectComponents(components, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL4002", message, spanAt(1, 1)));
        return null;
    };
    if (components === null || typeof components !== "object" || Array.isArray(components)) {
        return fail(`"components" in ${PROJECT_FILE} must be an object mapping component names to {version, component, file} records (written by kelik add)`);
    }
    const out = {};
    for (const [name, value] of Object.entries(components)) {
        if (value === null || typeof value !== "object" || Array.isArray(value)) {
            return fail(`"components.${name}" in ${PROJECT_FILE} must be an object {version, component, file}`);
        }
        const entry = value;
        const version = entry.version;
        const component = entry.component;
        const file = entry.file;
        const registry = entry.registry;
        if (typeof version !== "string" || version.trim() === "" ||
            typeof component !== "string" || component.trim() === "" ||
            typeof file !== "string" || file.trim() === "") {
            return fail(`"components.${name}" in ${PROJECT_FILE} needs non-empty string "version", "component" and "file"`);
        }
        if (registry !== undefined && (typeof registry !== "string" || registry.trim() === "")) {
            return fail(`"components.${name}.registry" in ${PROJECT_FILE} must be a non-empty string when present`);
        }
        out[name] = {
            version: version.trim(),
            component: component.trim(),
            file: file.trim(),
            ...(registry === undefined ? {} : { registry: registry.trim() }),
        };
    }
    return out;
}
function parseProjectPages(pages, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL4002", message, spanAt(1, 1)));
        return null;
    };
    if (!Array.isArray(pages)) {
        return fail(`"pages" in ${PROJECT_FILE} must be an array of {file, path, label} objects`);
    }
    const out = [];
    for (const [index, entry] of pages.entries()) {
        if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
            return fail(`"pages[${index}]" in ${PROJECT_FILE} must be an object with file, path and label`);
        }
        const record = entry;
        const file = record.file;
        const pathValue = record.path;
        const label = record.label;
        if (typeof file !== "string" || file.trim() === "" ||
            typeof pathValue !== "string" || pathValue.trim() === "" ||
            typeof label !== "string" || label.trim() === "") {
            return fail(`"pages[${index}]" in ${PROJECT_FILE} needs non-empty string "file", "path" and "label"`);
        }
        const nav = record.nav;
        if (nav !== undefined && typeof nav !== "boolean") {
            return fail(`"pages[${index}].nav" in ${PROJECT_FILE} must be true or false`);
        }
        out.push({
            file: file.trim(),
            path: pathValue.trim(),
            label: label.trim(),
            ...(nav === undefined ? {} : { nav }),
        });
    }
    return out;
}
function parseProjectData(data, diagnostics) {
    const fail = (message) => {
        diagnostics.push(error("KL4002", message, spanAt(1, 1)));
        return null;
    };
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
        return fail(`"data" in ${PROJECT_FILE} must be an object, found ${describeType(data)}`);
    }
    const record = data;
    if (typeof record.repo !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(record.repo)) {
        return fail(`"data.repo" in ${PROJECT_FILE} must be "owner/repo", found ${describeType(record.repo)}`);
    }
    const tables = {};
    if (record.tables !== undefined) {
        if (record.tables === null || typeof record.tables !== "object" || Array.isArray(record.tables)) {
            return fail(`"data.tables" in ${PROJECT_FILE} must be an object, found ${describeType(record.tables)}`);
        }
        for (const [name, value] of Object.entries(record.tables)) {
            if (value === null || typeof value !== "object" || Array.isArray(value)) {
                return fail(`"data.tables.${name}" in ${PROJECT_FILE} must be an object, found ${describeType(value)}`);
            }
            const table = value;
            const out = {};
            if (table.visibility !== undefined) {
                if (table.visibility === "public" || table.visibility === "private") {
                    out.visibility = table.visibility;
                }
                else {
                    return fail(`"data.tables.${name}.visibility" in ${PROJECT_FILE} must be "public" or "private"`);
                }
            }
            if (table.submit !== undefined) {
                if (table.submit === "direct" || table.submit === "pr" || table.submit === "queue") {
                    out.submit = table.submit;
                }
                else {
                    return fail(`"data.tables.${name}.submit" in ${PROJECT_FILE} must be "direct", "pr" or "queue"`);
                }
            }
            tables[name] = out;
        }
    }
    return { repo: record.repo, tables };
}
/**
 * Repository visibility by "owner/repo" from the project data
 * connection — the map the compiler's KL3033 check consumes.
 */
export function projectDataRepos(project) {
    const repos = {};
    if (project.data === null)
        return repos;
    for (const table of Object.values(project.data.tables)) {
        if (table.visibility !== undefined)
            repos[project.data.repo] = table.visibility;
    }
    return repos;
}
/**
 * Merge a Kelik Data connection into kelik.json (creating the file
 * when absent), preserving every other field. Never writes secrets:
 * `data` carries only the repository and per-table settings.
 */
export function writeProjectData(dir, data) {
    const filePath = path.join(dir, PROJECT_FILE);
    let record = {};
    try {
        const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
            record = parsed;
        }
    }
    catch {
        /* absent or unreadable: start from an empty object */
    }
    if (typeof record.name !== "string")
        record.name = path.basename(path.resolve(dir)) || "kelik-project";
    if (typeof record.entry !== "string")
        record.entry = defaultProject(dir).entry;
    record.data = data;
    writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}
/**
 * Merge a Supabase connection into kelik.json (spec 3.7). The anon
 * key is public by design (RLS is the boundary); the service_role
 * secret key must never be written here.
 */
export function writeProjectSupabase(dir, supabase) {
    const filePath = path.join(dir, PROJECT_FILE);
    let record = {};
    try {
        const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
            record = parsed;
        }
    }
    catch {
        /* absent or unreadable: start from an empty object */
    }
    if (typeof record.name !== "string")
        record.name = path.basename(path.resolve(dir)) || "kelik-project";
    if (typeof record.entry !== "string")
        record.entry = defaultProject(dir).entry;
    record.supabase = { url: supabase.url.replace(/\/+$/, ""), anonKey: supabase.anonKey };
    writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}
/**
 * Merge a generated-API connection into kelik.json (spec 3.8).
 * Only the public API base URL is stored; database credentials
 * live solely in the API's environment.
 */
export function writeProjectSql(dir, sql) {
    const filePath = path.join(dir, PROJECT_FILE);
    let record = {};
    try {
        const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
            record = parsed;
        }
    }
    catch {
        /* absent or unreadable: start from an empty object */
    }
    if (typeof record.name !== "string")
        record.name = path.basename(path.resolve(dir)) || "kelik-project";
    if (typeof record.entry !== "string")
        record.entry = defaultProject(dir).entry;
    record.sql = { apiUrl: sql.apiUrl.replace(/\/+$/, "") };
    writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}
/**
 * Record an installed registry component in kelik.json (spec
 * 3.10), creating the file when absent and preserving every other
 * field. Returns the previously recorded version for the same
 * slug, or null when the component is newly installed.
 */
export function writeProjectComponent(dir, name, entry) {
    const filePath = path.join(dir, PROJECT_FILE);
    let record = {};
    try {
        const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
            record = parsed;
        }
    }
    catch {
        /* absent or unreadable: start from an empty object */
    }
    if (typeof record.name !== "string")
        record.name = path.basename(path.resolve(dir)) || "kelik-project";
    if (typeof record.entry !== "string")
        record.entry = defaultProject(dir).entry;
    const existing = record.components !== null &&
        typeof record.components === "object" &&
        !Array.isArray(record.components)
        ? record.components
        : {};
    const previous = existing[name];
    const previousVersion = previous !== null &&
        typeof previous === "object" &&
        !Array.isArray(previous) &&
        typeof previous.version === "string"
        ? previous.version
        : null;
    existing[name] = entry;
    record.components = existing;
    writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
    return { previousVersion };
}
