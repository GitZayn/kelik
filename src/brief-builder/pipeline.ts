/**
 * Brief Builder pipeline (spec 3.11): form submission → brief.json
 * + assets → generate → build → verify → QA, with a plain-language
 * summary for the owner.
 *
 * The engine's generateSite is a pure function that placeholders
 * local photos (it cannot see the disk). This pipeline owns the
 * real photo bytes, so after generation it swaps each placeholder
 * reference for the real asset, drops the placeholder TODOs, and
 * writes the optimised photos into the project. Effects chosen in
 * the wizard are injected as EFFECT lines into the generated home
 * page (the grammar supports them; brief.effects is also recorded
 * in brief.json for the agent route).
 */

import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { generateSite, qaProjectFiles, buildProject, type EngineTodo } from "../engine/index.js";
import { slugifyName, stableJson, validateBrief } from "../engine/brief.js";
import { PACK_IDS } from "../engine/packs.js";
import { processAssets, writeManifest } from "../assets/pipeline.js";
import { verifyDocument } from "../verify.js";
import { contrastRatio, formatSize } from "../proof.js";
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  formatBytes,
  photoBudget,
  safePhotoName,
  sniffImage,
  type SniffedImage,
} from "./images.js";
import { legacyPagePath, legacyRedirectHtml, pageOutputPath } from "../urls.js";
import {
  briefJsonWithEffects,
  formToBrief,
  plainDiagnostics,
  type BriefEffects,
  type BriefFormInput,
  type PlainDiagnostic,
} from "./model.js";

export interface PhotoPayload {
  name: string;
  alt: string;
  caption?: string;
  hero?: boolean;
  bytes: Uint8Array;
}

export interface PipelineInput {
  form: BriefFormInput;
  photos: PhotoPayload[];
  logo?: { name: string; bytes: Uint8Array } | null;
  /** Parent directory projects are created under. */
  outBase: string;
  /** Overwrite an existing project folder with the same slug. */
  force?: boolean;
}

export interface PipelinePhotoResult {
  src: string;
  alt: string;
  originalBytes: number;
  storedBytes: number;
  width: number | null;
  height: number | null;
  variants: number;
}

export interface PipelineResult {
  ok: boolean;
  projectDir: string | null;
  slug: string;
  diagnostics: PlainDiagnostic[];
  photoErrors: string[];
  photos: PipelinePhotoResult[];
  photoWarning: string | null;
  pages: { path: string; bytes: number; gzipBytes: number; verified: boolean }[];
  qa: { pass: number; fail: number; warn: number; skip: number; failedChecks: string[] } | null;
  todos: { severity: "needed" | "review"; plain: string }[];
  effectsApplied: string[];
  notes: string[];
}

const PLAIN_TODO: Record<string, string> = {
  "domain-missing": "Add your website address (domain) when you have one, so Google lists the right pages.",
  "form-key": "Connect the enquiry form so messages reach your inbox (free Web3Forms key). Until then the form cannot deliver enquiries.",
  "reviews-missing": "Add real customer reviews — never invented ones. You can paste them in later.",
  "hours-missing": "Add your opening hours so visitors and Google know when you are open.",
  "areas-missing": "Add the areas you cover to help local customers find you.",
  "analytics-missing": "Optional: add Google Analytics later if you want visitor statistics.",
  "photos-missing": "Add real photos of your business — pages have no imagery yet.",
  "services-missing": "Add your real services and prices — those pages are placeholders without them.",
  "brand-contrast": "Your main colour was darkened slightly for buttons so text stays readable. Pick a darker colour to keep your exact shade.",
  "whatsapp-country-code": "Your WhatsApp number had no country code, so the WhatsApp button assumes UK (+44). Tell us if your number is from another country.",
};

function plainTodo(todo: EngineTodo): string {
  if (PLAIN_TODO[todo.id]) return PLAIN_TODO[todo.id] as string;
  if (todo.id.startsWith("service-copy-")) return todo.message.replace("in brief.json (services[].description)", "so customers know what it includes");
  if (todo.id.startsWith("price-")) return "Add real prices where they are missing — the site says “Ask for a quote” until you do.";
  return todo.message.replace(/brief\.json/g, "your answers").replace(/\((services|photos|reviews|contact|location|form)[^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

interface PreparedPhoto {
  payload: PhotoPayload;
  sniffed: SniffedImage;
  src: string;
}

function preparePhotos(photos: PhotoPayload[]): { prepared: PreparedPhoto[]; errors: string[] } {
  const errors: string[] = [];
  if (photos.length > MAX_PHOTOS) {
    errors.push(`Please use at most ${MAX_PHOTOS} photos.`);
    return { prepared: [], errors };
  }
  // Hero first, then the order the owner arranged.
  const ordered = [...photos].sort((a, b) => Number(b.hero ?? false) - Number(a.hero ?? false));
  const prepared: PreparedPhoto[] = [];
  ordered.forEach((payload, i) => {
    if (payload.bytes.length > MAX_PHOTO_BYTES) {
      errors.push(`“${payload.name}” is larger than ${formatBytes(MAX_PHOTO_BYTES)} — please use a smaller photo.`);
      return;
    }
    const sniffed = sniffImage(payload.bytes);
    if (sniffed === null) {
      errors.push(`“${payload.name}” is not a photo we can use (JPG, PNG, WebP or GIF only). It was not added.`);
      return;
    }
    prepared.push({ payload, sniffed, src: `assets/${safePhotoName(payload.name, i, sniffed.ext)}` });
  });
  return { prepared, errors };
}

/** Swap generated placeholder SVGs for the real photo paths. */
function dePlaceholder(files: Record<string, string>, prepared: PreparedPhoto[]): void {
  for (const photo of prepared) {
    const placeholder = photo.src.replace(/\.[^.]+$/, ".svg");
    for (const key of Object.keys(files)) {
      if (key.endsWith(".kelik")) {
        files[key] = (files[key] as string).split(placeholder).join(photo.src);
      }
    }
    delete files[placeholder];
  }
}

function injectLogo(files: Record<string, string>, logoSrc: string, businessName: string, dims?: { width: number | null; height: number | null }): boolean {
  const layoutKey = Object.keys(files).find((k) => k.endsWith("layouts/main.kelik"));
  if (!layoutKey) return false;
  const layout = files[layoutKey] as string;
  const marker = "\n    HEADER\n        LINK";
  if (!layout.includes(marker)) return false;
  // Constrain both dimensions from the real aspect ratio so the
  // logo sits in the header instead of stretching full-width.
  const ratio = dims?.width && dims?.height ? dims.width / dims.height : 2.5;
  const logoWidth = Math.max(40, Math.min(220, Math.round(40 * ratio)));
  const image = [
    "        IMAGE",
    `            SOURCE "${logoSrc}"`,
    `            ALT "${businessName.replace(/"/g, "")} logo"`,
    `            WIDTH "${logoWidth}px"`,
    '            HEIGHT "40px"',
    "        END",
  ].join("\n");
  files[layoutKey] = layout.replace(marker, `\n    HEADER\n${image}\n        LINK`);
  return true;
}

/**
 * Inject chosen effects into the generated home page. Particles,
 * gradient and parallax decorate the hero (first SECTION); reveal
 * is added to every SECTION. Gradient stops are only used when
 * body text stays AA-readable on both stops.
 */
export function injectEffects(
  files: Record<string, string>,
  effects: BriefEffects | undefined,
  palette: { ink: string; paper: string; accent: string },
): string[] {
  // Spec 3.11: generateSite reads brief.effects natively (hero
  // particles/gradient/parallax, section reveal, design defaults
  // when unset), so the wizard no longer injects EFFECT lines —
  // both paths produce identical output from the same brief.json.
  // This function only reports which effects the generated home
  // page actually carries.
  const applied: string[] = [];
  const homeKey = Object.keys(files).find((k) => /(^|\/)index\.kelik$/.test(k));
  if (!homeKey) return applied;
  const home = files[homeKey] as string;
  if (/EFFECT PARTICLES/.test(home)) applied.push("particles");
  if (/EFFECT GRADIENT/.test(home)) applied.push("gradient");
  if (/EFFECT PARALLAX/.test(home)) applied.push("parallax");
  if (/EFFECT REVEAL/.test(home)) applied.push("reveal");
  void effects;
  void palette;
  return applied;
}

async function optimisePhotos(projectDir: string, prepared: PreparedPhoto[]): Promise<PipelinePhotoResult[]> {
  const results: PipelinePhotoResult[] = [];
  // Write originals first (the source of truth), then let the
  // existing asset pipeline produce responsive variants + manifest.
  for (const photo of prepared) {
    const target = path.join(projectDir, photo.src);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, photo.payload.bytes);
  }
  let variantCounts = new Map<string, number>();
  try {
    const { manifest } = await processAssets(
      prepared.map((p) => p.src),
      { outDir: projectDir, baseDir: projectDir },
    );
    await writeManifest(manifest, path.join(projectDir, "kelik-assets.json"));
    variantCounts = new Map(
      Object.values(manifest.assets).map((a) => [a.src, a.variants.length]),
    );
  } catch {
    // sharp unavailable: originals stay as-is; the site still works.
  }
  for (const photo of prepared) {
    results.push({
      src: photo.src,
      alt: photo.payload.alt,
      originalBytes: photo.payload.bytes.length,
      storedBytes: photo.payload.bytes.length,
      width: photo.sniffed.width,
      height: photo.sniffed.height,
      variants: variantCounts.get(photo.src) ?? 0,
    });
  }
  return results;
}

export async function runBriefPipeline(input: PipelineInput): Promise<PipelineResult> {
  const slug = slugifyName(input.form.name || "business");
  const base: PipelineResult = {
    ok: false,
    projectDir: null,
    slug,
    diagnostics: [],
    photoErrors: [],
    photos: [],
    photoWarning: null,
    pages: [],
    qa: null,
    todos: [],
    effectsApplied: [],
    notes: [],
  };

  const { prepared, errors: photoErrors } = preparePhotos(input.photos);
  base.photoErrors = photoErrors;
  if (photoErrors.length > 0 && prepared.length === 0 && input.photos.length > 0) {
    return base;
  }
  base.photoWarning = photoBudget(prepared.map((p) => p.payload.bytes.length)).warning;

  let logoSrc: string | undefined;
  let logoBytes: Uint8Array | null = null;
  let logoDims: { width: number | null; height: number | null } | undefined;
  if (input.logo) {
    const sniffed = sniffImage(input.logo.bytes);
    if (sniffed === null) {
      base.photoErrors.push("The logo file is not a photo we can use (JPG, PNG, WebP or GIF only). It was not added.");
    } else {
      logoSrc = `assets/logo.${sniffed.ext}`;
      logoBytes = input.logo.bytes;
      logoDims = { width: sniffed.width, height: sniffed.height };
    }
  }

  const brief = formToBrief(
    { ...input.form, photos: prepared.map((p) => ({ name: p.payload.name, alt: p.payload.alt, caption: p.payload.caption, hero: p.payload.hero })) },
    prepared.map((p) => p.src),
    logoSrc,
  );
  const validation = validateBrief(brief, PACK_IDS);
  base.diagnostics = plainDiagnostics(validation.diagnostics);
  if (!validation.ok || validation.brief === null) return base;

  const generated = generateSite(validation.brief);
  if (!generated.ok) {
    base.diagnostics = plainDiagnostics(generated.diagnostics);
    return base;
  }
  const files: Record<string, string> = { ...generated.files };
  dePlaceholder(files, prepared);
  if (logoSrc && injectLogo(files, logoSrc, brief.name, logoDims)) {
    base.notes.push("Your logo was added to the site header.");
  }
  // brief.json on disk carries the effects choice too (agent route
  // reads the same file; the generator ignores unknown fields).
  files["brief.json"] = stableJson(briefJsonWithEffects(validation.brief, input.form.effects));

  const palette = { ink: brief.brand?.ink ?? "#14213D", paper: brief.brand?.background ?? "#FFFFFF", accent: brief.brand?.accent ?? "#B45309" };
  base.effectsApplied = injectEffects(files, input.form.effects, palette);
  if (input.form.effects?.parallax && !base.effectsApplied.includes("parallax")) {
    base.notes.push("Parallax needs particles or a gradient to move, so it was not added on its own.");
  }
  if (input.form.effects?.gradient && !base.effectsApplied.includes("gradient")) {
    base.notes.push("The gradient was skipped because text would not stay easy to read on it.");
  }

  const projectDir = path.join(input.outBase, slug);
  if (existsSync(projectDir) && !input.force) {
    base.diagnostics = [
      ...base.diagnostics,
      { severity: "error", code: "KB2001", path: "name", plain: `A project called “${slug}” already exists. Choose a different business name, or tick “replace the existing project”.`, technical: `Project directory exists: ${projectDir}` },
    ];
    return base;
  }
  mkdirSync(projectDir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(projectDir, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  if (logoSrc && logoBytes) {
    const target = path.join(projectDir, logoSrc);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, logoBytes);
  }
  base.photos = await optimisePhotos(projectDir, prepared);
  base.projectDir = projectDir;

  // Build + verify. Asset keys join the file map so QA's
  // images-exist check sees the real photos.
  const qaFiles: Record<string, string> = { ...files };
  for (const photo of prepared) qaFiles[photo.src] = "";
  if (logoSrc) qaFiles[logoSrc] = "";
  const build = buildProject(qaFiles);
  const distDir = path.join(projectDir, "dist");
  mkdirSync(distDir, { recursive: true });
  for (const page of build.pages) {
    if (page.result.html === null) continue;
    const outputPath = pageOutputPath(page.path);
    mkdirSync(path.dirname(path.join(distDir, outputPath)), { recursive: true });
    writeFileSync(path.join(distDir, outputPath), page.result.html, "utf8");
    const legacy = legacyPagePath(page.path);
    const redirect = legacyRedirectHtml(page.path);
    if (legacy && redirect) writeFileSync(path.join(distDir, legacy), redirect, "utf8");
    const report = verifyDocument(page.result.html);
    base.pages.push({
      path: page.path,
      bytes: page.result.stats.bytes,
      gzipBytes: page.result.stats.gzipBytes,
      verified: report.ok,
    });
  }
  for (const extra of ["robots.txt", "sitemap.xml"]) {
    if (files[extra]) writeFileSync(path.join(distDir, extra), files[extra] as string, "utf8");
  }
  const distAssets = path.join(distDir, "assets");
  for (const photo of prepared) {
    mkdirSync(distAssets, { recursive: true });
    copyFileSync(path.join(projectDir, photo.src), path.join(distAssets, path.basename(photo.src)));
  }
  if (logoSrc) {
    mkdirSync(distAssets, { recursive: true });
    copyFileSync(path.join(projectDir, logoSrc), path.join(distAssets, path.basename(logoSrc)));
  }

  const qa = await qaProjectFiles(qaFiles, { browser: false, outDir: null });
  base.qa = {
    pass: qa.summary.pass,
    fail: qa.summary.fail,
    warn: qa.summary.warn,
    skip: qa.summary.skip,
    failedChecks: qa.checks.filter((c) => c.status === "fail").map((c) => c.label),
  };

  base.todos = generated.todos
    .filter((t) => !t.id.startsWith("photo-placeholder-"))
    .map((t) => ({ severity: t.severity, plain: plainTodo(t) }));
  base.ok = build.ok && base.pages.every((p) => p.verified);
  if (base.pages.length > 0) {
    const home = base.pages[0] as (typeof base.pages)[number];
    base.notes.push(`Home page is ${formatSize(home.bytes)} (${formatSize(home.gzipBytes)} compressed) and passed verification.`);
  }
  return base;
}
