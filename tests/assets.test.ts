import { mkdtemp, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  emptyManifest,
  manifestBytesFor,
  parseManifest,
  pickVariant,
  srcsetFor,
  type AssetEntry,
  type AssetManifest,
} from "../src/assets/manifest.js";
import { isProcessableImage, planVariants, sizesAttr, variantPath } from "../src/assets/plan.js";
import { processAssets, writeManifest } from "../src/assets/pipeline.js";
import { fontFaceCss, fontPreloads, googleFontsUrl, isGoogleFont, validateFontDef } from "../src/assets/fonts.js";

const entry: AssetEntry = {
  src: "images/hero.jpg",
  width: 1600,
  height: 900,
  bytes: 500_000,
  variants: [
    { src: "images/hero-960.jpg", width: 960, height: 540, format: "jpg", bytes: 90_000 },
    { src: "images/hero-480.webp", width: 480, height: 270, format: "webp", bytes: 20_000 },
    { src: "images/hero-960.webp", width: 960, height: 540, format: "webp", bytes: 60_000 },
    { src: "images/hero-480.jpg", width: 480, height: 270, format: "jpg", bytes: 30_000 },
    { src: "images/hero-1440.webp", width: 1440, height: 810, format: "webp", bytes: 120_000 },
  ],
};

describe("variantPath", () => {
  it("inserts width and swaps extension", () => {
    expect(variantPath("images/hero.jpg", 480, "webp")).toBe("images/hero-480.webp");
  });
  it("handles no extension", () => {
    expect(variantPath("images/hero", 960, "jpg")).toBe("images/hero-960.jpg");
  });
  it("strips query strings", () => {
    expect(variantPath("images/hero.jpg?v=2", 480, "webp")).toBe("images/hero-480.webp");
  });
});

describe("planVariants", () => {
  it("never upscales and scales height proportionally", () => {
    const plans = planVariants("hero.jpg", 1600, 900);
    const widths = [...new Set(plans.map((p) => p.width))];
    expect(widths).toEqual([480, 960, 1440]);
    expect(plans.find((p) => p.width === 960 && p.format === "webp")?.height).toBe(540);
    expect(plans).toHaveLength(6);
  });
  it("small image gets format conversions at intrinsic width only", () => {
    const plans = planVariants("small.png", 300, 200);
    expect(plans.map((p) => p.width)).toEqual([300, 300]);
    expect(plans.map((p) => p.format)).toEqual(["webp", "jpg"]);
    expect(plans[0]!.height).toBe(200);
  });
  it("rounds aspect height", () => {
    const plans = planVariants("odd.jpg", 1000, 333, { widths: [480], formats: ["webp"] });
    expect(plans[0]!.height).toBe(Math.round((333 * 480) / 1000));
  });
  it("excludes widths equal to intrinsic width", () => {
    const plans = planVariants("exact.jpg", 960, 540);
    expect([...new Set(plans.map((p) => p.width))]).toEqual([480]);
  });
});

describe("isProcessableImage / sizesAttr", () => {
  it("accepts raster formats, rejects svg/gif", () => {
    expect(isProcessableImage("a.JPG")).toBe(true);
    expect(isProcessableImage("a.png")).toBe(true);
    expect(isProcessableImage("a.webp")).toBe(true);
    expect(isProcessableImage("a.svg")).toBe(false);
    expect(isProcessableImage("a.gif")).toBe(false);
    expect(isProcessableImage("noext")).toBe(false);
  });
  it("sizesAttr returns the documented default", () => {
    expect(sizesAttr()).toBe("(max-width: 760px) 100vw, (max-width: 1200px) 80vw, 1140px");
  });
});

describe("srcsetFor / pickVariant", () => {
  it("sorts by width and prefers webp per width", () => {
    expect(srcsetFor(entry)).toBe("images/hero-480.webp 480w, images/hero-960.webp 960w, images/hero-1440.webp 1440w");
  });
  it("empty variants give empty srcset", () => {
    expect(srcsetFor({ ...entry, variants: [] })).toBe("");
  });
  it("pickVariant picks smallest >= needed, else largest", () => {
    expect(pickVariant(entry, 500)?.width).toBe(960);
    expect(pickVariant(entry, 480)?.width).toBe(480);
    expect(pickVariant(entry, 3000)?.width).toBe(1440);
    expect(pickVariant({ ...entry, variants: [] }, 100)).toBeNull();
  });
});

describe("manifest", () => {
  const manifest: AssetManifest = { version: 1, assets: { "images/hero.jpg": entry } };
  it("manifestBytesFor uses typical variant (<=960 closest) and ignores unknowns", () => {
    // variants <=960: 480 (webp 20000/jpg 30000) and 960 (webp 60000/jpg 90000);
    // closest to 960 not exceeding = a 960 variant; sort is stable by width so first 960 in sorted order wins
    const bytes = manifestBytesFor(manifest, ["images/hero.jpg", "missing.jpg"]);
    expect([60_000, 90_000]).toContain(bytes);
    expect(manifestBytesFor(manifest, [])).toBe(0);
  });
  it("falls back to smallest variant when all exceed 960, and to entry bytes when no variants", () => {
    const big: AssetManifest = {
      version: 1,
      assets: {
        a: { src: "a", width: 2000, height: 1000, bytes: 999, variants: [{ src: "a-1440.webp", width: 1440, height: 720, format: "webp", bytes: 111 }] },
        b: { src: "b", width: 10, height: 10, bytes: 42, variants: [] },
      },
    };
    expect(manifestBytesFor(big, ["a", "b"])).toBe(111 + 42);
  });
  it("parseManifest accepts valid JSON", () => {
    const parsed = parseManifest(JSON.stringify(manifest));
    expect(parsed?.assets["images/hero.jpg"]?.width).toBe(1600);
    expect(parseManifest(JSON.stringify(emptyManifest()))).toEqual({ version: 1, assets: {} });
  });
  it("parseManifest returns null on bad input", () => {
    expect(parseManifest("not json")).toBeNull();
    expect(parseManifest('{"version":2,"assets":{}}')).toBeNull();
    expect(parseManifest('{"version":1}')).toBeNull();
    expect(parseManifest('{"version":1,"assets":{"x":{"src":"x"}}}')).toBeNull();
    expect(parseManifest('{"version":1,"assets":{"x":{"src":"x","width":1,"height":1,"bytes":1,"variants":[{"src":"v","width":1,"height":1,"format":"gif","bytes":1}]}}}')).toBeNull();
    expect(parseManifest("[]")).toBeNull();
  });
});

describe("fonts", () => {
  it("isGoogleFont", () => {
    expect(isGoogleFont("google:Inter")).toBe(true);
    expect(isGoogleFont("fonts/inter.woff2")).toBe(false);
  });
  it("googleFontsUrl combines families sorted with weights and display=swap", () => {
    const url = googleFontsUrl([
      { family: "Roboto", source: "google:Roboto:700,400" },
      { family: "Inter", source: "google:Inter" },
      { family: "Local", source: "fonts/local.woff2" },
    ]);
    expect(url).toBe("https://fonts.googleapis.com/css2?family=Inter&family=Roboto:wght@400;700&display=swap");
  });
  it("googleFontsUrl returns null without google fonts", () => {
    expect(googleFontsUrl([{ family: "Local", source: "fonts/local.woff2" }])).toBeNull();
  });
  it("fontFaceCss emits swap + format for local fonts only", () => {
    const css = fontFaceCss([
      { family: "Inter", source: "fonts/inter.woff2", weight: "400" },
      { family: "Roboto", source: "google:Roboto" },
      { family: "Serif", source: "fonts/serif.ttf" },
    ]);
    expect(css).toContain('font-family: "Inter"');
    expect(css).toContain('format("woff2")');
    expect(css).toContain('format("truetype")');
    expect(css).toContain("font-display: swap");
    expect(css).not.toContain("Roboto");
  });
  it("fontPreloads puts woff2 first", () => {
    expect(
      fontPreloads([
        { family: "A", source: "fonts/a.ttf" },
        { family: "B", source: "fonts/b.woff2" },
        { family: "C", source: "google:Inter" },
      ]),
    ).toEqual(["fonts/b.woff2", "fonts/a.ttf"]);
  });
  it("validateFontDef catches bad defs", () => {
    expect(validateFontDef({ family: "Inter", source: "fonts/inter.woff2" })).toBeNull();
    expect(validateFontDef({ family: "Inter", source: "google:Inter:400,700" })).toBeNull();
    expect(validateFontDef({ family: "", source: "fonts/inter.woff2" })).toMatch(/family/);
    expect(validateFontDef({ family: "Inter", source: "fonts/inter.bmp" })).toMatch(/woff2/);
    expect(validateFontDef({ family: "Inter", source: "fonts/inter.woff2", weight: "950" })).toMatch(/weight/);
    expect(validateFontDef({ family: "Inter", source: "fonts/inter.woff2", weight: "variable" })).toBeNull();
    expect(validateFontDef({ family: "Inter", source: "google:" })).toMatch(/family/);
  });
});

let sharpAvailable = false;
try {
  await import("sharp");
  sharpAvailable = true;
} catch {
  sharpAvailable = false;
}

describe("pipeline", () => {
  it.skipIf(!sharpAvailable)("processes a real PNG into variants and a manifest", async () => {
    const sharp = (await import("sharp")).default;
    const base = await mkdtemp(join(tmpdir(), "kelik-assets-"));
    const out = join(base, "out");
    await mkdir(join(base, "images"), { recursive: true });
    await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 40, g: 90, b: 160 } } })
      .png()
      .toFile(join(base, "images", "hero.png"));
    await writeFile(join(base, "images", "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50"/></svg>');

    const result = await processAssets(["images/hero.png", "images/logo.svg", "https://example.com/x.jpg", "images/missing.jpg"], {
      baseDir: base,
      outDir: out,
    });

    expect(result.processed).toEqual(["images/hero.png"]);
    expect(result.skipped).toContainEqual({ src: "https://example.com/x.jpg", reason: "remote" });
    expect(result.skipped).toContainEqual({ src: "images/logo.svg", reason: "passthrough" });
    expect(result.skipped.some((s) => s.src === "images/missing.jpg")).toBe(true);

    const hero = result.manifest.assets["images/hero.png"]!;
    expect(hero.width).toBe(1600);
    expect(hero.height).toBe(900);
    expect(hero.variants).toHaveLength(6);
    for (const v of hero.variants) {
      const st = await stat(join(out, v.src));
      expect(st.size).toBe(v.bytes);
      expect(st.size).toBeGreaterThan(0);
    }
    const svg = result.manifest.assets["images/logo.svg"]!;
    expect(svg.width).toBe(100);
    expect(svg.variants).toEqual([]);
    expect(result.savedBytes).toBeGreaterThan(0);

    const manifestPath = join(out, "assets-manifest.json");
    await writeManifest(result.manifest, manifestPath);
    const text = await readFile(manifestPath, "utf8");
    expect(text.endsWith("\n")).toBe(true);
    expect(parseManifest(text)).toEqual(result.manifest);
  });

  it.skipIf(sharpAvailable)("throws a clear error when sharp is missing", async () => {
    await expect(processAssets([], { baseDir: "/tmp", outDir: "/tmp" })).rejects.toThrow(/npm install sharp/);
  });
});
