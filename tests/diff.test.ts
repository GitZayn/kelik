/**
 * Fix diffs (spec 3.10): the shared "yours → fixed" helper behind
 * CLI diagnostics and MCP kelik_explain output.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { main } from "../src/cli.js";
import { compile } from "../src/compiler.js";
import { fixDiff, formatDiagnosticsWithDiffs, renderFixDiff } from "../src/diff.js";
import { explain, renderExplainText } from "../src/explain.js";
import { callTool } from "../src/mcp/tools.js";

const BROKEN = [
  "// kelik: 3.9",
  'PAGE "Broken"',
  "HEAD",
  '    TARGET "canvs"',
  "END HEAD",
  "BODY",
  '    H1 "Hi"',
  "    IMAGE",
  '        SOURCE "/x.jpg"',
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

function diagnostic(code: string) {
  const found = compile(BROKEN).diagnostics.find((d) => d.code === code);
  if (!found) throw new Error(`expected ${code} in fixture`);
  return found;
}

describe("diff: fixDiff", () => {
  it("shows the replaced line for a value fix (KL3024)", () => {
    const diff = fixDiff(BROKEN, diagnostic("KL3024"));
    expect(diff?.description).toBe('Change TARGET to "canvas"');
    expect(diff?.yours).toEqual([{ line: 4, text: '    TARGET "canvs"' }]);
    expect(diff?.fixed).toEqual([{ line: 4, text: '    TARGET "canvas"' }]);
  });

  it("shows inserted lines for an add-prop fix (KL3014)", () => {
    const diff = fixDiff(BROKEN, diagnostic("KL3014"));
    expect(diff?.yours).toEqual([]);
    expect(diff?.fixed.map((l) => l.text)).toEqual(['    ALT ""']);
  });

  it("shows appended END lines for an unclosed block (KL2002)", () => {
    const source = 'PAGE "X"\nBODY\n    SECTION\n        P "x"\n';
    const found = compile(source).diagnostics.find((d) => d.code === "KL2002");
    expect(found).toBeDefined();
    const diff = fixDiff(source, found as never);
    expect(diff?.fixed.map((l) => l.text)).toContain("END SECTION");
  });

  it("returns null for diagnostics without fixes", () => {
    expect(fixDiff(BROKEN, diagnostic("KL3009"))).toBeNull();
    expect(renderFixDiff(BROKEN, diagnostic("KL3009"))).toBeNull();
  });

  it("renders compact yours → fixed text", () => {
    const rendered = renderFixDiff(BROKEN, diagnostic("KL3024"));
    expect(rendered).toContain('yours → fixed (Change TARGET to "canvas"):');
    expect(rendered).toContain('-     TARGET "canvs"');
    expect(rendered).toContain('+     TARGET "canvas"');
  });
});

describe("diff: formatDiagnosticsWithDiffs", () => {
  it("appends diffs under fixable diagnostics only", () => {
    const out = formatDiagnosticsWithDiffs(compile(BROKEN).diagnostics, BROKEN, "broken.kelik");
    expect(out).toContain("broken.kelik:4:5: error KL3024");
    expect(out).toContain("yours → fixed");
    const kl3009Block = out.slice(out.indexOf("KL3009"), out.indexOf("KL3014"));
    expect(kl3009Block).not.toContain("yours → fixed");
  });
});

describe("diff: explain and MCP surfaces", () => {
  it("explain diagnostics carry diffs and the text report renders them", () => {
    const report = explain(BROKEN);
    const target = report.diagnostics.find((d) => d.code === "KL3024");
    expect(target?.diff).toContain("yours → fixed");
    expect(target?.diff).toContain('-     TARGET "canvs"');
    const title = report.diagnostics.find((d) => d.code === "KL3009");
    expect(title?.diff).toBeUndefined();
    expect(renderExplainText(report)).toContain("yours → fixed");
  });

  it("MCP kelik_explain source walkthroughs include diffs", async () => {
    const result = await callTool("kelik_explain", { source: BROKEN });
    const data = result.data as {
      report: { diagnostics: { code: string; diff?: string }[] };
    };
    const target = data.report.diagnostics.find((d) => d.code === "KL3024");
    expect(target?.diff).toContain("+     TARGET \"canvas\"");
  });
});

describe("diff: CLI check output", () => {
  let dir: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-diff-test-"));
    stderrText = "";
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("kelik check shows yours → fixed snippets", async () => {
    const file = join(dir, "broken.kelik");
    writeFileSync(file, BROKEN);
    expect(await main(["check", file])).toBe(1);
    expect(stderrText).toContain("yours → fixed");
    expect(stderrText).toContain('-     TARGET "canvs"');
    expect(stderrText).toContain('+     TARGET "canvas"');
  });

  it("kelik check --json is unchanged (no diff field)", async () => {
    const file = join(dir, "broken.kelik");
    writeFileSync(file, BROKEN);
    let stdoutText = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      stdoutText += String(chunk);
      return true;
    });
    expect(await main(["check", file, "--json"])).toBe(1);
    const parsed = JSON.parse(stdoutText) as Record<string, unknown>[];
    expect(parsed.some((d) => "diff" in d)).toBe(false);
  });
});
