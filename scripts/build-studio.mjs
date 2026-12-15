#!/usr/bin/env node
/**
 * Build Kelik Studio for the browser.
 *
 * Copies the browser-reachable module graph of dist/ (entry points:
 * dist/index.js and dist/builder/studio-core.js) into studio/lib/,
 * preserving the relative structure, then patches the few Node-only
 * imports so the same modules run in a browser:
 *
 *   - node:zlib gzipSync → a stub returning the input bytes. gzip is
 *     used only for size estimation (CompileStats.gzipBytes and the
 *     proof record's gzip claim), so in the browser build those two
 *     numbers report the uncompressed UTF-8 size. The Node CLI still
 *     computes real gzip; a Studio-compiled page verified with
 *     `kelik verify` under Node would flag the gzip claim. Recompile
 *     with the CLI for a byte-exact proof.
 *   - node:crypto createHash("sha256") → a pure-JS SHA-256 (sync, so
 *     proof build hashes match the Node build exactly).
 *   - Buffer base64 decoding (semantic/verify JWT checks) → an
 *     atob/TextDecoder helper.
 *   - node:fs / node:path / node:http / node:child_process in the
 *     engine's disk-facing modules (project-io, deploy, qa) → honest
 *     stubs: pure file-map logic (buildProject, deployPlan, static QA
 *     checks) keeps working; disk reads/writes and process spawning
 *     throw a clear "not available in the browser build" error.
 *     Studio never calls those paths; it uses generateSite,
 *     repairProjectFiles, deployPlan and its own QA panel.
 *
 * Finally writes studio/dist/ (index.html + app.js + builder.js/css + studio.css +
 * lib/) as the deployable folder, and fails the build if any lib
 * module still references a node: import or Buffer.from.
 *
 * Run `npm run build` first so dist/ is current.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..");
const distDir = join(repo, "dist");
const studioDir = join(repo, "studio");
const libDir = join(studioDir, "lib");
const outDir = join(studioDir, "dist");

// inbox/versions are imported by studio/app.js directly (not via
// index.js), so they are entries in their own right.
const ENTRIES = [
  "index.js", "builder/studio-core.js", "studio/inbox.js", "studio/versions.js",
];

for (const entry of ENTRIES) {
  if (!existsSync(join(distDir, entry))) {
    throw new Error(`dist/${entry} is missing — run "npm run build" first`);
  }
}

/* ------------------------------------------------------------------ */
/* Module graph                                                        */
/* ------------------------------------------------------------------ */

function importsOf(file) {
  const source = readFileSync(file, "utf8");
  const found = [];
  const pattern = /^\s*(?:import|export)[^\n;]*?from\s+["']([^"']+)["']|^\s*import\s*\(\s*["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm;
  let match;
  while ((match = pattern.exec(source)) !== null) { const spec = match[1] ?? match[2] ?? match[3]; if (spec && !spec.includes("${")) found.push(spec); } // generated-code import strings are not real imports
  return found;
}

// Node-only subtrees the browser Studio never calls (the MCP and
// LSP servers speak stdio). They are pruned from the graph; the
// index.js patch below drops their re-export lines so the browser
// module still links.
// CLI/server-only subtrees the browser Studio never calls: MCP/LSP
// stdio servers, Figma import (token file on disk), the extension
// package/marketplace tooling (zip + filesystem), the component
// registry installer, and Studio server modules other than the
// pure shop/ops models. Pruning them (instead of shimming) keeps
// the browser lib honest: nothing here pretends to work offline.
const PRUNED_PREFIXES = ["mcp/", "lsp/", "figma/", "plugins-sdk/", "agent/"]; // agent = desktop/voice Node code, Studio never calls it
const PRUNED_FILES = new Set(["registry.js"]);
const STUDIO_BROWSER_FILES = new Set([
  "studio/shop.js", "studio/ops.js", "studio/inbox.js", "studio/versions.js", "studio/head-footer-pure.js", "studio/badge-pure.js",
  "studio/seo.js", "studio/booking.js", "studio/form-builder.js", "studio/content-api.js", "studio/site-health.js",
  "studio/source-blocks.js", "studio/patterns.js", "studio/synced-blocks.js", "studio/global-styles.js",
  "studio/site-menus.js", "studio/widgets.js", "studio/site-settings.js", "studio/permalinks.js", "studio/site-tools.js",
  "studio/users.js", "studio/comments.js", "studio/posts-depth.js", "studio/media-depth.js", "studio/site-transfer.js",
  "studio/builder-remaining.js", "studio/dashboard.js", "studio/content-types.js", "studio/media-edit.js",
  "studio/theme-library.js", "studio/theme-apply.js", "studio/site-editor.js", "studio/font-library.js", "studio/posts-admin.js",
  "studio/header-footer-builder.js",
]);
function isPruned(file) {
  const rel = relative(distDir, file).split("\\").join("/");
  if (PRUNED_FILES.has(rel)) return true;
  if (rel.startsWith("studio/") && !STUDIO_BROWSER_FILES.has(rel)) return true;
  return PRUNED_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

const reachable = new Set();
const queue = ENTRIES.map((entry) => join(distDir, entry));
while (queue.length > 0) {
  const file = queue.pop();
  if (reachable.has(file) || isPruned(file)) continue;
  reachable.add(file);
  for (const specifier of importsOf(file)) {
    if (!specifier.startsWith(".")) continue;
    const target = normalize(join(dirname(file), specifier));
    if (!existsSync(target)) {
      throw new Error(`Unresolved import "${specifier}" from ${relative(repo, file)}`);
    }
    queue.push(target);
  }
}

/* ------------------------------------------------------------------ */
/* Browser shims                                                       */
/* ------------------------------------------------------------------ */

const GZIP_STUB = `// Kelik Studio browser shim: gzipSync is used only for size
// estimation, so the browser build reports the uncompressed size.
const gzipSync = (input) =>
  typeof input === "string" ? new TextEncoder().encode(input) : input;`;

const SHA256_SHIM = `// Kelik Studio browser shim: pure-JS SHA-256 behind the
// createHash("sha256").update(text, "utf8").digest("hex") shape, so
// proof build hashes match the Node build byte for byte.
const __kelikSha256Hex = (() => {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  return (text) => {
    const bytes = new TextEncoder().encode(text);
    const bitLength = bytes.length * 8;
    const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(paddedLength - 4, bitLength >>> 0);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 2 ** 32));
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i += 1) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i += 1) {
        const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
        const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7]
      .map((word) => word.toString(16).padStart(8, "0"))
      .join("");
  };
})();
function createHash(algorithm) {
  if (algorithm !== "sha256") {
    throw new Error("Kelik Studio browser build: only sha256 is available");
  }
  let text = "";
  return {
    update(data) {
      text += typeof data === "string" ? data : new TextDecoder().decode(data);
      return this;
    },
    digest() {
      return __kelikSha256Hex(text);
    },
  };
}`;

const B64_HELPER = `// Kelik Studio browser shim: base64url → UTF-8 without Buffer.
const __kelikB64Utf8 = (value) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};`;

const PATH_SHIM = `// Kelik Studio browser shim: the POSIX path subset the engine's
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
const path = __kelikPath;`;

const FS_UNAVAILABLE = (what) =>
  `() => { throw new Error("Kelik Studio browser build: ${what} needs a filesystem — use the kelik CLI"); }`;

/** Insert helper code after the last top-level import line. */
function insertAfterImports(source, code) {
  const lines = source.split("\n");
  let lastImport = -1;
  lines.forEach((line, index) => {
    if (/^import\s/.test(line)) lastImport = index;
  });
  lines.splice(lastImport + 1, 0, code);
  return lines.join("\n");
}

function replaceImport(source, specifier, replacement) {
  const pattern = new RegExp(`^import[^\\n]*["']${specifier.replace("/", "\\/")}["'];?\\n?`, "m");
  if (!pattern.test(source)) {
    throw new Error(`Expected a ${specifier} import to shim, found none`);
  }
  return source.replace(pattern, `${replacement}\n`);
}

const PATCHES = {
  "index.js": (source) =>
    source
      .split("\n")
      .filter(
        (line) =>
          !/from\s+"\.\/(mcp|lsp|figma|plugins-sdk|agent)\//.test(line) &&
          // Keep in step with STUDIO_BROWSER_FILES above: stripping an
          // export app.js imports (theme-apply.js) kills the whole
          // hosted Studio module at load — live shell, no app.
          !/from\s+"\.\/studio\/(?!shop\.js|ops\.js|inbox\.js|versions\.js|head-footer-pure\.js|badge-pure\.js|seo\.js|booking\.js|form-builder\.js|content-api\.js|site-health\.js|source-blocks\.js|patterns\.js|synced-blocks\.js|global-styles\.js|site-menus\.js|widgets\.js|site-settings\.js|permalinks\.js|site-tools\.js|users\.js|comments\.js|posts-depth\.js|media-depth\.js|site-transfer\.js|builder-remaining\.js|dashboard\.js|content-types\.js|media-edit\.js|theme-library\.js|theme-apply\.js|site-editor\.js|font-library\.js|posts-admin\.js|header-footer-builder\.js)/.test(line),
      )
      .join("\n"),
  "project.js": (source) => {
    let out = replaceImport(
      source,
      "node:fs",
      [
        "// Kelik Studio browser shim: kelik.json disk loading is CLI-only;",
        "// parseProjectJson (pure) is what the browser graph uses.",
        "const existsSync = () => false;",
        `const readFileSync = ${FS_UNAVAILABLE("readFileSync")};`,
        `const writeFileSync = ${FS_UNAVAILABLE("writeFileSync")};`,
      ].join("\n"),
    );
    out = replaceImport(out, "node:path", PATH_SHIM);
    return out;
  },
  "compiler.js": (source) => replaceImport(source, "node:zlib", GZIP_STUB),
  "proof.js": (source) => {
    let out = replaceImport(source, "node:zlib", GZIP_STUB);
    out = replaceImport(out, "node:crypto", SHA256_SHIM);
    return out;
  },
  "semantic.js": (source) =>
    insertAfterImports(
      source.replace(
        'Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")',
        "__kelikB64Utf8(payload)",
      ),
      B64_HELPER,
    ),
  "verify.js": (source) =>
    insertAfterImports(
      source.replace(
        'Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")',
        "__kelikB64Utf8(payload)",
      ),
      B64_HELPER,
    ),
  "engine/project-io.js": (source) => {
    let out = replaceImport(
      source,
      "node:fs",
      [
        "// Kelik Studio browser shim: disk project I/O is CLI-only;",
        "// the pure file-map compiler (buildProject) below is unaffected.",
        "const existsSync = () => false;",
        `const mkdirSync = ${FS_UNAVAILABLE("mkdirSync")};`,
        `const readFileSync = ${FS_UNAVAILABLE("readFileSync")};`,
        `const readdirSync = ${FS_UNAVAILABLE("readdirSync")};`,
        `const statSync = ${FS_UNAVAILABLE("statSync")};`,
        `const writeFileSync = ${FS_UNAVAILABLE("writeFileSync")};`,
      ].join("\n"),
    );
    out = replaceImport(out, "node:path", PATH_SHIM);
    // Binary file-map entries: decode base64 to bytes without Buffer.
    // (Disk materialisation is stubbed above; this keeps the pure
    // decodeBinary helper working for in-browser file maps.)
    out = out.replace(
      'Buffer.from(content.slice(BINARY_PREFIX.length), "base64")',
      "Uint8Array.from(atob(content.slice(BINARY_PREFIX.length)), (ch) => ch.charCodeAt(0))",
    );
    return out;
  },
  "engine/deploy.js": (source) => {
    let out = replaceImport(
      source,
      "node:child_process",
      [
        "// Kelik Studio browser shim: no subprocesses in the browser,",
        "// so deployPlan honestly reports the Vercel CLI as unavailable",
        "// and deployProject refuses at its first filesystem write.",
        'const spawnSync = () => ({ status: 1, stdout: "", stderr: "", error: new Error("subprocesses are not available in the browser build") });',
      ].join("\n"),
    );
    out = replaceImport(
      out,
      "node:fs",
      [
        "const existsSync = () => false;",
        `const mkdirSync = ${FS_UNAVAILABLE("mkdirSync")};`,
        `const writeFileSync = ${FS_UNAVAILABLE("writeFileSync")};`,
      ].join("\n"),
    );
    out = replaceImport(out, "node:path", PATH_SHIM);
    return out;
  },
  "engine/qa.js": (source) => {
    let out = replaceImport(
      source,
      "node:http",
      [
        "// Kelik Studio browser shim: the QA preview server is CLI-only.",
        "// browserChecks already degrades to a skip when playwright-core",
        "// cannot load, which is always the case in a browser.",
        `const createServer = ${FS_UNAVAILABLE("createServer")};`,
      ].join("\n"),
    );
    out = replaceImport(
      out,
      "node:fs",
      [
        "// Report files are only written when outDir is set; Studio's QA",
        "// panel renders results itself, so these are inert no-ops.",
        "const mkdirSync = () => {};",
        "const writeFileSync = () => {};",
      ].join("\n"),
    );
    out = replaceImport(out, "node:path", PATH_SHIM);
    return out;
  },
};

/* ------------------------------------------------------------------ */
/* Copy + patch                                                        */
/* ------------------------------------------------------------------ */

rmSync(libDir, { recursive: true, force: true });
mkdirSync(libDir, { recursive: true });

const copied = [];
for (const file of [...reachable].sort()) {
  const rel = relative(distDir, file);
  const target = join(libDir, rel);
  mkdirSync(dirname(target), { recursive: true });
  const patch = PATCHES[rel.split("\\").join("/")];
  if (patch === undefined) {
    copyFileSync(file, target);
  } else {
    const source = readFileSync(file, "utf8");
    // Drop the sourcemap comment: maps are not copied to the browser.
    const patched = patch(source).replace(/\n\/\/# sourceMappingURL=.*\n?$/, "\n");
    writeFileSync(target, patched, "utf8");
  }
  copied.push(rel);
}

/* ------------------------------------------------------------------ */
/* Verify: no Node-only references survive                             */
/* ------------------------------------------------------------------ */

const problems = [];
for (const rel of copied) {
  const source = readFileSync(join(libDir, rel), "utf8");
  if (/["']node:/.test(source)) problems.push(`${rel}: still imports a node: module`);
  if (/Buffer\.from/.test(source)) problems.push(`${rel}: still uses Buffer.from`);
}
if (problems.length > 0) {
  throw new Error(`Browser lib is not clean:\n  ${problems.join("\n  ")}`);
}

/* ------------------------------------------------------------------ */
/* Deployable folder                                                   */
/* ------------------------------------------------------------------ */

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (const name of ["index.html", "app.js", "admin-shell.js", "parity-screens.js", "parity-remaining.js", "site-tools.js", "studio.css", "builder.js", "builder.css", "header-footer-builder-ui.js", "live-api.js"]) {
  const from = join(studioDir, name);
  if (!existsSync(from)) throw new Error(`studio/${name} is missing`);
  copyFileSync(from, join(outDir, name));
}
const copyTree = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) copyTree(join(from, entry.name), join(to, entry.name));
    else copyFileSync(join(from, entry.name), join(to, entry.name));
  }
};
copyTree(libDir, join(outDir, "lib"));
// Bundled theme artwork (studio/themes/*.svg) ships with the Studio.
copyTree(join(studioDir, "themes"), join(outDir, "themes"));

console.log(`Kelik Studio built: ${copied.length} lib modules → studio/lib, deployable folder → studio/dist`);
console.log("Patched for browser:", Object.keys(PATCHES).join(", "));
