/**
 * Kelik Studio — localhost server (spec 3.11, docs/EDITOR.md).
 *
 * `kelik editor [dir]` starts the unified Kelik Studio on
 * http://localhost:4317 (127.0.0.1 only by default):
 *
 * - If `dir` is a Kelik project (kelik.json inside), Studio opens
 *   that one site.
 * - Otherwise `dir` is a workspace: every subfolder with a
 *   kelik.json is a site, and new sites are created as folders.
 *
 * The server serves the Studio UI (editor/ui/), the JSON API
 * (api.ts over LocalStores), sandboxed page previews and preview
 * assets. Security headers on every response; admin pages carry a
 * strict CSP (no inline scripts — the UI is external files only),
 * frame-ancestors 'none' and noindex. Request bodies are capped
 * (JSON 256 KB, uploads 8 MB + slack). Static file serving is
 * confined to the UI directory and project asset folders.
 */
import { createServer } from "node:http";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EditorApi } from "./api.js";
import { LocalStore, safeRelPath } from "./store.js";
import { EditorError } from "./edits.js";
import { generateSite } from "../engine/generate.js";
import { validateBrief } from "../engine/brief.js";
import { PACK_IDS } from "../engine/packs.js";
const JSON_CAP = 256 * 1024;
const UPLOAD_CAP = 9 * 1024 * 1024;
const SECURITY_HEADERS = {
    // connect-src https:/localhost-http + style 'unsafe-inline':
    // the Live API screen fetches the owner's generated database
    // API directly from the browser and injects its stylesheet;
    // with connect-src 'self' it could never reach that API.
    "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": "no-store",
};
const PREVIEW_HEADERS = {
    // The preview iframe is sandboxed to an opaque origin; these
    // headers are the second layer. Compiled pages use inline
    // style/script for interactions, hence 'unsafe-inline' here —
    // the sandbox (no allow-same-origin) is what protects the
    // admin session (docs/EDITOR-SECURITY.md §2).
    "content-security-policy": "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https:; frame-ancestors 'self'",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": "no-store",
};
function uiDir() {
    const here = path.dirname(fileURLToPath(import.meta.url)); // dist/editor
    const candidates = [
        path.resolve(here, "..", "..", "editor", "ui"),
        path.resolve(here, "..", "editor", "ui"),
        path.resolve(process.cwd(), "editor", "ui"),
    ];
    for (const candidate of candidates) {
        if (existsSync(path.join(candidate, "index.html")))
            return candidate;
    }
    return candidates[0];
}
/** Workspace-level auth + audit storage (Studio owner account). */
class WorkspaceAuth {
    dir;
    constructor(workspaceDir) {
        this.dir = path.join(workspaceDir, ".kelik-studio");
    }
    async getAuth() {
        try {
            return JSON.parse(readFileSync(path.join(this.dir, "auth.json"), "utf8"));
        }
        catch {
            return null;
        }
    }
    async setAuth(record) {
        mkdirSync(this.dir, { recursive: true });
        // Owner-only (0600): password hashes / TOTP secrets, and
        // chmod tightens a pre-existing loose file too.
        const file = path.join(this.dir, "auth.json");
        writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
        try {
            chmodSync(file, 0o600);
        }
        catch { /* Windows ACLs differ */ }
    }
    async audit(event) {
        mkdirSync(this.dir, { recursive: true });
        const line = `${JSON.stringify(event)}\n`;
        const file = path.join(this.dir, "audit.jsonl");
        writeFileSync(file, (existsSync(file) ? readFileSync(file, "utf8") : "") + line, "utf8");
    }
    async auditLog(limit = 100) {
        try {
            return readFileSync(path.join(this.dir, "audit.jsonl"), "utf8")
                .split("\n")
                .filter((l) => l.trim() !== "")
                .slice(-limit)
                .map((l) => JSON.parse(l))
                .reverse();
        }
        catch {
            return [];
        }
    }
}
function isProjectDir(dir) {
    return existsSync(path.join(dir, "kelik.json"));
}
function slugify(name) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return slug === "" ? "my-site" : slug;
}
export function startStudioServer(rootDir, options = {}) {
    const root = path.resolve(rootDir);
    const singleSite = isProjectDir(root);
    const stores = new Map();
    const siteDirs = () => {
        if (singleSite)
            return [{ id: slugify(path.basename(root)), dir: root }];
        const out = [];
        let entries = [];
        try {
            entries = readdirSync(root);
        }
        catch {
            return out;
        }
        for (const entry of entries) {
            const dir = path.join(root, entry);
            try {
                if (statSync(dir).isDirectory() && isProjectDir(dir))
                    out.push({ id: entry, dir });
            }
            catch {
                /* skip */
            }
        }
        return out.sort((a, b) => a.id.localeCompare(b.id));
    };
    const storeFor = (siteId) => {
        const found = siteDirs().find((s) => s.id === siteId);
        if (!found)
            return null;
        let store = stores.get(siteId);
        if (!store) {
            store = new LocalStore(found.dir);
            stores.set(siteId, store);
        }
        return store;
    };
    const api = new EditorApi({
        mode: "studio",
        storeFor,
        listSites: () => siteDirs().map((s) => {
            let name = s.id;
            try {
                name = storeFor(s.id)?.project().name ?? s.id;
            }
            catch {
                /* keep id */
            }
            return { id: s.id, name };
        }),
        createSite: async (briefInput, staged) => {
            if (singleSite) {
                throw new EditorError("KE-FORBIDDEN", "This Studio is opened on a single site. Open the parent folder to create more sites.");
            }
            // Nothing is required to create a website: no brief at all,
            // an empty brief, and { blank: true } all succeed. Blank is
            // the minimal project (home page + layout/styles, admin on)
            // for people who want to build their own theme from scratch;
            // an empty brief gets the full default site. Name/type
            // default inside validateBrief ("My Website" /
            // "generic-business").
            const rawInput = (briefInput ?? {});
            const blank = rawInput.blank === true;
            const brief = JSON.parse(JSON.stringify(blank
                ? {
                    // A name/type may ride along; both still default in
                    // validateBrief when absent, and typed-wrong values
                    // still error there.
                    ...("name" in rawInput ? { name: rawInput.name } : {}),
                    ...("type" in rawInput ? { type: rawInput.type } : {}),
                    pages: ["home"],
                }
                : rawInput));
            const stagedFiles = blank ? [] : staged;
            // Rewrite staged photo references to their final asset paths.
            const photos = Array.isArray(brief.photos) ? brief.photos : [];
            const stagedById = new Map(stagedFiles.map((s) => [s.id, s]));
            for (const photo of photos) {
                const src = typeof photo.src === "string" ? photo.src : "";
                if (src.startsWith("staging:")) {
                    const file = stagedById.get(src.slice("staging:".length));
                    if (file)
                        photo.src = `assets/${file.filename}`;
                }
            }
            const validation = validateBrief(brief, PACK_IDS);
            if (!validation.ok) {
                const first = validation.diagnostics[0];
                throw new EditorError("KE-BRIEF", first?.message ?? "The brief needs a little more detail.");
            }
            const result = generateSite(brief);
            if (!result.ok) {
                throw new EditorError("KE-BRIEF", result.diagnostics[0]?.message ?? "The site could not be created from that brief.");
            }
            const name = (validation.brief?.name ?? "My Site");
            let id = slugify(name);
            let suffix = 2;
            while (existsSync(path.join(root, id))) {
                id = `${slugify(name)}-${suffix}`;
                suffix += 1;
            }
            const dir = path.join(root, id);
            mkdirSync(dir, { recursive: true });
            for (const [rel, content] of Object.entries(result.files)) {
                const destination = path.join(dir, safeRelPath(rel));
                mkdirSync(path.dirname(destination), { recursive: true });
                writeFileSync(destination, content, "utf8");
            }
            // Every Studio-created site ships with its own admin panel.
            const kelikJsonPath = path.join(dir, "kelik.json");
            const config = JSON.parse(readFileSync(kelikJsonPath, "utf8"));
            config.admin = true;
            writeFileSync(kelikJsonPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
            for (const file of stagedFiles) {
                const destination = path.join(dir, "assets", file.filename);
                mkdirSync(path.dirname(destination), { recursive: true });
                writeFileSync(destination, file.bytes);
            }
            // Register the photos in the new site's media library
            // (spec 3.13): responsive variants + kelik-assets.json, so
            // the first publish already serves phone-sized images.
            if (stagedFiles.length > 0) {
                try {
                    const { LocalStore } = await import("./store.js");
                    const { registerExistingUpload } = await import("../studio/media.js");
                    const store = new LocalStore(dir);
                    const altByPath = new Map();
                    for (const photo of photos) {
                        const src = typeof photo.src === "string" ? photo.src : "";
                        const alt = typeof photo.alt === "string" ? photo.alt : "";
                        if (src)
                            altByPath.set(src, alt);
                    }
                    for (const file of stagedFiles) {
                        const rel = `assets/${file.filename}`;
                        await registerExistingUpload(store, rel, file.bytes, altByPath.get(rel) ?? "");
                    }
                }
                catch {
                    // Variants are an optimisation; the site still works
                    // with the originals if image processing is unavailable.
                }
            }
            return { id, name, blank, todos: result.todos };
        },
        authStore: new WorkspaceAuth(root),
    });
    const ui = uiDir();
    const server = createServer((req, res) => {
        void handle(req, res).catch(() => {
            if (!res.headersSent) {
                res.writeHead(500, { "content-type": "application/json", ...SECURITY_HEADERS });
                res.end(JSON.stringify({ ok: false, error: "Something went wrong." }));
            }
        });
    });
    async function handle(req, res) {
        const url = new URL(req.url ?? "/", "http://localhost");
        const pathname = url.pathname;
        if (pathname.startsWith("/api/")) {
            const isUpload = pathname.endsWith("/upload") || pathname.endsWith("/media/replace") || pathname.endsWith("/plugins/inspect") || pathname.endsWith("/plugins/install");
            const cap = isUpload ? UPLOAD_CAP : JSON_CAP;
            const raw = await readBody(req, cap);
            if (raw === null) {
                res.writeHead(413, { "content-type": "application/json", ...SECURITY_HEADERS });
                res.end(JSON.stringify({ ok: false, error: "That request was too large." }));
                return;
            }
            let body = undefined;
            if (!isUpload && raw.length > 0) {
                try {
                    body = JSON.parse(raw.toString("utf8"));
                }
                catch {
                    res.writeHead(400, { "content-type": "application/json", ...SECURITY_HEADERS });
                    res.end(JSON.stringify({ ok: false, error: "The request was not understood." }));
                    return;
                }
            }
            const headers = {};
            for (const [k, v] of Object.entries(req.headers)) {
                headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
            }
            const apiReq = {
                method: req.method ?? "GET",
                path: pathname,
                headers,
                body,
                rawBody: isUpload ? raw : undefined,
                secure: false,
                host: req.headers.host ?? "localhost",
            };
            const response = await api.handle(apiReq);
            const isPreview = pathname.includes("/preview/");
            const outHeaders = {
                ...(isPreview ? PREVIEW_HEADERS : SECURITY_HEADERS),
                ...(response.headers ?? {}),
            };
            if (response.html !== undefined) {
                res.writeHead(response.status, { "content-type": "text/html; charset=utf-8", ...outHeaders });
                res.end(response.html);
            }
            else {
                res.writeHead(response.status, { "content-type": "application/json; charset=utf-8", ...outHeaders });
                res.end(JSON.stringify(response.json ?? { ok: true }));
            }
            return;
        }
        // Preview assets: /preview-assets/<siteId>/assets/...
        if (pathname.startsWith("/preview-assets/")) {
            const rest = pathname.slice("/preview-assets/".length);
            const slash = rest.indexOf("/");
            const siteId = decodeURIComponent(rest.slice(0, slash));
            const assetPath = decodeURIComponent(rest.slice(slash + 1));
            const store = storeFor(siteId);
            const bytes = store?.readAsset(assetPath) ?? null;
            if (bytes === null) {
                res.writeHead(404, SECURITY_HEADERS);
                res.end("Not found");
                return;
            }
            // Preview assets are the site's own public files; the
            // sandboxed preview iframe has an opaque origin, so fonts
            // need CORS to load at all.
            res.writeHead(200, { "content-type": contentTypeFor(assetPath), "access-control-allow-origin": "*", ...PREVIEW_HEADERS });
            res.end(bytes);
            return;
        }
        // Studio UI static files (confined to the ui dir).
        const rel = pathname === "/" ? "index.html" : pathname.slice(1);
        let filePath;
        try {
            filePath = path.resolve(ui, safeRelPath(decodeURIComponent(rel)));
        }
        catch {
            res.writeHead(404, SECURITY_HEADERS);
            res.end("Not found");
            return;
        }
        if (!filePath.startsWith(ui + path.sep) || !existsSync(filePath) || !statSync(filePath).isFile()) {
            res.writeHead(404, SECURITY_HEADERS);
            res.end("Not found");
            return;
        }
        res.writeHead(200, { "content-type": contentTypeFor(filePath), ...SECURITY_HEADERS });
        res.end(readFileSync(filePath));
    }
    const port = options.port ?? 4317;
    const host = options.host ?? "127.0.0.1";
    return new Promise((resolve) => {
        server.listen(port, host, () => {
            const actual = server.address().port;
            resolve({
                server,
                url: `http://localhost:${actual}`,
                close: () => new Promise((done) => server.close(() => done())),
            });
        });
    });
}
function readBody(req, cap) {
    return new Promise((resolve) => {
        const chunks = [];
        let total = 0;
        req.on("data", (chunk) => {
            total += chunk.length;
            if (total > cap) {
                resolve(null);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", () => resolve(null));
    });
}
function contentTypeFor(file) {
    const lower = file.toLowerCase();
    if (lower.endsWith(".html"))
        return "text/html; charset=utf-8";
    if (lower.endsWith(".css"))
        return "text/css; charset=utf-8";
    if (lower.endsWith(".js"))
        return "text/javascript; charset=utf-8";
    if (lower.endsWith(".json"))
        return "application/json; charset=utf-8";
    if (lower.endsWith(".png"))
        return "image/png";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg"))
        return "image/jpeg";
    if (lower.endsWith(".webp"))
        return "image/webp";
    if (lower.endsWith(".gif"))
        return "image/gif";
    if (lower.endsWith(".svg"))
        return "image/svg+xml";
    if (lower.endsWith(".woff2"))
        return "font/woff2";
    if (lower.endsWith(".woff"))
        return "font/woff";
    if (lower.endsWith(".ttf"))
        return "font/ttf";
    if (lower.endsWith(".otf"))
        return "font/otf";
    return "application/octet-stream";
}
//# sourceMappingURL=server.js.map