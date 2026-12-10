/**
 * i18n mechanism (spec 2.2, Milestone 3): message catalogs keyed
 * by stable IDs, `--lang` on check/compile/explain, English
 * fallback marking, and additive JSON schema growth.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/compiler.js";
import { explain, renderExplainText } from "../src/explain.js";
import {
  AVAILABLE_LANGS,
  isSupportedLang,
  localizeDiagnostic,
  translate,
  translatedKeys,
} from "../src/i18n/index.js";
import { ERROR_CODES } from "../src/grammar.js";
import { main } from "../src/cli.js";

// IMAGE without SOURCE -> KL3002 (translated in ur).
const MISSING_SOURCE = `PAGE "Broken"
HEAD
    TITLE "Broken"
END HEAD
BODY
    IMAGE
        ALT "Missing its source"
    END
END BODY
END PAGE
`;

// Unknown property -> KL3006 warning (not translated in ur).
const UNKNOWN_PROP = `PAGE "Warn"
HEAD
    TITLE "Warn"
    WIDGET "x"
END HEAD
BODY
    H1 "Warn"
END BODY
END PAGE
`;

const VALID = `PAGE "Hello"
HEAD
    TITLE "Hello"
    DESCRIPTION "A page"
END HEAD
BODY
    H1 "Hello"
    P "Text."
END BODY
END PAGE
`;

describe("i18n: catalogs", () => {
  it("ships en (complete) and ur (stub)", () => {
    expect(AVAILABLE_LANGS).toEqual(["en", "ur"]);
    expect(isSupportedLang("en")).toBe(true);
    expect(isSupportedLang("ur")).toBe(true);
    expect(isSupportedLang("fr")).toBe(false);
  });

  it("English covers every diagnostic code and explain heading", () => {
    for (const { code } of ERROR_CODES) {
      expect(translate("en", code).fallback).toBe(false);
      expect(translate("en", code).text.length).toBeGreaterThan(0);
    }
    expect(translate("en", "explain.pageSummary").text).toBe("Page summary");
  });

  it("Urdu is a stub: translated subset, rest falls back marked", () => {
    const keys = translatedKeys("ur");
    expect(keys).toContain("KL2002");
    expect(keys).toContain("KL3002");
    expect(keys).toContain("KL3022");
    expect(keys).toContain("explain.pageSummary");
    expect(keys.length).toBeLessThan(translatedKeys("en").length);
    const translated = translate("ur", "explain.pageSummary");
    expect(translated.fallback).toBe(false);
    expect(translated.text).toBe("صفحے کا خلاصہ");
    const fallback = translate("ur", "explain.noForms");
    expect(fallback.fallback).toBe(true);
    expect(fallback.text).toBe("This page has no forms.");
  });
});

describe("i18n: diagnostic localisation", () => {
  it("localises KL3002 into Urdu keeping the instance detail", () => {
    const result = compile(MISSING_SOURCE, { lang: "ur" });
    const diagnostic = result.diagnostics.find((d) => d.code === "KL3002");
    expect(diagnostic).toBeDefined();
    expect(diagnostic?.lang).toBe("ur");
    expect(diagnostic?.fallback).toBe(false);
    expect(diagnostic?.message).toContain("ضروری پراپرٹی");
    expect(diagnostic?.message).toContain("Missing required property SOURCE in IMAGE");
    expect(diagnostic?.fix).toBeDefined();
  });

  it("keeps English for untranslated codes, marked fallback", () => {
    const result = compile(UNKNOWN_PROP, { lang: "ur" });
    const diagnostic = result.diagnostics.find((d) => d.code === "KL3006");
    expect(diagnostic).toBeDefined();
    expect(diagnostic?.lang).toBe("ur");
    expect(diagnostic?.fallback).toBe(true);
    expect(diagnostic?.message).toContain("Unknown property WIDGET");
  });

  it("localises the budget error KL3022", () => {
    const over = VALID.replace('    DESCRIPTION "A page"', '    DESCRIPTION "A page"\n    BUDGET "100B"');
    const result = compile(over, { lang: "ur" });
    const diagnostic = result.diagnostics.find((d) => d.code === "KL3022");
    expect(diagnostic?.fallback).toBe(false);
    expect(diagnostic?.message).toContain("بجٹ سے تجاوز");
    expect(diagnostic?.message).toContain("Budget exceeded");
  });

  it("English (default) diagnostics are unchanged: no lang fields", () => {
    const result = compile(MISSING_SOURCE);
    const diagnostic = result.diagnostics.find((d) => d.code === "KL3002");
    expect(diagnostic?.message).toBe("Missing required property SOURCE in IMAGE");
    expect(diagnostic?.lang).toBeUndefined();
    expect(diagnostic?.fallback).toBeUndefined();
  });

  it("localizeDiagnostic never changes code, span or fix", () => {
    const english = compile(MISSING_SOURCE).diagnostics.find((d) => d.code === "KL3002");
    const urdu = localizeDiagnostic(english as never, "ur");
    expect(urdu.code).toBe(english?.code);
    expect(urdu.span).toEqual(english?.span);
    expect(urdu.fix).toEqual(english?.fix);
    expect(urdu.severity).toBe(english?.severity);
  });
});

describe("i18n: explain in Urdu", () => {
  it("renders Urdu headings with English fallback body", () => {
    const report = explain(VALID, { lang: "ur" });
    expect(report.lang).toBe("ur");
    const text = renderExplainText(report);
    expect(text).toContain("صفحے کا خلاصہ");
    expect(text).toContain("تجاویز");
    expect(text).toContain("Hello");
  });

  it("carries lang/fallback on explain diagnostics", () => {
    const report = explain(MISSING_SOURCE, { lang: "ur" });
    const diagnostic = report.diagnostics.find((d) => d.code === "KL3002");
    expect(diagnostic?.lang).toBe("ur");
    expect(diagnostic?.fallback).toBe(false);
    expect(diagnostic?.message).toContain("ضروری پراپرٹی");
  });
});

describe("cli: --lang", () => {
  let dir: string;
  let originalCwd: string;
  let stdoutText: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-i18n-test-"));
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

  it("check --lang ur --json localises and marks fallback additively", async () => {
    writeFileSync(join(dir, "broken.kelik"), MISSING_SOURCE);
    const code = await main(["check", "broken.kelik", "--lang", "ur", "--json"]);
    expect(code).toBe(1);
    const parsed = JSON.parse(stdoutText) as Record<string, unknown>[];
    const entry = parsed.find((d) => d.code === "KL3002") as Record<string, unknown>;
    expect(entry.lang).toBe("ur");
    expect(entry.fallback).toBe(false);
    expect(String(entry.message)).toContain("ضروری پراپرٹی");
    // Existing fields are untouched.
    expect(entry.severity).toBe("error");
    expect(typeof entry.line).toBe("number");
    expect(entry.fix).toBeDefined();
  });

  it("check --json without --lang has no lang fields (2.1 schema)", async () => {
    writeFileSync(join(dir, "broken.kelik"), MISSING_SOURCE);
    await main(["check", "broken.kelik", "--json"]);
    const parsed = JSON.parse(stdoutText) as Record<string, unknown>[];
    for (const entry of parsed) {
      expect(entry).not.toHaveProperty("lang");
      expect(entry).not.toHaveProperty("fallback");
    }
  });

  it("check --lang ur prints localised human diagnostics", async () => {
    writeFileSync(join(dir, "broken.kelik"), MISSING_SOURCE);
    const code = await main(["check", "broken.kelik", "--lang=ur"]);
    expect(code).toBe(1);
    expect(stderrText).toContain("ضروری پراپرٹی");
  });

  it("explain --lang ur renders Urdu headings", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID);
    const code = await main(["explain", "hello.kelik", "--lang", "ur"]);
    expect(code).toBe(0);
    expect(stdoutText).toContain("صفحے کا خلاصہ");
  });

  it("compile --lang ur --json localises diagnostics", async () => {
    writeFileSync(join(dir, "broken.kelik"), MISSING_SOURCE);
    const code = await main(["compile", "broken.kelik", "--lang", "ur", "--json"]);
    expect(code).toBe(1);
    const parsed = JSON.parse(stdoutText) as { diagnostics: Record<string, unknown>[] };
    const entry = parsed.diagnostics.find((d) => d.code === "KL3002") as Record<string, unknown>;
    expect(entry.lang).toBe("ur");
    expect(String(entry.message)).toContain("ضروری پراپرٹی");
  });

  it("unknown --lang is a clean usage error listing available languages", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID);
    for (const command of ["check", "compile", "explain"]) {
      stdoutText = "";
      stderrText = "";
      const code = await main([command, "hello.kelik", "--lang", "fr"]);
      expect(code).toBe(2);
      expect(stderrText).toContain("unknown language: fr");
      expect(stderrText).toContain("en");
      expect(stderrText).toContain("ur");
    }
  });

  it("--lang without a value is a usage error", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID);
    const code = await main(["check", "hello.kelik", "--lang"]);
    expect(code).toBe(2);
  });
});
