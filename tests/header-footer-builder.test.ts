/**
 * Header Builder + Footer Builder (Zain, 2026-12-13): the owner
 * designs their own custom header/footer — drag logo/menu/search/
 * cart/social/button/text/image into columns, sticky/transparent,
 * colours/spacing, mobile hamburger settings — written into the
 * shared layout so every page carries it. Theme = starting point.
 */
import { describe, expect, it } from "vitest";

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
