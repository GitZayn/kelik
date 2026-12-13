#!/usr/bin/env node
/**
 * Screenshot every Kelik theme as a complete sample site (desktop).
 *
 *   npm run build && node studio/theme-screenshots.mjs
 *
 * For each preset a sample homepage is generated from the theme's
 * own structure (hero type + homepage section order), the theme is
 * applied through planTheme/themeCandidate (the same preserve-
 * content plan Studio uses), compiled to HTML with compilePage,
 * and shot full-page with Chromium via playwright-core (same
 * launch pattern as studio/screenshot.mjs).
 *
 * Writes studio/screenshots/themes/<id>-desktop.png.
 * Media is the theme's CSS-generated gradient asset — no external
 * images are loaded. Exits non-zero on compile or console errors.
 */

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";
import { LocalStore } from "../dist/editor/store.js";
import { compilePage } from "../dist/editor/publish.js";
import {
  THEME_PRESETS,
  planTheme,
  themeCandidate,
  themeStructure,
} from "../dist/studio/themes.js";

const here = dirname(fileURLToPath(import.meta.url));
const shotsDir = resolve(here, "screenshots", "themes");
mkdirSync(shotsDir, { recursive: true });

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "Northgate Studio"
END HEAD
STYLE
    BACKGROUND TOKEN "paper"
    COLOR TOKEN "ink"
    BUTTON
        BACKGROUND TOKEN "brand"
        COLOR "#FFFFFF"
    END
END STYLE
BODY
    HEADER
        TEXT "Northgate Studio"
        NAV
            PAGES
        END NAV
    END HEADER
    SLOT
    FOOTER
        TEXT "Northgate Studio — hello@example.co.uk — 07700 900000"
    END FOOTER
END BODY
END LAYOUT
`;

const card = (cls, title, body, extra = "") => `                DIV
                    CLASS "${cls}"
                    H3 "${title}"
                    P "${body}"
${extra}                END
`;

const SECTION_BLOCKS = {
  hero: (st) => `        SECTION
            CLASS "hero"
            TEXT "${st.hero.type}"
            H1 "A website that feels like your business"
            P "Same sample content in every theme — the hero, header, footer, section order, images and type are the theme's own."
            DIV
                CLASS "theme-media"
                TEXT "Generated theme media"
            END
        END SECTION
`,
  "lead-story": () => `        SECTION
            CLASS "section"
            H2 "The lead story"
            P "Editorial opens with a story, not a sales grid. Long-form copy sits in a narrow reading column under hairline rules."
        END SECTION
`,
  "pull-quote": () => `        SECTION
            CLASS "section-alt"
            H2 "“It read like a magazine, not a brochure.”"
            P "— A happy client"
        END SECTION
`,
  "article-index": () => `        SECTION
            CLASS "section"
            H2 "Latest articles"
            DIV
                CLASS "blog-grid"
${card("post-card", "Designing with restraint", "Notes on type, space and rules.")}
${card("post-card", "What a homepage must say", "The first screen, in order.")}
            END
        END SECTION
`,
  "newsletter-cta": () => `        SECTION
            CLASS "cta-band"
            H2 "Get the monthly letter"
            P "One useful email a month. No noise."
        END SECTION
`,
  "product-grid": () => `        SECTION
            CLASS "section"
            H2 "Shop the range"
            DIV
                CLASS "shop-grid"
${card("product-card", "Starter kit", "Everything in one box.", '                    TEXT "£49"\n')}
${card("product-card", "Pro kit", "For busy teams.", '                    TEXT "£99"\n')}
${card("product-card", "Studio kit", "The full set.", '                    TEXT "£149"\n')}
${card("product-card", "Gift card", "Let them choose.", '                    TEXT "£25"\n')}
            END
        END SECTION
`,
  "offer-band": () => `        SECTION
            CLASS "cta-band"
            H2 "This week only"
            P "Free delivery on every order over £50."
        END SECTION
`,
  reviews: () => `        SECTION
            CLASS "section-alt"
            H2 "What customers say"
            COLUMNS
${card("review-card", "Five stars", "Fast, friendly and exactly as described.")}
${card("review-card", "Five stars", "Ordered Monday, using it Wednesday.")}
${card("review-card", "Five stars", "The quality surprised me.")}
            END
        END SECTION
`,
  faq: () => `        SECTION
            CLASS "section"
            H2 "Questions"
            P "Delivery, returns and guarantees — answered plainly before you buy."
        END SECTION
`,
  cta: () => `        SECTION
            CLASS "cta-band"
            H2 "Ready when you are"
            P "Start today — it takes two minutes."
        END SECTION
`,
  gallery: () => `        SECTION
            CLASS "section"
            H2 "Selected work"
            COLUMNS
                DIV
                    CLASS "theme-media"
                    TEXT "Work one"
                END
                DIV
                    CLASS "theme-media"
                    TEXT "Work two"
                END
            END
        END SECTION
`,
  about: () => `        SECTION
            CLASS "section"
            H2 "About the studio"
            P "A small practice with a short list of clients and a long attention span."
        END SECTION
`,
  "services-list": () => `        SECTION
            CLASS "section-alt"
            H2 "Services"
            LIST
                ITEM "Brand identity"
                ITEM "Websites"
                ITEM "Art direction"
            END
        END SECTION
`,
  contact: () => `        SECTION
            CLASS "section"
            H2 "Contact"
            P "hello@example.co.uk — replies within one working day."
        END SECTION
`,
  services: () => `        SECTION
            CLASS "section"
            H2 "How we can help"
            COLUMNS
${card("card", "Repairs", "Fixed properly, first visit.")}
${card("card", "Installations", "Neat, tested and guaranteed.")}
${card("card", "Call-outs", "Same-day across the area.")}
            END
        END SECTION
`,
  visit: () => `        SECTION
            CLASS "section-alt"
            H2 "Visit us"
            P "12 Market Square — open Monday to Saturday, 9am to 5pm."
        END SECTION
`,
  "work-grid": () => `        SECTION
            CLASS "section"
            H2 "Recent work"
            COLUMNS
                DIV
                    CLASS "theme-media"
                    TEXT "Project alpha"
                END
                DIV
                    CLASS "theme-media"
                    TEXT "Project beta"
                END
            END
        END SECTION
`,
  capabilities: () => `        SECTION
            CLASS "section-alt"
            H2 "Capabilities"
            COLUMNS
${card("card", "Design systems", "Tokens, components, motion.")}
${card("card", "Build", "Fast, accessible front ends.")}
${card("card", "Care", "Measure, refine, repeat.")}
            END
        END SECTION
`,
  process: () => `        SECTION
            CLASS "section"
            H2 "Process"
            P "Discover, design, build, launch — four stages, weekly demos."
        END SECTION
`,
  testimonial: () => `        SECTION
            CLASS "section-alt"
            H2 "“The dark stage made our work look expensive.”"
            P "— Studio client"
        END SECTION
`,
  "services-grid": () => `        SECTION
            CLASS "section"
            H2 "Our services"
            COLUMNS
${card("card", "Consulting", "Clear advice, measured outcomes.")}
${card("card", "Delivery", "Projects shipped on schedule.")}
${card("card", "Support", "A named contact, not a queue.")}
            END
        END SECTION
`,
  stats: () => `        SECTION
            CLASS "section-alt"
            H2 "120 clients · 14 years · 98% retention"
            P "Numbers our clients can check."
        END SECTION
`,
  "case-studies": () => `        SECTION
            CLASS "section"
            H2 "Case studies"
            DIV
                CLASS "blog-grid"
${card("post-card", "Logistics, simplified", "A 30% cut in admin time.")}
${card("post-card", "Retail, rebuilt", "Conversion up by a fifth.")}
${card("post-card", "Finance, clarified", "Reports in minutes, not days.")}
            END
        END SECTION
`,
  team: () => `        SECTION
            CLASS "section-alt"
            H2 "Meet the team"
            P "Partners lead every engagement personally."
        END SECTION
`,
};

function sampleHome(preset) {
  const st = themeStructure(preset);
  const sections = st.homepageSections
    .map((slug) => (SECTION_BLOCKS[slug] ?? SECTION_BLOCKS.about)(st))
    .join("");
  return `PAGE "Home"
HEAD
    TITLE "Northgate Studio — ${preset.name}"
    DESCRIPTION "Sample site in the ${preset.name} theme."
END HEAD
LAYOUT "main"
BODY
    MAIN
${sections}    END MAIN
END BODY
END PAGE
`;
}

function compileTheme(preset) {
  const dir = mkdtempSync(join(tmpdir(), `kelik-theme-${preset.id}-`));
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "layouts"), { recursive: true });
  writeFileSync(join(dir, "kelik.json"), JSON.stringify({
    name: "northgate-studio",
    entry: "src/index.kelik",
    outDir: "dist",
    target: "html",
    layouts: { main: "layouts/main.kelik" },
    tokens: { brand: "#0B6E4F", accent: "#B45309", paper: "#FFFFFF", ink: "#14213D" },
    pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
  }));
  writeFileSync(join(dir, "layouts", "main.kelik"), LAYOUT);
  writeFileSync(join(dir, "src", "index.kelik"), sampleHome(preset));
  const store = new LocalStore(dir);
  const plan = planTheme(store.project(), store.files(), preset);
  const candidate = themeCandidate(store.project(), store.files(), plan);
  const compiled = compilePage(candidate.project, candidate.files, "src/index.kelik", "index.html", "html");
  if (compiled.hasErrors || !compiled.html) {
    throw new Error(`${preset.id} failed to compile: ${JSON.stringify(compiled.diagnostics)}`);
  }
  if (/https?:\/\/[^"']+\.(png|jpe?g|webp|gif)/i.test(compiled.html)) {
    throw new Error(`${preset.id} sample references an external image`);
  }
  return compiled.html;
}

let browser;
try {
  browser = await pw.chromium.launch();
} catch (err) {
  console.error(`Chromium unavailable: ${err instanceof Error ? err.message.split("\n")[0] : err}`);
  process.exit(1);
}

let failed = false;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  for (const preset of THEME_PRESETS) {
    const html = compileTheme(preset);
    await page.setContent(html, { waitUntil: "load" });
    await page.getByText("A website that feels like your business").waitFor({ timeout: 10000 });
    await page.waitForTimeout(250);
    const out = join(shotsDir, `${preset.id}-desktop.png`);
    await page.screenshot({ path: out, fullPage: true });
    console.log(`${preset.id}: wrote ${out}`);
  }
  if (errors.length > 0) {
    failed = true;
    console.error(`console errors:\n  ${errors.slice(0, 5).join("\n  ")}`);
  }
  await context.close();
} finally {
  await browser.close();
}

process.exit(failed ? 1 : 0);
