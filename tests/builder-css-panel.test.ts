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

  it("element custom CSS visibly wins over instance props (no inline override)", () => {
    const styled = `PAGE "T"
HEAD
    TITLE "T"
END HEAD
BODY
    SECTION
        BACKGROUND "#0B3D66"
        COLOR "#FFFFFF"
        PADDING "64px 24px"
        H1 "Hello"
        P "World"
    END SECTION
END BODY
END PAGE
`;
    const next = applyElementCss(styled, 0, "color: #FF0000; background: #111111;", "desktop");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    // The custom declarations are the compiled winner…
    expect(html).toContain(".studio-0{color:#FF0000;background:#111111}");
    // …with no inline style left to shadow them, while the
    // non-conflicting instance prop stays inline and untouched.
    expect(html).toContain('style="padding:64px 24px"');
    expect(html).not.toContain("color:#FFFFFF");
    expect(html).not.toContain("background:#0B3D66");
    expect(getSectionStyleProps(next, 0).base.COLOR).toBe("#FF0000");
    expect(getSectionStyleProps(next, 0).base.PADDING).toBe("64px 24px");
  });

  it("mobile element CSS wins on mobile, desktop instance value preserved", () => {
    const styled = SRC.replace('    SECTION\n', '    SECTION\n        COLOR "#0B3D66"\n        PADDING "64px 24px"\n');
    const next = applyElementCss(styled, 0, "color: #FF0000;", "mobile");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    // Desktop colour moved into the class base (still applies)…
    expect(html).toContain(".studio-0{color:#0B3D66}");
    // …the mobile variant is emitted after it under the media query…
    expect(html).toMatch(/@media\(max-width:760px\)\{[^}]*\.studio-0\{color:#FF0000\}/);
    // …and no inline colour remains to shadow either rule.
    expect(html).not.toContain('style="color:');
    expect(html).toContain("padding:64px 24px");
    const sp = getSectionStyleProps(next, 0);
    expect(sp.base.COLOR).toBe("#0B3D66");
    expect(sp.mobile.COLOR).toBe("#FF0000");
  });

  it("shorthand/longhand conflicts: custom side wins, other sides kept", () => {
    const styled = SRC.replace('    SECTION\n', '    SECTION\n        PADDING "64px 24px"\n');
    const next = applyElementCss(styled, 0, "padding-top: 12px;", "desktop");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    // Longhand emitted after the moved shorthand, so it wins for
    // the top side while 64px/24px still cover the other sides.
    expect(html).toContain(".studio-0{padding:64px 24px;padding-top:12px}");
    expect(html).not.toContain('style="padding:');

    const sided = SRC.replace('    SECTION\n', '    SECTION\n        PADDINGTOP "99px"\n');
    const shorthand = applyElementCss(sided, 0, "padding: 12px;", "desktop");
    expect(errors(shorthand)).toEqual([]);
    const out = compile(shorthand).html;
    expect(out).toContain(".studio-0{padding-top:99px;padding:12px}");
    expect(out).not.toContain("padding-top:99px\"");
  });

  it("nested element custom CSS wins over its own instance props only", () => {
    let next = applyCssPanelProps(SRC, 0, { COLOR: "#0B3D66", SIZE: "44px" }, "desktop", "0");
    next = applyElementCss(next, 0, "color: #FF0000;", "desktop", "0");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    expect(html).toContain("color:#FF0000");
    expect(html).not.toContain("color:#0B3D66");
    expect(html).toContain("font-size:44px");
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
