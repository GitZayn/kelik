import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import {
  customFontEntry,
  inspectFontUpload,
} from "../src/studio/font-library.js";
import {
  GLOBAL_STYLES_DEFAULTS,
  applyGlobalStylesToSource,
  parseGlobalStyles,
  validateGlobalStyles,
  type GlobalStyles,
} from "../src/studio/global-styles.js";

const WOFF2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2, 3, 4]);
const PAGE = [
  'PAGE "Home"',
  "  HEAD",
  '    TITLE "Home"',
  "  END HEAD",
  "  BODY",
  "    MAIN",
  '      H1 "Hello"',
  '      P "Body text."',
  "    END MAIN",
  "  END BODY",
  "END PAGE",
  "",
].join("\n");

function styles(patch: Partial<GlobalStyles>): GlobalStyles {
  return { ...JSON.parse(JSON.stringify(GLOBAL_STYLES_DEFAULTS)), ...patch };
}

describe("custom font upload inspection", () => {
  it("derives family, weight, style and path from the file name", () => {
    const up = inspectFontUpload("MyBrand-BoldItalic.woff2", WOFF2);
    expect(up).toMatchObject({
      family: "My Brand",
      weight: 700,
      style: "italic",
      format: "woff2",
      path: "fonts/my-brand-700-italic.woff2",
    });
    expect(customFontEntry(up).source).toEqual({
      kind: "self-hosted",
      path: "fonts/my-brand-700-italic.woff2",
    });
  });

  it("refuses renamed non-fonts and extension mismatches", () => {
    expect(() => inspectFontUpload("evil.woff2", new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow(/not a real font/);
    expect(() => inspectFontUpload("brand.ttf", WOFF2)).toThrow(/really a \.woff2/);
    expect(() => inspectFontUpload("brand.zip", WOFF2)).toThrow(/\.woff2, \.woff, \.ttf or \.otf/);
  });

  it("honours explicit family and weight", () => {
    const up = inspectFontUpload("font1.woff2", WOFF2, { family: "Acme Sans", weight: 600 });
    expect(up.path).toBe("fonts/acme-sans-600.woff2");
  });
});

describe("custom + Google fonts in global styles", () => {
  it("declares uploaded fonts on the page and compiles @font-face", () => {
    const gs = styles({
      fonts: { heading: "My Brand", body: "My Brand" },
      customFonts: [
        { family: "My Brand", path: "fonts/my-brand-400.woff2", weight: 400, style: "normal" },
        { family: "My Brand", path: "fonts/my-brand-700.woff2", weight: 700, style: "normal" },
      ],
    });
    expect(validateGlobalStyles(gs)).toEqual([]);
    const { source } = applyGlobalStylesToSource(PAGE, gs);
    expect(source.match(/^FONT "My Brand"$/gm)).toHaveLength(2);
    expect(source).toContain('SOURCE "fonts/my-brand-700.woff2"');
    const again = applyGlobalStylesToSource(source, gs).source;
    expect(again.match(/^FONT "My Brand"$/gm)).toHaveLength(2);
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("@font-face");
    expect(result.html).toContain("fonts/my-brand-400.woff2");
  });

  it("loads Google fonts with their full weight range", () => {
    const gs = styles({ fonts: { heading: "Montserrat", body: "Montserrat" } });
    const { source, notes } = applyGlobalStylesToSource(PAGE, gs);
    expect(source).toContain('SOURCE "google:Montserrat:400,500,600,700,800"');
    expect(notes.join(" ")).toMatch(/Google Fonts/);
    const result = compile(source);
    expect(result.html).toContain("family=Montserrat:wght@400;500;600;700;800");
  });

  it("parses customFonts from saved state and rejects bad paths", () => {
    const parsed = parseGlobalStyles({
      customFonts: [{ family: "My Brand", path: "fonts/my-brand-400.woff2", weight: 400, style: "normal" }],
    });
    expect(parsed.customFonts).toHaveLength(1);
    const bad = styles({
      customFonts: [{ family: "X", path: "../evil.woff2", weight: 400, style: "normal" }],
    });
    expect(validateGlobalStyles(bad).join(" ")).toMatch(/fonts\/my-brand-700\.woff2/);
  });
});

describe("MAK section gaps: tick colour + new blocks", () => {
  it("MARKERCOLOR recolours check ticks", () => {
    const src = PAGE.replace(
      '      P "Body text."',
      '      LIST\n        MARKER "check"\n        MARKERCOLOR "#E91E63"\n        ITEM "One"\n      END LIST',
    );
    const result = compile(src);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("#E91E63");
  });
});
