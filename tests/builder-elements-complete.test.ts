/**
 * Builder element completeness (Zain: "Builder elements saray dalo,
 * kam hain"): the palette audit against a complete builder set —
 * layout / text / media / interactive / commerce / content /
 * social / embed / header-footer — found these missing and they
 * were added on constructs the engine already supports honestly:
 * map (MAPADDRESS embed), icon, link, divider-with-label, team,
 * testimonials, content carousel, modal dialog (button-opened, no
 * auto triggers), alert, breadcrumb, opening hours (live
 * open/closed), newsletter, logo strip, steps, timeline, single
 * product (cart + checkout), back-to-top and mobile call bar
 * (page overlays), plus header/footer items heading, link, phone,
 * email, divider, spacer and copyright.
 *
 * Every block inserts as one block, compiles with zero errors and
 * no new warnings on html AND canvas, nests into a container where
 * the language allows it (top-level-only blocks refuse with the
 * reason), and takes class / id / element CSS through the same
 * Builder paths as every other block. Both Studios share this
 * palette (hosted studio/lib + editor API), so parity is by
 * construction; the header/footer UI file is byte-identical in
 * both Studios and is asserted so here.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  BLOCK_PALETTE,
  TOP_LEVEL_ONLY_BLOCKS,
  addBlock,
  addBlockIntoContainer,
  builderBlock,
  listBlocks,
} from "../src/builder/kelik-builder.js";
import {
  applyElementCss,
  blankPageSource,
  setElementClasses,
  setElementId,
} from "../src/builder/studio-core.js";
import {
  CHROME_ITEMS,
  applyHeaderFooterDesign,
  defaultHeaderFooterDesign,
  newChromeItem,
  validateHeaderFooterDesign,
  type ChromeItemKind,
} from "../src/studio/header-footer-builder.js";

const NEW_IDS = [
  "map",
  "icon",
  "link",
  "divider",
  "team",
  "testimonials",
  "content-carousel",
  "modal",
  "alert",
  "breadcrumb",
  "opening-hours",
  "newsletter",
  "logo-strip",
  "steps",
  "timeline",
  "product",
  "back-to-top",
  "call-bar",
] as const;

const BASE = blankPageSource("Builder Elements Test");
const baseWarnings = compile(BASE).diagnostics
  .filter((d) => d.severity === "warning")
  .map((d) => d.code);

function errorsOf(source: string, target: "html" | "canvas" = "html") {
  return compile(source, { target }).diagnostics
    .filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);
}

describe("builder elements completeness", () => {
  it("palette covers the complete element set, each id once", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The full audit set: layout, text, media, interactive,
    // commerce, content, social/share, embed/html/code.
    for (const id of [
      "section", "container", "columns", "separator", "divider", "spacer",
      "heading", "text", "list", "quote",
      "image", "gallery", "video", "audio", "map", "icon",
      "button", "link", "form", "search", "tabs", "accordion", "modal",
      "popup", "countdown", "progress-bar", "counter",
      "product", "product-grid", "shop", "pricing",
      "slider", "content-carousel", "testimonial", "testimonials",
      "google-reviews", "team", "faq", "latest-posts", "query-posts",
      "social-links", "share-buttons", "embed", "custom-code", "code",
      "navigation", "site-identity",
      ...NEW_IDS,
    ]) {
      expect(ids, id).toContain(id);
    }
  });

  it("each new block inserts as one block, zero errors, no new warnings (html + canvas)", () => {
    for (const id of NEW_IDS) {
      const { source } = addBlock(BASE, id);
      expect(listBlocks(source), id).toHaveLength(listBlocks(BASE).length + 1);
      expect(errorsOf(source), id).toEqual([]);
      expect(errorsOf(source, "canvas"), `${id} canvas`).toEqual([]);
      const warnings = compile(source).diagnostics
        .filter((d) => d.severity === "warning")
        .map((d) => d.code)
        .filter((code) => !baseWarnings.includes(code));
      expect(warnings, `${id} warnings`).toEqual([]);
    }
  });

  it("compiled output carries the real feature, not a placeholder shell", () => {
    const htmlOf = (id: string) => compile(addBlock(BASE, id).source).html ?? "";
    expect(htmlOf("map")).toContain("google.com/maps?q=");
    expect(htmlOf("icon")).toContain("k-soc");
    expect(htmlOf("icon")).toContain('aria-label="Call us"');
    expect(htmlOf("content-carousel")).toContain("car-slide");
    expect(htmlOf("modal")).toContain("Dialog heading");
    expect(htmlOf("opening-hours")).toContain("Open now");
    expect(htmlOf("product").toLowerCase()).toContain("checkout");
    expect(htmlOf("call-bar")).toContain('class="callbar"');
    expect(htmlOf("back-to-top").toLowerCase()).toContain("back to top");
    expect(htmlOf("team")).toContain("Meet the team");
    expect(htmlOf("newsletter")).toContain("Newsletter email");
  });

  it("nestable blocks drop into a container; top-level-only blocks refuse with the reason", () => {
    for (const id of NEW_IDS) {
      if (TOP_LEVEL_ONLY_BLOCKS.has(id)) {
        expect(
          () => addBlockIntoContainer(BASE, id, { section: 0, path: "self" }),
          id,
        ).toThrow(/sits on the page itself/);
      } else {
        const nested = addBlockIntoContainer(BASE, id, { section: 0, path: "self" });
        expect(errorsOf(nested), `${id} nested`).toEqual([]);
      }
    }
    expect([...TOP_LEVEL_ONLY_BLOCKS].sort()).toEqual(["back-to-top", "call-bar", "map"]);
  });

  it("class, id and element CSS apply to new blocks like any other", () => {
    for (const id of NEW_IDS) {
      const { source, index } = addBlock(BASE, id);
      const classed = setElementClasses(source, index, "self", "my-element");
      expect(classed, id).toContain('CLASS "my-element"');
      const withId = setElementId(classed, index, "self", `el-${id}`);
      expect(withId, id).toContain(`ID "el-${id}"`);
      const styled = applyElementCss(withId, index, "color: #123456");
      expect(errorsOf(styled), `${id} styled`).toEqual([]);
      expect(compile(styled).html ?? "", id).toContain("my-element");
    }
  });

  it("inserting a second modal/newsletter mints unique ids and field names", () => {
    for (const id of ["modal", "newsletter"]) {
      const once = addBlock(BASE, id).source;
      const twice = addBlock(once, id).source;
      expect(errorsOf(twice), id).toEqual([]);
    }
  });

  it("every new block has a name, description and known category", () => {
    for (const id of NEW_IDS) {
      const def = builderBlock(id);
      expect(def.name.length, id).toBeGreaterThan(2);
      expect(def.description.length, id).toBeGreaterThan(10);
      expect(["Content", "Layout", "Media", "Commerce", "Engagement"]).toContain(def.category);
    }
  });
});


const LAYOUT_SOURCE = [
  'LAYOUT "main"', "", "HEAD", '    LANGUAGE "English"', "END HEAD", "",
  "BODY", "    HEADER", '        P "old"', "    END",
  "    MAIN", '        SLOT "content"', "    END",
  "    FOOTER", '        P "old"', "    END",
  "END BODY", "", "END LAYOUT", "",
].join("\n");

function compileWithLayout(layout: string) {
  const page = 'PAGE "Home"\nHEAD\n    TITLE "Home"\nEND HEAD\nLAYOUT "main"\nBODY\n    H1 "Home"\n    P "Hello"\nEND BODY\nEND PAGE\n';
  return compile(page, {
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
        { file: "about.kelik", path: "about.html", label: "About" },
      ],
    },
  });
}

describe("header/footer builder items", () => {
  const NEW_KINDS: ChromeItemKind[] = [
    "heading", "link", "phone", "email", "divider", "spacer", "copyright",
  ];

  it("palette offers every chrome item kind once", () => {
    const kinds = CHROME_ITEMS.map((i) => i.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const kind of [
      "logo", "menu", "search", "cart", "social", "button", "text", "image",
      ...NEW_KINDS,
    ] as ChromeItemKind[]) {
      expect(kinds, kind).toContain(kind);
    }
  });

  it("new items render into the layout and the page compiles", () => {
    const design = defaultHeaderFooterDesign("Demo Site");
    design.footer.columns[1]?.items.push(
      ...NEW_KINDS.map((kind) => newChromeItem(kind, "Demo Site")),
    );
    design.header.columns[2]?.items.push(newChromeItem("phone", "Demo Site"));
    expect(validateHeaderFooterDesign(design)).toEqual([]);
    const layout = LAYOUT_SOURCE;
    const applied = applyHeaderFooterDesign(layout, design);
    expect(applied).toContain('H3 "Quick links"');
    expect(applied).toContain('URL "tel:+447000000000"');
    expect(applied).toContain('URL "mailto:hello@example.com"');
    expect(applied).toContain("© Demo Site. All rights reserved.");
    const result = compileWithLayout(applied);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html ?? "";
    expect(html).toContain("Quick links");
    expect(html).toContain("tel:+447000000000");
  });

  it("link/phone/email without an address are refused by validation", () => {
    for (const kind of ["link", "phone", "email"] as ChromeItemKind[]) {
      const design = defaultHeaderFooterDesign("Demo Site");
      const item = newChromeItem(kind, "Demo Site");
      item.url = "";
      design.footer.columns[0]?.items.push(item);
      expect(validateHeaderFooterDesign(design).join(" "), kind).toContain("needs a link address");
    }
  });

  it("class/id/custom CSS land on new chrome items", () => {
    const design = defaultHeaderFooterDesign("Demo Site");
    const heading = newChromeItem("heading", "Demo Site");
    heading.className = "foot-heading";
    heading.htmlId = "foot-links";
    heading.customCss = "color: #123456";
    const divider = newChromeItem("divider", "Demo Site");
    divider.className = "foot-rule";
    design.footer.columns[1]?.items.push(heading, divider);
    expect(validateHeaderFooterDesign(design)).toEqual([]);
    const layout = applyHeaderFooterDesign(LAYOUT_SOURCE, design);
    expect(layout).toContain('CLASS "foot-heading"');
    expect(layout).toContain('ID "foot-links"');
    expect(layout).toContain('CLASS "foot-rule"');
    expect(
      compileWithLayout(layout).diagnostics.filter((d) => d.severity === "error"),
    ).toEqual([]);
  });

  it("hosted and editor header/footer UI files stay byte-identical", () => {
    const hosted = readFileSync(new URL("../studio/header-footer-builder-ui.js", import.meta.url), "utf8");
    const editor = readFileSync(new URL("../editor/ui/header-footer-builder-ui.js", import.meta.url), "utf8");
    expect(editor).toBe(hosted);
    for (const kind of NEW_KINDS) expect(hosted).toContain(`["${kind}"`);
  });
});
