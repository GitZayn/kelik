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

import { createServer, type Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { verifyDocument } from "../verify.js";
import { contrastRatio, formatSize } from "../proof.js";
import { buildProject, type ProjectBuild, type ProjectFiles } from "./project-io.js";

export type QaStatus = "pass" | "fail" | "warn" | "skip";

export interface QaCheck {
  id: string;
  label: string;
  status: QaStatus;
  detail: string;
  page?: string;
  viewport?: string;
}

export interface QaScreenshot {
  page: string;
  viewport: string;
  path: string;
}

export interface QaReport {
  ok: boolean;
  checks: QaCheck[];
  screenshots: QaScreenshot[];
  summary: { pass: number; fail: number; warn: number; skip: number };
}

export interface QaOptions {
  /** Directory for screenshots + reports; null = in-memory only. */
  outDir?: string | null;
  /** Run headless-browser checks (default true). */
  browser?: boolean;
  viewports?: { id: string; width: number; height: number }[];
}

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

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag: string, name: string): string | null {
  const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag);
  return match ? (match[1] as string) : null;
}

function staticChecks(files: ProjectFiles, build: ProjectBuild): QaCheck[] {
  const checks: QaCheck[] = [];
  const add = (id: string, label: string, status: QaStatus, detail: string, page?: string): void => {
    checks.push({ id, label, status, detail, ...(page ? { page } : {}) });
  };

  const errorCount = build.pages.reduce(
    (n, p) => n + p.result.diagnostics.filter((d) => d.severity === "error").length,
    0,
  );
  add(
    "compile",
    "Project compiles without errors",
    build.ok ? "pass" : "fail",
    build.ok ? `${build.pages.length} page(s) compiled` : `${errorCount} compile error(s) — run kelik repair`,
  );
  if (!build.ok) return checks;

  const pagePaths = new Set(build.pages.map((p) => p.path));
  let formFound = false;
  let formDeliverable = false;
  let schemaFound = false;

  for (const page of build.pages) {
    const html = page.result.html as string;

    const verify = verifyDocument(html);
    add(
      "verify",
      "Proof record verifies",
      verify.ok ? "pass" : "fail",
      verify.ok ? "all proof claims hold" : verify.claims.filter((c) => !c.ok).map((c) => c.name).join(", "),
      page.path,
    );

    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? "";
    add(
      "seo-title",
      "Title present (10–70 chars)",
      title.length >= 10 && title.length <= 70 ? "pass" : title.length > 0 ? "warn" : "fail",
      title ? `"${title}" (${title.length} chars)` : "no <title>",
      page.path,
    );

    const description = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(html)?.[1] ?? "";
    add(
      "seo-description",
      "Meta description present",
      description.length >= 40 ? "pass" : description.length > 0 ? "warn" : "fail",
      description ? `${description.length} chars` : "no meta description",
      page.path,
    );

    const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;
    add("seo-h1", "Exactly one H1", h1Count === 1 ? "pass" : "fail", `${h1Count} H1 element(s)`, page.path);

    const imgs = html.match(/<img\b[^>]*>/gi) ?? [];
    const missingAlt = imgs.filter((tag) => {
      const alt = attr(tag, "alt");
      return alt === null || alt.trim() === "";
    });
    add(
      "images-alt",
      "Every image has alt text",
      missingAlt.length === 0 ? "pass" : "fail",
      imgs.length === 0 ? "no images" : `${imgs.length - missingAlt.length}/${imgs.length} images have alt text`,
      page.path,
    );

    const brokenLocal: string[] = [];
    for (const tag of imgs) {
      const src = attr(tag, "src");
      if (!src || /^(https?:|data:)/i.test(src)) continue;
      const local = src.replace(/^\//, "").split(/[?#]/)[0] as string;
      if (files[local] === undefined) brokenLocal.push(local);
    }
    add(
      "images-exist",
      "Local image files exist",
      brokenLocal.length === 0 ? "pass" : "fail",
      brokenLocal.length === 0 ? "all local images present" : `missing: ${brokenLocal.join(", ")}`,
      page.path,
    );

    const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/gi)].map((m) => m[1] as string);
    const deadLinks = hrefs.filter((href) => {
      if (/^(https?:|mailto:|tel:|#)/i.test(href)) return false;
      const target = href.replace(/^\//, "").split(/[?#]/)[0] as string;
      return target !== "" && !pagePaths.has(target);
    });
    add(
      "links-internal",
      "Internal links resolve",
      deadLinks.length === 0 ? "pass" : "fail",
      deadLinks.length === 0 ? "all internal links resolve" : `dead: ${[...new Set(deadLinks)].join(", ")}`,
      page.path,
    );

    const sections = html.match(/<section\b[^>]*>[\s\S]*?<\/section>/gi) ?? [];
    const emptySections = sections.filter((s) => stripTags(s) === "");
    add(
      "empty-sections",
      "No empty sections",
      emptySections.length === 0 ? "pass" : "fail",
      emptySections.length === 0 ? `${sections.length} section(s) have content` : `${emptySections.length} empty section(s)`,
      page.path,
    );

    const proof = page.result.proof;
    if (proof) {
      const failing = proof.a11y.contrast.filter((pair) => pair[4] === false);
      add(
        "contrast",
        "Text contrast ≥ 4.5:1 (WCAG AA)",
        failing.length === 0 ? "pass" : "fail",
        failing.length === 0
          ? `${proof.a11y.contrast.length} colour pair(s) pass`
          : failing.map((p) => `${p[0]} ${p[3]}:1`).join(", "),
        page.path,
      );
      if (proof.integrations?.business) schemaFound = true;
      if (proof.forms && proof.forms.configured > 0) formDeliverable = true;
    }

    // Footer text discipline (spec 3.10.1): footer links must be
    // readable on the footer band, the Kelik credit appears once
    // (the proof badge), the badge figure matches the proof byte
    // count, and the badge extends the footer band with no seam.
    const styleCss = /<style>([\s\S]*?)<\/style>/i.exec(html)?.[1] ?? "";
    const cssDecl = (selector: string, prop: string): string | undefined => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const body = new RegExp(`(?:^|})${escaped}\\{([^}]*)\\}`).exec(styleCss)?.[1];
      if (body === undefined) return undefined;
      return new RegExp(`(?:^|;)${prop}:([^;}]+)`).exec(body)?.[1]?.trim();
    };
    const footerBg = cssDecl("footer", "background");
    const footerLinkDecl = cssDecl("footer a", "color");
    const footerFg =
      footerLinkDecl !== undefined && footerLinkDecl.toLowerCase() !== "inherit"
        ? footerLinkDecl
        : footerLinkDecl !== undefined
          ? (cssDecl("footer", "color") ?? cssDecl("body", "color") ?? "#000000")
          : (cssDecl("a", "color") ?? "#0000ee");
    const footerRatio = footerBg !== undefined ? contrastRatio(footerFg, footerBg) : null;
    add(
      "footer-contrast",
      "Footer links readable on the footer band (≥ 4.5:1)",
      footerBg === undefined || (footerRatio !== null && footerRatio >= 4.5) ? "pass" : "fail",
      footerBg === undefined
        ? "no footer background band"
        : `footer links ${footerFg} on ${footerBg} = ${footerRatio === null ? "unknown" : `${footerRatio.toFixed(2)}:1`}`,
      page.path,
    );
    const creditCount = (stripTags(html).match(/built with kelik/gi) ?? []).length;
    add(
      "credit-single",
      "Single Kelik credit (proof badge only)",
      creditCount <= 1 ? "pass" : "fail",
      creditCount <= 1 ? `${creditCount} credit line(s)` : `${creditCount} credit lines — footer text duplicates the proof badge`,
      page.path,
    );
    const badgeFigure = /Built with Kelik · ([^·]+) · verified/.exec(html)?.[1]?.trim();
    const expectedFigure = proof ? formatSize(proof.bytes) : undefined;
    add(
      "badge-bytes",
      "Badge size figure matches proof bytes",
      badgeFigure !== undefined && expectedFigure !== undefined && badgeFigure === expectedFigure
        ? "pass"
        : "fail",
      badgeFigure === undefined
        ? "no proof badge found"
        : `badge says ${badgeFigure}, proof bytes say ${expectedFigure ?? "unknown"}`,
      page.path,
    );
    const badgeBg = cssDecl(".kelik-badge", "background");
    const normColor = (c: string | undefined): string => (c ?? "").trim().toLowerCase();
    add(
      "badge-seam",
      "Badge extends the footer band (no colour seam)",
      footerBg === undefined || (badgeBg !== undefined && normColor(badgeBg) === normColor(footerBg))
        ? "pass"
        : "fail",
      footerBg === undefined
        ? "no footer background band"
        : badgeBg === undefined
          ? `badge has no background — body colour strip below the ${footerBg} footer`
          : `badge background ${badgeBg} vs footer ${footerBg}`,
      page.path,
    );

    if (/<form\b/i.test(html)) formFound = true;
  }

  add(
    "form",
    "Enquiry form present and deliverable",
    formFound && formDeliverable ? "pass" : formFound ? "warn" : "fail",
    formFound
      ? formDeliverable
        ? "form posts to a configured endpoint"
        : "form exists but cannot deliver yet (missing/placeholder endpoint key — see TODO.md)"
      : "no <form> on any page",
  );
  add(
    "schema",
    "LocalBusiness structured data present",
    schemaFound ? "pass" : "warn",
    schemaFound ? "schema.org JSON-LD emitted from BUSINESS" : "no BUSINESS block — add one for local search",
  );

  // Spacing discipline (spec 3.9 spacing audit): generated sites
  // must carry their spacing system in source + compiled CSS, so
  // cramped output fails QA instead of shipping.
  const allSources = Object.entries(files)
    .filter(([path]) => path.endsWith(".kelik"))
    .map(([, content]) => content)
    .join("\n");
  const pxOf = (raw: string | undefined): number => {
    const m = raw ? /([\d.]+)px/.exec(raw) : null;
    return m ? parseFloat(m[1] as string) : NaN;
  };
  const spacingVal = pxOf(/SPACING\s+"([^"]+)"/.exec(allSources)?.[1]);
  add(
    "spacing-flow",
    "Flow spacing set (SPACING ≥ 12px)",
    Number.isFinite(spacingVal) && spacingVal >= 12 ? "pass" : "fail",
    Number.isFinite(spacingVal)
      ? `SPACING ${spacingVal}px`
      : "no SPACING in generated STYLE — page would fall back to UA margins",
  );
  const sectionClass = /CLASS\s+"section"\s*\n\s*PADDING\s+"([^"]+)"/.exec(allSources);
  const sectionPad = pxOf(sectionClass?.[1]);
  // Every SECTION block must open with the section class.
  const sectionHeads = [...allSources.matchAll(/^\s*SECTION\s*\n([^\n]*)/gm)].map((m) => m[1] as string);
  const sectionsWithClass = sectionHeads.filter((line) => /CLASS\s+"section"/.test(line)).length;
  add(
    "spacing-section",
    "Section padding ≥ 32px on every section",
    Number.isFinite(sectionPad) && sectionPad >= 32 && sectionsWithClass >= sectionHeads.length ? "pass" : "fail",
    `section padding ${Number.isFinite(sectionPad) ? `${sectionPad}px` : "unset"}; ${sectionsWithClass}/${sectionHeads.length} sections carry the section class`,
  );
  const cardPad = pxOf(/CLASS\s+"card"\s*\n(?:[^\n]*\n){0,6}?\s*PADDING\s+"([^"]+)"/.exec(allSources)?.[1]);
  add(
    "spacing-card",
    "Card padding ≥ 16px",
    Number.isFinite(cardPad) && cardPad >= 16 ? "pass" : "fail",
    Number.isFinite(cardPad) ? `card padding ${cardPad}px` : "no card class padding found",
  );
  const allHtml = build.pages.map((p) => p.result.html as string).join("\n");
  const colGaps = [...allHtml.matchAll(/grid-template-columns:[^;"}]*;gap:([\d.]+)px/g)].map((m) => parseFloat(m[1] as string));
  add(
    "spacing-cols-gap",
    "Column gaps ≥ 16px",
    colGaps.length === 0 || colGaps.every((g) => g >= 16) ? "pass" : "fail",
    colGaps.length === 0 ? "no column grids" : `gaps: ${[...new Set(colGaps)].join(", ")}px`,
  );
  add(
    "spacing-pill",
    "Pill buttons carry separation margins",
    /main a\.pill\{[^}]*margin:/.test(allHtml) ? "pass" : "fail",
    /main a\.pill\{[^}]*margin:/.test(allHtml) ? "compiler pill gutter present" : "pill margin rule missing — adjacent buttons would touch",
  );
  if (/class="callbar"/.test(allHtml)) {
    add(
      "spacing-callbar",
      "Callbar labels stay on one line",
      /\.callbar a[^{]*\{[^}]*white-space:nowrap/.test(allHtml) ? "pass" : "fail",
      /\.callbar a[^{]*\{[^}]*white-space:nowrap/.test(allHtml)
        ? "callbar nowrap + reserved body padding"
        : "callbar labels can wrap and outgrow the reserved padding",
    );
  }
  add(
    "spacing-footer-nav",
    "Footer nav wraps instead of clipping",
    /footer nav\{[^}]*flex-wrap:wrap/.test(allHtml) ? "pass" : "fail",
    /footer nav\{[^}]*flex-wrap:wrap/.test(allHtml) ? "footer nav is a wrapping flex row" : "footer nav wrap rule missing",
  );

  return checks;
}

/* ------------------------------------------------------------------ */
/* Browser checks                                                      */
/* ------------------------------------------------------------------ */

const MIME: Record<string, string> = {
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
};

function distFiles(files: ProjectFiles, build: ProjectBuild): ProjectFiles {
  const dist: ProjectFiles = {};
  for (const page of build.pages) {
    if (page.result.html !== null) dist[page.path] = page.result.html;
  }
  for (const [name, content] of Object.entries(files)) {
    if (/\.(svg|png|jpe?g|webp|txt|xml|json)$/i.test(name) && !name.endsWith("kelik.json") && !name.endsWith("brief.json")) {
      dist[name] = content;
    }
  }
  return dist;
}

function startServer(dist: ProjectFiles): Promise<{ server: Server; origin: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname).replace(/^\//, "");
      const key = urlPath === "" ? "index.html" : urlPath;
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

interface PageProbe {
  overflowPx: number;
  smallTargets: { label: string; width: number; height: number }[];
  brokenImages: string[];
  emptySections: number;
  spacingIssues: string[];
  footerIssues: string[];
}

async function browserChecks(
  files: ProjectFiles,
  build: ProjectBuild,
  options: QaOptions,
): Promise<{ checks: QaCheck[]; screenshots: QaScreenshot[] }> {
  const checks: QaCheck[] = [];
  const screenshots: QaScreenshot[] = [];
  const viewports = options.viewports ?? QA_VIEWPORTS;

  let chromium: typeof import("playwright-core").chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: "playwright-core is not installed" });
    return { checks, screenshots };
  }

  const dist = distFiles(files, build);
  const { server, origin } = await startServer(dist);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    try {
      browser = await chromium.launch();
    } catch (err) {
      const reason = err instanceof Error ? err.message.split("\n")[0] : String(err);
      checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: `Chromium unavailable: ${reason}` });
      return { checks, screenshots };
    }

    for (const viewport of viewports) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
      for (const page of build.pages) {
        const tab = await context.newPage();
        const consoleErrors: string[] = [];
        tab.on("console", (msg) => {
          if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 160));
        });
        tab.on("pageerror", (err) => consoleErrors.push(String(err).slice(0, 160)));

        await tab.goto(`${origin}/${page.path}`, { waitUntil: "load", timeout: 20000 });
        await tab.waitForTimeout(150);

        // The probe runs inside the browser; DOM types are accessed
        // through globalThis casts so the Node-targeted tsconfig
        // (no DOM lib) stays clean.
        const probe = (await tab.evaluate(
          ({ tapMin }: { tapMin: number }) => {
            const g = globalThis as unknown as {
              document: {
                documentElement: { scrollWidth: number };
                querySelectorAll: (selector: string) => Iterable<Record<string, unknown>>;
              };
              innerWidth: number;
              getComputedStyle: (el: unknown) => { visibility: string; display: string; backgroundColor: string; opacity: string };
            };
            const doc = g.document.documentElement;
            const overflowPx = Math.max(0, doc.scrollWidth - g.innerWidth);
            const smallTargets: { label: string; width: number; height: number }[] = [];
            for (const el of g.document.querySelectorAll("button, input, select, textarea, a[href]")) {
              const rect = (el.getBoundingClientRect as () => { width: number; height: number })();
              if (rect.width === 0 || rect.height === 0) continue;
              const style = g.getComputedStyle(el);
              if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") continue;
              // Honeypots and other deliberately hidden fields are not
              // tap targets: skip aria-hidden subtrees and hidden inputs.
              const closest = el.closest as ((s: string) => unknown) | undefined;
              if (closest && closest.call(el, '[aria-hidden="true"]') !== null) continue;
              if (String(el.type ?? "") === "hidden") continue;
              // Inline text links inside sentences are exempt (WCAG 2.5.8);
              // check controls and pill/block links.
              const tagName = String(el.tagName);
              const isControl = /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(tagName);
              const isPill = tagName === "A" && (style.display !== "inline" || style.backgroundColor !== "rgba(0, 0, 0, 0)");
              if (!isControl && !isPill) continue;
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
            const brokenImages: string[] = [];
            for (const img of g.document.querySelectorAll("img")) {
              if (img.complete === true && img.naturalWidth === 0) {
                brokenImages.push(String((img.getAttribute as (n: string) => string | null)("src") ?? ""));
              }
            }
            let emptySections = 0;
            for (const section of g.document.querySelectorAll("section")) {
              const text = String(section.textContent ?? "").trim();
              const hasImg = (section.querySelector as (s: string) => unknown)("img") !== null;
              if (text === "" && !hasImg) emptySections += 1;
            }
            // Spacing discipline (spec 3.9 spacing audit): sections
            // breathe, pill buttons never touch, card padding is
            // symmetric, footer nav never clips.
            const spacingIssues: string[] = [];
            const rectOf = (el: Record<string, unknown>) =>
              (el.getBoundingClientRect as () => { top: number; bottom: number; left: number; right: number; width: number; height: number })();
            const styleOf = (el: unknown) =>
              g.getComputedStyle(el) as unknown as { paddingTop: string; paddingBottom: string; display: string };
            for (const section of g.document.querySelectorAll("main section")) {
              const st = styleOf(section);
              if (parseFloat(st.paddingTop) < 24 || parseFloat(st.paddingBottom) < 24) {
                spacingIssues.push(`section padding ${st.paddingTop}/${st.paddingBottom} < 24px`);
                break;
              }
            }
            const pills = [...g.document.querySelectorAll("main a.pill")];
            for (let i = 0; i + 1 < pills.length; i += 1) {
              const a = rectOf(pills[i] as Record<string, unknown>);
              const b = rectOf(pills[i + 1] as Record<string, unknown>);
              const sameRow = Math.abs(a.top - b.top) < 4;
              const gap = sameRow ? b.left - a.right : b.top - a.bottom;
              if (gap < 8) spacingIssues.push(`pill buttons ${Math.round(gap)}px apart (< 8px)`);
            }
            for (const card of g.document.querySelectorAll(".card,.review-card")) {
              const c = card as Record<string, unknown>;
              const first = c.firstElementChild as Record<string, unknown> | null;
              if (!first) continue;
              const padTop = parseFloat(styleOf(card).paddingTop);
              const topGap = rectOf(first).top - rectOf(c).top;
              if (Math.abs(topGap - padTop) > 6) {
                spacingIssues.push(`card top gap ${Math.round(topGap)}px vs padding ${Math.round(padTop)}px (asymmetric)`);
                break;
              }
            }
            for (const nav of g.document.querySelectorAll("footer nav")) {
              const n = nav as unknown as { scrollWidth: number; clientWidth: number };
              if (n.scrollWidth > n.clientWidth + 1) spacingIssues.push("footer nav clips links horizontally");
            }
            // Footer text discipline (spec 3.10.1): rendered footer
            // links must contrast with the footer band, and the
            // proof badge must share the band background (no seam).
            const footerIssues: string[] = [];
            const parseRgb = (value: string): [number, number, number] | null => {
              const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
              return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
            };
            const luminance = (rgb: [number, number, number]): number => {
              const f = (v: number): number => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
              };
              return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
            };
            const ratioOf = (a: [number, number, number], b: [number, number, number]): number => {
              const la = luminance(a);
              const lb = luminance(b);
              return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
            };
            const footers = [...g.document.querySelectorAll("footer:not(.kelik-badge)")];
            for (const footer of footers) {
              const fStyle = g.getComputedStyle(footer) as unknown as { backgroundColor: string };
              const fBg = parseRgb(fStyle.backgroundColor);
              if (!fBg || fStyle.backgroundColor === "rgba(0, 0, 0, 0)") continue;
              const links = (footer as unknown as { querySelectorAll: (s: string) => Iterable<Record<string, unknown>> }).querySelectorAll("a[href]");
              for (const link of links) {
                const rect = rectOf(link);
                if (rect.width === 0 || rect.height === 0) continue;
                const lStyle = g.getComputedStyle(link) as unknown as { color: string; backgroundColor: string };
                if (lStyle.backgroundColor !== "rgba(0, 0, 0, 0)") continue; // pill links carry their own bg
                const fg = parseRgb(lStyle.color);
                if (!fg) continue;
                const ratio = ratioOf(fg, fBg);
                if (ratio < 4.5) {
                  footerIssues.push(
                    `footer link "${String(link.textContent ?? "").trim().slice(0, 30)}" contrast ${ratio.toFixed(2)}:1 < 4.5:1`,
                  );
                  break;
                }
              }
              const badge = [...g.document.querySelectorAll(".kelik-badge")][0] as Record<string, unknown> | undefined;
              if (badge) {
                const bStyle = g.getComputedStyle(badge) as unknown as { backgroundColor: string };
                if (bStyle.backgroundColor !== fStyle.backgroundColor) {
                  footerIssues.push(
                    `badge background ${bStyle.backgroundColor} seams against footer ${fStyle.backgroundColor}`,
                  );
                }
              }
            }
            return { overflowPx, smallTargets, brokenImages, emptySections, spacingIssues, footerIssues };
          },
          { tapMin: TAP_TARGET_MIN },
        )) as PageProbe;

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
          detail:
            probe.smallTargets.length === 0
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
          detail:
            probe.spacingIssues.length === 0
              ? "section padding, button gaps, card symmetry and footer nav all within the spacing scale"
              : probe.spacingIssues.slice(0, 4).join("; "),
          page: page.path,
          viewport: viewport.id,
        });
        checks.push({
          id: "footer-render",
          label: "Footer text readable, badge seam-free (rendered)",
          status: probe.footerIssues.length === 0 ? "pass" : "fail",
          detail:
            probe.footerIssues.length === 0
              ? "footer links contrast with the band and the badge extends it"
              : probe.footerIssues.slice(0, 4).join("; "),
          page: page.path,
          viewport: viewport.id,
        });

        if (options.outDir) {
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
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    server.close();
  }
  return { checks, screenshots };
}

/* ------------------------------------------------------------------ */
/* Report rendering                                                    */
/* ------------------------------------------------------------------ */

function renderQaHtml(report: QaReport): string {
  const rows = report.checks
    .map(
      (c) =>
        `<tr><td>${c.status.toUpperCase()}</td><td>${c.label}</td><td>${c.page ?? ""}</td><td>${c.viewport ?? ""}</td><td>${c.detail.replace(/</g, "&lt;")}</td></tr>`,
    )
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
export async function qaProjectFiles(files: ProjectFiles, options: QaOptions = {}): Promise<QaReport> {
  const build = buildProject(files);
  const checks = staticChecks(files, build);
  let screenshots: QaScreenshot[] = [];

  if (build.ok && options.browser !== false) {
    const browserResult = await browserChecks(files, build, options);
    checks.push(...browserResult.checks);
    screenshots = browserResult.screenshots;
  } else if (build.ok) {
    checks.push({ id: "browser", label: "Headless browser checks", status: "skip", detail: "disabled (--no-browser)" });
  }

  const summary = {
    pass: checks.filter((c) => c.status === "pass").length,
    fail: checks.filter((c) => c.status === "fail").length,
    warn: checks.filter((c) => c.status === "warn").length,
    skip: checks.filter((c) => c.status === "skip").length,
  };
  const report: QaReport = { ok: summary.fail === 0, checks, screenshots, summary };

  if (options.outDir) {
    mkdirSync(options.outDir, { recursive: true });
    writeFileSync(path.join(options.outDir, "qa-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    writeFileSync(path.join(options.outDir, "qa-report.html"), renderQaHtml(report), "utf8");
  }
  return report;
}
