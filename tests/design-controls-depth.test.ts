import { describe, it, expect } from "vitest";
import { CSS_PANEL_GROUPS, CSS_PANEL_PROPS, applyCssPanelProps } from "../src/builder/studio-core.js";
import { compile } from "../src/index.js";

const SRC = `// kelik: 3.20
PAGE "T"
  HEAD
    TITLE "T"
  END HEAD
  BODY
    SECTION
      H2 "Prices"
      DIV
        P "Card"
      END
    END SECTION
  END BODY
END PAGE
`;

describe("design controls depth (3.20.21)", () => {
  it("panel offers per-side borders, custom shadow, min-width, text controls", () => {
    for (const p of ["BORDERTOP","BORDERBOTTOM","BORDERLEFT","BORDERRIGHT","SHADOW","RADIUS","MINWIDTH","UNDERLINE","NOWRAP","ELLIPSIS","LIFT","PADDING","MARGIN","FONT","SIZE","BACKGROUND","BACKGROUNDIMAGE"])
      expect(CSS_PANEL_PROPS.has(p), p).toBe(true);
    const shadow = CSS_PANEL_GROUPS.flatMap(g=>g.fields).find(f=>f.prop==="SHADOW");
    expect(shadow?.kind).toBe("text"); // explicit CSS shadow, not presets only
  });
  it("custom shadow + per-side border + radius compile to CSS", () => {
    const next = applyCssPanelProps(SRC, 0, {
      SHADOW: "0 10px 28px rgba(217,35,35,0.35)",
      BORDERTOP: "3px solid #D92323",
      RADIUS: "24px 24px 0px 0px",
      MINWIDTH: "200px",
    }, "desktop", "self");
    const r = compile(next);
    expect(r.diagnostics.filter(d=>d.severity==="error")).toEqual([]);
    expect(r.html).toContain("0 10px 28px");
    expect(r.html).toContain("border-top");
  });
});
