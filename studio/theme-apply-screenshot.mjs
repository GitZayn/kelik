#!/usr/bin/env node
/**
 * Screenshot proof for full theme apply (2026-12-13): the SAME
 * Bloom homepage (FAQ second, reviews third, services fourth)
 * before apply and after three themes — section order visibly
 * restructures per theme while every word is kept — plus the
 * shop and blog pages in Bold Commerce showing theme grid/card/
 * price/meta CSS actually applied.
 *
 *   npm run build && node studio/theme-apply-screenshot.mjs
 *
 * Writes studio/screenshots/theme-apply/<name>-desktop.png and
 * <name>-mobile.png (390px). Exits non-zero on compile errors,
 * console errors, or a homepage order that did not restructure.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";
import { LocalStore } from "../dist/editor/store.js";
import { compilePage } from "../dist/editor/publish.js";
import { THEME_PRESETS, planTheme, themeCandidate } from "../dist/studio/themes.js";

const here = dirname(fileURLToPath(import.meta.url));
const shotsDir = resolve(here, "screenshots", "theme-apply");
mkdirSync(shotsDir, { recursive: true });

const HOME = `PAGE "Bloom & Co Florist"
HEAD
    TITLE "Bloom & Co Florist"
    DESCRIPTION "Fresh flowers delivered across Leeds."
END HEAD
BODY
    HEADER
        NAV
            LINK
                TEXT "Home"
                URL "index.html"
            END
            LINK
                TEXT "Shop"
                URL "shop.html"
            END
            LINK
                TEXT "Blog"
                URL "blog.html"
            END
        END NAV
    END HEADER
    MAIN
        SECTION
            H1 "Fresh flowers, delivered today"
            P "Hand-tied bouquets made this morning in our Leeds studio."
            BUTTON "Order flowers"
        END SECTION
        SECTION
            H2 "Questions, answered"
            ACCORDION
                ITEM "Do you deliver on Sundays?"
                    P "Yes, Sunday delivery runs 9am to 1pm across Leeds."
                END
                ITEM "Can I add a card?"
                    P "Every bouquet includes a free handwritten card."
                END
            END
        END SECTION
        SECTION
            H2 "What our customers say"
            COLUMNS
                DIV
                    P "The peonies were stunning and lasted two weeks."
                    P "Priya, Headingley"
                END
                DIV
                    P "Ordered at 10am, delivered by lunch. Brilliant."
                    P "Marcus, Chapel Allerton"
                END
                DIV
                    P "Our wedding flowers were perfect in every photo."
                    P "Elena, Roundhay"
                END
            END
        END SECTION
        SECTION
            H2 "Our services"
            COLUMNS
                DIV
                    H3 "Wedding flowers"
                    P "Bespoke bouquets and venue flowers for your day."
                END
                DIV
                    H3 "Same-day delivery"
                    P "Order by 2pm for delivery anywhere in Leeds today."
                END
                DIV
                    H3 "Flower subscriptions"
                    P "Fresh stems every week for homes and offices."
                END
            END
        END SECTION
        SECTION
            H2 "Ready to send flowers?"
            P "Order by 2pm and we will deliver today."
            BUTTON "Order now"
        END SECTION
    END MAIN
    FOOTER
        P "Bloom & Co, 12 Kirkgate, Leeds"
    END FOOTER
END BODY
END PAGE`;
const SHOP = `PAGE "Shop"
HEAD
    TITLE "Shop flowers"
    DESCRIPTION "Bouquets to order online."
END HEAD
BODY
    MAIN
        SECTION
            H1 "Shop bouquets"
            P "Every bouquet is hand-tied to order."
        END SECTION
        SHOP "bloom"
            CURRENCY "£"
            COD TRUE
            PRODUCT "peony"
                NAME "Peony bouquet"
                PRICE "45.00"
                DESCRIPTION "Twelve stems, wrapped in kraft paper."
            END PRODUCT
            PRODUCT "tulip"
                NAME "Tulip bunch"
                PRICE "25.00"
                DESCRIPTION "Twenty fresh tulips in spring colours."
            END PRODUCT
        END SHOP
    END MAIN
END BODY
END PAGE`;
const BLOG = `PAGE "Blog"
HEAD
    TITLE "Flower journal"
    DESCRIPTION "Notes from the studio."
END HEAD
BODY
    MAIN
        SECTION
            H1 "From the studio journal"
            P "Seasonal notes and flower care."
            COLUMNS
                DIV
                    H2 "Keeping peonies fresh"
                    P "12 May 2026"
                    P "Trim stems at an angle and change the water daily."
                END
                DIV
                    H2 "Spring tulip guide"
                    P "28 April 2026"
                    P "Which tulips last longest in a vase, tested."
                END
                DIV
                    H2 "Wedding flower budgets"
                    P "9 April 2026"
                    P "What wedding flowers really cost in 2026."
                END
            END
        END SECTION
    END MAIN
END BODY
END PAGE`;

function makeStore() {
  const dir = mkdtempSync(join(tmpdir(), "kelik-theme-apply-"));
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "kelik.json"), JSON.stringify({
    name: "bloom", entry: "src/index.kelik", outDir: "dist", target: "html",
    layouts: {}, tokens: { brand: "#B45309", accent: "#B45309", paper: "#FFFFFF", ink: "#14213D" },
    pages: [
      { file: "src/index.kelik", path: "index.html", label: "Home" },
      { file: "src/shop.kelik", path: "shop.html", label: "Shop" },
      { file: "src/blog.kelik", path: "blog.html", label: "Blog" },
    ],
  }));
  writeFileSync(join(dir, "src", "index.kelik"), HOME);
  writeFileSync(join(dir, "src", "shop.kelik"), SHOP);
  writeFileSync(join(dir, "src", "blog.kelik"), BLOG);
  return new LocalStore(dir);
}

const store = makeStore();
const shots = [];
const before = compilePage(store.project(), store.files(), "src/index.kelik", "index.html", "html");
if (before.hasErrors || !before.html) throw new Error(`before failed: ${JSON.stringify(before.diagnostics)}`);
shots.push({ name: "home-before", html: before.html, order: "hero > FAQ > reviews > services > CTA (original)" });

for (const id of ["editorial", "bold-commerce", "minimal-portfolio"]) {
  const preset = THEME_PRESETS.find((p) => p.id === id);
  const plan = planTheme(store.project(), store.files(), preset);
  const home = plan.pageSources["src/index.kelik"] ?? "";
  const order = [...home.matchAll(/H[12] "([^"]+)"/g)].map((m) => m[1]).join(" > ");
  if (order.indexOf("Questions, answered") < order.indexOf("Our services")) {
    throw new Error(`${id} did not restructure the homepage: ${order}`);
  }
  const candidate = themeCandidate(store.project(), store.files(), plan);
  const compiled = compilePage(candidate.project, candidate.files, "src/index.kelik", "index.html", "html");
  if (compiled.hasErrors || !compiled.html) throw new Error(`${id} home failed: ${JSON.stringify(compiled.diagnostics)}`);
  shots.push({ name: `home-${id}`, html: compiled.html, order });
  if (id === "bold-commerce") {
    for (const [file, out, name] of [
      ["src/shop.kelik", "shop.html", "shop-bold-commerce"],
      ["src/blog.kelik", "blog.html", "blog-bold-commerce"],
    ]) {
      const page = compilePage(candidate.project, candidate.files, file, out, "html");
      if (page.hasErrors || !page.html) throw new Error(`${name} failed: ${JSON.stringify(page.diagnostics)}`);
      shots.push({ name, html: page.html, order: out });
    }
  }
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
  for (const [label, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    for (const shot of shots) {
      await page.setContent(shot.html, { waitUntil: "load" });
      await page.waitForTimeout(250);
      const out = join(shotsDir, `${shot.name}-${label}.png`);
      await page.screenshot({ path: out, fullPage: true });
      console.log(`${shot.name}-${label}: ${shot.order} -> ${out}`);
    }
    if (errors.length > 0) {
      failed = true;
      console.error(`console errors (${label}):\n  ${errors.slice(0, 5).join("\n  ")}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
