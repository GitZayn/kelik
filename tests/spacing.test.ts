/**
 * Spacing system (spec 3.9 spacing audit): SPACING flow margins must
 * not add trailing space after a container's last block (padded cards
 * stay symmetric), table header cells follow the CELL padding, and
 * the sidebar carries inset panel padding with a 32px content gap.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/index.js";

function page(style: string, body: string): string {
  return `PAGE "Spacing"
HEAD
    TITLE "Spacing"
END HEAD
STYLE
${style}
END STYLE
BODY
${body}
END BODY
END PAGE
`;
}

describe("spacing system", () => {
  it("SPACING zeroes the last block's trailing margin", () => {
    const { html } = compile(
      page('    SPACING "16px"', '    H1 "Hi"\n    P "One"\n    P "Two"'),
    );
    expect(html).toContain("margin-bottom:16px");
    expect(html).toContain(":last-child{margin-bottom:0}");
  });

  it("SPACING 0 keeps exact CSS-style spacing (no trailing margins)", () => {
    const { html } = compile(
      page('    SPACING "0px"', '    H1 "Hi"\n    P "One"'),
    );
    expect(html).toContain("margin-bottom:0px");
  });

  it("table header cells follow the CELL padding", () => {
    const { html } = compile(
      page(
        '    CELL\n        PADDING "12px 16px"\n    END',
        '    TABLE\n        ROW\n            CELL "A"\n            CELL "B"\n        END\n        ROW\n            CELL "1"\n            CELL "2"\n        END\n    END',
      ),
    );
    expect(html).toContain("th{");
    expect(html).toMatch(/th\{[^}]*padding:12px 16px/);
    expect(html).toMatch(/td\{[^}]*padding:12px 16px/);
  });

  it("sidebar defaults to inset padding and a 32px content gap", () => {
    const { html } = compile(
      page(
        "",
        '    SIDEBAR\n        LINK\n            TEXT "Home"\n            URL "index.html"\n        END\n    END\n    MAIN\n        P "Content"\n    END',
      ),
    );
    expect(html).toMatch(/aside\{[^}]*padding:24px 12px/);
    expect(html).toMatch(/aside a\{[^}]*padding:10px 12px/);
    expect(html).toContain("margin-left:282px");
  });

  it("tables scroll inside their own box on phones (no page overflow)", () => {
    const { html } = compile(
      page(
        "",
        '    TABLE\n        ROW\n            CELL "A"\n            CELL "B"\n        END\n    END',
      ),
    );
    expect(html).toContain("table{display:block;overflow-x:auto");
  });

  it("playground controls meet the 44px tap-target minimum", () => {
    const { html } = compile(
      page(
        "",
        '    PLAYGROUND\n        COMPILER "kelik-compiler.js"\n        PRESET "Hello"\n            CODE "PAGE \\"Hi\\""\n        END\n    END',
      ),
    );
    expect(html).toMatch(/\.k-pg-preset\{[^}]*min-height:44px/);
    expect(html).toMatch(/\.k-pg-download\{[^}]*min-height:44px/);
    expect(html).toContain(".k-pg-bar select,.k-pg-bar input{min-height:44px");
  });

  it("canvas header shrinks the brand to fit one line on narrow screens", () => {
    const { html } = compile(
      `PAGE "Brand"
HEAD
    TITLE "Brand"
    TARGET "canvas"
END HEAD
STYLE
    HEADER
        HEIGHT "72px"
        SIZE "22px"
    END
END STYLE
BODY
    HEADER
        H2 "A Very Long Business Name"
        NAV
            LINK
                TEXT "Home"
                URL "index.html"
            END
        END
    END
    MAIN
        P "Content"
    END
END BODY
END PAGE
`,
      { target: "canvas" },
    );
    expect(html).toContain("avail-=56");
    expect(html).toContain("effS=Math.max(12,effS*avail/bw)");
    expect(html).toContain("SZ=0");
  });

  it("SIDEBAR PADDING overrides the default panel padding", () => {
    const { html } = compile(
      page(
        '    SIDEBAR\n        PADDING "32px 16px"\n    END',
        '    SIDEBAR\n        LINK\n            TEXT "Home"\n            URL "index.html"\n        END\n    END\n    MAIN\n        P "Content"\n    END',
      ),
    );
    expect(html).toMatch(/aside\{[^}]*padding:32px 16px/);
  });
});
