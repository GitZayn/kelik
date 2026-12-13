/**
 * Engine deploy step (spec 3.6): honest, simple deployment helpers.
 *
 * Kelik never embeds tokens. For Vercel, deploy uses the Vercel CLI
 * when it is installed (the CLI reads its own login or the
 * VERCEL_TOKEN environment variable itself); otherwise the exact
 * manual steps are printed. For GitHub Pages, deploy writes the
 * GitHub Actions workflow that builds and publishes the site.
 */
// Kelik Studio browser shim: no subprocesses in the browser,
// so deployPlan honestly reports the Vercel CLI as unavailable
// and deployProject refuses at its first filesystem write.
const spawnSync = () => ({ status: 1, stdout: "", stderr: "", error: new Error("subprocesses are not available in the browser build") });
const existsSync = () => false;
const mkdirSync = () => { throw new Error("Kelik Studio browser build: mkdirSync needs a filesystem — use the kelik CLI"); };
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
import { buildProject, decodeBinary } from "./project-io.js";
import { legacyPagePath, legacyRedirectHtml, pageOutputPath } from "../urls.js";
function commandAvailable(command) {
    const probe = spawnSync(command, ["--version"], { encoding: "utf8", timeout: 10000 });
    return probe.status === 0;
}
const GITHUB_PAGES_WORKFLOW = [
    `name: Deploy Kelik site to GitHub Pages`,
    ``,
    `on:`,
    `  push:`,
    `    branches: [main]`,
    `  workflow_dispatch:`,
    ``,
    `permissions:`,
    `  contents: read`,
    `  pages: write`,
    `  id-token: write`,
    ``,
    `concurrency:`,
    `  group: pages`,
    `  cancel-in-progress: true`,
    ``,
    `jobs:`,
    `  build:`,
    `    runs-on: ubuntu-latest`,
    `    steps:`,
    `      - uses: actions/checkout@v4`,
    `      - uses: actions/setup-node@v4`,
    `        with:`,
    `          node-version: 20`,
    `      - name: Install Kelik`,
    `        run: npm install -g kelik`,
    `      - name: Build site`,
    `        run: kelik build`,
    `      - name: Copy static assets`,
    `        run: |`,
    `          cp -r assets dist/assets 2>/dev/null || true`,
    `          cp sitemap.xml robots.txt dist/ 2>/dev/null || true`,
    `      - uses: actions/upload-pages-artifact@v3`,
    `        with:`,
    `          path: dist`,
    `  deploy:`,
    `    needs: build`,
    `    runs-on: ubuntu-latest`,
    `    environment:`,
    `      name: github-pages`,
    `      url: \${{ steps.deployment.outputs.page_url }}`,
    `    steps:`,
    `      - id: deployment`,
    `        uses: actions/deploy-pages@v4`,
    ``,
].join("\n");
/** Build the deploy plan for a target (pure; no side effects). */
export function deployPlan(target, files) {
    const build = buildProject(files);
    const outDir = build.config.outDir;
    if (target === "vercel") {
        const available = commandAvailable("vercel");
        return {
            target,
            files: {
                "vercel.json": `${JSON.stringify({ $schema: "https://openapi.vercel.sh/vercel.json", cleanUrls: true, trailingSlash: true }, null, 2)}\n`,
            },
            command: ["vercel", "deploy", outDir, "--prod", "--yes"],
            toolAvailable: available,
            steps: [
                `Build the site: kelik build (output: ${outDir}/)`,
                available
                    ? `Deploy: vercel deploy ${outDir} --prod --yes (the Vercel CLI uses your own login or VERCEL_TOKEN; Kelik never handles the token)`
                    : `Install the Vercel CLI (npm i -g vercel), run "vercel login", then: vercel deploy ${outDir} --prod --yes`,
                `Alternative without the CLI: drag the ${outDir}/ folder into vercel.com/drop and choose "Deploy to an existing project" or create a new one.`,
                `After deploy: open the production URL, submit a test enquiry, and run kelik qa against the project.`,
            ],
        };
    }
    return {
        target,
        files: { ".github/workflows/kelik-pages.yml": GITHUB_PAGES_WORKFLOW },
        command: null,
        toolAvailable: true,
        steps: [
            `Commit the project (including .github/workflows/kelik-pages.yml) to a GitHub repository.`,
            `In the repository: Settings → Pages → Source: "GitHub Actions".`,
            `Push to main — the workflow builds the site with Kelik and publishes ${outDir}/ to GitHub Pages.`,
            `After the first run: open the Pages URL, submit a test enquiry, and run kelik qa against the project.`,
            `Note: GitHub Pages serves the site under the repository path unless a custom domain is set; set brief.json domain to the final origin so sitemap.xml matches.`,
        ],
    };
}
/**
 * Execute a deploy: build first (refusing on compile errors),
 * write plan files, and for Vercel run the CLI when available.
 * With dryRun, nothing is executed or written.
 */
export function deployProject(dir, files, target, options = {}) {
    const dryRun = options.dryRun ?? false;
    const build = buildProject(files);
    if (!build.ok) {
        return {
            ok: false,
            target,
            steps: [`Build failed — run kelik repair, then kelik qa, before deploying.`],
            writtenFiles: [],
            output: "",
            dryRun,
        };
    }
    const plan = deployPlan(target, files);
    const writtenFiles = [];
    let output = "";
    let ok = true;
    if (!dryRun) {
        // Write built pages + plan files so the deploy has real output.
        const outDir = build.config.outDir;
        for (const page of build.pages) {
            if (page.result.html === null)
                continue;
            const outputPath = pageOutputPath(page.path);
            const absolute = path.join(dir, outDir, outputPath);
            mkdirSync(path.dirname(absolute), { recursive: true });
            writeFileSync(absolute, page.result.html, "utf8");
            writtenFiles.push(path.join(outDir, outputPath));
            const legacy = legacyPagePath(page.path);
            const redirect = legacyRedirectHtml(page.path);
            if (legacy && redirect) {
                const legacyAbsolute = path.join(dir, outDir, legacy);
                mkdirSync(path.dirname(legacyAbsolute), { recursive: true });
                writeFileSync(legacyAbsolute, redirect, "utf8");
                writtenFiles.push(path.join(outDir, legacy));
            }
        }
        for (const [name, content] of Object.entries(files)) {
            if (/^(assets|images)\//.test(name) || name === "sitemap.xml" || name === "robots.txt") {
                const absolute = path.join(dir, outDir, name);
                mkdirSync(path.dirname(absolute), { recursive: true });
                const bytes = decodeBinary(content);
                if (bytes)
                    writeFileSync(absolute, bytes);
                else
                    writeFileSync(absolute, content, "utf8");
                writtenFiles.push(path.join(outDir, name));
            }
        }
        for (const [name, content] of Object.entries(plan.files)) {
            const absolute = path.join(dir, name);
            mkdirSync(path.dirname(absolute), { recursive: true });
            writeFileSync(absolute, content, "utf8");
            writtenFiles.push(name);
        }
        if (target === "vercel" && plan.command && plan.toolAvailable) {
            const run = spawnSync(plan.command[0], plan.command.slice(1), {
                cwd: dir,
                encoding: "utf8",
                timeout: 300000,
            });
            output = `${run.stdout ?? ""}${run.stderr ?? ""}`.trim();
            ok = run.status === 0;
            if (!ok) {
                output = `${output}\nVercel CLI exited with status ${run.status ?? "unknown"}. Check "vercel login" and try the manual steps.`.trim();
            }
        }
    }
    return { ok, target, steps: plan.steps, writtenFiles: writtenFiles.sort(), output, dryRun };
}
export { existsSync };
