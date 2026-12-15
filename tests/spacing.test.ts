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

  // Spec 3.9 spacing audit (2026-12-11): generated sites shipped
  // touching pill buttons, UA-margin rhythm, clipped footer navs
  // and wrapping callbar labels. These rules pin the fixes.
  it("body pill buttons carry separation margins", () => {
    const { html } = compile(
      page(
        "",
        '    LINK\n        TEXT "One"\n        URL "a.html"\n        BACKGROUND "#0B4F6C"\n    END\n    LINK\n        TEXT "Two"\n        URL "b.html"\n        BACKGROUND "#14213D"\n    END',
      ),
    );
    expect(html).toMatch(/main a\.pill\{[^}]*margin:0 12px 12px 0/);
  });

  it("flow spacing covers column grids, block links, list items and heading rhythm", () => {
    const { html } = compile(
      page('    SPACING "16px"', '    H2 "Head"\n    P "Body"\n    LIST\n        ITEM "A"\n        ITEM "B"\n    END'),
    );
    expect(html).toMatch(/\.cols,a\.k-link\{margin-top:0;margin-bottom:16px\}/);
    expect(html).toMatch(/h2:not\(:first-child\)\{margin-top:32px\}/);
    expect(html).toMatch(/h3:not\(:first-child\)\{margin-top:24px\}/);
    expect(html).toMatch(/li\{margin-bottom:8px\}/);
    expect(html).toMatch(/li:last-child\{margin-bottom:0\}/);
  });

  it("footer nav wraps instead of scrolling off-screen", () => {
    const { html } = compile(
      page(
        "",
        '    HEADER\n        LINK\n            TEXT "Brand"\n            URL "index.html"\n        END\n    END\n    P "Body"\n    FOOTER\n        NAV\n            LINK\n                TEXT "Home"\n                URL "index.html"\n            END\n        END\n    END',
      ),
    );
    expect(html).toMatch(/footer nav\{[^}]*display:flex[^}]*flex-wrap:wrap/);
    expect(html).toMatch(/footer nav:not\(\.k-mnav\):not\(\.callbar\)\{flex-wrap:wrap\}/);
  });

  it("callbar labels stay on one line within the reserved padding", () => {
    const { html } = compile(
      page(
        "",
        '    P "Body"\n    CALLBAR\n        LINK\n            TEXT "Call 0113 496 0123"\n            URL "tel:01134960123"\n        END\n        LINK\n            TEXT "Enquire"\n            URL "contact.html"\n        END\n    END',
      ),
    );
    expect(html).toMatch(/\.callbar a[^{]*\{[^}]*white-space:nowrap/);
    // Reserve = real bar height (incl. safe area) + 24px; the flat
    // 96px stays as the no-var()/env() fallback. See
    // tests/reveal-callbar-qa.test.ts for the full contract.
    expect(html).toContain(
      "body{padding-bottom:96px;padding-bottom:calc(var(--k-callbar-h) + 24px)}",
    );
  });

  it("form labels sit 8px above their field on a 16px rhythm", () => {
    const { html } = compile(
      page(
        "",
        '    FORM "Enquire"\n        INPUT\n            TYPE "TEXT"\n            NAME "Full Name"\n        END\n    END',
      ),
    );
    expect(html).toMatch(/form label\{[^}]*margin:16px 0 8px/);
    expect(html).toMatch(/form input\{[^}]*padding:12px/);
  });
});
