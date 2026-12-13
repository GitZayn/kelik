import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CSS_PANEL_GROUPS,
  FONT_PANEL_OPTIONS,
  applyCssPanelProps,
  applyCustomCss,
  applyElementCss,
  compile,
  getElementAttrs,
  getSectionStyleProps,
  gradientValue,
  parseGradientValue,
  readElementCss,
  roundTrip,
  setElementAttrs,
} from "../src/index.js";

const SRC = `PAGE "T"
HEAD
    TITLE "T"
END HEAD
BODY
    MAIN
        SECTION
            DISPLAY "flex"
            DIV
                ALIGNSELF "center"
                ORDER "-1"
                FLEXGROW "1"
                FLEXSHRINK "0"
                FLEXBASIS "240px"
                SKEWX "-6deg"
                SKEWY "2deg"
                FLIP "horizontal"
                MASK "linear-gradient(180deg, #000 60%, transparent)"
                CLIPPATH "polygon(0 0, 100% 0, 100% 85%, 0 100%)"
                ATTR "data-track" "hero-cta"
                ATTR "aria-describedby" "note"
                P "Hi"
            END
            IMAGE
                SOURCE "a.jpg"
                ALT "A"
                SCALE "-1 1"
                ORDER "2"
                ATTR "data-zoom" "on"
            END
        END SECTION
    END MAIN
END BODY
END PAGE
`;

const errors = (src: string) =>
  compile(src).diagnostics.filter((d) => d.severity === "error");

const withProp = (line: string) =>
  SRC.replace('P "Hi"', `P "Hi"\n            END\n            DIV\n                ${line}\n                P "x"`);

describe("style gaps: flex-item props", () => {
  it("ALIGNSELF/ORDER/FLEXGROW/FLEXSHRINK/FLEXBASIS compile to CSS", () => {
    expect(errors(SRC)).toEqual([]);
    const { html } = compile(SRC);
    expect(html).toContain("align-self:center");
    expect(html).toContain("order:-1");
    expect(html).toContain("order:2");
    expect(html).toContain("flex-grow:1");
    expect(html).toContain("flex-shrink:0");
    expect(html).toContain("flex-basis:240px");
  });

  it("invalid flex-item values are errors with the prop named", () => {
    for (const line of [
      'ALIGNSELF "middle"',
      'ORDER "1.5"',
      'ORDER "10000"',
      'FLEXGROW "-1"',
      'FLEXSHRINK "101"',
      'FLEXBASIS "wide"',
    ]) {
      const errs = errors(withProp(line));
      expect(errs.length, line).toBeGreaterThan(0);
      expect(errs[0]?.message).toContain(line.split(" ")[0]);
    }
  });

  it("flex-item props work in a STYLES class and per-device variants", () => {
    const src = SRC.replace(
      'ALIGNSELF "center"',
      'CLASS "item"',
    ).replace(
      "BODY",
      `STYLES
    CLASS "item"
        ALIGNSELF "end"
        ORDER "3"
        MOBILE
            ORDER "0"
            ALIGNSELF "stretch"
        END
    END
END STYLES
BODY`,
    );
    expect(errors(src)).toEqual([]);
    const { html } = compile(src);
    expect(html).toContain(".item{align-self:flex-end;order:3}");
    expect(html).toContain("align-self:stretch");
  });
});

describe("style gaps: mask, clip-path, skew, flip", () => {
  it("MASK and CLIPPATH compile (with the -webkit- mask twin)", () => {
    const { html } = compile(SRC);
    expect(html).toContain("mask-image:linear-gradient(180deg,#000 60%,transparent)");
    expect(html).toContain("-webkit-mask-image:linear-gradient(180deg,#000 60%,transparent)");
    expect(html).toContain("clip-path:polygon(0 0,100% 0,100% 85%,0 100%)");
  });

  it("inset/circle/ellipse clips and radial masks are accepted", () => {
    for (const line of [
      'CLIPPATH "inset(0 0 20% 0 round 16px)"',
      'CLIPPATH "circle(50% at 50% 50%)"',
      'CLIPPATH "ellipse(60% 50% at 50% 50%)"',
      'CLIPPATH "none"',
      'MASK "radial-gradient(circle, #000 40%, transparent 70%)"',
      'MASK "none"',
    ]) {
      expect(errors(withProp(line)), line).toEqual([]);
    }
  });

  it("url() masks/clips and malformed shapes are refused", () => {
    for (const line of [
      'MASK "url(mask.png)"',
      'MASK "linear-gradient(180deg, url(x), #000)"',
      'CLIPPATH "url(#clip)"',
      'CLIPPATH "polygon(0 0, 100%)"',
      'CLIPPATH "inset(0); background:red"',
    ]) {
      expect(errors(withProp(line)).length, line).toBeGreaterThan(0);
    }
  });

  it("SKEWX/SKEWY/FLIP compose into one transform; negative SCALE flips", () => {
    const { html } = compile(SRC);
    expect(html).toContain("transform:skewX(-6deg) skewY(2deg) scale(-1,1)");
    expect(html).toContain("transform:scale(-1,1)");
    for (const line of ['SKEWX "120deg"', 'SKEWY "sideways"', 'FLIP "diagonal"', 'SCALE "0"', 'SCALE "-11"']) {
      expect(errors(withProp(line)).length, line).toBeGreaterThan(0);
    }
    expect(errors(withProp('FLIP "both"'))).toEqual([]);
    expect(compile(withProp('FLIP "both"')).html).toContain("scale(-1,-1)");
  });
});

describe("style gaps: custom data-/aria attributes", () => {
  it("allowlisted ATTR lines render escaped on containers and leaves", () => {
    const { html } = compile(SRC);
    expect(html).toContain('data-track="hero-cta"');
    expect(html).toContain('aria-describedby="note"');
    expect(html).toContain('data-zoom="on"');
    const quoted = withProp('ATTR "data-note" "a \\"quoted\\" <tag>"');
    expect(errors(quoted)).toEqual([]);
    expect(compile(quoted).html).toContain('data-note="a &quot;quoted&quot; &lt;tag&gt;"');
  });

  it("non-allowlisted, reserved and duplicate attributes are errors", () => {
    for (const line of [
      'ATTR "onclick" "x"',
      'ATTR "style" "color:red"',
      'ATTR "data-kelik-form" "x"',
      'ATTR "data-reveal" "fade"',
      'ATTR "aria-label" "x"',
      'ATTR "aria-hidden" "yes"',
      'ATTR "aria-made-up" "x"',
      'ATTR "data-Bad Name" "x"',
    ]) {
      expect(errors(withProp(line)).length, line).toBeGreaterThan(0);
    }
    const dup = withProp('ATTR "data-x" "1"\n                ATTR "data-x" "2"');
    expect(errors(dup).some((d) => d.message.includes("Duplicate ATTR"))).toBe(true);
  });

  it("ATTR in STYLE or a STYLES class is refused with guidance", () => {
    const inClass = SRC.replace("BODY", `STYLES
    CLASS "c"
        ATTR "data-x" "1"
    END
END STYLES
BODY`);
    const errs = errors(inClass);
    expect(errs.some((d) => d.message.includes("belong on the element itself"))).toBe(true);
  });

  it("ATTR round-trips through the printer", () => {
    const printed = roundTrip(SRC);
    expect(printed).toContain('ATTR "data-track" "hero-cta"');
    expect(roundTrip(printed)).toBe(printed);
  });

  it("Builder model reads/writes attrs with the same allowlist", () => {
    const next = setElementAttrs(SRC, 0, "self", {
      "data-section": "hero",
      "aria-hidden": "true",
      "data-track": "",
    });
    expect(getElementAttrs(next, 0)).toEqual({
      "data-section": "hero",
      "aria-hidden": "true",
    });
    expect(errors(next)).toEqual([]);
    expect(compile(next).html).toContain('data-section="hero"');
    expect(() => setElementAttrs(SRC, 0, "self", { onclick: "x" })).toThrow(/not an allowed/);
    expect(() => setElementAttrs(SRC, 0, "self", { "aria-label": "x" })).toThrow(/ARIA label/);
  });
});

describe("style gaps: active/focus state variants in Builder", () => {
  it("panel writes hover, active and focus independently", () => {
    let next = applyCssPanelProps(SRC, 0, { BACKGROUND: "#111111" }, "hover");
    next = applyCssPanelProps(next, 0, { BACKGROUND: "#222222", SCALE: "0.98" }, "active");
    next = applyCssPanelProps(next, 0, { BACKGROUND: "#333333" }, "focus");
    const sp = getSectionStyleProps(next, 0);
    expect(sp.hover.BACKGROUND).toBe("#111111");
    expect(sp.active.BACKGROUND).toBe("#222222");
    expect(sp.focus.BACKGROUND).toBe("#333333");
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    expect(html).toContain(":hover{background:#111111}");
    expect(html).toContain(":active{");
    expect(html).toContain("background:#222222");
    expect(html).toContain(":focus-visible{background:#333333}");
    // Clearing focus leaves hover/active untouched.
    const cleared = applyCssPanelProps(next, 0, { BACKGROUND: "" }, "focus");
    expect(getSectionStyleProps(cleared, 0).focus.BACKGROUND).toBeUndefined();
    expect(getSectionStyleProps(cleared, 0).active.BACKGROUND).toBe("#222222");
  });

  it("element CSS declarations map the new properties per state", () => {
    let next = applyElementCss(SRC, 0, "align-self: center; order: 2; flex-grow: 1; clip-path: circle(50%);", "active");
    expect(readElementCss(next, 0, "active")).toContain("align-self: center;");
    expect(readElementCss(next, 0, "active")).toContain("clip-path: circle(50%);");
    expect(errors(next)).toEqual([]);
    next = applyCustomCss(SRC, ".x { flex-basis: 200px; mask-image: linear-gradient(180deg, #000, transparent); }");
    expect(next).toContain("FLEXBASIS");
    expect(next).toContain("MASK");
  });
});

describe("style gaps: gradient + font pickers (panel model)", () => {
  it("panel fields carry the new controls and picker kinds", () => {
    const fields = CSS_PANEL_GROUPS.flatMap((g) => g.fields);
    const byProp = new Map(fields.map((f) => [f.prop, f]));
    expect(byProp.get("BACKGROUND")?.kind).toBe("gradient");
    expect(byProp.get("FONT")?.kind).toBe("font");
    for (const prop of ["ALIGNSELF", "ORDER", "FLEXGROW", "FLEXSHRINK", "FLEXBASIS", "MASK", "CLIPPATH", "SKEWX", "SKEWY", "FLIP"]) {
      expect(byProp.has(prop), prop).toBe(true);
    }
    expect(FONT_PANEL_OPTIONS.length).toBeGreaterThan(5);
    expect(FONT_PANEL_OPTIONS.every((o) => o.label && o.value.includes(","))).toBe(true);
  });

  it("gradient parse/compose round-trips and refuses bad stops", () => {
    const parsed = parseGradientValue("linear-gradient(135deg, #0b3d66, #7C3AED)");
    expect(parsed).toEqual({ type: "linear", angle: 135, from: "#0B3D66", to: "#7C3AED" });
    expect(gradientValue(parsed as NonNullable<typeof parsed>))
      .toBe("linear-gradient(135deg, #0B3D66, #7C3AED)");
    expect(parseGradientValue("radial-gradient(circle, #000000, #FFFFFF)")?.type).toBe("radial");
    expect(parseGradientValue("#FFFFFF")).toBeNull();
    expect(parseGradientValue("linear-gradient(90deg, red, blue, green)")).toBeNull();
    expect(() => gradientValue({ type: "linear", angle: 0, from: "red", to: "#000000" }))
      .toThrow(/Gradient stops/);
  });

  it("picker values write through the panel and compile", () => {
    const gradient = gradientValue({ type: "linear", angle: 135, from: "#0B3D66", to: "#7C3AED" });
    const font = FONT_PANEL_OPTIONS.find((o) => o.label.startsWith("Georgia"))?.value as string;
    const next = applyCssPanelProps(SRC, 0, { BACKGROUND: gradient, FONT: font });
    expect(errors(next)).toEqual([]);
    const { html } = compile(next);
    expect(html).toContain("background:linear-gradient(135deg,#0B3D66,#7C3AED)");
    expect(html).toContain("Georgia");
    expect(getSectionStyleProps(next, 0).base.BACKGROUND).toBe(gradient);
  });
});

describe("style gaps: editor/hosted UI wiring", () => {
  const hosted = readFileSync(new URL("../studio/builder.js", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");

  it("both UIs expose active/focus, gradient + font pickers, attrs", () => {
    for (const ui of [hosted, editor]) {
      expect(ui).toContain("Pressed");
      expect(ui).toContain("Keyboard focus");
      expect(ui).toContain("Gradient");
      expect(ui).toContain("Pick a font");
      expect(ui).toContain("Custom attributes");
    }
    expect(hosted).toContain('data-target="active"');
    expect(hosted).toContain('data-target="focus"');
    expect(hosted).toContain("data-grad-from");
    expect(hosted).toContain("data-font-pick");
    expect(hosted).toContain("setElementAttrs");
    expect(editor).toContain('"active", "focus"');
    expect(editor).toContain("fontOptions");
    expect(editor).toContain('op: "attrs"');
  });
});
