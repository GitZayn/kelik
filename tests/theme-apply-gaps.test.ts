/**
 * Theme-apply gaps (2026-12-13): hosted/editor theme apply
 * restructures the homepage (not just colours), shop/blog theme
 * CSS actually wins in compiled output, palette inserts mint
 * unique ids/names, Builder drag works on touch (pointer
 * events), and URL import survives real-world HTML.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { addBlock, duplicateBlock } from "../src/builder/kelik-builder.js";
import { LocalStore } from "../src/editor/store.js";
import { compilePage } from "../src/editor/publish.js";
import {
  THEME_PRESETS,
  planTheme,
  resolveThemePalette,
  themeCandidate,
} from "../src/studio/themes.js";
import { applyThemeStructureToSource } from "../src/studio/theme-apply.js";
import { BLOG_INDEX_FILE, POSTS_FILE, prepareBlog } from "../src/studio/blog.js";
import { extractPage, fillPageSource, importedPageFill } from "../src/studio/url-import.js";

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
END PAGE
`;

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
                PHOTO "https://example.com/peony.jpg"
                DESCRIPTION "Twelve stems, wrapped in kraft paper."
            END PRODUCT
            PRODUCT "tulip"
                NAME "Tulip bunch"
                PRICE "25.00"
                PHOTO "https://example.com/tulip.jpg"
                DESCRIPTION "Twenty fresh tulips in spring colours."
            END PRODUCT
        END SHOP
    END MAIN
END BODY
END PAGE
`;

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
            END
        END SECTION
    END MAIN
END BODY
END PAGE
`;

const HEADINGS = [
  "Fresh flowers, delivered today",
  "Questions, answered",
  "What our customers say",
  "Our services",
  "Ready to send flowers?",
];

function headingsOf(source: string): string[] {
  return [...source.matchAll(/H[12] "([^"]+)"/g)].map((m) => m[1] as string);
}

function makeStore(): LocalStore {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-theme-gaps-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify({
      name: "bloom",
      entry: "src/index.kelik",
      outDir: "dist",
      target: "html",
      layouts: {},
      tokens: {},
      pages: [
        { file: "src/index.kelik", path: "index.html", label: "Home" },
        { file: "src/shop.kelik", path: "shop.html", label: "Shop" },
        { file: "src/blog.kelik", path: "blog.html", label: "Blog" },
      ],
    }),
  );
  writeFileSync(path.join(dir, "src", "index.kelik"), HOME);
  writeFileSync(path.join(dir, "src", "shop.kelik"), SHOP);
  writeFileSync(path.join(dir, "src", "blog.kelik"), BLOG);
  return new LocalStore(dir);
}

function preset(id: string) {
  const found = THEME_PRESETS.find((p) => p.id === id);
  if (!found) throw new Error(`no preset ${id}`);
  return found;
}

describe("hosted theme full apply restructures the homepage", () => {
  it("reorders homepage sections per theme, keeps every word exactly once", () => {
    const orders = new Map<string, string[]>();
    for (const p of THEME_PRESETS) {
      const palette = resolveThemePalette(p.palette).palette;
      const applied = applyThemeStructureToSource(HOME, p, palette, {
        isHomepage: true,
        pageKind: "home",
        installStyles: true,
      });
      const order = headingsOf(applied);
      orders.set(p.id, order);
      // Every original heading survives exactly once.
      expect([...order].sort(), p.id).toEqual([...HEADINGS].sort());
      for (const text of ["Priya, Headingley", "Wedding flowers", "12 Kirkgate"]) {
        expect(applied.split(text).length - 1, `${p.id}: ${text}`).toBe(1);
      }
      // Hero first, CTA last, theme classes installed.
      expect(order[0], p.id).toBe("Fresh flowers, delivered today");
      expect(order[order.length - 1], p.id).toBe("Ready to send flowers?");
      expect(applied).toContain('CLASS "hero"');
      expect(applied).toContain('CLASS "cta-band"');
      expect(applied).toContain('CLASS "site-header"');
      expect(applied).toContain('CLASS "site-footer"');
      expect(applied).toContain('CLASS "theme-media"');
      expect(applied).toMatch(/CLASS "review-card"|CLASS "card"/);
      const result = compile(applied);
      expect(
        result.diagnostics.filter((d) => d.severity === "error"),
        `${p.id}: ${JSON.stringify(result.diagnostics)}`,
      ).toEqual([]);
      expect(result.html).toContain("hero");
    }
    // Restructure is real: FAQ starts second, no theme leaves it
    // there, and themes disagree with each other on order.
    for (const [id, order] of orders) {
      expect(order[1], id).not.toBe("Questions, answered");
    }
    expect(new Set([...orders.values()].map((o) => o.join(">"))).size)
      .toBeGreaterThanOrEqual(2);
  });

  it("re-applying another theme replaces managed classes, no duplicates", () => {
    const editorial = preset("editorial");
    const bold = preset("bold-commerce");
    const once = applyThemeStructureToSource(
      HOME, editorial, resolveThemePalette(editorial.palette).palette,
      { isHomepage: true, pageKind: "home", installStyles: true },
    );
    const twice = applyThemeStructureToSource(
      once, bold, resolveThemePalette(bold.palette).palette,
      { isHomepage: true, pageKind: "home", installStyles: true },
    );
    expect([...headingsOf(twice)].sort()).toEqual([...HEADINGS].sort());
    // One usage each (the STYLES definition is a second mention).
    const usages = (source: string, name: string) =>
      source.split("\n").filter((l) => l.trim() === `CLASS "${name}"` && l.startsWith("        ")).length;
    expect(usages(twice, "theme-media")).toBe(1);
    expect(usages(twice, "hero")).toBe(1);
    const result = compile(twice);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("non-homepage order is preserved while classes still apply", () => {
    const p = preset("bold-commerce");
    const applied = applyThemeStructureToSource(
      BLOG, p, resolveThemePalette(p.palette).palette,
      { isHomepage: false, pageKind: "blog", installStyles: true },
    );
    expect(headingsOf(applied)).toEqual([
      "From the studio journal", "Keeping peonies fresh", "Spring tulip guide",
    ]);
    expect(applied).toContain('CLASS "blog-grid"');
    expect(applied).toContain('CLASS "post-card"');
    expect(applied).toContain('CLASS "post-meta"');
  });

  it("editor planTheme restructures + compiles clean for every theme", () => {
    const store = makeStore();
    for (const p of THEME_PRESETS) {
      const plan = planTheme(store.project(), store.files(), p);
      const home = plan.pageSources["src/index.kelik"] ?? "";
      expect([...headingsOf(home)].sort(), p.id).toEqual([...HEADINGS].sort());
      expect(headingsOf(home)[1], p.id).not.toBe("Questions, answered");
      const candidate = themeCandidate(store.project(), store.files(), plan);
      for (const [file, out] of [
        ["src/index.kelik", "index.html"],
        ["src/shop.kelik", "shop.html"],
        ["src/blog.kelik", "blog.html"],
      ] as const) {
        const compiled = compilePage(candidate.project, candidate.files, file, out, "html");
        expect(compiled.hasErrors, `${p.id} ${out}: ${JSON.stringify(compiled.diagnostics)}`)
          .toBe(false);
      }
    }
  });

  it("hosted app calls the shared restructure core, not colours only", () => {
    const app = readFileSync("studio/app.js", "utf8");
    expect(app).toContain("applyThemeStructureToSource");
    expect(app).toContain("installStyles: true");
    expect(app).toContain("themeOptionsForPage");
    expect(app).toMatch(/restructures your homepage/);
  });
});

describe("shop/blog theme CSS actually applied", () => {
  it("shop block carries shop-theme and theme grid/price CSS wins", () => {
    const store = makeStore();
    const plan = planTheme(store.project(), store.files(), preset("bold-commerce"));
    expect(plan.pageSources["src/shop.kelik"]).toContain('CLASS "shop-theme"');
    const candidate = themeCandidate(store.project(), store.files(), plan);
    const compiled = compilePage(candidate.project, candidate.files, "src/shop.kelik", "shop.html", "html");
    expect(compiled.hasErrors).toBe(false);
    const html = compiled.html ?? "";
    expect(html).toContain('class="k-shop shop-theme"');
    // Theme rules are real classes; built-in defaults are :where()
    // (specificity 0) so the theme columns/gap/price styling wins
    // even though the defaults are emitted later.
    expect(html).toMatch(/\.k-shop-grid\{display:grid;gap:18px;grid-template-columns:1fr 1fr 1fr 1fr\}/);
    expect(html).toContain(":where(.k-shop-grid){");
    expect(html).toMatch(/\.k-shop-card\{/);
    expect(html).toMatch(/\.k-shop-price\{[^}]*font-weight:800/);
    expect(html).toMatch(/\.k-shop-photo\{/);
    expect(html).toMatch(/\.shop-theme\{/);
  });

  it("blog page gets blog-grid/post-card/post-meta in compiled CSS", () => {
    const store = makeStore();
    const plan = planTheme(store.project(), store.files(), preset("bold-commerce"));
    const candidate = themeCandidate(store.project(), store.files(), plan);
    const compiled = compilePage(candidate.project, candidate.files, "src/blog.kelik", "blog.html", "html");
    expect(compiled.hasErrors).toBe(false);
    const html = compiled.html ?? "";
    expect(html).toContain("blog-grid");
    expect(html).toContain("post-card");
    expect(html).toContain("post-meta");
    expect(html).toMatch(/\.blog-grid\{display:grid;[^}]*grid-template-columns:1fr 1fr 1fr\}/);
    expect(html).toMatch(/\.k-bind-rows\{/);
  });

  it("generated blog index carries the active theme's blog classes", () => {
    const store = makeStore();
    const project = {
      ...store.project(),
      tokens: { brand: "#B45309", accent: "#B45309", paper: "#FFFFFF", ink: "#14213D" },
      theme: { id: "bold-commerce", name: "Bold Commerce" },
      blog: { title: "Journal", path: "blog.html" },
    };
    const posts = JSON.stringify({
      posts: [
        {
          slug: "peonies", title: "Keeping peonies fresh", status: "published",
          publishAt: "2026-05-12T09:00:00.000Z", body: "Trim stems at an angle.",
        },
      ],
    });
    const files = {
      read: (file: string) => (file === POSTS_FILE ? posts : store.files().read(file)),
    };
    const prepared = prepareBlog(project as never, files as never, new Date("2026-12-13T00:00:00Z"));
    expect(prepared).not.toBeNull();
    const index = prepared?.files.read(BLOG_INDEX_FILE) ?? "";
    expect(index).toContain('CLASS "blog-grid"');
    expect(index).toContain("k-bind-rows");
    expect(index).toContain("post-card");
    expect(index).toContain("post-meta");
    const compiled = compilePage(
      prepared?.project as never, prepared?.files as never,
      BLOG_INDEX_FILE, "blog.html", "html",
    );
    expect(compiled.hasErrors, JSON.stringify(compiled.diagnostics)).toBe(false);
    expect(compiled.html).toMatch(/\.k-bind-rows\{display:grid;[^}]*grid-template-columns:1fr 1fr 1fr\}/);
    // Built-in bind default is :where() so the theme columns win.
    expect(compiled.html).toContain(":where(.k-bind-rows){");
  });
});

describe("duplicate ids guard on palette insert", () => {
  const BASE = `PAGE "T"
HEAD
    TITLE "T"
    DESCRIPTION "d"
END HEAD
BODY
    MAIN
        SECTION
            H1 "Hi"
        END SECTION
    END MAIN
END BODY
END PAGE
`;

  it("second and third Popup mint popup-2/popup-3 with matching triggers", () => {
    let source = addBlock(BASE, "popup").source;
    expect(source).toContain('MODAL "popup"');
    source = addBlock(source, "popup").source;
    source = addBlock(source, "popup").source;
    expect([...source.matchAll(/MODAL "([^"]+)"/g)].map((m) => m[1]))
      .toEqual(["popup", "popup-2", "popup-3"]);
    expect([...source.matchAll(/ONCLICK "OPEN ([^"]+)"/g)].map((m) => m[1]))
      .toEqual(["popup", "popup-2", "popup-3"]);
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.code === "KL3047")).toEqual([]);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("second Log in form mints unique form and field names", () => {
    let source = addBlock(BASE, "login-form").source;
    source = addBlock(source, "login-form").source;
    expect([...source.matchAll(/FORM "([^"]+)"/g)].map((m) => m[1]))
      .toEqual(["Log in", "Log in 2"]);
    const names = [...source.matchAll(/NAME "([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("Login email 2");
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.code === "KL3013")).toEqual([]);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("duplicating a popup/login block mints unique ids/names too", () => {
    const withPopup = addBlock(BASE, "popup").source;
    const dupPopup = duplicateBlock(withPopup, 1);
    expect([...dupPopup.matchAll(/MODAL "([^"]+)"/g)].map((m) => m[1]))
      .toEqual(["popup", "popup-2"]);
    expect(compile(dupPopup).diagnostics.filter((d) => d.severity === "error"))
      .toEqual([]);
    const withLogin = addBlock(BASE, "login-form").source;
    const dupLogin = duplicateBlock(withLogin, 1);
    const names = [...dupLogin.matchAll(/NAME "([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(compile(dupLogin).diagnostics.filter((d) => d.severity === "error"))
      .toEqual([]);
  });
});

describe("touch drag in Builder (pointer events)", () => {
  const builder = readFileSync("studio/builder.js", "utf8");
  const css = readFileSync("studio/builder.css", "utf8");

  it("palette, handle and layer rows drag via pointer events on touch", () => {
    expect(builder).toContain('event.pointerType !== "touch"');
    expect(builder).toContain("attachTouchDrag");
    expect(builder).toContain('"pointerdown"');
    expect(builder).toContain('"pointermove"');
    expect(builder).toContain('"pointerup"');
    expect(builder).toContain('"pointercancel"');
    expect(builder).toContain("setPointerCapture");
    expect(builder).toContain("kelik-touch-ghost");
    // Press-and-hold for palette/rows so scrolling still works.
    expect(builder).toContain("setTimeout(begin, 240)");
    expect(builder).toContain("press and hold, then drag");
    // Canvas drop + click suppression after a touch drag.
    expect(builder).toContain("canvasPointerDrop");
    expect(builder).toContain("suppressClick");
    // Mouse HTML5 drag path is untouched.
    expect(builder).toContain('addEventListener("dragstart"');
  });

  it("CSS keeps scroll vs drag surfaces apart", () => {
    expect(css).toContain(".block-btn { touch-action: pan-y; }");
    expect(css).toContain(".drag-handle { touch-action: none;");
    expect(css).toContain(".kelik-touch-ghost");
  });
});

describe("URL import smoke: real-world HTML", () => {
  const BASE_PAGE = `PAGE "T"
HEAD
    TITLE "T"
    DESCRIPTION "d"
END HEAD
BODY
    MAIN
        SECTION
            H1 "Hi"
        END SECTION
    END MAIN
END BODY
END PAGE
`;

  function importAndCompile(html: string) {
    const extracted = extractPage(html, "https://example.com/page/");
    const filled = fillPageSource(BASE_PAGE, importedPageFill(extracted), {});
    const result = compile(filled.source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return extracted;
  }

  it("unclosed heading/paragraph/list items still extract", () => {
    const extracted = importAndCompile(
      `<html><head><title>Acme</title></head><body><h1>Acme Plumbing` +
      `<p>We fix leaks and boilers across Leeds, same day.` +
      `<p>Call us for a free quote today.` +
      `<ul><li>Boiler repair<li>Leak detection</ul></body></html>`,
    );
    expect(extracted.blocks).toContainEqual(
      { kind: "heading", level: 1, text: "Acme Plumbing" },
    );
    expect(extracted.blocks).toContainEqual(
      { kind: "list", items: ["Boiler repair", "Leak detection"] },
    );
  });

  it("div-soup text imports instead of claiming JavaScript-only", () => {
    const extracted = importAndCompile(
      `<html><head><title>Acme</title></head><body><div class="hero">` +
      `<div class="h">Acme Plumbing</div>` +
      `<div>We fix leaks and boilers across Leeds, same day, seven days a week.</div>` +
      `<div>Boiler repair, servicing and new installations by local engineers.</div>` +
      `</div></body></html>`,
    );
    expect(extracted.blocks[0]).toEqual(
      { kind: "heading", level: 1, text: "Acme Plumbing" },
    );
    expect(extracted.blocks.length).toBeGreaterThanOrEqual(3);
  });

  it("picture/source and lazy data-src images are kept, placeholders dropped", () => {
    const extracted = importAndCompile(
      `<html><head><title>Acme</title></head><body><h1>Acme</h1>` +
      `<p>We fix leaks and boilers across Leeds, same day.</p>` +
      `<picture><source srcset="/img/hero-400.webp 400w, /img/hero-1200.webp 1200w">` +
      `<img src="data:image/gif;base64,R0lGOD" alt="Engineer at work"></picture>` +
      `<img src="/img/placeholder.gif" data-src="/img/real.jpg" alt="Real photo">` +
      `</body></html>`,
    );
    const images = extracted.blocks.filter((b) => b.kind === "image");
    expect(images).toContainEqual({
      kind: "image",
      src: "https://example.com/img/hero-1200.webp",
      alt: "Engineer at work",
    });
    expect(images).toContainEqual({
      kind: "image", src: "https://example.com/img/real.jpg", alt: "Real photo",
    });
  });

  it("<base href> re-roots relative links and images", () => {
    const extracted = importAndCompile(
      `<html><head><title>Acme</title><base href="https://cdn.example.com/site/"></head>` +
      `<body><h1>Acme</h1><p>We fix leaks and boilers across Leeds, same day.</p>` +
      `<img src="hero.jpg" alt="Hero"><a class="btn" href="book">Book now</a></body></html>`,
    );
    expect(extracted.blocks).toContainEqual({
      kind: "image", src: "https://cdn.example.com/site/hero.jpg", alt: "Hero",
    });
    expect(extracted.blocks).toContainEqual({
      kind: "link", text: "Book now",
      url: "https://cdn.example.com/site/book", button: true,
    });
  });

  it("pricing tables keep their rows and prices", () => {
    const extracted = importAndCompile(
      `<html><head><title>Acme</title></head><body><h1>Prices</h1>` +
      `<p>Our fixed prices, no surprises.</p>` +
      `<table><tr><th>Service</th><th>Price</th></tr>` +
      `<tr><td>Boiler service</td><td>£80</td></tr>` +
      `<tr><td>Leak repair</td><td>£120</td></tr></table></body></html>`,
    );
    expect(extracted.blocks).toContainEqual({
      kind: "list",
      items: ["Service — Price", "Boiler service — £80", "Leak repair — £120"],
    });
  });

  it("hosted import mirrors lists/tables/picture/base/div-soup", () => {
    const app = readFileSync("studio/app.js", "utf8");
    expect(app).toContain('"h1,h2,h3,p,li,blockquote,tr,img,a[href]"');
    expect(app).toContain('querySelector("base[href]")');
    expect(app).toContain('closest("picture")');
    expect(app).toContain("data-lazy-src");
    expect(app).toContain("Div-soup pages");
  });
});
