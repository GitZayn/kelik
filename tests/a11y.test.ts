import { describe, it, expect } from "vitest";
import { parse } from "../src/parser.js";
import { a11yIssues, a11yReport, suggestContrastFix } from "../src/a11y.js";
import { contrastRatio } from "../src/proof.js";
import type { ProgramNode } from "../src/ast.js";
import type { Diagnostic } from "../src/diagnostics.js";

/** Parse (asserting the source is syntactically valid) and return the AST. */
function astOf(source: string): ProgramNode {
  const { ast, diagnostics } = parse(source);
  expect(
    diagnostics.filter((d) => d.severity === "error"),
    "test source should parse cleanly",
  ).toEqual([]);
  expect(ast).not.toBeNull();
  return ast as ProgramNode;
}

function issuesOf(source: string): Diagnostic[] {
  return a11yIssues(astOf(source));
}

function withCode(issues: Diagnostic[], code: string): Diagnostic[] {
  return issues.filter((d) => d.code === code);
}

/** Wrap body lines (and optional STYLE/STYLES blocks) in a page. */
function page(body: string, extra = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    extra,
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/** A minimal clean body: MAIN landmark + H1, so unrelated checks stay quiet. */
function mainBody(inner: string): string {
  return ["    MAIN", '        H1 "Title"', inner, "    END"].join("\n");
}

/** Apply a single-edit fix to source text (insert/replace by line+column). */
function applyFix(source: string, diagnostic: Diagnostic): string {
  const edit = diagnostic.fix?.edits[0];
  expect(edit).toBeDefined();
  const lines = source.split("\n");
  const e = edit as NonNullable<typeof edit>;
  if (e.line === e.endLine && e.column === e.endColumn) {
    // Pure insertion at a point (may contain newlines).
    const line = lines[e.line - 1] ?? "";
    const merged = line.slice(0, e.column - 1) + e.newText + line.slice(e.column - 1);
    lines.splice(e.line - 1, 1, ...merged.split("\n"));
  } else if (e.line === e.endLine) {
    const line = lines[e.line - 1] ?? "";
    lines[e.line - 1] = line.slice(0, e.column - 1) + e.newText + line.slice(e.endColumn - 1);
  } else {
    const first = (lines[e.line - 1] ?? "").slice(0, e.column - 1);
    const last = (lines[e.endLine - 1] ?? "").slice(e.endColumn - 1);
    lines.splice(e.line - 1, e.endLine - e.line + 1, ...(first + e.newText + last).split("\n"));
  }
  return lines.join("\n");
}

describe("a11y: image ALT (KL3014)", () => {
  it("reports a missing ALT as an error with an insert fix", () => {
    const source = page(
      mainBody(["        IMAGE", '            SOURCE "/a.jpg"', "        END"].join("\n")),
    );
    const issues = withCode(issuesOf(source), "KL3014");
    expect(issues).toHaveLength(1);
    const issue = issues[0] as Diagnostic;
    expect(issue.severity).toBe("error");
    expect(issue.fix?.edits).toHaveLength(1);
    expect(issue.fix?.edits[0]?.newText).toContain('ALT ""');
    expect(issue.fix?.edits[0]?.line).toBe(issue.span.line + 1);
  });

  it("the ALT fix round-trips: applying it clears KL3014", () => {
    const source = page(
      mainBody(["        IMAGE", '            SOURCE "/a.jpg"', "        END"].join("\n")),
    );
    const issue = withCode(issuesOf(source), "KL3014")[0] as Diagnostic;
    const fixed = applyFix(source, issue);
    expect(withCode(issuesOf(fixed), "KL3014")).toEqual([]);
  });

  it('accepts ALT "" (decorative) and descriptive ALT', () => {
    for (const alt of ['ALT ""', 'ALT "A red car"']) {
      const source = page(
        mainBody(["        IMAGE", '            SOURCE "/a.jpg"', `            ${alt}`, "        END"].join("\n")),
      );
      expect(withCode(issuesOf(source), "KL3014")).toEqual([]);
    }
  });

  it("reports SLIDE without ALT inside a CAROUSEL", () => {
    const source = page(
      mainBody(
        ["        CAROUSEL", "            SLIDE", '                SOURCE "/a.jpg"', "            END", "        END"].join("\n"),
      ),
    );
    const issues = withCode(issuesOf(source), "KL3014");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("SLIDE");
  });

  it("rewrites an inline IMAGE (hand-built AST) into block form with ALT", () => {
    const span = { line: 5, column: 9, endLine: 5, endColumn: 24 };
    const ast: ProgramNode = {
      kind: "Program",
      specVersion: "3.5",
      declaredVersion: null,
      span,
      page: {
        kind: "Page",
        name: "T",
        head: null,
        style: null,
        script: null,
        account: null,
        data: [],
        layout: null,
        business: null,
        styles: null,
        span,
        body: {
          kind: "Body",
          span,
          children: [
            {
              kind: "Container",
              tag: "MAIN",
              props: [],
              span,
              children: [{ kind: "Image", props: [], text: "/hero.jpg", span }],
            },
          ],
        },
      },
    };
    const issues = withCode(a11yIssues(ast), "KL3014");
    expect(issues).toHaveLength(1);
    const newText = issues[0]?.fix?.edits[0]?.newText ?? "";
    expect(newText).toContain("IMAGE");
    expect(newText).toContain('SOURCE "/hero.jpg"');
    expect(newText).toContain('ALT ""');
    expect(newText).toContain("END");
  });
});

describe("a11y: heading order (KL3050)", () => {
  it("warns when a level is skipped (H1 -> H3) and fixes the tag", () => {
    const source = page(
      ["    MAIN", '        H1 "Title"', '        H3 "Deep"', "    END"].join("\n"),
    );
    const issues = withCode(issuesOf(source), "KL3050");
    expect(issues).toHaveLength(1);
    const issue = issues[0] as Diagnostic;
    expect(issue.severity).toBe("warning");
    expect(issue.fix?.edits[0]?.newText).toBe("H2");
    expect(issue.fix?.edits[0]?.column).toBe(issue.span.column);
    expect(issue.fix?.edits[0]?.endColumn).toBe(issue.span.column + 2);
    const fixed = applyFix(source, issue);
    expect(withCode(issuesOf(fixed), "KL3050")).toEqual([]);
  });

  it("warns when the first heading is not H1", () => {
    const source = page(["    MAIN", '        H2 "Title"', "    END"].join("\n"));
    const issues = withCode(issuesOf(source), "KL3050");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.fix?.edits[0]?.newText).toBe("H1");
  });

  it("accepts a brand H2 before the page H1", () => {
    const source = page(
      ["    HEADER", '        H2 "Site name"', "    END", "    MAIN", '        H1 "Page title"', '        H2 "Section"', "    END"].join("\n"),
    );
    expect(withCode(issuesOf(source), "KL3050")).toEqual([]);
  });

  it("warns on each extra H1", () => {
    const source = page(
      ["    MAIN", '        H1 "One"', '        H2 "Sub"', '        H1 "Two"', "    END"].join("\n"),
    );
    const issues = withCode(issuesOf(source), "KL3050");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("Multiple H1");
    expect(issues[0]?.fix?.edits[0]?.newText).toBe("H2");
  });

  it("accepts a clean H1 -> H2 -> H3 -> H2 outline", () => {
    const source = page(
      ["    MAIN", '        H1 "One"', '        H2 "Two"', '        H3 "Three"', '        H2 "Four"', "    END"].join("\n"),
    );
    expect(withCode(issuesOf(source), "KL3050")).toEqual([]);
  });
});

describe("a11y: contrast (KL3051)", () => {
  it("fails light grey page text with the ratio in the message and a working fix", () => {
    const style = ["STYLE", '    COLOR "#999999"', '    BACKGROUND "#ffffff"', "END STYLE"].join("\n");
    const source = page(mainBody('        P "Hello"'), style);
    const issues = withCode(issuesOf(source), "KL3051");
    expect(issues).toHaveLength(1);
    const issue = issues[0] as Diagnostic;
    const ratio = contrastRatio("#999999", "#ffffff") as number;
    expect(issue.message).toContain(`${ratio.toFixed(2)}:1`);
    expect(issue.message).toContain("4.5:1");
    const fixText = issue.fix?.edits[0]?.newText ?? "";
    const suggested = /"#([0-9a-f]{6})"/.exec(fixText)?.[0]?.replace(/"/g, "");
    expect(suggested).toBeDefined();
    expect(contrastRatio(suggested as string, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    // Applying the fix clears the warning.
    expect(withCode(issuesOf(applyFix(source, issue)), "KL3051")).toEqual([]);
  });

  it("stays silent for passing page colours", () => {
    const style = ["STYLE", '    COLOR "#1d2a32"', '    BACKGROUND "#ffffff"', "END STYLE"].join("\n");
    const source = page(mainBody('        P "Hello"'), style);
    expect(withCode(issuesOf(source), "KL3051")).toEqual([]);
  });

  it("applies the 3:1 large-text threshold to headings but 4.5:1 to body text", () => {
    // #8a8a8a on white is ~3.45:1 — passes for a heading, fails for body text.
    const headingStyle = [
      "STYLE",
      '    BACKGROUND "#ffffff"',
      "    H1",
      '        COLOR "#8a8a8a"',
      "    END",
      "END STYLE",
    ].join("\n");
    expect(withCode(issuesOf(page(mainBody('        P "Hello"'), headingStyle)), "KL3051")).toEqual([]);

    const bodyStyle = ["STYLE", '    COLOR "#8a8a8a"', '    BACKGROUND "#ffffff"', "END STYLE"].join("\n");
    const bodyIssues = withCode(issuesOf(page(mainBody('        P "Hello"'), bodyStyle)), "KL3051");
    expect(bodyIssues).toHaveLength(1);
    expect(bodyIssues[0]?.message).toContain("4.5:1");
  });

  it("checks the BUTTON rule colours (white on #04AA6D fails)", () => {
    const style = [
      "STYLE",
      "    BUTTON",
      '        BACKGROUND "#04AA6D"',
      '        COLOR "#ffffff"',
      "    END",
      "END STYLE",
    ].join("\n");
    const source = page(mainBody('        BUTTON "Go"'), style);
    const issues = withCode(issuesOf(source), "KL3051");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("BUTTON");
  });

  it("checks text inside a container with an explicit background", () => {
    const style = ["STYLE", '    COLOR "#1d2a32"', '    BACKGROUND "#ffffff"', "END STYLE"].join("\n");
    const dark = page(
      mainBody(
        ["        SECTION", '            BACKGROUND "#172B4D"', '            P "Hello"', "        END"].join("\n"),
      ),
      style,
    );
    const issues = withCode(issuesOf(dark), "KL3051");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("SECTION");
    // The fix adds a light COLOR to the section, and clears the warning.
    expect(issues[0]?.fix?.edits[0]?.newText).toContain("COLOR");
    expect(withCode(issuesOf(applyFix(dark, issues[0] as Diagnostic)), "KL3051")).toEqual([]);

    const fixedSection = page(
      mainBody(
        [
          "        SECTION",
          '            BACKGROUND "#172B4D"',
          '            COLOR "#ffffff"',
          '            P "Hello"',
          "        END",
        ].join("\n"),
      ),
      style,
    );
    expect(withCode(issuesOf(fixedSection), "KL3051")).toEqual([]);
  });

  it("checks a class defining both COLOR and BACKGROUND exactly once", () => {
    const styles = [
      "STYLES",
      '    CLASS "card"',
      '        COLOR "#999999"',
      '        BACKGROUND "#ffffff"',
      "    END",
      "END STYLES",
    ].join("\n");
    const source = page(
      mainBody(["        DIV", '            CLASS "card"', '            P "Hello"', "        END"].join("\n")),
      styles,
    );
    const issues = withCode(issuesOf(source), "KL3051");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("2.85:1");
  });

  it("skips unparseable colours (gradients) instead of guessing", () => {
    const style = [
      "STYLE",
      '    COLOR "#999999"',
      '    BACKGROUND "linear-gradient(#ffffff, #eeeeee)"',
      "END STYLE",
    ].join("\n");
    expect(withCode(issuesOf(page(mainBody('        P "Hello"'), style)), "KL3051")).toEqual([]);
  });
});

describe("a11y: suggestContrastFix", () => {
  it("darkens a failing foreground on white to reach 4.5:1", () => {
    const fixed = suggestContrastFix("#999999", "#ffffff");
    expect(fixed).not.toBeNull();
    expect(contrastRatio(fixed as string, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("lightens a failing foreground on black", () => {
    const fixed = suggestContrastFix("#555555", "#000000");
    expect(fixed).not.toBeNull();
    expect(contrastRatio(fixed as string, "#000000")).toBeGreaterThanOrEqual(4.5);
  });

  it("honours a custom target and returns passing colours unchanged", () => {
    const fixed = suggestContrastFix("#8a8a8a", "#ffffff", 3);
    expect(contrastRatio(fixed as string, "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(suggestContrastFix("#000000", "#ffffff")).toBe("#000000");
  });

  it("returns null for unparseable colours and unreachable targets", () => {
    expect(suggestContrastFix("linear-gradient(red, blue)", "#ffffff")).toBeNull();
    expect(suggestContrastFix("#808080", "#7f7f7f", 21)).toBeNull();
  });
});

describe("a11y: tap targets (KL3052)", () => {
  it("warns on an explicit HEIGHT under 44px", () => {
    const source = page(
      mainBody(["        BUTTON", '            TEXT "Go"', '            HEIGHT "30px"', "        END"].join("\n")),
    );
    const issues = withCode(issuesOf(source), "KL3052");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("30px");
    expect(issues[0]?.fix?.edits[0]?.newText).toContain("44px");
  });

  it("stays silent for HEIGHT 48px and for a default button", () => {
    const tall = page(
      mainBody(["        BUTTON", '            TEXT "Go"', '            HEIGHT "48px"', "        END"].join("\n")),
    );
    expect(withCode(issuesOf(tall), "KL3052")).toEqual([]);
    expect(withCode(issuesOf(page(mainBody('        BUTTON "Go"'))), "KL3052")).toEqual([]);
  });

  it("estimates height from explicit PADDING and SIZE", () => {
    const small = page(
      mainBody(
        ["        BUTTON", '            TEXT "Go"', '            SIZE "14px"', '            PADDING "2px 10px"', "        END"].join("\n"),
      ),
    );
    const issues = withCode(issuesOf(small), "KL3052");
    expect(issues).toHaveLength(1);
    // 14 * 1.2 + 2 + 2 = 20.8px
    expect(issues[0]?.message).toContain("20.8px");
    // Applying the padding fix reaches 44px.
    expect(withCode(issuesOf(applyFix(small, issues[0] as Diagnostic)), "KL3052")).toEqual([]);

    const roomy = page(
      mainBody(
        ["        BUTTON", '            TEXT "Go"', '            PADDING "14px 26px"', "        END"].join("\n"),
      ),
    );
    expect(withCode(issuesOf(roomy), "KL3052")).toEqual([]);
  });
});

describe("a11y: landmarks (KL3053)", () => {
  it("warns when the page has no MAIN", () => {
    const source = page('    H1 "Title"');
    const issues = withCode(issuesOf(source), "KL3053");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("MAIN");
  });

  it("stays silent with one MAIN and one NAV", () => {
    const source = page(
      [
        "    HEADER",
        "        NAV",
        "            LINK",
        '                TEXT "Home"',
        '                URL "/"',
        "            END",
        "        END",
        "    END",
        "    MAIN",
        '        H1 "Title"',
        "    END",
      ].join("\n"),
    );
    expect(withCode(issuesOf(source), "KL3053")).toEqual([]);
  });

  it("warns on unlabelled NAVs when there are several, and ARIA labels silence it", () => {
    const source = page(
      [
        "    HEADER",
        "        NAV",
        "            LINK",
        '                TEXT "Home"',
        '                URL "/"',
        "            END",
        "        END",
        "        NAV",
        "            LINK",
        '                TEXT "About"',
        '                URL "/about"',
        "            END",
        "        END",
        "    END",
        "    MAIN",
        '        H1 "Title"',
        "    END",
      ].join("\n"),
    );
    expect(withCode(issuesOf(source), "KL3053")).toHaveLength(2);

    // The ARIA prop lands with the parent milestone; set it directly
    // on the AST to verify the check honours it.
    const ast = astOf(source);
    const labelNavs = (nodes: readonly { kind: string }[]): void => {
      for (const node of nodes as { kind: string; tag?: string; props?: unknown[]; children?: unknown[] }[]) {
        if (node.kind === "Container" && node.tag === "NAV") {
          node.props?.push({
            name: "ARIA",
            value: "Primary",
            span: { line: 1, column: 1, endLine: 1, endColumn: 2 },
          });
        }
        if (node.children) labelNavs(node.children as { kind: string }[]);
      }
    };
    labelNavs(ast.page?.body?.children ?? []);
    expect(withCode(a11yIssues(ast), "KL3053")).toEqual([]);
  });

  it("warns on a second top-level HEADER", () => {
    const source = page(
      [
        "    HEADER",
        '        H1 "Title"',
        "    END",
        "    HEADER",
        '        P "Again"',
        "    END",
        "    MAIN",
        '        P "Body"',
        "    END",
      ].join("\n"),
    );
    const issues = withCode(issuesOf(source), "KL3053");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("HEADER");
  });
});

describe("a11y: accessible names (KL3054)", () => {
  it("warns on a BUTTON with no text", () => {
    const source = page(
      mainBody(["        BUTTON", '            ACTION "OPEN_CONTACT"', "        END"].join("\n")),
    );
    const issues = withCode(issuesOf(source), "KL3054");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("no accessible name");
    expect(issues[0]?.fix?.edits[0]?.newText).toContain("TEXT");
  });

  it("warns on a LINK with no TEXT", () => {
    const source = page(
      mainBody(["        LINK", '            URL "/about"', "        END"].join("\n")),
    );
    const issues = withCode(issuesOf(source), "KL3054");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.fix?.edits[0]?.newText).toContain("About");
  });

  it('warns on "click here" link text and derives a fix from the URL', () => {
    const source = page(
      mainBody(["        LINK", '            TEXT "Click here"', '            URL "/pricing"', "        END"].join("\n")),
    );
    const issues = withCode(issuesOf(source), "KL3054");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.fix?.edits[0]?.newText).toBe('"Pricing"');
    expect(withCode(issuesOf(applyFix(source, issues[0] as Diagnostic)), "KL3054")).toEqual([]);
  });

  it("accepts descriptive names", () => {
    const source = page(
      mainBody(
        [
          '        BUTTON "Book a lesson"',
          "        LINK",
          '            TEXT "Pricing"',
          '            URL "/pricing"',
          "        END",
        ].join("\n"),
      ),
    );
    expect(withCode(issuesOf(source), "KL3054")).toEqual([]);
  });
});

describe("a11y: report and clean pages", () => {
  it("a11yReport summarises counts and lists the checks run", () => {
    const source = page(
      ["    H2 \"Title\"", "    IMAGE", '        SOURCE "/a.jpg"', "    END"].join("\n"),
    );
    const report = a11yReport(astOf(source));
    expect(report.summary.errors).toBe(1); // KL3014
    expect(report.summary.warnings).toBeGreaterThanOrEqual(2); // KL3050 + KL3053
    expect(report.summary.checks).toHaveLength(7);
    expect(report.summary.checks.join(" ")).toContain("KL3051");
    expect(report.summary.checks.join(" ")).toContain("KL3084");
    expect(report.issues).toEqual(a11yIssues(astOf(source)));
  });

  it("a clean page produces no issues at all", () => {
    const style = ["STYLE", '    COLOR "#1d2a32"', '    BACKGROUND "#ffffff"', "END STYLE"].join("\n");
    const source = page(
      [
        "    HEADER",
        "        NAV",
        "            LINK",
        '                TEXT "Home"',
        '                URL "/"',
        "            END",
        "        END",
        "    END",
        "    MAIN",
        '        H1 "Welcome"',
        '        H2 "Lessons"',
        '        P "Learn to drive with us."',
        "        IMAGE",
        '            SOURCE "/car.jpg"',
        '            ALT "Instructor car"',
        "        END",
        '        BUTTON "Book a lesson"',
        "    END",
        "    FOOTER",
        '        P "Copyright"',
        "    END",
      ].join("\n"),
      style,
    );
    expect(issuesOf(source)).toEqual([]);
  });
});

describe("KL3051 translucent backgrounds", () => {
  it("composites rgba backgrounds over the page background, not white", () => {
    const dark = page(
      mainBody(
        [
          "        SECTION",
          '            BACKGROUND "rgba(255,255,255,0.06)"',
          '            COLOR "#ffffff"',
          '            P "White text on a translucent panel over a dark page"',
          "        END",
        ].join("\n"),
      ),
      ["STYLE", '    BACKGROUND "#010a1e"', '    COLOR "#e6efff"', "END STYLE"].join("\n"),
    );
    expect(withCode(issuesOf(dark), "KL3051")).toEqual([]);
  });

  it("still flags white text on a translucent panel over a light page", () => {
    const light = page(
      mainBody(
        [
          "        SECTION",
          '            BACKGROUND "rgba(255,255,255,0.06)"',
          '            COLOR "#ffffff"',
          '            P "White text on a translucent panel over a light page"',
          "        END",
        ].join("\n"),
      ),
      ["STYLE", '    BACKGROUND "#ffffff"', '    COLOR "#111111"', "END STYLE"].join("\n"),
    );
    expect(withCode(issuesOf(light), "KL3051").length).toBeGreaterThan(0);
  });
});
