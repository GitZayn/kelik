import { describe, expect, it } from "vitest";
import {
  BLOCK_PALETTE,
  addBlock,
  applyCustomCss,
  compile,
  listSiteClasses,
  readCustomCss,
  setSectionClasses,
  setSectionId,
} from "../src/index.js";

const SRC = `PAGE "T"
HEAD
    TITLE "T"
END HEAD
BODY
    SECTION
        H1 "Hello"
        P "World"
    END SECTION
    SECTION
        H2 "Second"
        LINK
            TEXT "Jump"
            URL "#about-us"
        END LINK
    END SECTION
END BODY
END PAGE
`;

describe("Builder elements, classes, ids, custom CSS", () => {
  it("palette has container, slider, tabs, accordion, custom code", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    for (const id of ["container", "slider", "tabs", "accordion", "custom-code", "heading", "text", "image", "button", "form", "gallery", "pricing", "testimonial", "product-grid"]) {
      expect(ids).toContain(id);
    }
  });

  it("slider block compiles and is editable source", () => {
    const { source } = addBlock(SRC, "slider", 1);
    expect(source).toContain("CAROUSEL");
    const { html, diagnostics } = compile(source);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toContain("slide-one");
  });

  it("user classes validated, defined in STYLES, reusable", () => {
    const next = setSectionClasses(SRC, 0, "my-box featured");
    expect(next).toContain('CLASS "my-box featured"');
    expect(listSiteClasses(next)).toContain("my-box");
    const { diagnostics } = compile(next);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(() => setSectionClasses(SRC, 0, "9bad")).toThrow(/not a valid class/);
  });

  it("id unique per page, duplicate refused, anchor works", () => {
    const withId = setSectionId(SRC, 0, "about-us");
    expect(withId).toContain('ID "about-us"');
    expect(() => setSectionId(withId, 1, "about-us")).toThrow(/already used/);
    const { html, diagnostics } = compile(withId);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toContain('id="about-us"');
    expect(html).toContain('href="#about-us"');
  });

  it("scoped custom CSS stored in source, dangerous CSS refused", () => {
    const next = applyCustomCss(SRC, ".my-box { color: #123456; padding: 24px; }");
    expect(readCustomCss(next)).toContain(".my-box");
    expect(readCustomCss(next)).toContain("#123456");
    expect(() => applyCustomCss(SRC, ".x { color: red !important; }")).toThrow(/!important/);
    expect(() => applyCustomCss(SRC, "@import url(https://evil.example/x.css);")).toThrow(/External imports/);
    expect(() => applyCustomCss(SRC, "body { color: red; }")).toThrow(/Only .class/);
  });
});
