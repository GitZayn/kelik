import { describe, expect, it } from "vitest";
import {
  CSS_PANEL_GROUPS,
  applyCssPanelProps,
  applyCustomCss,
  applyElementCss,
  compile,
  getSectionStyleProps,
  readElementCss,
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
END BODY
END PAGE
`;

const errors = (src: string) =>
  compile(src).diagnostics.filter((d) => d.severity === "error");

describe("Builder CSS panel (3.20.9)", () => {
  it("panel covers spacing, typography, colours, size, border, effects", () => {
    const groups = CSS_PANEL_GROUPS.map((g) => g.id);
    expect(groups).toEqual(["spacing", "typography", "colours", "background", "size", "flex", "border", "effects", "motion", "position"]);
    const props = CSS_PANEL_GROUPS.flatMap((g) => g.fields.map((f) => f.prop));
    for (const p of ["PADDING", "MARGIN", "FONT", "SIZE", "WEIGHT", "LINEHEIGHT", "COLOR", "BACKGROUND", "WIDTH", "MAXWIDTH", "HEIGHT", "GAP", "DISPLAY", "BORDER", "RADIUS", "SHADOW", "OPACITY", "ZINDEX", "REVEAL", "TRANSITION", "SCALE", "ROTATE", "TRANSLATEX", "TRANSLATEY", "CURSOR", "REVEALDURATION", "REVEALDELAY", "PLACEMENT", "OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM"]) {
      expect(props).toContain(p);
    }
  });

  it("desktop values write instance props and compile to CSS", () => {
    const next = applyCssPanelProps(SRC, 0, {
      PADDING: "64px 24px", MARGIN: "0px auto", SIZE: "20px", WEIGHT: "700",
      BACKGROUND: "#0B3D66", COLOR: "#FFFFFF", RADIUS: "16px", SHADOW: "soft",
      MAXWIDTH: "1100px", OPACITY: "0.95", ZINDEX: "2",
    });
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    expect(html).toContain("padding:64px 24px");
    expect(html).toContain("max-width:1100px");
    expect(html).toContain("opacity:0.95");
    expect(getSectionStyleProps(next, 0).base.PADDING).toBe("64px 24px");
  });

  it("tablet, mobile and hover values are independent per device", () => {
    let next = applyCssPanelProps(SRC, 0, { PADDING: "64px 24px" }, "desktop");
    next = applyCssPanelProps(next, 0, { PADDING: "40px 20px" }, "tablet");
    next = applyCssPanelProps(next, 0, { PADDING: "24px 16px", SIZE: "16px" }, "mobile");
    next = applyCssPanelProps(next, 0, { BACKGROUND: "#123456" }, "hover");
    const sp = getSectionStyleProps(next, 0);
    expect(sp.base.PADDING).toBe("64px 24px");
    expect(sp.tablet.PADDING).toBe("40px 20px");
    expect(sp.mobile.PADDING).toBe("24px 16px");
    expect(sp.hover.BACKGROUND).toBe("#123456");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    expect(html).toContain("40px 20px");
    expect(html).toContain("24px 16px");
  });

  it("clearing a value removes it for that device only", () => {
    let next = applyCssPanelProps(SRC, 0, { PADDING: "64px" }, "desktop");
    next = applyCssPanelProps(next, 0, { PADDING: "24px" }, "mobile");
    next = applyCssPanelProps(next, 0, { PADDING: "" }, "mobile");
    const sp = getSectionStyleProps(next, 0);
    expect(sp.base.PADDING).toBe("64px");
    expect(sp.mobile.PADDING).toBeUndefined();
  });

  it("unknown controls and unsafe values are refused", () => {
    expect(() => applyCssPanelProps(SRC, 0, { POSITION: "fixed" })).toThrow(/not a CSS panel control/);
    expect(() => applyCssPanelProps(SRC, 0, { COLOR: "red; } body { display:none" })).toThrow(/Unsafe/);
  });

  it("per-element custom CSS: declarations only, per device, read back", () => {
    let next = applyElementCss(SRC, 0, "color: #123456; letter-spacing: 1px;", "desktop");
    next = applyElementCss(next, 0, "padding: 12px;", "mobile");
    expect(readElementCss(next, 0, "desktop")).toContain("color: #123456;");
    expect(readElementCss(next, 0, "mobile")).toContain("padding: 12px;");
    expect(errors(next)).toEqual([]);
    expect(() => applyElementCss(SRC, 0, ".x { color: red; }")).toThrow(/declarations only/);
    expect(() => applyElementCss(SRC, 0, "color: red !important;")).toThrow(/!important/);
    expect(applyElementCss(SRC, 0, "position: fixed; top: 0;")).toContain("PLACEMENT");
    expect(() => applyElementCss(SRC, 0, "float: left;")).toThrow(/not supported/);
  });

  it("page custom CSS accepts the wider property set", () => {
    const next = applyCustomCss(SRC, ".my-box { margin-top: 24px; font-family: Arial; max-width: 900px; box-shadow: soft; opacity: 0.9; }");
    expect(next).toContain("MARGINTOP");
    expect(next).toContain("MAXWIDTH");
  });
});

import { copySection, listNavigator, pasteSection } from "../src/index.js";

describe("Navigator + copy/paste (parity batch 1)", () => {
  it("navigator lists blocks with nested elements", () => {
    const nav = listNavigator(SRC);
    expect(nav).toHaveLength(1);
    expect(nav[0].kind).toBe("SECTION");
    expect(nav[0].children.map((c) => c.kind)).toEqual(["H1", "P"]);
    expect(nav[0].children[0].label).toContain("Hello");
  });

  it("copy then paste duplicates the block as source, cross-page", () => {
    const fragment = copySection(SRC, 0);
    expect(fragment).toContain("SECTION");
    expect(fragment).toContain("Hello");
    const pasted = pasteSection(SRC, fragment, 1);
    expect(listNavigator(pasted)).toHaveLength(2);
    expect(errors(pasted)).toEqual([]);
    expect(() => pasteSection(SRC, "  ", 0)).toThrow(/Nothing to paste/);
  });
});
