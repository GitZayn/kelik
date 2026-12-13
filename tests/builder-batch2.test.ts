import { describe, expect, it } from "vitest";
import {
  CSS_PANEL_GROUPS,
  applyCssPanelProps,
  compile,
  getElementStyleProps,
  getElementVisibility,
  listNavigator,
  setElementClasses,
  setElementVisibility,
  spacingProps,
  spacingSides,
} from "../src/index.js";

const SRC = `PAGE "T"
HEAD
    TITLE "T"
END HEAD
BODY
    MAIN
        SECTION
            H1 "Hello world"
            P "Supporting line"
            LINK
                TEXT "Get started"
                URL "https://example.com/start"
            END
            IMAGE
                SOURCE "https://example.com/team.jpg"
                ALT "Our team"
            END
            COLUMNS
                DIV
                    H3 "Card one"
                END
                DIV
                    H3 "Card two"
                END
            END
        END SECTION
    END MAIN
END BODY
END PAGE
`;

const errors = (src: string) =>
  compile(src).diagnostics.filter((d) => d.severity === "error");
const html = (src: string) => compile(src).html ?? "";
const field = (prop: string) =>
  CSS_PANEL_GROUPS.flatMap((g) => g.fields).find((f) => f.prop === prop)!;

describe("Builder batch 2: nested element selection + styling", () => {
  it("navigator rows carry section index, node path, styleable, eye state", () => {
    const nav = listNavigator(SRC);
    expect(nav).toHaveLength(1);
    expect(nav[0].path).toBe("self");
    const kids = nav[0].children;
    expect(kids.map((k) => [k.kind, k.path])).toEqual([
      ["H1", "0"], ["P", "1"], ["LINK", "2"], ["IMAGE", "3"], ["COLUMNS", "4"],
    ]);
    expect(kids.every((k) => k.index === 0 && k.styleable)).toBe(true);
    expect(kids[0].visibility).toEqual({ desktop: true, tablet: true, mobile: true });
    expect(kids[4].children[0].children[0]).toMatchObject({ kind: "H3", path: "4.0.0" });
  });

  it("styles a nested heading per device; emitted CSS is real", () => {
    let next = applyCssPanelProps(SRC, 0, { COLOR: "#0B3D66", SIZE: "44px" }, "desktop", "0");
    next = applyCssPanelProps(next, 0, { SIZE: "30px", COLOR: "#123456" }, "mobile", "0");
    expect(errors(next)).toEqual([]);
    const sp = getElementStyleProps(next, 0, "0");
    expect(sp.base.COLOR).toBe("#0B3D66");
    expect(sp.mobile.SIZE).toBe("30px");
    const out = html(next);
    expect(out).toContain("color:#0B3D66");
    expect(out).toContain("font-size:44px");
    // Mobile variant lives in a media query class rule.
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*font-size:30px/);
    // Section itself untouched.
    expect(getElementStyleProps(next, 0, "self").base.COLOR).toBeUndefined();
  });

  it("styles nested button and image; class/id work on nested elements", () => {
    let next = applyCssPanelProps(SRC, 0, { BACKGROUND: "#F59E0B", RADIUS: "999px" }, "desktop", "2");
    next = applyCssPanelProps(next, 0, { WIDTH: "320px", RADIUS: "16px" }, "tablet", "3");
    next = setElementClasses(next, 0, "1", "lead-line");
    expect(errors(next)).toEqual([]);
    const out = html(next);
    expect(out).toContain("background:#F59E0B");
    expect(out).toMatch(/@media\(min-width:761px\) and \(max-width:1024px\)\{[^}]*width:320px/);
    expect(out).toContain("lead-line");
  });

  it("two nested elements get separate generated classes", () => {
    let next = applyCssPanelProps(SRC, 0, { SIZE: "30px" }, "mobile", "0");
    next = applyCssPanelProps(next, 0, { SIZE: "14px" }, "mobile", "1");
    expect(next).toContain("studio-0-0");
    expect(next).toContain("studio-0-1");
    expect(errors(next)).toEqual([]);
  });
});

describe("Builder batch 2: per-side spacing", () => {
  it("spacingSides expands shorthand, side props win", () => {
    const f = field("PADDING");
    expect(spacingSides({ PADDING: "48px 24px" }, f)).toEqual({
      top: "48px", right: "24px", bottom: "48px", left: "24px",
    });
    expect(spacingSides({ PADDING: "48px 24px", PADDINGTOP: "8px" }, f).top).toBe("8px");
    expect(spacingSides({}, f)).toEqual({ top: "", right: "", bottom: "", left: "" });
  });

  it("per-side padding/margin compile to per-side CSS, per device, with units", () => {
    const pad = spacingProps(field("PADDING"), { top: "64px", right: "5%", bottom: "2rem", left: "5%" });
    let next = applyCssPanelProps(SRC, 0, pad, "desktop");
    next = applyCssPanelProps(next, 0,
      spacingProps(field("MARGIN"), { top: "24px", right: "auto", bottom: "24px", left: "auto" }),
      "mobile");
    expect(errors(next)).toEqual([]);
    const out = html(next);
    expect(out).toContain("padding-top:64px");
    expect(out).toContain("padding-right:5%");
    expect(out).toContain("padding-bottom:2rem");
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*margin-top:24px/);
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*margin-left:auto/);
  });

  it("invalid per-side padding is a compile error (KL3026)", () => {
    const next = applyCssPanelProps(SRC, 0, { PADDINGTOP: "lots" }, "desktop");
    expect(errors(next).some((d) => d.code === "KL3026")).toBe(true);
  });
});

describe("Builder batch 2: background image panel", () => {
  it("desktop image + size + position + overlay compile", () => {
    const next = applyCssPanelProps(SRC, 0, {
      BACKGROUNDIMAGE: "https://example.com/hero.jpg",
      BGALT: "Team at work",
      BGSIZE: "contain",
      BGPOSITION: "50% 30%",
      OVERLAY: "dark",
      COLOR: "#FFFFFF",
    }, "desktop");
    expect(errors(next)).toEqual([]);
    const out = html(next);
    expect(out).toContain("hero.jpg");
    expect(out).toContain("background-size:contain");
    expect(out).toContain("background-position:50% 30%");
    expect(out).toContain("rgba(0,0,0,0.45)");
  });

  it("per-device background image + overlay compile into the media query", () => {
    let next = applyCssPanelProps(SRC, 0, {
      BACKGROUNDIMAGE: "https://example.com/hero.jpg", BGALT: "Hero",
    }, "desktop");
    next = applyCssPanelProps(next, 0, {
      BACKGROUNDIMAGE: "https://example.com/hero-small.jpg", OVERLAY: "light", BGSIZE: "cover",
    }, "mobile");
    expect(errors(next)).toEqual([]);
    const out = html(next);
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*background-image:linear-gradient\(rgba\(255,255,255,0\.55\),rgba\(255,255,255,0\.55\)\),url\("https:\/\/example\.com\/hero-small\.jpg"\)/);
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*background-size:cover/);
  });

  it("unsafe background URLs are refused", () => {
    expect(() => applyCssPanelProps(SRC, 0, { BACKGROUNDIMAGE: 'x.jpg" onerror="1' }))
      .toThrow(/plain image URL/);
  });
});

describe("Builder batch 2: flex/grid controls", () => {
  it("direction/justify/align/wrap/gap compile, per device", () => {
    let next = applyCssPanelProps(SRC, 0, {
      DISPLAY: "flex", DIRECTION: "column", JUSTIFY: "space-between",
      ALIGNITEMS: "center", WRAP: "true", GAP: "20px",
    }, "desktop", "4");
    next = applyCssPanelProps(next, 0, { DIRECTION: "row", JUSTIFY: "end" }, "mobile", "4");
    expect(errors(next)).toEqual([]);
    const out = html(next);
    expect(out).toContain("flex-direction:column");
    expect(out).toContain("justify-content:space-between");
    expect(out).toContain("align-items:center");
    expect(out).toContain("flex-wrap:wrap");
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*flex-direction:row/);
    expect(out).toMatch(/@media\(max-width:760px\)\{[^}]*justify-content:flex-end/);
  });

  it("column ratios compile and stack on mobile; per-device ratios override", () => {
    let next = applyCssPanelProps(SRC, 0, { RATIOS: "2fr,1fr", VALIGN: "center" }, "desktop", "4");
    expect(errors(next)).toEqual([]);
    let out = html(next);
    expect(out).toContain("grid-template-columns:2fr 1fr");
    expect(out).toContain("align-items:center");
    next = applyCssPanelProps(next, 0, { RATIOS: "1fr,1fr" }, "tablet", "4");
    expect(errors(next)).toEqual([]);
    out = html(next);
    expect(out).toMatch(/@media\(min-width:761px\) and \(max-width:1024px\)\{[^}]*grid-template-columns:1fr 1fr/);
  });

  it("invalid flex values are compile errors", () => {
    const next = applyCssPanelProps(SRC, 0, { DIRECTION: "diagonal" }, "desktop");
    expect(errors(next).length).toBeGreaterThan(0);
  });
});

describe("Builder batch 2: per-device visibility + navigator eye", () => {
  it("hide on mobile only; eye state and emitted CSS agree; show restores", () => {
    let next = setElementVisibility(SRC, 0, "2", "mobile", false);
    expect(getElementVisibility(next, 0, "2")).toEqual({ desktop: true, tablet: true, mobile: false });
    expect(listNavigator(next)[0].children[2].visibility.mobile).toBe(false);
    expect(errors(next)).toEqual([]);
    expect(html(next)).toMatch(/@media\(max-width:760px\)\{[^}]*display:none/);
    next = setElementVisibility(next, 0, "2", "mobile", true);
    expect(getElementVisibility(next, 0, "2").mobile).toBe(true);
  });

  it("hide on desktop hides everywhere; tablet hide is independent", () => {
    let next = setElementVisibility(SRC, 0, "self", "tablet", false);
    expect(getElementVisibility(next, 0, "self")).toEqual({ desktop: true, tablet: false, mobile: true });
    next = setElementVisibility(next, 0, "self", "desktop", false);
    expect(getElementVisibility(next, 0, "self")).toEqual({ desktop: false, tablet: false, mobile: false });
    expect(html(next)).toContain("display:none");
    expect(errors(next)).toEqual([]);
  });

  it("panel groups cover background + flex, spacing fields carry sides", () => {
    const groups = CSS_PANEL_GROUPS.map((g) => g.id);
    // Size first: container width is the prominent control (Zain).
    expect(groups).toEqual(["size", "spacing", "typography", "colours", "background", "flex", "border", "effects", "motion", "position"]);
    expect(field("PADDING").sides).toEqual(["PADDINGTOP", "PADDINGRIGHT", "PADDINGBOTTOM", "PADDINGLEFT"]);
    expect(field("BACKGROUNDIMAGE").kind).toBe("image");
    expect(field("RATIOS").kind).toBe("ratios");
  });
});
