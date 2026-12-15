/**
 * Agent-first layer tests: grammar.json shape and its consistency
 * with the analyzer, structured diagnostics with machine-applicable
 * fixes, fix application, the source printer round-trip, and spec
 * version plumbing.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic.js";
import {
  COMMANDS,
  SPEC_VERSION,
  buildGrammarJson,
  requiredPropNamesOf,
} from "../src/grammar.js";
import { applyEdits, applyFix } from "../src/fixes.js";
import { canonicalize, print } from "../src/printer.js";
import { createRegistry } from "../src/plugins.js";
import type { Diagnostic } from "../src/diagnostics.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

function pageWith(body: string): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function findDiag(diagnostics: Diagnostic[], code: string): Diagnostic {
  const diag = diagnostics.find((d) => d.code === code);
  if (diag === undefined) throw new Error(`expected a ${code} diagnostic`);
  return diag;
}

describe("grammar.json", () => {
  it("has the current specVersion and the full command table", () => {
    const grammar = buildGrammarJson();
    expect(grammar.specVersion).toBe(SPEC_VERSION);
    expect(grammar.specVersion).toBe(SPEC_VERSION);
    expect(grammar.language).toBe("Kelik");
    expect(grammar.targets).toEqual(["html", "canvas"]);
    expect(grammar.defaultTarget).toBe("html");
    expect(grammar.actions).toEqual(["OPEN_CONTACT", "SUBMIT_FORM"]);
    expect(grammar.inputTypes).toEqual([
      "TEXT", "EMAIL", "PASSWORD", "NUMBER", "TEL", "DATE", "TIME", "SELECT", "TEXTAREA", "PILLS",
    ]);

    const names = grammar.commands.map((c) => c.name);
    for (const expected of [
      "PAGE", "HEAD", "STYLE", "BODY", "SCRIPT",
      "H1", "H2", "H3", "P", "TEXT", "ITEM",
      "HEADER", "NAV", "MAIN", "SECTION", "FOOTER", "DIV", "LIST", "TABLE",
      "IMAGE", "LINK", "BUTTON", "INPUT", "VIDEO", "FORM",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("FORM lists INPUT among its children", () => {
    const form = buildGrammarJson().commands.find((c) => c.name === "FORM");
    expect(form?.kind).toBe("form");
    expect(form?.children).toContain("INPUT");
  });

  it("IMAGE SOURCE is required; style and head props are all optional strings", () => {
    const grammar = buildGrammarJson();
    const image = grammar.commands.find((c) => c.name === "IMAGE");
    const source = image?.props.find((p) => p.name === "SOURCE");
    expect(source?.required).toBe(true);
    expect(source?.type).toBe("string");

    expect(grammar.styleProps.map((p) => p.name)).toContain("BACKGROUND");
    expect(grammar.styleProps.every((p) => !p.required && p.type === "string")).toBe(true);
    expect(grammar.headProps.map((p) => p.name)).toEqual([
      "TITLE", "DESCRIPTION", "LANGUAGE", "AUTHOR", "FAVICON", "BUDGET", "REQUESTS", "BADGE", "TARGET", "EDIT", "ANALYTICS", "CANONICAL", "OGIMAGE", "LINK", "META", "FOOTERLINK", "FOOTERTEXT", "GLOBALCSS", "PUBLISHED",
    ]);
    expect(grammar.headProps.find((p) => p.name === "TARGET")?.values).toEqual(["html", "canvas"]);
    expect(grammar.headProps.find((p) => p.name === "EDIT")?.type).toBe("boolean");

    const input = grammar.commands.find((c) => c.name === "INPUT");
    expect(input?.props.find((p) => p.name === "REQUIRED")?.type).toBe("boolean");
    expect(input?.props.find((p) => p.name === "TYPE")?.values).toEqual(grammar.inputTypes);
  });

  it("carries the full KL error code table", () => {
    const codes = buildGrammarJson().errorCodes.map((e) => e.code);
    for (const code of [
      "KL1001", "KL1002", "KL1003",
      "KL2001", "KL2002", "KL2003", "KL2004", "KL2005", "KL2006", "KL2007",
      "KL3001", "KL3002", "KL3003", "KL3004", "KL3005", "KL3006", "KL3007",
      "KL3008", "KL3009", "KL3010", "KL3011", "KL3012", "KL3013", "KL3014",
      "KL3015", "KL3016", "KL3017", "KL3019", "KL3020", "KL3021", "KL3022", "KL3023", "KL3024",
      "KL3038", "KL3039", "KL3040", "KL3041", "KL3042", "KL4001", "KL4002",
    ]) {
      expect(codes).toContain(code);
    }
  });

  it("merges plugin commands with namespaced names and a plugin field", () => {
    const registry = createRegistry([
      {
        name: "testimonial",
        version: "1.0.0",
        commands: [
          {
            name: "TESTIMONIAL",
            kind: "block",
            props: [{ name: "QUOTE", type: "string", required: true }],
            description: "A customer quote.",
            renderHtml: () => "",
            renderCanvas: () => [],
          },
        ],
      },
    ]);
    const grammar = buildGrammarJson(registry);
    const cmd = grammar.commands.find((c) => c.name === "plugin:TESTIMONIAL");
    expect(cmd).toBeDefined();
    expect(cmd?.plugin).toBe("testimonial");
    expect(cmd?.props.find((p) => p.name === "QUOTE")?.required).toBe(true);
  });
});

describe("grammar ↔ analyzer consistency", () => {
  it("every required prop in grammar produces KL3002 when omitted (IMAGE, INPUT)", () => {
    for (const name of ["IMAGE", "INPUT"]) {
      const spec = COMMANDS.find((c) => c.name === name);
      expect(spec).toBeDefined();
      const required = requiredPropNamesOf(spec as NonNullable<typeof spec>);
      expect(required.length).toBeGreaterThan(0);

      const source = pageWith(`    ${name}\n    END`);
      const { ast } = parse(source);
      const diagnostics = analyze(ast as NonNullable<typeof ast>);
      const missing = diagnostics
        .filter((d) => d.code === "KL3002")
        .map((d) => d.message);
      for (const prop of required) {
        expect(missing.some((m) => m.includes(prop))).toBe(true);
      }
    }
  });

  it("analyzer accepts every grammar style prop without KL3006", () => {
    const styleProps = buildGrammarJson()
      .styleProps.map((p) => `    ${p.name} "x"`)
      .join("\n");
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      "STYLE",
      styleProps,
      "END STYLE",
      "BODY",
      '    H1 "Hi"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.code === "KL3006")).toEqual([]);
  });
});

describe("structured diagnostics", () => {
  it("compile() diagnostics serialize with code/severity/line/column", () => {
    const result = compile(pageWith("    IMAGE\n    END"));
    const serialized = JSON.parse(JSON.stringify(result.diagnostics)) as Diagnostic[];
    const diag = findDiag(serialized, "KL3002");
    expect(diag.severity).toBe("error");
    expect(typeof diag.span.line).toBe("number");
    expect(typeof diag.span.column).toBe("number");
    expect(diag.message).toContain("SOURCE");
  });

  it("a missing-SOURCE diagnostic carries a fix with edits", () => {
    const result = compile(pageWith("    IMAGE\n    END"));
    const diag = findDiag(result.diagnostics, "KL3002");
    expect(diag.fix).toBeDefined();
    expect(diag.fix?.description).toContain("SOURCE");
    expect(diag.fix?.edits.length).toBeGreaterThan(0);
    expect(diag.fix?.edits[0]?.newText).toContain('SOURCE "image.jpg"');
  });
});

describe("fix application", () => {
  it("applyFix on an unclosed BODY clears KL2002", () => {
    const source = ['PAGE "T"', "BODY", '    H1 "Hi"', ""].join("\n");
    const first = compile(source);
    const diag = findDiag(first.diagnostics, "KL2002");
    expect(diag.fix?.description).toContain("END BODY");

    const repaired = applyFix(source, diag);
    expect(repaired).toContain("END BODY");
    expect(repaired).toContain("END PAGE");
    const second = compile(repaired);
    expect(second.diagnostics.filter((d) => d.code === "KL2002")).toEqual([]);
    expect(second.output).not.toBeNull();
  });

  it("applyFix on a missing SOURCE clears KL3002", () => {
    const source = pageWith('    IMAGE\n        ALT "x"\n    END');
    const first = compile(source);
    const diag = findDiag(first.diagnostics, "KL3002");

    const repaired = applyFix(source, diag);
    expect(repaired).toContain('SOURCE "image.jpg"');
    const second = compile(repaired);
    expect(second.diagnostics.filter((d) => d.code === "KL3002")).toEqual([]);
  });

  it("applyFix repairs a missing leaf string (KL2004)", () => {
    const source = pageWith("    H1");
    const first = compile(source);
    const diag = findDiag(first.diagnostics, "KL2004");
    const repaired = applyFix(source, diag);
    expect(repaired).toContain('TEXT ""');
    expect(compile(repaired).diagnostics.filter((d) => d.code === "KL2004")).toEqual([]);
  });

  it("applyFix repairs an END name mismatch (KL2005)", () => {
    const source = [
      'PAGE "T"',
      "BODY",
      '    H1 "Hi"',
      "END HEAD",
      "END PAGE",
      "",
    ].join("\n");
    const first = compile(source);
    const diag = findDiag(first.diagnostics, "KL2005");
    const repaired = applyFix(source, diag);
    expect(repaired).toContain("END BODY");
    expect(compile(repaired).diagnostics.filter((d) => d.code === "KL2005")).toEqual([]);
  });

  it("applyFix corrects a mistyped ACTION (KL3004) and a javascript: URL (KL3003)", () => {
    const actionSource = pageWith(
      '    BUTTON\n        TEXT "Go"\n        ACTION "OPEN_CONTCT"\n    END',
    );
    const actionDiag = findDiag(compile(actionSource).diagnostics, "KL3004");
    const actionFixed = applyFix(actionSource, actionDiag);
    expect(actionFixed).toContain('ACTION "OPEN_CONTACT"');
    // The KL3004 error is gone; a KL3004 warning may remain because the
    // test page has no FORM (OPEN_CONTACT falls back to an email link).
    expect(
      compile(actionFixed).diagnostics.filter((d) => d.code === "KL3004" && d.severity === "error"),
    ).toEqual([]);

    const urlSource = pageWith(
      '    LINK\n        TEXT "x"\n        URL "javascript:alert(1)"\n    END',
    );
    const urlDiag = findDiag(compile(urlSource).diagnostics, "KL3003");
    const urlFixed = applyFix(urlSource, urlDiag);
    expect(urlFixed).toContain('URL "#"');
    expect(compile(urlFixed).diagnostics.filter((d) => d.code === "KL3003")).toEqual([]);
  });

  it("applyEdits ignores out-of-range edits and applies in reverse order", () => {
    const source = "abc\ndef\n";
    expect(
      applyEdits(source, [
        { line: 99, column: 1, endLine: 99, endColumn: 2, newText: "x" },
        { line: 1, column: 99, endLine: 1, endColumn: 100, newText: "x" },
      ]),
    ).toBe(source);

    const edited = applyEdits(source, [
      { line: 1, column: 1, endLine: 1, endColumn: 2, newText: "A" },
      { line: 2, column: 1, endLine: 2, endColumn: 2, newText: "D" },
    ]);
    expect(edited).toBe("Abc\nDef\n");

    const noFix = applyFix(source, {
      severity: "error",
      code: "KL9999",
      message: "no fix here",
      span: { line: 1, column: 1, endLine: 1, endColumn: 2 },
    });
    expect(noFix).toBe(source);
  });
});

describe("printer round-trip", () => {
  for (const example of ["plain.kelik", "contact.kelik", "zee-developers.kelik"]) {
    it(`parse → print → parse is stable for ${example}`, () => {
      const source = readExample(example);
      const first = parse(source);
      expect(first.ast).not.toBeNull();
      const printed = print(first.ast as NonNullable<typeof first.ast>);
      expect(printed.startsWith(`// kelik: ${SPEC_VERSION}\n`)).toBe(true);

      const second = parse(printed);
      expect(second.ast).not.toBeNull();
      expect(second.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(canonicalize(second.ast as NonNullable<typeof second.ast>)).toEqual(
        canonicalize(first.ast as NonNullable<typeof first.ast>),
      );

      // Printing is idempotent: a second print changes nothing.
      expect(print(second.ast as NonNullable<typeof second.ast>)).toBe(printed);
    });
  }

  it("round-trips inline BUTTON, SCRIPT lines and escaped strings", () => {
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      "BODY",
      '    BUTTON "Say \\"hi\\"\\nnow"',
      "END BODY",
      "SCRIPT",
      "    reserved words here",
      "END SCRIPT",
      "END PAGE",
      "",
    ].join("\n");
    const first = parse(source);
    expect(first.ast).not.toBeNull();
    const printed = print(first.ast as NonNullable<typeof first.ast>);
    const second = parse(printed);
    expect(canonicalize(second.ast as NonNullable<typeof second.ast>)).toEqual(
      canonicalize(first.ast as NonNullable<typeof first.ast>),
    );
  });

  it("round-trips a plugin node", () => {
    const source = pageWith(
      '    plugin:TESTIMONIAL\n        QUOTE "Great work"\n        P "Nested"\n    END\n    plugin:BADGE "New"',
    );
    const first = parse(source);
    expect(first.ast).not.toBeNull();
    const printed = print(first.ast as NonNullable<typeof first.ast>);
    expect(printed).toContain("plugin:TESTIMONIAL");
    const second = parse(printed);
    expect(canonicalize(second.ast as NonNullable<typeof second.ast>)).toEqual(
      canonicalize(first.ast as NonNullable<typeof first.ast>),
    );
  });
});

describe("spec version plumbing", () => {
  it("stamps specVersion and reads declaredVersion from the header", () => {
    const withHeader = parse(`// kelik: 3.0\n${pageWith('    H1 "Hi"')}`);
    expect(withHeader.ast?.specVersion).toBe(SPEC_VERSION);
    expect(withHeader.ast?.declaredVersion).toBe("3.0");
    expect(withHeader.diagnostics.filter((d) => d.code === "KL3016")).toEqual([]);

    const withoutHeader = parse(pageWith('    H1 "Hi"'));
    expect(withoutHeader.ast?.specVersion).toBe(SPEC_VERSION);
    expect(withoutHeader.ast?.declaredVersion).toBeNull();
  });

  it("accepts the legacy // zarvik: header as an alias", () => {
    const legacy = parse(`// zarvik: 3.0\n${pageWith('    H1 "Hi"')}`);
    expect(legacy.ast?.declaredVersion).toBe("3.0");
    expect(legacy.diagnostics.filter((d) => d.code === "KL3016")).toEqual([]);
  });

  it("warns KL3016 for a 2.x file and names the 3.0 layout change (file still compiles)", () => {
    const result = parse(`// kelik: 2.3\n${pageWith('    H1 "Hi"')}`);
    expect(result.ast?.declaredVersion).toBe("2.3");
    const diag = findDiag(result.diagnostics, "KL3016");
    expect(diag.severity).toBe("warning");
    expect(diag.message).toContain(`File targets spec 2.3; compiler implements ${SPEC_VERSION}`);
    expect(diag.message).toContain("full-bleed");
    const compiled = compile(`// kelik: 2.3\n${pageWith('    H1 "Hi"')}`);
    expect(compiled.html).not.toBeNull();
  });

  it("warns KL3016 for a 1.x file and names the default-target change (file still compiles)", () => {
    const result = parse(`// kelik: 1.2\n${pageWith('    H1 "Hi"')}`);
    expect(result.ast?.declaredVersion).toBe("1.2");
    const diag = findDiag(result.diagnostics, "KL3016");
    expect(diag.severity).toBe("warning");
    expect(diag.message).toContain(`File targets spec 1.2; compiler implements ${SPEC_VERSION}`);
    expect(diag.message).toContain('TARGET "canvas"');
    // A warning, not an error: the 1.x program still compiles (to html).
    const compiled = compile(`// kelik: 1.2\n${pageWith('    H1 "Hi"')}`);
    expect(compiled.html).not.toBeNull();
    expect(compiled.target).toBe("html");
  });

  it("warns KL3016 when the declared version differs", () => {
    const result = parse(`// kelik: 0.9\n${pageWith('    H1 "Hi"')}`);
    expect(result.ast?.declaredVersion).toBe("0.9");
    const diag = findDiag(result.diagnostics, "KL3016");
    expect(diag.severity).toBe("warning");
    expect(diag.message).toContain(`File targets spec 0.9; compiler implements ${SPEC_VERSION}`);
  });
});
