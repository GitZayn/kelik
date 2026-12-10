/**
 * `kelik verify` — recompute a proof record from the emitted file.
 *
 * The verifier trusts nothing in the proof: it extracts the record,
 * then re-derives every claim from the document itself (byte size,
 * gzip size, build hash, visible/mirror text hashes, request
 * count, ALT coverage, heading order, contrast pairs, budget and
 * badge) and compares. Flipping any content byte breaks the build
 * hash; tampering with any proof field breaks either its own claim
 * or the build hash (the normalisation zeroes only bytes/gzip/
 * build, so every other field is covered by the hash).
 *
 * Overall PASS means: the proof is present and self-consistent,
 * every claim recomputes exactly, the mirror is equivalent to the
 * visible content, and the budget (when one applies) is met.
 * Accessibility findings inside the proof (a contrast pair below
 * 4.5, a skipped heading level) are reported claims: verification
 * passes when they recompute accurately, and the report shows
 * them — `kelik verify` proves the record is truthful, it does
 * not gate on WCAG perfection.
 */

import { COMPILER_VERSION, SPEC_VERSION } from "./grammar.js";
import {
  BADGE_URL,
  badgeTextFor,
  buildHashOf,
  byteLen,
  contrastPairsCanvas,
  contrastPairsHtml,
  extractAlt,
  extractHeadings,
  extractProof,
  extractResourceUrls,
  extractTokens,
  externalRequestCount,
  gzipLen,
  hashTokens,
  headingsOk,
  stableStringify,
  type ProofRecord,
} from "./proof.js";
import {
  sceneContrastFlags,
  sceneResourceUrls,
  sceneVisibleTokens,
  type SceneNode,
  type Theme,
} from "./codegen/canvas.js";
import { tableSchemaHash, type DataTableSchema } from "./data/schema.js";

export interface VerifyClaim {
  name: string;
  ok: boolean;
  detail: string;
  expected?: unknown;
  actual?: unknown;
}

export interface VerifyReport {
  ok: boolean;
  /** Detected target of the document ("canvas" | "html" | null). */
  target: string | null;
  bytes: number;
  proof: ProofRecord | null;
  claims: VerifyClaim[];
}

/** Scan a JSON value starting at or after `start` (balanced, string-aware). */
function scanJson(text: string, start: number): unknown {
  let i = start;
  while (i < text.length && /\s/.test(text[i] as string)) i += 1;
  const open = text[i];
  if (open !== "{" && open !== "[") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let j = i; j < text.length; j += 1) {
    const ch = text[j] as string;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth += 1;
    else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(i, j + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Extract the canvas scene (`var S=...`) and theme (`var T=...`). */
function extractSceneAndTheme(doc: string): { scene: SceneNode[] | null; theme: Theme | null } {
  const sIndex = doc.indexOf("var S=");
  const tIndex = doc.indexOf("var T=");
  const scene = sIndex === -1 ? null : (scanJson(doc, sIndex + "var S=".length) as SceneNode[] | null);
  const theme = tIndex === -1 ? null : (scanJson(doc, tIndex + "var T=".length) as Theme | null);
  return { scene: Array.isArray(scene) ? scene : null, theme };
}

/** Extract the mirror div's inner HTML (div-balanced). */
function extractMirror(doc: string): string | null {
  const marker = '<div class="kelik-mirror" id="kelik-text">';
  const start = doc.indexOf(marker);
  if (start === -1) return null;
  const contentStart = start + marker.length;
  const pattern = /<\/?div\b[^>]*>/gi;
  pattern.lastIndex = contentStart;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(doc)) !== null) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) return doc.slice(contentStart, match.index);
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return null;
}

function extractBody(doc: string): string {
  const match = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(doc);
  return match !== null ? (match[1] as string) : doc;
}

function extractStyle(doc: string): string {
  const match = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(doc);
  return match !== null ? (match[1] as string) : "";
}

function countSceneImages(scene: readonly SceneNode[]): number {
  let count = 0;
  const walk = (node: SceneNode): void => {
    if (node.t === "img") count += 1;
    if (node.t === "car") count += node.slides.length;
    if (node.t === "box") {
      if (node.st?.img) count += 1;
      node.c.forEach(walk);
    }
    if (node.t === "form") node.c.forEach(walk);
    if (node.t === "plugin") {
      node.ops.forEach(walk);
      node.c.forEach(walk);
    }
  };
  scene.forEach(walk);
  return count;
}

function sceneHeadingLevels(scene: readonly SceneNode[]): number[] {
  const levels: number[] = [];
  const walk = (node: SceneNode): void => {
    if (node.t === "h") levels.push(node.l);
    if (node.t === "form") {
      if (node.title) levels.push(2);
      node.c.forEach(walk);
    }
    // Kelik Data panels carry an <h2> title in the mirror (spec 3.3).
    if (node.t === "data") levels.push(2);
    if (node.t === "box") node.c.forEach(walk);
    if (node.t === "plugin") {
      node.ops.forEach(walk);
      node.c.forEach(walk);
    }
  };
  scene.forEach(walk);
  return levels;
}

function sceneHasBadge(scene: readonly SceneNode[], expectedText: string): boolean {
  let found = false;
  const walk = (node: SceneNode): void => {
    if (node.t === "a" && node.href === BADGE_URL && node.x === expectedText) found = true;
    if (node.t === "box" || node.t === "form") node.c.forEach(walk);
    if (node.t === "plugin") {
      node.ops.forEach(walk);
      node.c.forEach(walk);
    }
  };
  scene.forEach(walk);
  return found;
}

function semverCompare(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Verify an emitted Kelik document against its embedded proof. */
export function verifyDocument(doc: string): VerifyReport {
  const claims: VerifyClaim[] = [];
  const bytes = byteLen(doc);
  const isCanvas = doc.includes('class="kelik-mirror"') && doc.includes("<canvas");
  const target = isCanvas ? "canvas" : "html";

  const extracted = extractProof(doc);
  const proof = extracted.fromComment ?? extracted.fromMeta;

  claims.push({
    name: "proof-present",
    ok: extracted.fromComment !== null && extracted.fromMeta !== null,
    detail:
      extracted.fromComment !== null && extracted.fromMeta !== null
        ? "proof record found in comment and meta"
        : "proof record missing or unparseable (comment and <meta name=\"kelik-proof\"> required)",
  });

  if (proof === null) {
    return { ok: false, target, bytes, proof: null, claims };
  }

  claims.push({
    name: "proof-consistent",
    ok:
      extracted.fromComment !== null &&
      extracted.fromMeta !== null &&
      stableStringify(extracted.fromComment) === stableStringify(extracted.fromMeta),
    detail: "comment and meta proof records agree",
  });

  const versionOk =
    proof.v === 1 &&
    /^\d+\.\d+\.\d+$/.test(proof.kelik) &&
    proof.kelik.split(".")[0] === COMPILER_VERSION.split(".")[0] &&
    semverCompare(proof.kelik, COMPILER_VERSION) <= 0 &&
    proof.spec.split(".")[0] === SPEC_VERSION.split(".")[0];
  claims.push({
    name: "compiler-version",
    ok: versionOk,
    detail: `proof claims kelik ${proof.kelik} / spec ${proof.spec} (verifier: ${COMPILER_VERSION} / ${SPEC_VERSION})`,
    expected: COMPILER_VERSION,
    actual: proof.kelik,
  });

  claims.push({
    name: "target",
    ok: proof.target === target,
    detail: `document is a ${target} document`,
    expected: target,
    actual: proof.target,
  });

  claims.push({
    name: "bytes",
    ok: proof.bytes === bytes,
    detail: `document is ${bytes} bytes`,
    expected: bytes,
    actual: proof.bytes,
  });

  const gzip = gzipLen(doc);
  claims.push({
    name: "gzip",
    ok: proof.gzip === gzip,
    detail: `document gzips to ${gzip} bytes`,
    expected: gzip,
    actual: proof.gzip,
  });

  const build = buildHashOf(doc, proof);
  claims.push({
    name: "build-hash",
    ok: proof.build === build,
    detail: proof.build === build ? "build hash matches normalised document" : "build hash mismatch — document or proof was modified after compilation",
    expected: build,
    actual: proof.build,
  });

  // Target-specific recomputation.
  let visibleHash: string;
  let mirrorHash: string;
  let requests: number;
  let alt: [number, number, boolean];
  let altDetail = "";
  let levels: number[];
  let headingsDetail = "";
  let contrastOk: boolean;
  let contrastDetail: string;
  let badgeFound: boolean;

  if (isCanvas) {
    const { scene, theme } = extractSceneAndTheme(doc);
    const mirror = extractMirror(doc);
    if (scene === null || theme === null || mirror === null) {
      claims.push({
        name: "canvas-structure",
        ok: false,
        detail: "could not extract scene, theme or mirror from the canvas document",
      });
      return { ok: false, target, bytes, proof, claims };
    }
    visibleHash = hashTokens(sceneVisibleTokens(scene));
    mirrorHash = hashTokens(extractTokens(mirror));
    requests = externalRequestCount([...sceneResourceUrls(scene), ...extractResourceUrls(mirror)]);
    alt = extractAlt(mirror);
    const sceneImages = countSceneImages(scene);
    if (sceneImages !== alt[0]) {
      altDetail = ` (scene has ${sceneImages} images, mirror has ${alt[0]})`;
    }
    levels = extractHeadings(mirror);
    const sceneLevels = sceneHeadingLevels(scene);
    if (stableStringify(sceneLevels) !== stableStringify(levels)) {
      headingsDetail = ` (scene headings [${sceneLevels.join(",")}] differ from mirror [${levels.join(",")}])`;
    }
    const recomputed = contrastPairsCanvas(theme, sceneContrastFlags(scene, theme));
    contrastOk = stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
    contrastDetail = `${recomputed.length} contrast pairs recomputed from the embedded theme`;
    badgeFound = sceneHasBadge(scene, badgeTextFor(bytes)) && mirror.includes(BADGE_URL);
  } else {
    const body = extractBody(doc);
    const bodyHash = hashTokens(extractTokens(body));
    visibleHash = bodyHash;
    mirrorHash = bodyHash;
    requests = externalRequestCount(extractResourceUrls(body));
    alt = extractAlt(body);
    levels = extractHeadings(body);
    const recomputed = contrastPairsHtml(extractStyle(doc), body);
    contrastOk = stableStringify(recomputed) === stableStringify(proof.a11y.contrast);
    contrastDetail = `${recomputed.length} contrast pairs recomputed from the stylesheet`;
    badgeFound = body.includes(`<a href="${BADGE_URL}">${badgeTextFor(bytes)}</a>`);
  }

  claims.push({
    name: "visible-hash",
    ok: proof.visible === visibleHash,
    detail: "visible-text hash recomputed from the document",
    expected: visibleHash,
    actual: proof.visible,
  });
  claims.push({
    name: "mirror-hash",
    ok: proof.mirror === mirrorHash,
    detail: "mirror-text hash recomputed from the document",
    expected: mirrorHash,
    actual: proof.mirror,
  });
  claims.push({
    name: "mirror-equivalent",
    ok: visibleHash === mirrorHash && proof.mirrorOk === true,
    detail:
      visibleHash === mirrorHash
        ? "visible text and mirror text are identical (no cloaking)"
        : "visible text and mirror text DIFFER",
  });
  claims.push({
    name: "requests",
    ok: proof.requests === requests,
    detail: `${requests} external request(s) on load (distinct http(s) image/video URLs)`,
    expected: requests,
    actual: proof.requests,
  });

  const altMatches = stableStringify(alt) === stableStringify(proof.a11y.alt) && altDetail === "";
  claims.push({
    name: "a11y-alt",
    ok: altMatches,
    detail: `${alt[1]}/${alt[0]} images carry alt text${altDetail}`,
    expected: alt,
    actual: proof.a11y.alt,
  });

  const recomputedHeadings: [number[], boolean] = [levels, headingsOk(levels)];
  claims.push({
    name: "a11y-headings",
    ok: stableStringify(recomputedHeadings) === stableStringify(proof.a11y.headings) && headingsDetail === "",
    detail: `heading levels [${levels.join(", ")}]${recomputedHeadings[1] ? " — sane order" : " — skipped level or missing H1"}${headingsDetail}`,
    expected: recomputedHeadings,
    actual: proof.a11y.headings,
  });

  const lowContrast = proof.a11y.contrast.filter((pair) => pair[4] === false);
  claims.push({
    name: "a11y-contrast",
    ok: contrastOk,
    detail:
      contrastDetail +
      (lowContrast.length > 0
        ? `; below 4.5: ${lowContrast.map((p) => `${p[0]} ${p[3]}`).join(", ")}`
        : "; all pairs ≥ 4.5"),
    expected: "recomputed pairs",
    actual: proof.a11y.contrast,
  });

  if (proof.budget === null) {
    claims.push({ name: "budget", ok: true, detail: "no budget applies to this page" });
  } else {
    const [limit, claimedOk] = proof.budget;
    const within = bytes <= limit;
    claims.push({
      name: "budget",
      ok: claimedOk === within && within,
      detail: within
        ? `${bytes} bytes within the ${limit}-byte budget`
        : `${bytes} bytes EXCEEDS the ${limit}-byte budget`,
      expected: [limit, within],
      actual: proof.budget,
    });
  }

  claims.push({
    name: "badge",
    ok: proof.badge === badgeFound,
    detail: proof.badge
      ? badgeFound
        ? `badge present with correct size text "${badgeTextFor(bytes)}"`
        : "proof claims a badge but none (with the correct size) was found"
      : badgeFound
        ? "badge found but proof claims none"
        : "no badge (as claimed)",
    expected: badgeFound,
    actual: proof.badge,
  });

  // Kelik Data claims (spec 3.3): present when either the document
  // carries a data config or the proof claims data tables. The
  // schema hash is recomputed from the embedded config; the
  // encryption claim checks the runtime's AES-GCM/PBKDF2 markers
  // and that no token-like secret is embedded anywhere.
  const configMatch = /<script type="application\/json" id="kelik-data-config">([\s\S]*?)<\/script>/.exec(doc);
  if (configMatch !== null || proof.data !== undefined) {
    let config: { tables?: DataTableSchema[] } | null = null;
    try {
      config = configMatch ? (JSON.parse(configMatch[1] as string) as { tables?: DataTableSchema[] }) : null;
    } catch {
      config = null;
    }
    const configTables = config?.tables ?? [];
    const claimed = proof.data?.tables ?? [];
    const schemaProblems: string[] = [];
    if (configMatch === null) schemaProblems.push("proof claims data tables but no kelik-data-config is embedded");
    if (proof.data === undefined) schemaProblems.push("document embeds a kelik-data-config but the proof claims no data tables");
    if (configMatch !== null && config === null) schemaProblems.push("kelik-data-config is not valid JSON");
    for (const claim of claimed) {
      const table = configTables.find((t) => t.name === claim.name);
      if (!table) {
        schemaProblems.push(`table "${claim.name}" claimed in proof is missing from the config`);
        continue;
      }
      const recomputed = tableSchemaHash(table);
      if (recomputed !== claim.schema) schemaProblems.push(`table "${claim.name}" schema hash differs`);
      if (table.repo !== claim.repo) schemaProblems.push(`table "${claim.name}" repository differs`);
      if (table.submit !== claim.submit) schemaProblems.push(`table "${claim.name}" submit mode differs`);
      const priv = table.fields.filter((f) => f.private).length;
      if (priv !== claim.priv) schemaProblems.push(`table "${claim.name}" PRIVATE-field count differs`);
    }
    for (const table of configTables) {
      if (!claimed.some((c) => c.name === table.name)) {
        schemaProblems.push(`config table "${table.name}" is not claimed in the proof`);
      }
    }
    claims.push({
      name: "data-schema",
      ok: schemaProblems.length === 0,
      detail:
        schemaProblems.length === 0
          ? `${claimed.length} data table(s): schema hashes recomputed from the embedded config match the proof`
          : schemaProblems.join("; "),
      expected: claimed.map((c) => `${c.name}:${c.schema.slice(0, 12)}`),
      actual: configTables.map((t) => `${t.name}:${tableSchemaHash(t).slice(0, 12)}`),
    });

    const markers = ["AES-GCM", "PBKDF2", "210000", "kelik-data:"];
    const missingMarkers = markers.filter((m) => !doc.includes(m));
    const tokenFound = /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/.test(doc);
    const privateInPublic = configTables.filter(
      (t) => t.visibility === "public" && t.fields.some((f) => f.private),
    );
    const encryptionProblems: string[] = [];
    if (missingMarkers.length > 0) encryptionProblems.push(`runtime encryption markers missing: ${missingMarkers.join(", ")}`);
    if (tokenFound) encryptionProblems.push("a token-like secret is embedded in the document");
    if (privateInPublic.length > 0)
      encryptionProblems.push(`PRIVATE fields target a public repository: ${privateInPublic.map((t) => t.name).join(", ")}`);
    claims.push({
      name: "data-encryption",
      ok: encryptionProblems.length === 0,
      detail:
        encryptionProblems.length === 0
          ? "AES-GCM + PBKDF2 (210000 iterations) runtime present; no embedded token; no PRIVATE fields target a public repository"
          : encryptionProblems.join("; "),
    });
  }

  return { ok: claims.every((claim) => claim.ok), target, bytes, proof, claims };
}
