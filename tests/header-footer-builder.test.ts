/**
 * Header Builder + Footer Builder (Zain, 2026-12-13): the owner
 * designs their own custom header/footer — drag logo/menu/search/
 * cart/social/button/text/image into columns, sticky/transparent,
 * colours/spacing, mobile hamburger settings — written into the
 * shared layout so every page carries it. Theme = starting point.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";
import { generateSite, type Brief } from "../src/engine/index.js";

import { compile } from "../src/compiler.js";
import {
  applyHeaderFooterDesign,
  defaultHeaderFooterDesign,
  designFromTheme,
  layoutFromDesign,
  newChromeItem,
  validateHeaderFooterDesign,
} from "../src/studio/header-footer-builder.js";

function page(title: string, body: string): string {
  return `PAGE "${title}"\nHEAD\n    TITLE "${title}"\nEND HEAD\nLAYOUT "main"\nBODY\n    H1 "${title}"\n    P "${body}"\nEND BODY\nEND PAGE\n`;
}

describe("header/footer builder model", () => {
  it("default design has logo, menu, button header and column footer", () => {
    const design = defaultHeaderFooterDesign("Acme Driving");
    const kinds = design.header.columns.flatMap((c) => c.items.map((i) => i.kind));
    expect(kinds).toEqual(["logo", "menu", "button"]);
    expect(design.footer.columns.length).toBe(3);
    expect(validateHeaderFooterDesign(design)).toEqual([]);
  });

  it("theme is only a starting point — colours carried, owner edits win", () => {
    const design = designFromTheme(
      { headerBackground: "#111111", footerBackground: "#222222", sticky: false },
      "Acme",
    );
    expect(design.header.background).toBe("#111111");
    expect(design.footer.background).toBe("#222222");
    expect(design.header.sticky).toBe(false);
    design.header.background = "#FF0000";
    expect(layoutFromDesign(design, "Acme")).toContain('BACKGROUND "#FF0000"');
  });

  it("custom design with every item kind compiles and appears on every page", () => {
    const design = defaultHeaderFooterDesign("Acme Driving");
    design.header.transparent = true;
    design.header.columns = [
      { id: "c1", items: [{ ...newChromeItem("logo", "Acme Driving"), src: "assets/logo.svg" }] },
      { id: "c2", items: [newChromeItem("menu"), newChromeItem("search")] },
      { id: "c3", items: [
        newChromeItem("cart"),
        { ...newChromeItem("social"), text: "Instagram", url: "https://instagram.com/acme" },
        { ...newChromeItem("button"), text: "Book now", url: "contact.html" },
        { ...newChromeItem("text"), text: "Call 01234 567890" },
        { ...newChromeItem("image"), src: "assets/badge.svg", alt: "Approved instructor" },
      ] },
    ];
    design.footer.columns = [
      { id: "f1", items: [{ ...newChromeItem("text"), text: "Acme Driving, Leeds" }] },
      { id: "f2", items: [newChromeItem("menu")] },
      { id: "f3", items: [newChromeItem("social")] },
      { id: "f4", items: [{ ...newChromeItem("button"), text: "Enquire", url: "contact.html" }] },
    ];
    const layout = layoutFromDesign(design, "Acme Driving");
    for (const title of ["Home", "About"]) {
      const result = compile(page(title, "Hello"), {
        target: "html",
        expand: {
          defaultLayout: "main",
          resolveLayout: (name: string) =>
            name === "main" ? { source: layout, file: "layouts/main.kelik" } : null,
          pagePath: "index.html",
          pages: [
            { file: "index.kelik", path: "index.html", label: "Home" },
            { file: "shop.kelik", path: "shop.html", label: "Shop" },
            { file: "contact.kelik", path: "contact.html", label: "Contact" },
            { file: "search.kelik", path: "search.html", label: "Search" },
          ],
        },
      });
      const errors = result.diagnostics.filter((d) => d.severity === "error");
      expect(errors, JSON.stringify(errors)).toEqual([]);
      expect(result.html).toContain("Book now");
      expect(result.html).toContain("Basket");
      expect(result.html).toContain("Instagram");
      expect(result.html).toContain("Call 01234 567890");
      expect(result.html).toContain("Acme Driving, Leeds");
    }
  });

  it("applying to an existing layout preserves head, slot and call bar", () => {
    const existing = [
      `LAYOUT "main"`, ``, `HEAD`, `    LANGUAGE "English"`, `END HEAD`, ``,
      `BODY`, `    HEADER`, `        H2 "Old"`, `    END`,
      `    MAIN`, `        SLOT "content"`, `    END`,
      `    FOOTER`, `        P "Old footer"`, `    END`,
      `    CALLBAR`, `        LINK`, `            TEXT "Call"`,
      `            URL "tel:+441234567890"`, `        END`, `    END`,
      `END BODY`, ``, `END LAYOUT`, ``,
    ].join("\n");
    const design = defaultHeaderFooterDesign("New Name");
    const out = applyHeaderFooterDesign(existing, design);
    expect(out).toContain('LANGUAGE "English"');
    expect(out).toContain('SLOT "content"');
    expect(out).toContain("CALLBAR");
    expect(out).toContain("New Name");
    expect(out).not.toContain('H2 "Old"');
    expect(out).not.toContain("Old footer");
  });

  it("validation refuses unsafe links and empty images", () => {
    const design = defaultHeaderFooterDesign("Acme");
    design.header.columns[0]?.items.push(
      { ...newChromeItem("button"), url: "javascript:alert(1)" },
      { ...newChromeItem("image"), src: "" },
    );
    const problems = validateHeaderFooterDesign(design);
    expect(problems.some((p) => p.includes("unsafe"))).toBe(true);
    expect(problems.some((p) => p.includes("picture"))).toBe(true);
  });
});

describe("header/footer item Advanced: class, id, custom CSS", () => {
  it("compiles on every page with the class defined in STYLES", () => {
    const design = defaultHeaderFooterDesign("Acme");
    const logo = design.header.columns[0]!.items[0]!;
    logo.className = "my-logo";
    logo.htmlId = "site-logo";
    logo.customCss = "color: #123456; padding: 8px";
    expect(validateHeaderFooterDesign(design)).toEqual([]);
    const layout = layoutFromDesign(design, "Acme");
    expect(layout).toContain('CLASS "my-logo"');
    expect(layout).toContain('ID "site-logo"');
    expect(layout).toContain('COLOR "#123456"');
    const result = compile(page("Home", "Hello"), {
      target: "html",
      expand: {
        defaultLayout: "main",
        resolveLayout: (name: string) =>
          name === "main" ? { source: layout, file: "layouts/main.kelik" } : null,
        pagePath: "index.html",
        pages: [
          { file: "index.kelik", path: "index.html", label: "Home" },
          { file: "contact.kelik", path: "contact.html", label: "Contact" },
        ],
      },
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("my-logo");
    expect(result.html).toContain("site-logo");
  });

  it("refuses bad class/id and CSS without a class", () => {
    const design = defaultHeaderFooterDesign("Acme");
    const item = design.footer.columns[0]!.items[0]!;
    item.className = "9bad";
    item.htmlId = "also bad";
    item.customCss = "color: red !important";
    const problems = validateHeaderFooterDesign(design).join(" ");
    expect(problems).toMatch(/class name/);
    expect(problems).toMatch(/id/);
    expect(problems).toMatch(/Custom CSS/);
  });
});

function compileWithLayout(layout: string) {
  return compile(page("Home", "Hello"), {
    target: "html",
    expand: {
      tokens: { brand: "#0B57D0", accent: "#B45309", ink: "#14213D", paper: "#FFFFFF" },
      defaultLayout: "main",
      resolveLayout: (name: string) =>
        name === "main" ? { source: layout, file: "layouts/main.kelik" } : null,
      pagePath: "index.html",
      pages: [
        { file: "index.kelik", path: "index.html", label: "Home" },
        { file: "contact.kelik", path: "contact.html", label: "Contact" },
        { file: "shop.kelik", path: "shop.html", label: "Shop" },
        { file: "search.kelik", path: "search.html", label: "Search" },
      ],
    },
  });
}

function styleBlock(source: string): string {
  const m = /^STYLE$[\s\S]*?^END STYLE$/m.exec(source);
  if (!m) throw new Error("no STYLE block in fixture");
  return m[0];
}

function designWithButtonCss() {
  const design = defaultHeaderFooterDesign("New Name");
  const button = design.header.columns[2]!.items[0]!;
  button.className = "cta-btn";
  button.htmlId = "header-cta";
  button.customCss = "background: #123456; color: #FEDCBA; padding: 20px 30px";
  return design;
}

describe("applying to layouts whose STYLE block has HEADER/FOOTER rules", () => {
  it("generateSite() layout: design lands in BODY, STYLE preserved, compiles clean", () => {
    const brief: Brief = {
      name: "Aire Valley Plumbing", type: "trades",
      tagline: "Fast, reliable plumbers across Leeds",
      location: { city: "Leeds", areas: ["Headingley"] },
      contact: { phone: "0113 496 0123", email: "hello@airevalleyplumbing.co.uk" },
      services: [{ name: "Emergency callouts", description: "Burst pipes fixed day or night." }],
      hoursText: "Mon–Sat 7am–8pm",
      reviews: [{ author: "Sarah M.", text: "Within the hour.", rating: 5 }],
    };
    const generated = generateSite(brief);
    expect(generated.ok).toBe(true);
    const layout = generated.files["layouts/main.kelik"] as string;
    expect(styleBlock(layout)).toContain("HEADER");
    const out = applyHeaderFooterDesign(layout, designWithButtonCss());
    expect(out).toContain(styleBlock(layout));
    expect(out.indexOf('CLASS "cta-btn"')).toBeGreaterThan(out.indexOf("END STYLE"));
    expect(out).toContain('SLOT "content"');
    const result = compileWithLayout(out);
    const errors = result.diagnostics.filter((d) => d.severity === "error");
    expect(errors, JSON.stringify(errors)).toEqual([]);
    expect(result.html).toContain("cta-btn");
    expect(result.html).toContain("New Name");
  });

  it("template layout: design lands in BODY, STYLE preserved, compiles clean", () => {
    const layout = readFileSync(
      path.join(process.cwd(), "templates/business/layouts/main.kelik"), "utf8",
    ).replaceAll("{{project-name}}", "Acme");
    const out = applyHeaderFooterDesign(layout, designWithButtonCss());
    expect(out).toContain(styleBlock(layout));
    expect(out).toContain('SLOT "content"');
    expect(out).not.toContain("Replace this line with one sentence");
    const result = compileWithLayout(out);
    const errors = result.diagnostics.filter((d) => d.severity === "error");
    expect(errors, JSON.stringify(errors)).toEqual([]);
    expect(result.html).toContain("cta-btn");
    expect(result.html).toContain("header-cta");
  });

  it("replaces a whole old header containing nested blocks BLOCK_OPEN does not know", () => {
    const existing = [
      `LAYOUT "main"`, ``, `HEAD`, `    LANGUAGE "English"`, `END HEAD`, ``,
      `BODY`,
      `    HEADER`,
      `        ACCORDION`,
      `            ITEM "Old question"`,
      `                P "Old answer"`,
      `            END`,
      `        END`,
      `        LIST`,
      `            ITEM "Old point"`,
      `        END`,
      `    END`,
      `    MAIN`, `        SLOT "content"`, `    END`,
      `    FOOTER`, `        P "Old footer"`, `    END`,
      `END BODY`, ``, `END LAYOUT`, ``,
    ].join("\n");
    const out = applyHeaderFooterDesign(existing, defaultHeaderFooterDesign("New Name"));
    expect(out).not.toContain("Old question");
    expect(out).not.toContain("Old point");
    expect(out).not.toContain("Old footer");
    expect(out).toContain('SLOT "content"');
    expect(out).toContain("New Name");
  });

  it("re-applying edited custom CSS replaces the stale STYLES definition", () => {
    const first = applyHeaderFooterDesign(
      layoutFromDesign(defaultHeaderFooterDesign("Acme"), "Acme"),
      designWithButtonCss(),
    );
    expect(first).toContain('BACKGROUND "#123456"');
    const edited = designWithButtonCss();
    edited.header.columns[2]!.items[0]!.customCss = "background: #654321; color: #FEDCBA";
    const second = applyHeaderFooterDesign(first, edited);
    expect(second).toContain('BACKGROUND "#654321"');
    expect(second).not.toContain('BACKGROUND "#123456"');
    expect(second.match(/CLASS "cta-btn"/g)).toHaveLength(2); // definition + item
    const errors = compileWithLayout(second).diagnostics.filter((d) => d.severity === "error");
    expect(errors, JSON.stringify(errors)).toEqual([]);
  });
});

describe("button custom CSS visibly wins", () => {
  it("class/id sit on the anchor and conflicting inline props are dropped", () => {
    const layout = layoutFromDesign(designWithButtonCss(), "New Name");
    expect(layout).not.toContain('BACKGROUND "#0B6E4F"');
    expect(layout).not.toContain('PADDING "12px 22px"'); // overridden by custom CSS
    expect(layout).toContain('RADIUS "10px"'); // not overridden, kept
    const result = compileWithLayout(layout);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const anchor = /<a[^>]*>Get in touch<\/a>/.exec(result.html ?? "")?.[0] ?? "";
    expect(anchor).toContain("cta-btn");
    expect(anchor).toContain('id="header-cta"');
    expect(anchor).not.toContain("#0B6E4F");
    expect(result.html).toMatch(/\.cta-btn\{[^}]*background:#123456/);
  });

  it("a class with no custom CSS drops the default button inline styling", () => {
    const design = defaultHeaderFooterDesign("Acme");
    design.header.columns[2]!.items[0]!.className = "plain-cta";
    const layout = layoutFromDesign(design, "Acme");
    expect(layout).toContain('CLASS "plain-cta"');
    expect(layout).not.toContain('BACKGROUND "#0B6E4F"');
    expect(layout).not.toContain('PADDING "12px 22px"');
  });
});

describe("custom CSS validation names what it cannot apply", () => {
  it("unsupported property is a plain-English error naming the property", () => {
    const design = designWithButtonCss();
    design.header.columns[2]!.items[0]!.customCss = "color: #123456; text-decoration: underline";
    const problems = validateHeaderFooterDesign(design);
    expect(problems.some((p) => p.includes('"text-decoration"') && p.includes("does not support"))).toBe(true);
  });

  it("malformed declaration is named instead of silently dropped", () => {
    const design = designWithButtonCss();
    design.header.columns[2]!.items[0]!.customCss = "color #123456";
    expect(validateHeaderFooterDesign(design).join(" ")).toMatch(/could not read/);
  });

  it("Builder-parity properties validate and are written to STYLES", () => {
    const design = designWithButtonCss();
    design.header.columns[2]!.items[0]!.customCss =
      "box-shadow: 0 2px 8px rgba(0,0,0,.2); margin-top: 4px; justify-content: center; border-bottom: 2px solid #123456";
    expect(validateHeaderFooterDesign(design)).toEqual([]);
    const layout = layoutFromDesign(design, "New Name");
    expect(layout).toContain('SHADOW "0 2px 8px rgba(0,0,0,.2)"');
    expect(layout).toContain('MARGINTOP "4px"');
    expect(layout).toContain('JUSTIFY "center"');
    expect(layout).toContain('BORDERBOTTOM "2px solid #123456"');
  });
});

describe("POST header-footer-design/apply", () => {
  it("keeps className/htmlId/customCss and saves into a STYLE-rule layout", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-hf-test-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    mkdirSync(path.join(dir, "layouts"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "demo-driving", entry: "src/index.kelik", outDir: "dist", target: "html",
      layouts: { main: "layouts/main.kelik" },
      tokens: { brand: "#0B57D0", ink: "#14213D", paper: "#FFFFFF" },
      admin: true,
      pages: [
        { file: "src/index.kelik", path: "index.html", label: "Home" },
        { file: "src/contact.kelik", path: "contact.html", label: "Contact" },
      ],
    }));
    const layout = [
      `LAYOUT "main"`, `HEAD`, `    LANGUAGE "English"`, `END HEAD`,
      `STYLE`,
      `    HEADER`, `        BACKGROUND TOKEN "ink"`, `        COLOR "#FFFFFF"`, `    END`,
      `    FOOTER`, `        BACKGROUND TOKEN "ink"`, `        COLOR "#FFFFFF"`, `    END`,
      `END STYLE`,
      `BODY`,
      `    HEADER`, `        P "Old header"`, `    END`,
      `    MAIN`, `        SLOT "content"`, `    END`,
      `    FOOTER`, `        P "Old footer"`, `    END`,
      `END BODY`, `END LAYOUT`, ``,
    ].join("\n");
    writeFileSync(path.join(dir, "layouts/main.kelik"), layout);
    writeFileSync(path.join(dir, "src/index.kelik"), [
      `PAGE "Home"`, `HEAD`, `    TITLE "Demo Driving School — Home"`,
      `    DESCRIPTION "Driving lessons in Luton."`, `END HEAD`, `LAYOUT "main"`,
      `BODY`, `    MAIN`, `        H1 "Learn to drive in Luton"`,
      `        P "Patient lessons with a DVSA approved instructor."`,
      `    END`, `END BODY`, `END PAGE`, ``,
    ].join("\n"));

    writeFileSync(path.join(dir, "src/contact.kelik"), [
      `PAGE "Contact"`, `HEAD`, `    TITLE "Contact — Demo Driving School"`,
      `    DESCRIPTION "Contact the driving school."`, `END HEAD`, `LAYOUT "main"`,
      `BODY`, `    MAIN`, `        H1 "Contact us"`, `        P "Call us to book."`,
      `    END`, `END BODY`, `END PAGE`, ``,
    ].join("\n"));

    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site", siteId: "demo-driving",
      storeFor: (id) => (id === "demo-driving" ? store : null),
      listSites: () => [{ id: "demo-driving", name: "Demo Driving School" }],
      authStore: store,
    });
    const req = (method: string, pathName: string, body?: unknown, headers: Record<string, string> = {}): ApiRequest =>
      ({ method, path: pathName, headers, body, secure: false, host: "localhost:4317" });
    const setup = await api.handle(req("POST", "/api/auth/setup", {
      username: "owner", password: "velvet compass harvest 42",
      database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
    }));
    expect(setup.status).toBe(200);
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    expect(confirm.status).toBe(200);
    const auth = {
      cookie: (confirm.headers?.["set-cookie"] as string).split(";")[0] as string,
      "x-kelik-csrf": (confirm.json as { csrf: string }).csrf,
      origin: "http://localhost:4317",
    };

    const design = JSON.parse(JSON.stringify(designWithButtonCss())) as unknown;
    const saved = await api.handle(req(
      "POST", "/api/site/demo-driving/header-footer-design/apply", { design }, auth,
    ));
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
    expect((saved.json as { ok: boolean }).ok).toBe(true);
    const written = readFileSync(path.join(dir, "layouts/main.kelik"), "utf8");
    expect(written).toContain(styleBlock(layout));
    expect(written).toContain('CLASS "cta-btn"');
    expect(written).toContain('ID "header-cta"');
    expect(written).toContain('BACKGROUND "#123456"');
    expect(written).not.toContain("Old header");
    expect(written).not.toContain("Old footer");

    const bad = JSON.parse(JSON.stringify(designWithButtonCss())) as {
      header: { columns: { items: { customCss: string }[] }[] };
    };
    bad.header.columns[2]!.items[0]!.customCss = "text-decoration: underline";
    const refused = await api.handle(req(
      "POST", "/api/site/demo-driving/header-footer-design/apply", { design: bad }, auth,
    ));
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.json)).toContain("text-decoration");
    expect(readFileSync(path.join(dir, "layouts/main.kelik"), "utf8")).toBe(written);
  });
});

describe("header/footer column class/id/custom CSS", () => {
  it("column advanced fields land on the column DIV in header and footer", () => {
    const design = defaultHeaderFooterDesign("Acme Driving");
    design.header.columns[0] = {
      ...design.header.columns[0]!,
      className: "brand-col",
      htmlId: "header-brand-col",
      customCss: "background: #123456; padding: 8px",
    };
    design.footer.columns[1] = {
      ...design.footer.columns[1]!,
      className: "footer-menu-col",
      htmlId: "footer-menu-col",
      customCss: "background: #654321",
    };
    expect(validateHeaderFooterDesign(design)).toEqual([]);
    const layout = layoutFromDesign(design, "Acme Driving");
    expect(layout).toContain('CLASS "brand-col"');
    expect(layout).toContain('ID "header-brand-col"');
    expect(layout).toContain('CLASS "footer-menu-col"');
    expect(layout).toContain('BACKGROUND "#123456"');
    expect(layout).toContain('BACKGROUND "#654321"');
    const result = compile(page("Home", "Hello"), {
      target: "html",
      expand: {
        defaultLayout: "main",
        resolveLayout: (name: string) =>
          name === "main" ? { source: layout, file: "layouts/main.kelik" } : null,
      },
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('id="header-brand-col"');
    expect(result.html).toContain("brand-col");
    expect(result.html).toContain("#123456");
    expect(result.html).toContain('id="footer-menu-col"');
    expect(result.html).toContain("#654321");
  });

  it("a single styled column is wrapped so its CSS is not lost", () => {
    const design = defaultHeaderFooterDesign("Acme");
    design.header.columns = [{
      id: "only",
      items: [newChromeItem("logo", "Acme")],
      className: "only-col",
      htmlId: "only-col",
      customCss: "padding: 20px",
    }];
    const layout = layoutFromDesign(design, "Acme");
    expect(layout).toMatch(/DIV\n\s+CLASS "only-col"\n\s+ID "only-col"/);
    expect(layout).toContain('PADDING "20px"');
  });

  it("column custom CSS without a class is refused, naming the column", () => {
    const design = defaultHeaderFooterDesign("Acme");
    design.footer.columns[0] = { ...design.footer.columns[0]!, customCss: "color: red" };
    const problems = validateHeaderFooterDesign(design);
    expect(problems.some((p) => p.includes("column 1") && p.includes("class"))).toBe(true);
  });

  it("both Studios ship identical column-select UI", () => {
    const hosted = readFileSync("studio/header-footer-builder-ui.js", "utf8");
    const editor = readFileSync("editor/ui/header-footer-builder-ui.js", "utf8");
    expect(editor).toBe(hosted);
    for (const hook of [
      "data-hfb-colhead",
      "data-hfb-preview-col",
      "data-hfb-colfield",
      "hfb-column-editor",
      "selectColumn",
    ]) {
      expect(hosted, hook).toContain(hook);
    }
  });
});
