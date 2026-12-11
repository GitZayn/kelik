/**
 * Formatter (spec 3.10): canonical indentation/spacing, property
 * order, comment preservation, idempotence, --check behaviour, and
 * stability across every example file (format → re-parse →
 * compile with identical diagnostics; format twice → identical).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { main } from "../src/cli.js";
import { compile } from "../src/compiler.js";
import { canonicalPropOrder, checkFormatted, formatSource } from "../src/fmt.js";
import { canonicalize, print } from "../src/printer.js";
import { parse } from "../src/parser.js";

const MESSY = [
  "// kelik: 3.9",
  'page "Messy"',
  "head",
  'language "English"',
  "// the title below",
  'title    "Messy Page"',
  'description "desc"   ',
  "end head",
  "body",
  '\th1 "Hi" // greeting',
  "image",
  'alt "A pic"',
  'source "/x.jpg"',
  "end",
  "section",
  'p "Text"',
  "end",
  "end body",
  "end page",
  "",
].join("\n");

const FORMATTED = [
  "// kelik: 3.9",
  'PAGE "Messy"',
  "HEAD",
  "    // the title below",
  '    TITLE "Messy Page"',
  '    DESCRIPTION "desc"',
  '    LANGUAGE "English"',
  "END HEAD",
  "BODY",
  '    H1 "Hi"  // greeting',
  "    IMAGE",
  '        SOURCE "/x.jpg"',
  '        ALT "A pic"',
  "    END IMAGE",
  "    SECTION",
  '        P "Text"',
  "    END SECTION",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

describe("fmt: canonical form", () => {
  it("formats a messy file into canonical form", () => {
    expect(formatSource(MESSY).output).toBe(FORMATTED);
  });

  it("is idempotent", () => {
    const once = formatSource(MESSY).output;
    expect(formatSource(once).output).toBe(once);
    expect(formatSource(once).changed).toBe(false);
  });

  it("reports changed=false for an already canonical file", () => {
    expect(formatSource(FORMATTED).changed).toBe(false);
  });

  it("preserves comments: attached comments travel with their property", () => {
    const out = formatSource(MESSY).output;
    const commentAt = out.indexOf("// the title below");
    const titleAt = out.indexOf('TITLE "Messy Page"');
    expect(commentAt).toBeGreaterThan(-1);
    expect(commentAt).toBeLessThan(titleAt);
    expect(out).toContain('// greeting');
    expect(out).toContain("// kelik: 3.9");
  });

  it("reorders properties into grammar-table order", () => {
    expect(canonicalPropOrder("Head")?.slice(0, 3)).toEqual(["TITLE", "DESCRIPTION", "LANGUAGE"]);
    expect(canonicalPropOrder("Image")?.slice(0, 2)).toEqual(["SOURCE", "ALT"]);
    expect(canonicalPropOrder("Plugin")).toBeNull();
    const out = formatSource(MESSY).output;
    expect(out.indexOf("TITLE")).toBeLessThan(out.indexOf("DESCRIPTION"));
    expect(out.indexOf("SOURCE")).toBeLessThan(out.indexOf("ALT"));
  });

  it("does not reorder across a blank line", () => {
    const source = [
      'PAGE "X"',
      "HEAD",
      '    LANGUAGE "English"',
      "",
      '    TITLE "X"',
      "END HEAD",
      "BODY",
      '    H1 "X"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const out = formatSource(source).output;
    expect(out.indexOf("LANGUAGE")).toBeLessThan(out.indexOf("TITLE"));
  });

  it("reorders container instance props into STYLE_PROPS order", () => {
    const source = [
      'PAGE "X"',
      "HEAD",
      '    TITLE "X"',
      "END HEAD",
      "BODY",
      "    DIV",
      '        COLOR "#111111"',
      '        PADDING "8px"',
      '        BACKGROUND "#ffffff"',
      '        P "x"',
      "    END",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const out = formatSource(source).output;
    const order = ["BACKGROUND", "COLOR", "PADDING"].map((n) => out.indexOf(n));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(formatSource(out).output).toBe(out);
  });

  it("collapses blank-line runs and ensures one trailing newline", () => {
    const source = 'PAGE "X"\n\n\n\nBODY\n    H1 "X"\nEND BODY\nEND PAGE\n\n\n';
    const out = formatSource(source).output;
    expect(out).not.toContain("\n\n\n");
    expect(out.endsWith("END PAGE\n")).toBe(true);
    expect(formatSource(out).output).toBe(out);
  });

  it("normalizes CRLF and strips a BOM", () => {
    const source = "\uFEFFPAGE \"X\"\r\nBODY\r\n    H1 \"X\"\r\nEND BODY\r\nEND PAGE\r\n";
    const out = formatSource(source).output;
    expect(out).not.toContain("\r");
    expect(out.startsWith("PAGE")).toBe(true);
    expect(formatSource(out).output).toBe(out);
  });

  it("formats partials, layouts and styles files", () => {
    const partial = 'SECTION\nDIV\nP "Hi"\nEND\nEND\n';
    expect(formatSource(partial).output).toBe(
      'SECTION\n    DIV\n        P "Hi"\n    END DIV\nEND SECTION\n',
    );
    const layout = 'LAYOUT "main"\nBODY\nMAIN\nSLOT "content"\nEND\nEND BODY\nEND LAYOUT\n';
    expect(formatSource(layout).output).toBe(
      'LAYOUT "main"\nBODY\n    MAIN\n        SLOT "content"\n    END MAIN\nEND BODY\nEND LAYOUT\n',
    );
    const styles = 'STYLES\nCLASS "card"\nPADDING "20px"\nHOVER\nLIFT "2px"\nEND\nEND\nEND STYLES\n';
    expect(formatSource(styles).output).toBe(
      'STYLES\n    CLASS "card"\n        PADDING "20px"\n        HOVER\n            LIFT "2px"\n        END HOVER\n    END CLASS\nEND STYLES\n',
    );
  });

  it("formats broken files best-effort and reports diagnostics", () => {
    const broken = 'PAGE "X"\nBODY\n    SECTION\n        P "x"\nEND BODY\nEND PAGE\n';
    const result = formatSource(broken);
    expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(result.output).toContain('P "x"');
    expect(formatSource(result.output).output).toBe(result.output);
  });

  it("preserves SCRIPT contents apart from indentation", () => {
    const source = [
      'PAGE "X"',
      "BODY",
      '    H1 "X"',
      "END BODY",
      "SCRIPT",
      "var x = 1;  // raw",
      "  indented raw line",
      "END SCRIPT",
      "END PAGE",
      "",
    ].join("\n");
    const out = formatSource(source).output;
    expect(out).toContain("    var x = 1;  // raw");
    expect(out).toContain("    indented raw line");
    expect(formatSource(out).output).toBe(out);
  });

  it("keeps USE prop names lowercase (they are identifiers, not keywords)", () => {
    const source = [
      'PAGE "X"',
      'COMPONENT "Card"',
      '    PROP "title" TEXT REQUIRED',
      '    H3 "{{title}}"',
      "END COMPONENT",
      "BODY",
      '    USE "Card"',
      '        title "Hello"',
      "    END USE",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const out = formatSource(source).output;
    expect(out).toContain('title "Hello"');
    expect(formatSource(out).output).toBe(out);
  });

  it("preserves compiled output byte-for-byte", () => {
    const formatted = formatSource(MESSY).output;
    // Property order changes, so ASTs differ in prop sequence; the
    // compiled document must not change at all.
    expect(compile(formatted).output).toBe(compile(MESSY).output);
    expect(compile(formatted).output).not.toBeNull();
  });

  it("round-trips through the printer's canonical AST", () => {
    const formatted = formatSource(MESSY).output;
    const after = parse(formatted).ast;
    expect(after).not.toBeNull();
    const printed = print(after as never);
    expect(canonicalize(parse(printed).ast as never)).toEqual(canonicalize(after as never));
  });
});

describe("fmt: checkFormatted", () => {
  it("accepts canonical source", () => {
    expect(checkFormatted(FORMATTED)).toEqual({ formatted: true, summary: "" });
  });

  it("rejects messy source with a diff summary", () => {
    const verdict = checkFormatted(MESSY);
    expect(verdict.formatted).toBe(false);
    expect(verdict.summary).toContain("not formatted");
    expect(verdict.summary).toContain("first difference at line 2");
    expect(verdict.summary).toContain('- page "Messy"');
    expect(verdict.summary).toContain('+ PAGE "Messy"');
  });
});

describe("fmt: every example file is stable", () => {
  const examplesDir = fileURLToPath(new URL("../examples", import.meta.url));
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".kelik")) files.push(full);
    }
  };
  walk(examplesDir);

  it("finds the example corpus", () => {
    expect(files.length).toBeGreaterThanOrEqual(25);
  });

  for (const file of files) {
    const label = file.slice(examplesDir.length + 1);
    it(`${label}: format → reparse → same diagnostics; format twice → identical`, () => {
      const source = readFileSync(file, "utf8");
      const once = formatSource(source);
      const twice = formatSource(once.output);
      expect(twice.output).toBe(once.output);
      const codes = (text: string): string =>
        compile(text)
          .diagnostics.map((d) => d.code)
          .sort()
          .join(",");
      expect(codes(once.output)).toBe(codes(source));
    });
  }
});

describe("cli: fmt", () => {
  let dir: string;
  let stdoutText: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-fmt-test-"));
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
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("formats a file in place and exits 0", async () => {
    const file = join(dir, "a.kelik");
    writeFileSync(file, MESSY);
    expect(await main(["fmt", file])).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(FORMATTED);
    expect(stdoutText).toContain("Formatted");
  });

  it("--check exits 1 with a diff summary and writes nothing", async () => {
    const file = join(dir, "a.kelik");
    writeFileSync(file, MESSY);
    expect(await main(["fmt", "--check", file])).toBe(1);
    expect(readFileSync(file, "utf8")).toBe(MESSY);
    expect(stderrText).toContain("not formatted");
    expect(stderrText).toContain('- page "Messy"');
  });

  it("--check exits 0 on a formatted file", async () => {
    const file = join(dir, "a.kelik");
    writeFileSync(file, FORMATTED);
    expect(await main(["fmt", "--check", file])).toBe(0);
  });

  it("--json reports per-file verdicts", async () => {
    const file = join(dir, "a.kelik");
    writeFileSync(file, MESSY);
    expect(await main(["fmt", "--check", "--json", file])).toBe(1);
    const report = JSON.parse(stdoutText) as { file: string; formatted: boolean }[];
    expect(report[0]?.formatted).toBe(false);
  });

  it("exits 1 for a missing file and 2 for usage errors", async () => {
    expect(await main(["fmt", join(dir, "nope.kelik")])).toBe(1);
    expect(await main(["fmt"])).toBe(2);
    expect(await main(["fmt", "--bogus", "x.kelik"])).toBe(2);
  });

  it("formats multiple files in one run", async () => {
    const a = join(dir, "a.kelik");
    const b = join(dir, "b.kelik");
    writeFileSync(a, MESSY);
    writeFileSync(b, FORMATTED);
    expect(await main(["fmt", a, b])).toBe(0);
    expect(readFileSync(a, "utf8")).toBe(FORMATTED);
    expect(stdoutText).toContain("Already formatted");
  });
});
