/**
 * Engine visual QA (spec 3.6): deterministic checks over a built
 * project — static analysis of the emitted HTML plus headless
 * browser checks (screenshots at 1300px and 390px, overflow,
 * tap targets, broken images, console errors).
 *
 * Thresholds are fixed constants, so the same project always
 * produces the same verdict. Browser checks degrade to "skipped"
 * with a reason when no Chromium is available; static checks
 * always run.
 */
// Kelik Studio browser shim: the QA preview server is CLI-only.
// browserChecks already degrades to a skip when playwright-core
// cannot load, which is always the case in a browser.
const createServer = () => { throw new Error("Kelik Studio browser build: createServer needs a filesystem — use the kelik CLI"); };
// Report files are only written when outDir is set; Studio's QA
// panel renders results itself, so these are inert no-ops.
const mkdirSync = () => {};
const writeFileSync = () => {};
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
import { verifyDocument } from "../verify.js";
import { contrastRatio, formatSize } from "../proof.js";
import { buildProject, decodeBinary } from "./project-io.js";
import { extractLiveConfig, isLiveUrlAllowed } from "../live/model.js";
import { cleanPagePath, legacyPagePath, legacyRedirectHtml, pageOutputPath } from "../urls.js";
export const QA_VIEWPORTS = [
    { id: "desktop-1300", width: 1300, height: 900 },
    { id: "mobile-390", width: 390, height: 844 },
];
/** Minimum tap-target height/width in px (WCAG 2.5.8 AA is 24; Kelik holds 44). */
export const TAP_TARGET_MIN = 44;
/** Horizontal overflow tolerance in px. */
export const OVERFLOW_TOLERANCE = 1;
/* ------------------------------------------------------------------ */
/* Static checks                                                       */
/* ------------------------------------------------------------------ */
function stripTags(html) {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
function attr(tag, name) {
    const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag);
    return match ? match[1] : null;
}
function staticChecks(files, build) {
    const checks = [];
    const add = (id, label, status, detail, page) => {
        checks.push({ id, label, status, detail, ...(page ? { page } : {}) });
    };
    const errorCount = build.pages.reduce((n, p) => n + p.result.diagnostics.filter((d) => d.severity === "error").length, 0);
    add("compile", "Project compiles without errors", build.ok ? "pass" : "fail", build.ok ? `${build.pages.length} page(s) compiled` : `${errorCount} compile error(s) — run kelik repair`);
    if (!build.ok) {
        // A contrast compile error (KL3051/KL3108) means a page never
        // built — surface it as a contrast failure too, not just a
        // compile failure.
        for (const page of build.pages) {
            const contrastErrors = page.result.diagnostics.filter((d) => d.severity === "error" && (d.code === "KL3051" || d.code === "KL3108"));
            if (contrastErrors.length > 0) {
                add("contrast", "Text contrast ≥ 4.5:1 (WCAG AA)", "fail", contrastErrors.map((d) => d.code).join(", "), page.path);
            }
        }
        return checks;
    }
    const pagePaths = new Set(build.pages.map((p) => p.path));
    let formFound = false;
    let formDeliverable = false;
    let schemaFound = false;
    for (const page of build.pages) {
        const html = page.result.html;
        const verify = verifyDocument(html);
        add("verify", "Proof record verifies", verify.ok ? "pass" : "fail", verify.ok ? "all proof claims hold" : verify.claims.filter((c) => !c.ok).map((c) => c.name).join(", "), page.path);
        const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
        add("seo-title", "Title present (10–70 chars)", title.length >= 10 && title.length <= 70 ? "pass" : title.length > 0 ? "warn" : "fail", title ? `"${title}" (${title.length} chars)` : "no <title>", page.path);
        const description = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(html)?.[1] ?? "";
        add("seo-description", "Meta description present", description.length >= 40 ? "pass" : description.length > 0 ? "warn" : "fail", description ? `${description.length} chars` : "no meta description", page.path);
        const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;
        add("seo-h1", "Exactly one H1", h1Count === 1 ? "pass" : "fail", `${h1Count} H1 element(s)`, page.path);
        const imgs = html.match(/<img\b[^>]*>/gi) ?? [];
        const missingAlt = imgs.filter((tag) => {
            const alt = attr(tag, "alt");
            return alt === null || alt.trim() === "";
        });
        add("images-alt", "Every image has alt text", missingAlt.length === 0 ? "pass" : "fail", imgs.length === 0 ? "no images" : `${imgs.length - missingAlt.length}/${imgs.length} images have alt text`, page.path);
        const resolveLocal = (src) => {
            const raw = src.split(/[?#]/)[0];
            const segments = raw.startsWith("/")
                ? []
                : (page.path === "404.html" ? [] : cleanPagePath(page.path).split("/").filter(Boolean));
            for (const segment of raw.replace(/^\//, "").split("/")) {
                if (segment === "" || segment === ".")
                    continue;
                if (segment === "..")
                    segments.pop();
                else
                    segments.push(segment);
            }
            return segments.join("/");
        };
        const brokenLocal = [];
        for (const m of html.matchAll(/url\(["']?([^"')]+)["']?\)/gi)) {
            const src = m[1];
            if (/^(https?:|data:|#)/i.test(src))
                continue;
            const local = resolveLocal(src);
            if (local && files[local] === undefined && !brokenLocal.includes(local))
                brokenLocal.push(local);
        }
        for (const tag of imgs) {
            const src = attr(tag, "src");
            if (!src || /^(https?:|data:)/i.test(src))
                continue;
            const local = resolveLocal(src);
            if (files[local] === undefined)
                brokenLocal.push(local);
        }
        add("images-exist", "Local image files exist", brokenLocal.length === 0 ? "pass" : "fail", brokenLocal.length === 0 ? "all local images present" : `missing: ${brokenLocal.join(", ")}`, page.path);
        const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((m) => m[1]);
        const deadLinks = hrefs.filter((href) => {
            if (/^(https?:|mailto:|tel:|#)/i.test(href))
                return false;
            const rawTarget = href.split(/[?#]/)[0];
            // Resolve against the clean published folder: a page
            // authored as about.html lives at /about/, so its links
            // are ../contact/ etc. Compare clean page paths.
            const segments = rawTarget.startsWith("/")
                ? []
                : (page.path === "404.html" ? [] : cleanPagePath(page.path).split("/").filter(Boolean));
            for (const segment of rawTarget.replace(/^\//, "").split("/")) {
                if (segment === "" || segment === ".")
                    continue;
                if (segment === "..")
                    segments.pop();
                else
                    segments.push(segment);
            }
            const target = segments.length === 0 ? "" : `${segments.join("/")}/`;
            const cleanPaths = new Set([...pagePaths].map((p) => cleanPagePath(p)));
            return !cleanPaths.has(target) && !pagePaths.has(rawTarget.replace(/^\//, ""));
        });
        add("links-internal", "Internal links resolve", deadLinks.length === 0 ? "pass" : "fail", deadLinks.length === 0 ? "all internal links resolve" : `dead: ${[...new Set(deadLinks)].join(", ")}`, page.path);
        const sections = html.match(/<section\b[^>]*>[\s\S]*?<\/section>/gi) ?? [];
        const emptySections = sections.filter((s) => stripTags(s) === "" && !/<img\b/i.test(s));
        add("empty-sections", "No empty sections", emptySections.length === 0 ? "pass" : "fail", emptySections.length === 0 ? `${sections.length} section(s) have content` : `${emptySections.length} empty section(s)`, page.path);
        const proof = page.result.proof;
        if (proof) {
            const failing = proof.a11y.contrast.filter((pair) => pair[4] === false);
            add("contrast", "Text contrast ≥ 4.5:1 (WCAG AA)", failing.length === 0 ? "pass" : "fail", failing.length === 0
                ? `${proof.a11y.contrast.length} colour pair(s) pass`
                : failing.map((p) => `${p[0]} ${p[3]}:1`).join(", "), page.path);
            if (proof.integrations?.business)
                schemaFound = true;
            if (proof.forms && proof.forms.configured > 0)
                formDeliverable = true;
        }
        // Footer text discipline (spec 3.10.1): footer links must be
        // readable on the footer band, the Kelik credit appears once
        // (the proof badge), the badge figure matches the proof byte
        // count, and the badge extends the footer band with no seam.
        const styleCss = /<style>([\s\S]*?)<\/style>/i.exec(html)?.[1] ?? "";
        const cssDecl = (selector, prop) => {
            const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const body = new RegExp(`(?:^|})${escaped}\\{([^}]*)\\}`).exec(styleCss)?.[1];
            if (body === undefined)
                return undefined;
            return new RegExp(`(?:^|;)${prop}:([^;}]+)`).exec(body)?.[1]?.trim();
        };
        const footerBg = cssDecl("footer", "background");
        const footerLinkDecl = cssDecl("footer a", "color");
        const footerFg = footerLinkDecl !== undefined && footerLinkDecl.toLowerCase() !== "inherit"
            ? footerLinkDecl
            : footerLinkDecl !== undefined
                ? (cssDecl("footer", "color") ?? cssDecl("body", "color") ?? "#000000")
                : (cssDecl("a", "color") ?? "#0000ee");
        const footerRatio = footerBg !== undefined ? contrastRatio(footerFg, footerBg) : null;
        add("footer-contrast", "Footer links readable on the footer band (≥ 4.5:1)", footerBg === undefined || (footerRatio !== null && footerRatio >= 4.5) ? "pass" : "fail", footerBg === undefined
            ? "no footer background band"
            : `footer links ${footerFg} on ${footerBg} = ${footerRatio === null ? "unknown" : `${footerRatio.toFixed(2)}:1`}`, page.path);
        // Credit discipline: the only "Built with Kelik" allowed is
        // the verified badge itself (owner toggle, off by default).
        // A hand-written credit line in footer text always fails.
        const withoutBadge = html.replace(/<footer class="kelik-badge">[\s\S]*?<\/footer>/i, "");
        const creditCount = (stripTags(withoutBadge).match(/built with kelik/gi) ?? []).length;
        add("credit-single", "Single Kelik credit (proof badge only)", creditCount === 0 ? "pass" : "fail", creditCount === 0 ? "no credit line outside the verified badge" : `${creditCount} credit line(s) outside the verified badge — remove the hand-written credit`, page.path);
        const badgeFigure = /Built with Kelik · ([^·]+) · verified/.exec(html)?.[1]?.trim();
        const expectedFigure = proof ? formatSize(proof.bytes) : undefined;
        add("badge-bytes", "Badge size figure matches proof bytes", badgeFigure === undefined ||
            (expectedFigure !== undefined && badgeFigure === expectedFigure)
            ? "pass"
            : "fail", badgeFigure === undefined
            ? "verified badge is off (owner setting) — nothing to check"
            : `badge says ${badgeFigure}, proof bytes say ${expectedFigure ?? "unknown"}`, page.path);
        const badgeBg = cssDecl(".kelik-badge", "background");
        const normColor = (c) => (c ?? "").trim().toLowerCase();
        add("badge-seam", "Badge extends the footer band (no colour seam)", footerBg === undefined || badgeFigure === undefined || (badgeBg !== undefined && normColor(badgeBg) === normColor(footerBg))
            ? "pass"
            : "fail", footerBg === undefined
            ? "no footer background band"
            : badgeBg === undefined
                ? `badge has no background — body colour strip below the ${footerBg} footer`
                : `badge background ${badgeBg} vs footer ${footerBg}`, page.path);
        if (/<form\b/i.test(html))
            formFound = true;
    }
    add("form", "Enquiry form present and deliverable", formFound && formDeliverable ? "pass" : "warn", // no form is a design choice, never a fail
    formFound
        ? formDeliverable
            ? "form posts to a configured endpoint"
            : "form exists but cannot deliver yet (missing/placeholder endpoint key — see TODO.md)"
        : "no <form> on any page (fine if the design has none — never invent one)");
    add("schema", "LocalBusiness structured data present", schemaFound ? "pass" : "warn", schemaFound ? "schema.org JSON-LD emitted from BUSINESS" : "no BUSINESS block — add one for local search");
    // Spacing discipline (spec 3.9 spacing audit): generated sites
    // must carry their spacing system in source + compiled CSS, so
    // cramped output fails QA instead of shipping.
    const allSources = Object.entries(files)
        .filter(([path]) => path.endsWith(".kelik"))
        .map(([, content]) => content)
        .join("\n");
    const pxOf = (raw) => {
        const m = raw ? /([\d.]+)px/.exec(raw) : null;
        return m ? parseFloat(m[1]) : NaN;
    };
    const spacingVal = pxOf(/SPACING\s+"([^"]+)"/.exec(allSources)?.[1]);
    add("spacing-flow", "Flow spacing set (SPACING ≥ 12px)", Number.isFinite(spacingVal) && spacingVal >= 12 ? "pass" : "fail", Number.isFinite(spacingVal)
        ? `SPACING ${spacingVal}px`
        : "no SPACING in generated STYLE — page would fall back to UA margins");
    const sectionClass = /CLASS\s+"section"\s*\n\s*PADDING\s+"([^"]+)"/.exec(allSources);
    const sectionPad = pxOf(sectionClass?.[1]);
    // A section breathes when it carries the section class, its own
    // PADDING ≥ 32px, or it is a full-bleed image band (PADDING "0px"
    // around a lone IMAGE, or a BACKGROUNDIMAGE hero with its own
    // padding) — flagging those was a false positive on imported
    // designs. Split sources into SECTION blocks to judge each one.
    const sectionBlocks = allSources.split(/^\s*SECTION\s*$/m).slice(1);
    const sectionOk = (block) => {
        const head = block.split("\n").slice(0, 8).join("\n");
        if (/CLASS\s+"section(-alt)?"/.test(head))
            return Number.isFinite(sectionPad) && sectionPad >= 32;
        const pad = pxOf(/PADDING\s+"([^"]+)"/.exec(head)?.[1]);
        if (Number.isFinite(pad) && pad >= 32)
            return true;
        const fullBleed = /BACKGROUNDIMAGE/.test(head) || (/PADDING\s+"0(px)?(\s|")/.test(head) && /\bIMAGE\b/.test(block));
        return fullBleed;
    };
    const sectionsOk = sectionBlocks.filter(sectionOk).length;
    add("spacing-section", "Section padding ≥ 32px on every section", sectionBlocks.length === 0 || sectionsOk >= sectionBlocks.length ? "pass" : "fail", `${sectionsOk}/${sectionBlocks.length} sections breathe (section class, own padding ≥32px, or full-bleed image band)`);
    const allHtml = build.pages.map((p) => p.result.html).join("\n");
    const cardPad = pxOf(/CLASS\s+"card"\s*\n(?:[^\n]*\n){0,6}?\s*PADDING\s+"([^"]+)"/.exec(allSources)?.[1]);
    const cardsUsed = /class="[^"]*\bcard\b/.test(allHtml) || /CLASS\s+"card"/.test(allSources);
    add("spacing-card", "Card padding ≥ 16px", !cardsUsed || (Number.isFinite(cardPad) && cardPad >= 16) ? "pass" : "fail", !cardsUsed ? "no cards on the site" : Number.isFinite(cardPad) ? `card padding ${cardPad}px` : "no card class padding found");
    const colGaps = [...allHtml.matchAll(/grid-template-columns:[^;"}]*;gap:([\d.]+)px/g)].map((m) => parseFloat(m[1]));
    add("spacing-cols-gap", "Column gaps ≥ 16px", colGaps.length === 0 || colGaps.every((g) => g >= 16) ? "pass" : "fail", colGaps.length === 0 ? "no column grids" : `gaps: ${[...new Set(colGaps)].join(", ")}px`);
    const pillsUsed = /class="[^"]*\bpill\b/.test(allHtml);
    add("spacing-pill", "Pill buttons carry separation margins", !pillsUsed || /main a\.pill\{[^}]*margin:/.test(allHtml) ? "pass" : "fail", !pillsUsed ? "no pill buttons on the site" : /main a\.pill\{[^}]*margin:/.test(allHtml) ? "compiler pill gutter present" : "pill margin rule missing — adjacent buttons would touch");
    if (/class="callbar"/.test(allHtml)) {
        add("spacing-callbar", "Callbar labels stay on one line", /\.callbar a[^{]*\{[^}]*white-space:nowrap/.test(allHtml) ? "pass" : "fail", /\.callbar a[^{]*\{[^}]*white-space:nowrap/.test(allHtml)
            ? "callbar nowrap + reserved body padding"
            : "callbar labels can wrap and outgrow the reserved padding");
    }
    const footerNavUsed = /<footer[\s\S]*?<nav\b/i.test(allHtml);
    add("spacing-footer-nav", "Footer nav wraps instead of clipping", !footerNavUsed || /footer nav\{[^}]*flex-wrap:wrap/.test(allHtml) ? "pass" : "fail", !footerNavUsed ? "no footer nav on the site" : /footer nav\{[^}]*flex-wrap:wrap/.test(allHtml) ? "footer nav is a wrapping flex row" : "footer nav wrap rule missing");
    // Spec 3.11 Effects guarantees: reduced-motion safety, particle
    // budget, no-JS visibility and transform/opacity-only motion.
    const fxUsed = /data-kelik-fx=|data-fx-reveal=|data-fx-words=/.test(allHtml);
    if (fxUsed) {
        add("effects-reduced-motion", "Effects fully disabled under prefers-reduced-motion", /prefers-reduced-motion/.test(allHtml) ? "pass" : "fail", /prefers-reduced-motion/.test(allHtml)
            ? "reduced-motion rules present; content visible immediately"
            : "effects emitted without a prefers-reduced-motion guard");
        const particleCounts = [...allHtml.matchAll(/data-fx-particles='(\{[^']*\})'/g)].map((m) => {
            try {
                return JSON.parse(m[1].replace(/&quot;/g, '"')).n ?? 0;
            }
            catch {
                return 0;
            }
        });
        const particleTotal = particleCounts.reduce((a, b) => a + b, 0);
        const relaxed = /RELAXED/.test(allSources);
        add("effects-particle-budget", "Particle count within budget (≤160 per effect, ≤320 per page)", (particleCounts.every((n) => n <= 160) && particleTotal <= 320) || relaxed ? "pass" : "fail", `${particleCounts.length} particle layer(s), ${particleTotal} particles total${relaxed ? " (RELAXED with reason)" : ""}`);
        add("effects-nojs-visible", "Reveal content visible without JavaScript", !/\[data-reveal\]\{opacity:0/.test(allHtml.replace(/\.k-js \[data-reveal\]/g, "")) ? "pass" : "fail", "reveal hiding is gated on the .k-js class, so no-JS renders everything");
        const fxCss = (/<style>([\s\S]*?)<\/style>/i.exec(allHtml)?.[1] ?? "")
            .split("}")
            .filter((rule) => rule.includes("k-fx") || rule.includes("data-reveal"))
            .join("}");
        // The guarantee is about ANIMATION: layout properties must
        // never be animated (they would shift layout). Static
        // positioning of the decorative layers themselves
        // (position:absolute; inset:0; width/height:100%) is how the
        // layers sit behind content and is not motion. So only
        // @keyframes bodies and transition property lists are checked.
        const keyframes = [...fxCss.matchAll(/@keyframes[^{]*\{([\s\S]*?)\}\s*(?=@|\.|$)/g)].map((m) => m[1]).join(" ");
        const transitions = [...fxCss.matchAll(/transition:\s*([^;}]+)/g)].map((m) => m[1]).join(" ");
        const layoutProps = /(width|height|top|left|right|bottom|margin|padding)\s*:/.test(keyframes)
            || /\b(width|height|top|left|right|bottom|margin|padding|all)\b/.test(transitions);
        add("effects-layout", "Effects animate transform/opacity only (no layout shift)", !layoutProps ? "pass" : "fail", !layoutProps ? "effect layers are absolutely positioned; motion is transform/opacity" : "effect CSS touches layout properties");
    }
    // Spec 3.12 Live-Data guarantees (static): snapshot rows are
    // baked into the body, the runtime ships exactly when a live
    // binding exists, and fetch URLs are https/localhost.
    for (const page of build.pages) {
        const html = page.result.html;
        const config = extractLiveConfig(html);
        if (config === null)
            continue;
        const bakedRows = (html.match(/class="k-bind-row"/g) ?? []).length;
        const snapshotRows = config.bindings.reduce((n, b) => n + b.snapshot.length, 0);
        add("live-snapshot", "Live snapshot baked into the page (SEO/no-JS content)", bakedRows >= snapshotRows ? "pass" : "fail", `${snapshotRows} snapshot row(s) across ${config.bindings.length} binding(s); ${bakedRows} row element(s) in the body`, page.path);
        const anyLive = config.bindings.some((b) => b.live);
        const runtime = html.includes("window.KelikLive");
        add("live-runtime", "Live runtime present exactly when a live binding exists", runtime === anyLive ? "pass" : "fail", anyLive ? "live runtime emitted for live bindings" : "no live bindings; runtime correctly absent", page.path);
        const badUrls = config.bindings.filter((b) => b.live && (b.url === null || !isLiveUrlAllowed(b.url)));
        add("live-urls", "Live read URLs are https (or localhost)", badUrls.length === 0 ? "pass" : "fail", badUrls.length === 0 ? "all live read URLs allowed" : `disallowed: ${badUrls.map((b) => b.url ?? "(none)").join(", ")}`, page.path);
        // No placeholder may survive into the baked snapshot: a
        // leftover {field} in a row element means substitution
        // missed it (e.g. field names with underscores).
        const rowsRegion = html.split('data-kelik-bind-rows')[1] ?? "";
        const leftover = [...rowsRegion.matchAll(/\{([a-z][a-z0-9_-]*)\}/g)]
            .map((m) => m[1])
            .filter((name) => config.bindings.some((b) => b.fields.some((f) => f.n === name)));
        add("live-placeholders", "No {field} placeholder left unsubstituted in baked rows", leftover.length === 0 ? "pass" : "fail", leftover.length === 0 ? "every placeholder substituted from snapshot rows" : `unsubstituted: ${[...new Set(leftover)].map((n) => `{${n}}`).join(", ")}`, page.path);
    }
    // Spec 3.11 FitLab pack guarantees.
    if (/data-kelik-counter/.test(allHtml)) {
        const finals = [...allHtml.matchAll(/class="k-counter-num">([^<]+)</g)].map((m) => m[1]);
        add("fitlab-counter-final", "Counters show their final value without JavaScript", finals.length > 0 && finals.every((f) => f.trim() !== "") ? "pass" : "fail", `${finals.length} counter(s) with final values in HTML: ${finals.join(", ")}`);
    }
    if (/data-kelik-wizard=/.test(allHtml)) {
        const stepCount = (allHtml.match(/class="k-step"/g) ?? []).length;
        add("fitlab-wizard", "Multi-step form renders all steps (no-JS = one long form)", stepCount >= 2 ? "pass" : "fail", `${stepCount} step fieldset(s) in the document`);
    }
    if (/data-kelik-consent/.test(allHtml)) {
        add("fitlab-consent-analytics", "Analytics stays off until consent is accepted", /kelikLoadAnalytics/.test(allHtml) || !/gtag\(/.test(allHtml) ? "pass" : "fail", /kelikLoadAnalytics/.test(allHtml)
            ? "gtag loads only via kelikLoadAnalytics() after Accept"
            : "no analytics configured on this site");
    }
    if (/data-kelik-videobg/.test(allHtml)) {
        add("fitlab-video-poster", "Video hero carries a poster fallback", /k-vbg-poster/.test(allHtml) ? "pass" : "fail", /k-vbg-poster/.test(allHtml)
            ? "poster image present; reduced-motion shows the poster only"
            : "video hero without a poster — reduced-motion/no-JS visitors get no image");
    }
    return checks;
}
/* ------------------------------------------------------------------ */
/* Browser checks                                                      */
/* ------------------------------------------------------------------ */
const MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "text/javascript",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".txt": "text/plain",
    ".xml": "application/xml",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
};
function distFiles(files, build) {
    const dist = {};
    for (const page of build.pages) {
        if (page.result.html !== null) {
            dist[pageOutputPath(page.path)] = page.result.html;
            const legacy = legacyPagePath(page.path);
            const redirect = legacyRedirectHtml(page.path);
            if (legacy && redirect)
                dist[legacy] = redirect;
        }
    }
    for (const [name, content] of Object.entries(files)) {
        if (/\.(svg|png|jpe?g|webp|gif|ico|avif|bmp|woff2?|ttf|otf|eot|pdf|mp4|webm|mp3|wav|txt|xml|json)$/i.test(name) && !name.endsWith("kelik.json") && !name.endsWith("brief.json")) {
            dist[name] = decodeBinary(content) ?? content;
        }
    }
    return dist;
}
function startServer(dist) {
    return new Promise((resolve) => {
        const server = createServer((req, res) => {
            const urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname).replace(/^\//, "");
            const key = urlPath === "" ? "index.html" : urlPath.endsWith("/") ? `${urlPath}index.html` : urlPath;
            const content = dist[key];
            if (content === undefined) {
                res.writeHead(404, { "content-type": "text/plain" });
                res.end("not found");
                return;
            }
            res.writeHead(200, { "content-type": MIME[path.extname(key).toLowerCase()] ?? "application/octet-stream" });
            res.end(content);
        });
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            const port = typeof address === "object" && address !== null ? address.port : 0;
            resolve({ server, origin: `http://127.0.0.1:${port}` });
        });
    });
}
async function browserChecks(files, build, options) {
    const checks = [];
    const screenshots = [];
    const viewports = options.viewports ?? QA_VIEWPORTS;
    let chromium;
    try {
        // Bounded: a hosted/serverless import must never hang QA.
        ({ chromium } = await Promise.race([
            import("playwright-core"),
            new Promise((_, reject) => setTimeout(() => reject(new Error("playwright-core import timed out")), 10_000)),
        ]));
    }
    catch {
        checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: "playwright-core is not installed" });
        return { checks, screenshots };
    }
    const dist = distFiles(files, build);
    const { server, origin } = await startServer(dist);
    let browser = null;
    try {
        try {
            browser = await chromium.launch({ timeout: 15_000 });
        }
        catch (err) {
            const reason = err instanceof Error ? err.message.split("\n")[0] : String(err);
            checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: `Chromium unavailable: ${reason}` });
            return { checks, screenshots };
        }
        for (const viewport of viewports) {
            const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
            for (const page of build.pages) {
                const tab = await context.newPage();
                const consoleErrors = [];
                tab.on("console", (msg) => {
                    if (msg.type() === "error")
                        consoleErrors.push(msg.text().slice(0, 160));
                });
                tab.on("pageerror", (err) => consoleErrors.push(String(err).slice(0, 160)));
                await tab.goto(`${origin}/${cleanPagePath(page.path)}`, { waitUntil: "load", timeout: 20000 });
                // Lazy images below the fold have not loaded yet at this
                // point; probing now would miss real breakage (and, with
                // corrupted bytes, flagged everything). Scroll the whole
                // page, then await every image's load/error (bounded), so
                // the broken-image verdict is about images that truly fail.
                await tab.evaluate(async () => {
                    const g = globalThis;
                    const step = Math.max(200, g.innerHeight);
                    for (let y = 0; y < g.document.documentElement.scrollHeight; y += step) {
                        g.scrollTo(0, y);
                        await new Promise((r) => g.setTimeout(r, 60));
                    }
                    g.scrollTo(0, 0);
                    const waits = [];
                    for (const img of g.document.querySelectorAll("img")) {
                        if (img.complete === true)
                            continue;
                        waits.push(new Promise((resolve) => {
                            const done = () => resolve();
                            img.addEventListener("load", done);
                            img.addEventListener("error", done);
                            g.setTimeout(done, 4000);
                        }));
                    }
                    await Promise.all(waits);
                }).catch(() => undefined);
                await tab.waitForTimeout(150);
                // The probe runs inside the browser; DOM types are accessed
                // through globalThis casts so the Node-targeted tsconfig
                // (no DOM lib) stays clean.
                const probe = (await tab.evaluate(({ tapMin }) => {
                    const g = globalThis;
                    const doc = g.document.documentElement;
                    const overflowPx = Math.max(0, doc.scrollWidth - g.innerWidth);
                    const smallTargets = [];
                    for (const el of g.document.querySelectorAll("button, input, select, textarea, a[href]")) {
                        const rect = el.getBoundingClientRect();
                        if (rect.width === 0 || rect.height === 0)
                            continue;
                        const style = g.getComputedStyle(el);
                        if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0")
                            continue;
                        // Honeypots and other deliberately hidden fields are not
                        // tap targets: skip aria-hidden subtrees and hidden inputs.
                        const closest = el.closest;
                        if (closest && closest.call(el, '[aria-hidden="true"]') !== null)
                            continue;
                        if (String(el.type ?? "") === "hidden")
                            continue;
                        // Inline text links inside sentences are exempt (WCAG 2.5.8);
                        // check controls and pill/block links.
                        const tagName = String(el.tagName);
                        const isControl = /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(tagName);
                        const isPill = tagName === "A" && (style.display !== "inline" || style.backgroundColor !== "rgba(0, 0, 0, 0)");
                        if (!isControl && !isPill)
                            continue;
                        // Compare rounded CSS pixels: sub-pixel layout can put an
                        // exactly-44px target at 43.98, which is a 44px target.
                        if (Math.round(rect.height) < tapMin || Math.round(rect.width) < tapMin) {
                            smallTargets.push({
                                label: String(el.textContent ?? tagName).trim().slice(0, 40) || tagName,
                                width: Math.round(rect.width),
                                height: Math.round(rect.height),
                            });
                        }
                    }
                    const brokenImages = [];
                    for (const img of g.document.querySelectorAll("img")) {
                        if (img.complete === true && img.naturalWidth === 0) {
                            brokenImages.push(String(img.getAttribute("src") ?? ""));
                        }
                    }
                    let emptySections = 0;
                    for (const section of g.document.querySelectorAll("section")) {
                        const text = String(section.textContent ?? "").trim();
                        const hasImg = section.querySelector("img") !== null;
                        if (text === "" && !hasImg)
                            emptySections += 1;
                    }
                    // Spacing discipline (spec 3.9 spacing audit): sections
                    // breathe, pill buttons never touch, card padding is
                    // symmetric, footer nav never clips.
                    const spacingIssues = [];
                    const rectOf = (el) => el.getBoundingClientRect();
                    const styleOf = (el) => g.getComputedStyle(el);
                    for (const section of g.document.querySelectorAll("main section")) {
                        const st = styleOf(section);
                        if (parseFloat(st.paddingTop) >= 24 && parseFloat(st.paddingBottom) >= 24)
                            continue;
                        // Full-bleed image band: a lone image filling the
                        // section edge-to-edge is the design, not cramped
                        // spacing. Hero bands (background image) carry their
                        // text over the image and are judged by their own
                        // padding above.
                        const sec = section;
                        const text = String(sec.textContent ?? "").trim();
                        const img = sec.querySelector("img");
                        const secRect = rectOf(sec);
                        const imgRect = img ? rectOf(img) : null;
                        const fullBleed = text === "" && imgRect !== null && imgRect.width > 0 &&
                            (imgRect.width >= secRect.width * 0.8 || secRect.height <= imgRect.height * 1.2);
                        if (fullBleed)
                            continue;
                        spacingIssues.push(`section padding ${st.paddingTop}/${st.paddingBottom} < 24px`);
                        break;
                    }
                    const pills = [...g.document.querySelectorAll("main a.pill")];
                    for (let i = 0; i + 1 < pills.length; i += 1) {
                        const a = rectOf(pills[i]);
                        const b = rectOf(pills[i + 1]);
                        // Consecutive in DOM order is not always adjacent on
                        // screen: pills in neighbouring columns/sections can
                        // sit above or left of the previous one. Only judge
                        // pairs that actually follow each other visually —
                        // same row left-to-right, or stacked top-to-bottom —
                        // plus true rect overlap wherever it happens.
                        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                        if (overlapX > 0 && overlapY > 0) {
                            spacingIssues.push(`pill buttons overlap by ${Math.round(Math.min(overlapX, overlapY))}px`);
                            continue;
                        }
                        const sameRow = Math.abs(a.top - b.top) < 4;
                        if (sameRow && b.left >= a.right) {
                            const gap = b.left - a.right;
                            if (gap < 8)
                                spacingIssues.push(`pill buttons ${Math.round(gap)}px apart (< 8px)`);
                        }
                        else if (!sameRow && b.top >= a.bottom && overlapX > 0) {
                            const gap = b.top - a.bottom;
                            if (gap < 8)
                                spacingIssues.push(`pill buttons ${Math.round(gap)}px apart (< 8px)`);
                        }
                    }
                    for (const card of g.document.querySelectorAll(".card,.review-card")) {
                        const c = card;
                        const first = c.firstElementChild;
                        if (!first)
                            continue;
                        const padTop = parseFloat(styleOf(card).paddingTop);
                        const topGap = rectOf(first).top - rectOf(c).top;
                        if (Math.abs(topGap - padTop) > 6) {
                            spacingIssues.push(`card top gap ${Math.round(topGap)}px vs padding ${Math.round(padTop)}px (asymmetric)`);
                            break;
                        }
                    }
                    for (const nav of g.document.querySelectorAll("footer nav")) {
                        const n = nav;
                        if (n.scrollWidth > n.clientWidth + 1)
                            spacingIssues.push("footer nav clips links horizontally");
                    }
                    // Footer text discipline (spec 3.10.1): rendered footer
                    // links must contrast with the footer band, and the
                    // proof badge must share the band background (no seam).
                    const footerIssues = [];
                    const parseRgb = (value) => {
                        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
                        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
                    };
                    const luminance = (rgb) => {
                        const f = (v) => {
                            const s = v / 255;
                            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
                        };
                        return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
                    };
                    const ratioOf = (a, b) => {
                        const la = luminance(a);
                        const lb = luminance(b);
                        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
                    };
                    const footers = [...g.document.querySelectorAll("footer:not(.kelik-badge)")];
                    for (const footer of footers) {
                        const fStyle = g.getComputedStyle(footer);
                        const fBg = parseRgb(fStyle.backgroundColor);
                        if (!fBg || fStyle.backgroundColor === "rgba(0, 0, 0, 0)")
                            continue;
                        const links = footer.querySelectorAll("a[href]");
                        for (const link of links) {
                            const rect = rectOf(link);
                            if (rect.width === 0 || rect.height === 0)
                                continue;
                            const lStyle = g.getComputedStyle(link);
                            if (lStyle.backgroundColor !== "rgba(0, 0, 0, 0)")
                                continue; // pill links carry their own bg
                            const fg = parseRgb(lStyle.color);
                            if (!fg)
                                continue;
                            const ratio = ratioOf(fg, fBg);
                            if (ratio < 4.5) {
                                footerIssues.push(`footer link "${String(link.textContent ?? "").trim().slice(0, 30)}" contrast ${ratio.toFixed(2)}:1 < 4.5:1`);
                                break;
                            }
                        }
                        const badge = [...g.document.querySelectorAll(".kelik-badge")][0];
                        if (badge) {
                            const bStyle = g.getComputedStyle(badge);
                            if (bStyle.backgroundColor !== fStyle.backgroundColor) {
                                footerIssues.push(`badge background ${bStyle.backgroundColor} seams against footer ${fStyle.backgroundColor}`);
                            }
                        }
                    }
                    return { overflowPx, smallTargets, brokenImages, emptySections, spacingIssues, footerIssues };
                }, { tapMin: TAP_TARGET_MIN }));
                checks.push({
                    id: "overflow",
                    label: "No horizontal overflow",
                    status: probe.overflowPx <= OVERFLOW_TOLERANCE ? "pass" : "fail",
                    detail: probe.overflowPx <= OVERFLOW_TOLERANCE ? "page fits the viewport" : `overflows by ${probe.overflowPx}px`,
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "tap-targets",
                    label: `Tap targets ≥ ${TAP_TARGET_MIN}px`,
                    status: probe.smallTargets.length === 0 ? "pass" : "fail",
                    detail: probe.smallTargets.length === 0
                        ? "all controls are large enough"
                        : probe.smallTargets.map((t) => `"${t.label}" ${t.width}×${t.height}`).join(", "),
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "broken-images",
                    label: "Images load in browser",
                    status: probe.brokenImages.length === 0 ? "pass" : "fail",
                    detail: probe.brokenImages.length === 0 ? "all images loaded" : `broken: ${probe.brokenImages.join(", ")}`,
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "console-errors",
                    label: "No console errors",
                    status: consoleErrors.length === 0 ? "pass" : "fail",
                    detail: consoleErrors.length === 0 ? "clean console" : consoleErrors.slice(0, 3).join(" | "),
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "empty-sections-browser",
                    label: "No empty sections (rendered)",
                    status: probe.emptySections === 0 ? "pass" : "fail",
                    detail: probe.emptySections === 0 ? "all sections render content" : `${probe.emptySections} empty section(s)`,
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "spacing",
                    label: "Spacing discipline (sections, buttons, cards, footer nav)",
                    status: probe.spacingIssues.length === 0 ? "pass" : "fail",
                    detail: probe.spacingIssues.length === 0
                        ? "section padding, button gaps, card symmetry and footer nav all within the spacing scale"
                        : probe.spacingIssues.slice(0, 4).join("; "),
                    page: page.path,
                    viewport: viewport.id,
                });
                checks.push({
                    id: "footer-render",
                    label: "Footer text readable, badge seam-free (rendered)",
                    status: probe.footerIssues.length === 0 ? "pass" : "fail",
                    detail: probe.footerIssues.length === 0
                        ? "footer links contrast with the band and the badge extends it"
                        : probe.footerIssues.slice(0, 4).join("; "),
                    page: page.path,
                    viewport: viewport.id,
                });
                if (options.outDir) {
                    // Full-page screenshots must show lazy images too:
                    // scroll through once more and await loads before shooting.
                    await tab.evaluate(async () => {
                        const g = globalThis;
                        const step = Math.max(200, g.innerHeight);
                        for (let y = 0; y < g.document.documentElement.scrollHeight; y += step) {
                            g.scrollTo(0, y);
                            await new Promise((r) => g.setTimeout(r, 80));
                        }
                        g.scrollTo(0, 0);
                        for (const el of g.document.querySelectorAll("[data-reveal]")) {
                            el.classList.add("k-in");
                        }
                        const decodes = [];
                        for (const img of g.document.querySelectorAll("img")) {
                            img.loading = "eager";
                            const decode = img.decode;
                            if (decode)
                                decodes.push(decode.call(img).catch(() => undefined));
                        }
                        await Promise.race([
                            Promise.all(decodes),
                            new Promise((r) => g.setTimeout(r, 4000)),
                        ]);
                        await new Promise((r) => g.setTimeout(r, 1100));
                    }).catch(() => undefined);
                    const shotName = `${page.path.replace(/\.html$/, "")}-${viewport.id}.png`;
                    const shotPath = path.join(options.outDir, "screenshots", shotName);
                    mkdirSync(path.dirname(shotPath), { recursive: true });
                    await tab.screenshot({ path: shotPath, fullPage: true });
                    screenshots.push({ page: page.path, viewport: viewport.id, path: shotPath });
                }
                await tab.close();
            }
            await context.close();
        }
        // Live-Data scenarios (spec 3.12): intercept each live
        // binding's read URL and prove freshness, fallback, XSS
        // inertness, schema rejection and zero layout shift.
        checks.push(...(await liveBrowserChecks(browser, origin, build)));
    }
    finally {
        if (browser)
            await browser.close().catch(() => undefined);
        server.close();
    }
    return { checks, screenshots };
}
/** Clone snapshot rows with one field replaced (scenario payloads). */
function mutatedRows(binding, field, value) {
    const rows = binding.snapshot.map((row) => ({ ...row }));
    if (rows.length === 0) {
        const row = {};
        for (const f of binding.fields)
            row[f.n] = f.ty === "MONEY" || f.ty === "NUMBER" ? "1" : f.ty === "BOOLEAN" ? "true" : "x";
        rows.push(row);
    }
    rows[0][field] = value;
    return rows;
}
async function liveBrowserChecks(browser, origin, build) {
    const checks = [];
    const add = (id, label, status, detail, page) => {
        checks.push({ id, label, status, detail, page, viewport: "desktop-1300" });
    };
    for (const page of build.pages) {
        const html = page.result.html;
        const config = extractLiveConfig(html);
        const liveBindings = (config?.bindings ?? []).filter((b) => b.live && b.url !== null);
        if (liveBindings.length === 0)
            continue;
        const binding = liveBindings[0];
        const readUrl = binding.url;
        const textField = binding.fields.find((f) => f.ty === "TEXT" || f.ty === "LONGTEXT")?.n;
        const numericField = binding.fields.find((f) => f.ty === "MONEY" || f.ty === "NUMBER")?.n;
        const snapshotText = binding.snapshot
            .flatMap((row) => Object.values(row).map(String))
            .find((v) => v.length >= 3);
        const runScenario = async (fulfill) => {
            const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
            await context.addInitScript(() => {
                const g = globalThis;
                g.__kelikCls = 0;
                try {
                    const observer = new g.PerformanceObserver((list) => {
                        for (const raw of list.getEntries()) {
                            const entry = raw;
                            if (!entry.hadRecentInput)
                                g.__kelikCls += entry.value;
                        }
                    });
                    observer.observe({ type: "layout-shift", buffered: true });
                }
                catch {
                    // CLS stays 0 when the API is unavailable.
                }
            });
            if (fulfill !== null) {
                await context.route(readUrl, async (route) => {
                    await fulfill(route);
                });
            }
            const tab = await context.newPage();
            await tab.goto(`${origin}/${cleanPagePath(page.path)}`, { waitUntil: "load", timeout: 20000 });
            await tab.waitForTimeout(600);
            const result = (await tab.evaluate((bindId) => {
                const g = globalThis;
                const host = g.document.querySelector(`[data-kelik-bind="${bindId}"]`);
                return {
                    bindText: host?.textContent ?? "",
                    state: host?.getAttribute("data-kelik-live-state") ?? "",
                    imgs: host ? host.querySelectorAll("img").length : 0,
                    xssFired: g.__kelikXss === true,
                    cls: g.__kelikCls ?? 0,
                };
            }, binding.id));
            await context.close();
            return result;
        };
        const jsonRoute = (rows) => async (route) => {
            await route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({ table: binding.table, version: 99, rows }),
            });
        };
        // Freshness + CLS: a changed value appears with no layout shift.
        if (textField !== undefined) {
            const fresh = await runScenario(jsonRoute(mutatedRows(binding, textField, "QA-FRESH-12345")));
            add("live-freshness", "Live edit appears without a rebuild", fresh.bindText.includes("QA-FRESH-12345") && fresh.state === "fresh" ? "pass" : "fail", fresh.bindText.includes("QA-FRESH-12345")
                ? `mock backend change rendered in place (state: ${fresh.state})`
                : `fresh value not rendered (state: ${fresh.state})`, page.path);
            add("live-cls", "No layout shift on live swap (CLS ≤ 0.01)", fresh.cls <= 0.01 ? "pass" : "fail", `cumulative layout shift ${fresh.cls.toFixed(4)} during the swap`, page.path);
            // XSS: hostile backend text renders inert.
            const hostile = await runScenario(jsonRoute(mutatedRows(binding, textField, '<img src=x onerror="window.__kelikXss=true">')));
            add("live-xss", "Hostile backend values render inert", !hostile.xssFired && hostile.bindText.includes("<img") ? "pass" : "fail", hostile.xssFired
                ? "backend payload executed — live rendering is not inert"
                : `payload shown as literal text, no script ran (${hostile.imgs} img element(s) from template only)`, page.path);
        }
        // Fallback: backend down → snapshot intact, no error UI.
        const down = await runScenario(async (route) => {
            await route.abort();
        });
        add("live-fallback", "Backend down keeps the baked snapshot", snapshotText === undefined || down.bindText.includes(snapshotText) ? "pass" : "fail", `snapshot content ${snapshotText !== undefined && down.bindText.includes(snapshotText) ? "intact" : "missing"} after fetch failure (state: ${down.state})`, page.path);
        // Schema: invalid rows are rejected whole; last good stays.
        if (numericField !== undefined) {
            const invalid = await runScenario(jsonRoute(mutatedRows(binding, numericField, "not-a-number")));
            add("live-schema", "Schema-invalid rows rejected, last good snapshot kept", snapshotText === undefined || invalid.bindText.includes(snapshotText) ? "pass" : "fail", `invalid payload ${snapshotText !== undefined && invalid.bindText.includes(snapshotText) ? "rejected; snapshot kept" : "was rendered"} (state: ${invalid.state})`, page.path);
        }
    }
    return checks;
}
/* ------------------------------------------------------------------ */
/* Report rendering                                                    */
/* ------------------------------------------------------------------ */
function renderQaHtml(report) {
    const rows = report.checks
        .map((c) => `<tr><td>${c.status.toUpperCase()}</td><td>${c.label}</td><td>${c.page ?? ""}</td><td>${c.viewport ?? ""}</td><td>${c.detail.replace(/</g, "&lt;")}</td></tr>`)
        .join("\n");
    const shots = report.screenshots
        .map((s) => `<figure><figcaption>${s.page} · ${s.viewport}</figcaption><img src="screenshots/${path.basename(s.path)}" alt="Screenshot of ${s.page} at ${s.viewport}" style="max-width:100%"></figure>`)
        .join("\n");
    return [
        `<!DOCTYPE html>`,
        `<html lang="en"><head><meta charset="utf-8"><title>Kelik QA report</title>`,
        `<style>body{font-family:Arial,sans-serif;margin:2rem;color:#14213D}table{border-collapse:collapse}td,th{border:1px solid #CBD5E1;padding:6px 10px;text-align:left}</style></head><body>`,
        `<h1>Kelik QA report — ${report.ok ? "PASS" : "FAIL"}</h1>`,
        `<p>${report.summary.pass} passed · ${report.summary.fail} failed · ${report.summary.warn} warnings · ${report.summary.skip} skipped</p>`,
        `<table><tr><th>Status</th><th>Check</th><th>Page</th><th>Viewport</th><th>Detail</th></tr>`,
        rows,
        `</table>`,
        shots,
        `</body></html>`,
        ``,
    ].join("\n");
}
/**
 * Run QA over a project file map. Writes qa-report.json,
 * qa-report.html and screenshots when outDir is set.
 */
export async function qaProjectFiles(files, options = {}) {
    const build = buildProject(files);
    const checks = staticChecks(files, build);
    let screenshots = [];
    if (build.ok && options.browser !== false) {
        const browserResult = await browserChecks(files, build, options);
        checks.push(...browserResult.checks);
        screenshots = browserResult.screenshots;
    }
    else if (build.ok) {
        checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: "disabled (--no-browser)" });
    }
    const summary = {
        pass: checks.filter((c) => c.status === "pass").length,
        fail: checks.filter((c) => c.status === "fail").length,
        warn: checks.filter((c) => c.status === "warn").length,
        skip: checks.filter((c) => c.status === "skip").length,
    };
    const report = { ok: summary.fail === 0, checks, screenshots, summary };
    if (options.outDir) {
        mkdirSync(options.outDir, { recursive: true });
        writeFileSync(path.join(options.outDir, "qa-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
        writeFileSync(path.join(options.outDir, "qa-report.html"), renderQaHtml(report), "utf8");
    }
    return report;
}
