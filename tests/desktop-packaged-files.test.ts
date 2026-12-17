/**
 * Packaged desktop completeness (Zain PC 2026-12-15: "Kelik could
 * not start"). The installer used to ship a hand-kept allow-list of
 * dist/agent files. It missed agent modules that exist and are
 * imported (memory, model-tiers, orchestrate, provider-adapter,
 * types, verify, index), and verify.js in turn imports
 * ../compiler.js, ../engine/* and (via local-login.js)
 * ../editor/auth.js — none of which were packaged either. Every
 * repo test passed while the installed app could not start,
 * because the old version of this test only walked the imports of
 * files that were already on the allow-list.
 *
 * The fix: desktop/package.json packages ALL of dist recursively
 * ({ from: "../dist", to: "kelik/dist", filter: ["**\/*.js"] }),
 * never an allow-list again. This test therefore starts from
 * every dist/agent module that exists — not from the packaged
 * list — walks the transitive relative imports in the packaged
 * layout, and finally copies the packaged tree to a temp dir and
 * actually imports the agent entry points from it, the way the
 * installed app does.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const desktop = join(root, "desktop");
const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
const buildFiles: any[] = pkg.build.files;

const posix = (p: string) => p.split(sep).join("/");

/** Minimal glob matcher for the patterns build.files uses. */
function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    if (glob.startsWith("**/", i)) {
      re += "(?:.*/)?"; // zero or more directories
      i += 2;
    } else if (glob.startsWith("**", i)) {
      re += ".*";
      i += 1;
    } else if (glob[i] === "*") {
      re += "[^/]*";
    } else if (glob[i] === "?") {
      re += "[^/]";
    } else {
      re += glob[i].replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${re}$`);
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

/**
 * The packaged app tree electron-builder will produce:
 * packaged path (posix, relative to the app root) -> source file.
 */
function packagedTree(): Map<string, string> {
  const tree = new Map<string, string>();
  const negations: RegExp[] = [];
  for (const entry of buildFiles) {
    if (typeof entry === "string") {
      if (entry.startsWith("!")) {
        negations.push(globToRegExp(entry.slice(1)));
      } else {
        const src = join(desktop, entry);
        expect(existsSync(src), `packaged file missing on disk: ${entry}`).toBe(true);
        tree.set(posix(entry), src);
      }
    } else {
      const from = resolve(desktop, entry.from);
      const positives = (entry.filter ?? ["**/*"])
        .filter((f: string) => !f.startsWith("!"))
        .map(globToRegExp);
      const negatives = (entry.filter ?? [])
        .filter((f: string) => f.startsWith("!"))
        .map((f: string) => globToRegExp(f.slice(1)));
      for (const src of walk(from)) {
        const rel = posix(relative(from, src));
        if (!positives.some((re) => re.test(rel))) continue;
        if (negatives.some((re) => re.test(rel))) continue;
        tree.set(posix(join(entry.to, rel)), src);
      }
    }
  }
  for (const key of [...tree.keys()]) {
    if (negations.some((re) => re.test(key))) tree.delete(key);
  }
  return tree;
}

const packaged = packagedTree();

/**
 * Real relative imports of a compiled module. tsc emits .js
 * specifiers; generated-code template strings inside dist
 * (./App.jsx, ./globals.css, ../kelik.mjs, ...) are not imports
 * of the module itself and are excluded by the .js requirement.
 */
function relativeImports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from|import|require\()\s*["'](\.[^"']+)["']/g)) {
    if (m[1].endsWith(".js") && !m[1].includes("${")) out.push(m[1]);
  }
  return out;
}

describe("packaged desktop files are complete", () => {
  it("packages ALL of dist recursively (agent + compiler + engine + editor + transitive)", () => {
    const missing: string[] = [];
    for (const src of walk(join(root, "dist"))) {
      if (!src.endsWith(".js")) continue;
      const packagedPath = posix(join("kelik/dist", relative(join(root, "dist"), src)));
      if (!packaged.has(packagedPath)) missing.push(packagedPath);
    }
    expect([...new Set(missing)]).toEqual([]);
    // The exact modules whose absence killed startup on Zain's PC.
    for (const name of [
      "memory.js",
      "model-tiers.js",
      "orchestrate.js",
      "provider-adapter.js",
      "types.js",
      "verify.js",
      "index.js",
    ]) {
      expect(packaged.has(`kelik/dist/agent/${name}`), name).toBe(true);
    }
    expect(packaged.has("kelik/dist/compiler.js")).toBe(true);
    expect(packaged.has("kelik/dist/engine/project-io.js")).toBe(true);
    expect(packaged.has("kelik/dist/engine/repair.js")).toBe(true);
    expect(packaged.has("kelik/dist/editor/auth.js")).toBe(true);
  });

  it("every transitive import of every dist/agent module resolves in the packaged layout", () => {
    const missing: string[] = [];
    const seen = new Set<string>();
    // Start from every agent module that exists, packaged or not —
    // starting from the packaged list is what hid the bug.
    const queue = readdirSync(join(root, "dist/agent"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => `kelik/dist/agent/${f}`);
    while (queue.length) {
      const packagedPath = queue.pop()!;
      if (seen.has(packagedPath)) continue;
      seen.add(packagedPath);
      const src = packaged.get(packagedPath);
      if (!src) {
        missing.push(`${packagedPath} (not packaged)`);
        continue;
      }
      for (const imp of relativeImports(src)) {
        const target = posix(normalize(join(dirname(packagedPath), imp)));
        if (!packaged.has(target)) {
          missing.push(`${target} (imported by ${packagedPath})`);
        } else if (!seen.has(target)) {
          queue.push(target);
        }
      }
    }
    expect([...new Set(missing)]).toEqual([]);
    // Sanity: the walk really crossed out of agent/ into the
    // compiler/engine/editor closure, it did not stop at the door.
    expect(seen.has("kelik/dist/compiler.js")).toBe(true);
    expect(seen.has("kelik/dist/engine/project-io.js")).toBe(true);
    expect(seen.has("kelik/dist/editor/auth.js")).toBe(true);
    expect(seen.size).toBeGreaterThan(50);
  });

  it(
    "imports the agent entry points from a copy of the packaged tree alone",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "kelik-packaged-"));
      try {
        for (const [packagedPath, src] of packaged) {
          const dest = join(dir, packagedPath);
          mkdirSync(dirname(dest), { recursive: true });
          copyFileSync(src, dest);
        }
        // desktop/package.json ("type": "module") is part of the
        // packaged tree, so .js under kelik/dist loads as ESM
        // exactly as in the installed app. Import in a plain Node
        // subprocess, not through vitest's transform pipeline, so
        // resolution is Node's own — the same failure Zain's PC hit.
        const entries = [
          "kelik/dist/agent/index.js",
          "kelik/dist/agent/voice-interface.js",
          "kelik/dist/agent/verify.js",
          "kelik/dist/agent/memory.js",
          "kelik/dist/agent/orchestrate.js",
          "kelik/dist/agent/local-login.js",
        ].map((entry) => pathToFileURL(join(dir, entry)).href);
        const out = execFileSync(
          process.execPath,
          [
            "--input-type=module",
            "-e",
            `for (const u of process.argv.slice(1)) {
               const m = await import(u);
               if (!Object.keys(m).length) throw new Error("empty module: " + u);
               console.log(u.split("/").pop(), Object.keys(m).length);
             }`,
            ...entries,
          ],
          { encoding: "utf8", timeout: 55_000 },
        );
        expect(out.trim().split("\n")).toHaveLength(entries.length);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    60_000,
  );

  it("every desktop .cjs relative require is packaged", () => {
    const missing: string[] = [];
    for (const [packagedPath, src] of packaged) {
      if (!packagedPath.endsWith(".cjs") || packagedPath.includes("/")) continue;
      for (const imp of relativeImports(src)) {
        const target = posix(normalize(join(dirname(packagedPath), imp)));
        if (!packaged.has(target)) {
          missing.push(`${target} (required by ${packagedPath})`);
        }
      }
      // Dynamic packaged-layout loads, e.g. execute.cjs importing
      // ./kelik/dist/agent/design-edit-fs.js when installed.
      const text = readFileSync(src, "utf8");
      for (const m of text.matchAll(/["']\.\/(kelik\/dist\/[^"']+\.js)["']/g)) {
        if (!packaged.has(m[1])) missing.push(`${m[1]} (loaded by ${packagedPath})`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("installer ships the Chrome extension folder with its manifest (extraResources)", () => {
    // Zain PC 2026-12-17: chrome://extensions "Failed to load
    // extension …\Programs\kelik-desktop\resources — Manifest
    // file is missing". The load-unpacked folder must be
    // resources/kelik-extension (manifest.json inside it), never
    // the parent resources folder. Nothing tested extraResources
    // before, so a packaging change could drop it silently.
    const extra: any[] = pkg.build.extraResources ?? [];
    const entry = extra.find((e) => e && e.to === "kelik-extension");
    expect(entry, "extraResources kelik-extension entry").toBeTruthy();
    const from = resolve(desktop, entry.from);
    expect(posix(relative(root, from))).toBe("extension");
    // Every file the extension folder contains ships, manifest
    // first of all, and every file the manifest references
    // (background, content script, popup, icons) is among them.
    const shipped = walk(from).map((f) => posix(relative(from, f)));
    expect(shipped).toContain("manifest.json");
    const manifest = JSON.parse(readFileSync(join(from, "manifest.json"), "utf8"));
    const referenced = [
      manifest.background?.service_worker,
      ...(manifest.content_scripts ?? []).flatMap((c: any) => c.js ?? []),
      manifest.action?.default_popup,
      ...Object.values(manifest.icons ?? {}),
      ...Object.values(manifest.action?.default_icon ?? {}),
    ].filter(Boolean) as string[];
    expect(referenced.length).toBeGreaterThan(0);
    for (const ref of referenced) {
      expect(shipped, `manifest references ${ref}`).toContain(ref);
    }
    // main.cjs must look in resources/kelik-extension, and the
    // Settings instructions must name that folder (not resources).
    const main = readFileSync(join(desktop, "main.cjs"), "utf8");
    expect(main).toContain('path.join(process.resourcesPath || "", "kelik-extension")');
    const settings = readFileSync(join(root, "src/agent/settings-page.ts"), "utf8");
    expect(settings).toContain("kelik-extension folder");
    expect(settings).toContain("not its parent resources folder");
    // Icons are binary PNGs and snapshot pushes carry UTF-8 text
    // only, so extension/icons/*.png are not in the GitHub repo.
    // Their exact bytes live as base64 in
    // scripts/ensure-extension-icons.mjs, run by prebuild/pretest
    // and desktop dist:* before tests/packaging. Guard that wiring
    // so a CI checkout can always materialise icon16 etc.
    const ensure = readFileSync(
      join(root, "scripts/ensure-extension-icons.mjs"),
      "utf8",
    );
    for (const icon of ["icon16.png", "icon32.png", "icon48.png", "icon128.png"]) {
      expect(ensure, `ensure script carries ${icon}`).toContain(icon);
    }
    const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(rootPkg.scripts.pretest).toContain("ensure-extension-icons");
    expect(rootPkg.scripts.prebuild).toContain("ensure-extension-icons");
    for (const k of ["dist:win", "dist:mac", "dist:linux"]) {
      expect(pkg.scripts[k], k).toContain("ensure-extension-icons");
    }
  });

  it("main.cjs startup modules are all packaged", () => {
    const main = readFileSync(join(desktop, "main.cjs"), "utf8");
    const loaded = [...main.matchAll(/loadAgentModule\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(loaded.length).toBeGreaterThan(0);
    for (const name of loaded) {
      expect(packaged.has(`kelik/dist/agent/${name}`), `main.cjs loads ${name}`).toBe(true);
    }
    expect(packaged.has("kelik/dist/agent/voice-interface.js")).toBe(true);
  });
});
