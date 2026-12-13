/**
 * Complete themes (2026-12-13): every preset is its own theme —
 * distinct hero, header, footer, homepage section order, image
 * treatment, typography, colours and shop/blog styling — not a
 * colour variant. Applying restructures the homepage into the
 * theme's section order while preserving every word/photo;
 * preview-before-apply + English risk-confirm data is exposed.
 */
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStore } from "../src/editor/store.js";
import { compilePage } from "../src/editor/publish.js";
import { contrastRatio } from "../src/proof.js";
import {
  THEME_PRESETS,
  planTheme,
  resolveThemePalette,
  themeCandidate,
  themeChromeColours,
  themeClasses,
  themeManifest,
  themeMediaBackground,
  themePreviewData,
  themeStructure,
  validateThemeManifest,
} from "../src/studio/themes.js";
import {
  activateTheme,
  createChildTheme,
  emptyThemeLibrary,
  installTheme,
  previewTheme,
  resolveTheme,
  themeActivationWarning,
} from "../src/studio/theme-library.js";

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "Demo"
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
        TEXT "Demo Studio"
        NAV
            PAGES
        END NAV
    END HEADER
    SLOT
    FOOTER
        TEXT "Demo Studio — footer"
    END FOOTER
END BODY
END LAYOUT
`;

const HOME = `PAGE "Home"
HEAD
    TITLE "Demo Studio — Home"
    DESCRIPTION "A demo site."
END HEAD
LAYOUT "main"
BODY
    MAIN
        SECTION
            CLASS "hero"
            TEXT "Welcome"
            H1 "First heading stays"
            P "Original hero copy."
            DIV
                CLASS "theme-media"
                TEXT "Generated media"
            END
        END SECTION
        SECTION
            H2 "Second heading stays"
            COLUMNS
                DIV
                    CLASS "product-card"
                    H3 "Product one"
                    P "A product."
                    TEXT "£25"
                END
                DIV
                    CLASS "post-card"
                    H3 "Post one"
                    P "A post."
                END
            END
        END SECTION
        SECTION
            CLASS "cta-band"
            H2 "Third heading stays"
            P "Call us."
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function makeStore(): LocalStore {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-themes-complete-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify({
      name: "demo-studio",
      entry: "src/index.kelik",
      outDir: "dist",
      target: "html",
      layouts: { main: "layouts/main.kelik" },
      tokens: { brand: "#0B6E4F", accent: "#B45309", paper: "#FFFFFF", ink: "#14213D" },
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }),
  );
  writeFileSync(path.join(dir, "layouts", "main.kelik"), LAYOUT);
  writeFileSync(path.join(dir, "src", "index.kelik"), HOME);
  return new LocalStore(dir);
}

function pairwiseDistinct(label: string, values: string[]): void {
  expect(new Set(values).size, `${label} must differ for every theme: ${values.join(" | ")}`).toBe(values.length);
}

describe("complete distinct themes", () => {
  it("ships exactly the six presets, each with a complete structure", () => {
    expect(THEME_PRESETS.map((p) => p.id)).toEqual([
      "editorial", "bold-commerce", "minimal-portfolio",
      "warm-local", "dark-studio", "classic-corporate",
    ]);
    for (const preset of THEME_PRESETS) {
      const st = preset.structure;
      expect(st, `${preset.id} structure`).toBeDefined();
      expect(st?.homepageSections[0]).toBe("hero");
      expect(new Set(st?.homepageSections).size).toBe(st?.homepageSections.length);
      expect(st?.homepageSections.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("every theme differs pairwise in layout, header, footer, typography and sections", () => {
    const structures = THEME_PRESETS.map((p) => themeStructure(p));
    pairwiseDistinct("hero type", structures.map((s) => s.hero.type));
    pairwiseDistinct("hero composition", structures.map((s) => s.hero.composition));
    pairwiseDistinct("header style", structures.map((s) => s.header.style));
    pairwiseDistinct("footer style", structures.map((s) => s.footer.style));
    pairwiseDistinct("homepage sections", structures.map((s) => s.homepageSections.join(">")));
    pairwiseDistinct("image treatment", structures.map((s) => s.image.treatment));
    pairwiseDistinct("image asset", structures.map((s) => `${s.image.pattern}/${s.image.gradientAngle}/${s.image.aspect}`));
    pairwiseDistinct("typography pairing", THEME_PRESETS.map((p, i) =>
      `${p.fonts.heading}|${p.fonts.body}|${structures[i]?.typography.headingTransform}|` +
      `${structures[i]?.typography.headingStyle}|${structures[i]?.typography.bodyLineHeight}|${p.headingTracking}`));
    pairwiseDistinct("palette", THEME_PRESETS.map((p) => JSON.stringify(p.palette)));
    pairwiseDistinct("layout metrics", THEME_PRESETS.map((p) => JSON.stringify(p.layout)));
    pairwiseDistinct("shop template", structures.map((s) => `${s.shop.layout}/${s.shop.cardStyle}/${s.shop.priceStyle}`));
    pairwiseDistinct("blog template", structures.map((s) => `${s.blog.layout}/${s.blog.cardStyle}/${s.blog.metaStyle}`));
    pairwiseDistinct("installed classes", THEME_PRESETS.map((p) =>
      JSON.stringify(themeClasses(p, resolveThemePalette(p.palette).palette))));
    pairwiseDistinct("header/footer colours", THEME_PRESETS.map((p) =>
      JSON.stringify(themeChromeColours(p, resolveThemePalette(p.palette).palette))));
  });

  it("image assets are bundled artwork over a gradient — no hotlinks, no invented photos", () => {
    for (const preset of THEME_PRESETS) {
      const bg = themeMediaBackground(preset, resolveThemePalette(preset.palette).palette);
      expect(bg).toContain("gradient(");
      expect(bg).not.toMatch(/https?:|url\(|data:image/);
      const media = themeClasses(preset, resolveThemePalette(preset.palette).palette)
        .find((c) => c.name === "theme-media");
      expect(media?.props.some((prop) => prop.name === "ASPECT")).toBe(true);
      // The applied homepage carries the theme's own bundled artwork.
      expect(media?.props.find((prop) => prop.name === "BACKGROUNDIMAGE")?.value)
        .toBe(`assets/theme-${preset.id}-hero.svg`);
      for (const kind of ["hero", "detail"]) {
        const art = readFileSync(`studio/themes/${preset.id}-${kind}.svg`, "utf8");
        expect(art, `${preset.id}-${kind}`).toContain("<svg");
        expect(art.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:\/\/|href=|url\(http/);
      }
    }
  });

  it("header/footer colour pairs stay readable (WCAG AA)", () => {
    for (const preset of THEME_PRESETS) {
      const palette = resolveThemePalette(preset.palette).palette;
      const chrome = themeChromeColours(preset, palette);
      expect(contrastRatio(chrome.headerFg, chrome.headerBg) ?? 0, `${preset.id} header`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(chrome.footerFg, chrome.footerBg) ?? 0, `${preset.id} footer`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("applying restructures the homepage, preserves content; preview + risk data is exposed", () => {
    const store = makeStore();
    const htmls = new Set<string>();
    for (const preset of THEME_PRESETS) {
      const plan = planTheme(store.project(), store.files(), preset);
      expect(plan.structure.hero.type).toBe(themeStructure(preset).hero.type);
      expect(plan.preview.preservesContent).toBe(true);
      expect(plan.preview.restructuresHomepage).toBe(true);
      expect(plan.preview.applyMode).toBe("restructure-homepage");
      expect(plan.preview.previewBeforeApply).toBe(true);
      expect(plan.preview.requiresRiskConfirm).toBe(true);
      expect(plan.preview.riskWarning).toMatch(/Risk warning/);
      expect(plan.preview.riskWarning).toMatch(/homepage sections are reordered/);
      expect(plan.preview.riskWarning).toMatch(/other pages are never reordered/);
      expect(plan.preview.riskWarning).not.toContain(themeStructure(preset).hero.type);
      expect(plan.preview.riskWarning).not.toContain(themeStructure(preset).header.style);
      expect(themePreviewData(preset).structure.homepageSections)
        .toEqual(themeStructure(preset).homepageSections);
      // Every content heading survives exactly once in the
      // rewritten homepage (apply restructures order, never
      // rewrites or drops content).
      for (const source of [...Object.values(plan.pageSources), ...Object.values(plan.layoutSources)]) {
        const headings = ["First heading stays", "Second heading stays", "Third heading stays"]
          .filter((h) => source.includes(h));
        for (const h of headings) {
          expect(source.split(h).length - 1, `${preset.id}: ${h} exactly once`).toBe(1);
        }
      }
      const candidate = themeCandidate(store.project(), store.files(), plan);
      const compiled = compilePage(candidate.project, candidate.files, "src/index.kelik", "index.html", "html");
      expect(compiled.hasErrors, `${preset.id}: ${JSON.stringify(compiled.diagnostics)}`).toBe(false);
      expect(compiled.html).toContain("First heading stays");
      expect(compiled.html).not.toMatch(/https?:\/\/[^"']+\.(png|jpe?g|webp)/i);
      htmls.add(compiled.html ?? "");
    }
    // Same content, six visibly different compiled sites.
    expect(htmls.size).toBe(6);
  });

  it("manifest round-trips structure and refuses a broken one", () => {
    for (const preset of THEME_PRESETS) {
      const manifest = themeManifest(preset);
      expect(manifest.structure?.hero.type).toBe(themeStructure(preset).hero.type);
      const imported = validateThemeManifest({ ...manifest, name: `${preset.name} Copy` });
      expect(imported.structure).toEqual(manifest.structure);
    }
    const broken = {
      ...themeManifest(THEME_PRESETS[0] as never),
      structure: { hero: { type: "x" } },
    };
    expect(() => validateThemeManifest(broken)).toThrow(/structure/);
  });

  it("library preview/activation carry structure; child themes can override it", () => {
    const state = emptyThemeLibrary("editorial");
    const preview = previewTheme(state, THEME_PRESETS, "dark-studio");
    // Human words only: internal structure ids never reach the screen.
    expect(preview.summary.join("\n")).toContain("Recent work");
    expect(preview.summary.join("\n")).not.toContain("split-dark-stage");
    expect(preview.summary.join("\n")).toContain("preserved");
    expect(state.activeId).toBe("editorial"); // preview never mutates
    const warning = themeActivationWarning(state, THEME_PRESETS, "dark-studio");
    expect(warning).toMatch(/Risk warning/);
    expect(warning).toContain("theme artwork");
    expect(warning).not.toContain("dark-terminal");
    expect(activateTheme(state, THEME_PRESETS, "dark-studio").ok).toBe(false);
    expect(activateTheme(state, THEME_PRESETS, "dark-studio", { confirmed: true }).ok).toBe(true);

    const installed = installTheme(state, THEME_PRESETS, {
      manifest: { ...themeManifest(THEME_PRESETS[3] as never), name: "Warm Copy" },
    });
    expect(installed.theme.structure?.hero.type).toBe("centred-welcome-card");

    const child = createChildTheme(state, THEME_PRESETS, {
      name: "Editorial Shop",
      parentId: "editorial",
      overrides: { structure: { shop: { layout: "editorial-list", columns: 4, cardStyle: "ruled-row", priceStyle: "serif-inline" } } },
    });
    const resolved = resolveTheme(child.state, THEME_PRESETS, child.child.id);
    expect(resolved.structure?.shop.columns).toBe(4);
    expect(resolved.structure?.hero.type).toBe("masthead-column");
  });
});
