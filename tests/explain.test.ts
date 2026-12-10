/**
 * EXPLAIN mode (spec 2.2, Milestone 3): the plain-English
 * walkthrough, its JSON schema, suggestion triggers, and
 * best-effort behaviour on broken files.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { explain, renderExplainText } from "../src/explain.js";
import { main } from "../src/cli.js";

const RICH_PAGE = `// kelik: 2.2
PAGE "Bakery"
HEAD
    TITLE "Sunrise Bakery"
    DESCRIPTION "Fresh bread daily in Leeds"
END HEAD
STYLE
    BACKGROUND "#FFFFFF"
    COLOR "#222222"
END STYLE
BODY
    HEADER
        H1 "Sunrise Bakery"
        NAV
            LINK
                TEXT "Home"
                URL "/"
            END
            LINK
                TEXT "Order"
                URL "https://example.com/order"
            END
        END
    END
    MAIN
        SECTION
            H2 "Our bread"
            P "We bake sourdough every morning for the neighbourhood."
            P "Order before nine for same-day pickup."
            LIST
                ITEM "Sourdough"
                ITEM "Baguette"
            END
            TABLE
                ROW
                    CELL "Loaf"
                    CELL "Price"
                END
                ROW
                    CELL "Sourdough"
                    CELL "4 pounds"
                END
            END
            CODE "PAGE \\"Hi\\""
        END
        SECTION
            H2 "Contact"
            FORM "Order Form"
                INPUT
                    TYPE "TEXT"
                    NAME "Full Name"
                    REQUIRED TRUE
                END
                INPUT
                    TYPE "EMAIL"
                    NAME "Email"
                    REQUIRED TRUE
                END
                BUTTON
                    TEXT "Send order"
                    ACTION "SUBMIT_FORM"
                END
            END
        END
    END
    FOOTER
        P "Copyright 2026 Sunrise Bakery"
    END
END BODY
END PAGE
`;

const CLEAN_PAGE = `// kelik: 2.2
PAGE "Clean"
HEAD
    TITLE "Clean Page"
    DESCRIPTION "A tidy page that passes every check"
    BUDGET "50KB"
END HEAD
STYLE
    BACKGROUND "#FFFFFF"
    COLOR "#111111"
END STYLE
BODY
    H1 "Clean Page"
    P "Everything on this page is in order."
    H2 "Details"
    P "Headings descend one level at a time and colours pass contrast."
    IMAGE
        SOURCE "/images/clean.jpg"
        ALT "A clean desk"
        WIDTH "600px"
    END
    LINK
        TEXT "About us"
        URL "/about"
    END
    FORM "Contact"
        INPUT
            TYPE "EMAIL"
            NAME "Email"
            REQUIRED TRUE
        END
        BUTTON
            TEXT "Send"
            ACTION "SUBMIT_FORM"
        END
    END
END BODY
END PAGE
`;

describe("explain: walkthrough content", () => {
  it("reports the page's real facts in text form", () => {
    const report = explain(RICH_PAGE, { file: "bakery.kelik" });
    const text = renderExplainText(report);
    expect(text).toContain("Sunrise Bakery");
    expect(text).toContain("Fresh bread daily in Leeds");
    expect(text).toContain("Our bread");
    expect(text).toContain("Full Name");
    expect(text).toContain("Email");
    expect(text).toContain("Send order");
    expect(text).toContain("1 internal, 1 external");
    expect(text).toContain("html");
    expect(text).toContain("minute");
  });

  it("summarises top-level blocks in one sentence each", () => {
    const report = explain(RICH_PAGE);
    const kinds = report.blocks.map((b) => b.kind);
    expect(kinds).toEqual(["HEADER", "MAIN", "FOOTER"]);
    expect(report.blocks[0]?.summary).toContain("header");
    expect(report.blocks[0]?.summary).toContain("Sunrise Bakery");
    expect(report.blocks[1]?.summary).toContain("main content");
  });

  it("builds the heading outline, stats, tables and forms inventory", () => {
    const report = explain(RICH_PAGE);
    expect(report.outline).toEqual([
      { level: 1, text: "Sunrise Bakery" },
      { level: 2, text: "Our bread" },
      { level: 2, text: "Contact" },
    ]);
    expect(report.stats.paragraphs).toBe(3);
    expect(report.stats.lists).toBe(1);
    expect(report.stats.listItems).toBe(2);
    expect(report.stats.tables).toEqual([{ rows: 2, cols: 2 }]);
    expect(report.stats.codeBlocks).toBe(1);
    expect(report.stats.readingTimeMinutes).toBeGreaterThanOrEqual(1);
    expect(report.forms).toHaveLength(1);
    expect(report.forms[0]?.fields).toEqual([
      { name: "Full Name", type: "TEXT", required: true },
      { name: "Email", type: "EMAIL", required: true },
    ]);
    expect(report.forms[0]?.submitLabel).toBe("Send order");
    expect(report.links.internal).toBe(1);
    expect(report.links.external).toBe(1);
  });

  it("reports sizes per target and budget status", () => {
    const report = explain(CLEAN_PAGE);
    expect(report.sizes.html).toBeGreaterThan(0);
    expect(report.sizes.canvas).toBeGreaterThan(report.sizes.html as number);
    expect(report.budget?.limit).toBe(50000);
    expect(report.budget?.ok).toBe(true);
    expect(report.budget?.used).toBe(report.sizes.html);
  });

  it("includes contrast pairs with ratios from the proof record", () => {
    const report = explain(RICH_PAGE);
    const text = report.style.contrast.find((c) => c.pair === "text");
    expect(text?.ratio).not.toBeNull();
    expect(text?.ok).toBe(true);
    expect(report.style.background).toBe("#FFFFFF");
  });

  it("flags duplicate and empty-text links", () => {
    const source = CLEAN_PAGE.replace(
      '    LINK\n        TEXT "About us"\n        URL "/about"\n    END',
      '    LINK\n        TEXT "About us"\n        URL "/about"\n    END\n    LINK\n        TEXT "About us"\n        URL "/about"\n    END\n    LINK\n        URL "/bare"\n    END',
    );
    const report = explain(source);
    expect(report.links.items.filter((l) => l.duplicate)).toHaveLength(2);
    expect(report.links.items.some((l) => l.emptyText)).toBe(true);
    expect(report.suggestions.some((s) => s.id === "empty-link-text")).toBe(true);
  });
});

describe("explain: suggestions from real checks", () => {
  it("suggests a DESCRIPTION when missing, with a Kelik fix", () => {
    const report = explain(CLEAN_PAGE.replace('    DESCRIPTION "A tidy page that passes every check"\n', ""));
    const suggestion = report.suggestions.find((s) => s.id === "missing-description");
    expect(suggestion).toBeDefined();
    expect(suggestion?.message).toContain("Google");
    expect(suggestion?.fix).toContain("DESCRIPTION");
    expect(renderExplainText(report)).toContain("no description — add one for Google");
  });

  it("suggests fixing a heading skip (H1 straight to H3)", () => {
    const report = explain(CLEAN_PAGE.replace('H2 "Details"', 'H3 "Details"'));
    expect(report.checks.find((c) => c.id === "heading-order")?.pass).toBe(false);
    const suggestion = report.suggestions.find((s) => s.id === "heading-skip");
    expect(suggestion).toBeDefined();
    expect(suggestion?.fix).toContain('H2 "Details"');
  });

  it("suggests fixing a low-contrast pair with its actual ratio", () => {
    const report = explain(
      CLEAN_PAGE.replace('COLOR "#111111"', 'COLOR "#AAAAAA"'),
    );
    const check = report.checks.find((c) => c.id === "contrast");
    expect(check?.pass).toBe(false);
    const suggestion = report.suggestions.find((s) => s.id === "low-contrast");
    expect(suggestion).toBeDefined();
    expect(suggestion?.message).toMatch(/\d+\.\d+:1/);
    expect(suggestion?.message).toContain("#aaaaaa");
    expect(suggestion?.fix).toContain("COLOR");
  });

  it("suggests acting on thin budget headroom", () => {
    // Measure first, then set a budget the page nearly fills.
    const measured = explain(CLEAN_PAGE.replace('BUDGET "50KB"', 'BUDGET "1MB"'));
    const used = measured.sizes.html as number;
    const tightBudget = Math.ceil(used / 0.95);
    const report = explain(
      CLEAN_PAGE.replace('BUDGET "50KB"', `BUDGET "${tightBudget}B"`),
    );
    expect(report.budget?.ok).toBe(true);
    const suggestion = report.suggestions.find((s) => s.id === "near-budget");
    expect(suggestion).toBeDefined();
    expect(suggestion?.message).toContain("headroom");
    expect(suggestion?.fix).toContain("BUDGET");
  });

  it("suggests html for a canvas page that looks SEO-critical", () => {
    const report = explain(
      RICH_PAGE.replace('    DESCRIPTION "Fresh bread daily in Leeds"', '    DESCRIPTION "Fresh bread daily in Leeds"\n    TARGET "canvas"'),
    );
    expect(report.target).toBe("canvas");
    expect(report.suggestions.some((s) => s.id === "canvas-for-seo")).toBe(true);
    const mirror = report.checks.find((c) => c.id === "mirror");
    expect(mirror?.detail).toContain("indexable via its semantic mirror");
    expect(mirror?.detail).toContain("under measurement");
  });

  it("suggests requiring the email field and adding image WIDTH", () => {
    const report = explain(
      CLEAN_PAGE.replace('    WIDTH "600px"\n', "").replace(
        '            NAME "Email"\n            REQUIRED TRUE',
        '            NAME "Email"',
      ),
    );
    expect(report.suggestions.some((s) => s.id === "image-no-width")).toBe(true);
    expect(report.suggestions.some((s) => s.id === "form-email-not-required")).toBe(true);
  });

  it("produces no suggestions for a clean page", () => {
    const report = explain(CLEAN_PAGE);
    expect(report.suggestions).toEqual([]);
    expect(report.checks.every((c) => c.pass)).toBe(true);
    expect(renderExplainText(report)).toContain(
      "No suggestions — this page passes all checks.",
    );
  });

  it("caps suggestions at five", () => {
    const bad = `PAGE "Bad"
BODY
    H3 "Skipped"
    IMAGE
        SOURCE "/x.jpg"
    END
    LINK
        URL "/y"
    END
END BODY
END PAGE
`;
    const report = explain(bad);
    expect(report.suggestions.length).toBeGreaterThan(0);
    expect(report.suggestions.length).toBeLessThanOrEqual(5);
  });
});

describe("explain: JSON schema and determinism", () => {
  it("has the documented top-level keys", () => {
    const report = explain(RICH_PAGE, { file: "bakery.kelik" });
    for (const key of [
      "file",
      "title",
      "description",
      "target",
      "sizes",
      "budget",
      "outline",
      "blocks",
      "forms",
      "links",
      "style",
      "checks",
      "suggestions",
      "diagnostics",
    ]) {
      expect(report).toHaveProperty(key);
    }
    expect(report.file).toBe("bakery.kelik");
    expect(report.sizes).toHaveProperty("html");
    expect(report.sizes).toHaveProperty("canvas");
    expect(report.links).toHaveProperty("internal");
    expect(report.links).toHaveProperty("external");
    expect(report.links).toHaveProperty("items");
    for (const check of report.checks) {
      expect(typeof check.id).toBe("string");
      expect(typeof check.pass).toBe("boolean");
      expect(typeof check.detail).toBe("string");
    }
    for (const suggestion of report.suggestions) {
      expect(typeof suggestion.id).toBe("string");
      expect(typeof suggestion.message).toBe("string");
      expect(typeof suggestion.fix).toBe("string");
    }
  });

  it("is deterministic: two runs produce identical JSON", () => {
    const a = JSON.stringify(explain(RICH_PAGE, { file: "bakery.kelik" }));
    const b = JSON.stringify(explain(RICH_PAGE, { file: "bakery.kelik" }));
    expect(a).toBe(b);
    expect(renderExplainText(explain(RICH_PAGE))).toBe(renderExplainText(explain(RICH_PAGE)));
  });
});

describe("explain: broken files still get a walkthrough", () => {
  it("explains a page with a semantic error and gives guidance", () => {
    const broken = RICH_PAGE.replace('    DESCRIPTION "Fresh bread daily in Leeds"', '    DESCRIPTION "Fresh bread daily in Leeds"').replace(
      '            P "Order before nine for same-day pickup."',
      '            P "Order before nine for same-day pickup."\n            IMAGE\n                ALT "No source"\n            END',
    );
    const report = explain(broken);
    expect(report.title).toBe("Sunrise Bakery");
    expect(report.outline.length).toBeGreaterThan(0);
    const diagnostic = report.diagnostics.find((d) => d.code === "KL3002");
    expect(diagnostic).toBeDefined();
    expect(diagnostic?.guidance).toContain("SOURCE");
    expect(report.sizes.html).toBeNull();
    const text = renderExplainText(report);
    expect(text).toContain("What to do");
    expect(text).toContain("KL3002");
  });

  it("explains an unclosed block (KL2002) from the recovered AST", () => {
    const unclosed = CLEAN_PAGE.replace("END BODY\nEND PAGE\n", "");
    const report = explain(unclosed);
    expect(report.diagnostics.some((d) => d.code === "KL2002")).toBe(true);
    expect(report.title).toBe("Clean Page");
    expect(renderExplainText(report)).toContain("Page summary");
  });
});

describe("cli: explain", () => {
  let dir: string;
  let originalCwd: string;
  let stdoutText: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-explain-test-"));
    originalCwd = process.cwd();
    process.chdir(dir);
    stdoutText = "";
    stderrText = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      stdoutText += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("prints a walkthrough and returns 0", async () => {
    writeFileSync(join(dir, "bakery.kelik"), RICH_PAGE);
    const code = await main(["explain", "bakery.kelik"]);
    expect(code).toBe(0);
    expect(stdoutText).toContain("Page summary");
    expect(stdoutText).toContain("Sunrise Bakery");
    expect(stdoutText).toContain("Suggestions");
  });

  it("--json emits the structured report", async () => {
    writeFileSync(join(dir, "bakery.kelik"), RICH_PAGE);
    const code = await main(["explain", "bakery.kelik", "--json"]);
    expect(code).toBe(0);
    const parsed = JSON.parse(stdoutText) as Record<string, unknown>;
    expect(parsed.title).toBe("Sunrise Bakery");
    expect(parsed.target).toBe("html");
    expect(Array.isArray(parsed.blocks)).toBe(true);
    expect(Array.isArray(parsed.checks)).toBe(true);
  });

  it("still explains a file with a compile error (exit 0)", async () => {
    writeFileSync(
      join(dir, "broken.kelik"),
      RICH_PAGE.replace(
        '            P "Order before nine for same-day pickup."',
        '            IMAGE\n                ALT "No source"\n            END',
      ),
    );
    const code = await main(["explain", "broken.kelik"]);
    expect(code).toBe(0);
    expect(stdoutText).toContain("KL3002");
    expect(stdoutText).toContain("What to do");
  });

  it("returns 1 for a missing file and 2 for an unknown flag", async () => {
    expect(await main(["explain", "nope.kelik"])).toBe(1);
    writeFileSync(join(dir, "bakery.kelik"), RICH_PAGE);
    expect(await main(["explain", "bakery.kelik", "--bogus"])).toBe(2);
    expect(stderrText).toContain("unknown flag");
  });
});
