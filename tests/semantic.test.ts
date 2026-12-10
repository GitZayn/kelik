import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic.js";
import type { Diagnostic } from "../src/diagnostics.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

/** Parse (asserting the source is syntactically valid), then analyze. */
function analyzeSource(source: string): Diagnostic[] {
  const { ast, diagnostics } = parse(source);
  expect(
    diagnostics.filter((d) => d.severity === "error"),
    "test source should parse cleanly",
  ).toEqual([]);
  expect(ast).not.toBeNull();
  return analyze(ast!);
}

function pageWithBody(body: string, head = '    TITLE "T"'): string {
  return [
    'PAGE "T"',
    "HEAD",
    head,
    "END HEAD",
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function errorsWith(
  diagnostics: Diagnostic[],
  code: string,
): Diagnostic[] {
  return diagnostics.filter((d) => d.code === code && d.severity === "error");
}

describe("semantic: required properties (KL3002)", () => {
  it("reports KL3002 when IMAGE has no SOURCE", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        ["    IMAGE", '        ALT "A picture"', "    END"].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3002")).toHaveLength(1);
  });

  it("accepts IMAGE with SOURCE and ALT", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    IMAGE",
          '        SOURCE "/images/a.jpg"',
          '        ALT "A picture"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3002")).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("semantic: URL safety (KL3003)", () => {
  it("reports KL3003 for a javascript: URL", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    LINK",
          '        TEXT "Click"',
          '        URL "javascript:alert(1)"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3003")).toHaveLength(1);
  });

  it("accepts an https URL", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    LINK",
          '        TEXT "Example"',
          '        URL "https://example.com"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3003")).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("accepts a root-relative URL", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    LINK",
          '        TEXT "About"',
          '        URL "/about"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3003")).toEqual([]);
  });
});

describe("semantic: button actions (KL3004)", () => {
  it('reports KL3004 for ACTION "HACK"', () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    BUTTON",
          '        TEXT "Click"',
          '        ACTION "HACK"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3004")).toHaveLength(1);
  });

  it('accepts ACTION "OPEN_CONTACT"', () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          "    BUTTON",
          '        TEXT "Get Started"',
          '        ACTION "OPEN_CONTACT"',
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3004")).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("semantic: input types (KL3008)", () => {
  it('reports KL3008 for INPUT TYPE "FILE"', () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          '    FORM "F"',
          "        INPUT",
          '            TYPE "FILE"',
          '            NAME "Upload"',
          "        END",
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3008")).toHaveLength(1);
  });

  it('accepts INPUT TYPE "EMAIL"', () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          '    FORM "F"',
          "        INPUT",
          '            TYPE "EMAIL"',
          '            NAME "Email"',
          "        END",
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3008")).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("semantic: duplicate input ids (KL3013)", () => {
  it('reports KL3013 when "Full Name" and "full-name" collide', () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          '    FORM "F"',
          "        INPUT",
          '            TYPE "TEXT"',
          '            NAME "Full Name"',
          "        END",
          "        INPUT",
          '            TYPE "TEXT"',
          '            NAME "full-name"',
          "        END",
          "    END",
        ].join("\n"),
      ),
    );
    // Both names slugify to the same generated id "full-name".
    expect(errorsWith(diagnostics, "KL3013").length).toBeGreaterThanOrEqual(1);
  });

  it("accepts two inputs with distinct names", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        [
          '    FORM "F"',
          "        INPUT",
          '            TYPE "TEXT"',
          '            NAME "Full Name"',
          "        END",
          "        INPUT",
          '            TYPE "EMAIL"',
          '            NAME "Email"',
          "        END",
          "    END",
        ].join("\n"),
      ),
    );
    expect(errorsWith(diagnostics, "KL3013")).toEqual([]);
  });
});

describe("semantic: missing TITLE is a warning, not an error", () => {
  it("warns when HEAD has no TITLE but reports no error", () => {
    const diagnostics = analyzeSource(
      pageWithBody('    H1 "Hello"', '    DESCRIPTION "No title here"'),
    );
    const warnings = diagnostics.filter((d) => d.severity === "warning");
    expect(warnings.length).toBeGreaterThanOrEqual(1);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("does not warn when TITLE is present", () => {
    const diagnostics = analyzeSource(pageWithBody('    H1 "Hello"'));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(
      diagnostics.filter(
        (d) => d.severity === "warning" && /title/i.test(d.message),
      ),
    ).toEqual([]);
  });
});

describe("semantic: valid examples", () => {
  it("reports no errors for the contact example", () => {
    const diagnostics = analyzeSource(readExample("contact.kelik"));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("reports no errors for the zee-developers example", () => {
    const diagnostics = analyzeSource(readExample("zee-developers.kelik"));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("reports no errors for the plain example", () => {
    const diagnostics = analyzeSource(readExample("plain.kelik"));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("semantic: style values and action placement", () => {
  it("rejects a style value that breaks out of its declaration (KL3019)", () => {
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      "STYLE",
      '    COLOR "red; } body { display:none"',
      "END STYLE",
      "BODY",
      '    H1 "Hi"',
      "END BODY",
      "END PAGE",
    ].join("\n");
    const diagnostics = analyzeSource(source);
    expect(diagnostics.some((d) => d.code === "KL3019" && d.severity === "error")).toBe(true);
  });

  it("rejects SUBMIT_FORM outside a FORM (KL3004 error)", () => {
    const diagnostics = analyzeSource(
      pageWithBody('    BUTTON\n        TEXT "Send"\n        ACTION "SUBMIT_FORM"\n    END'),
    );
    expect(diagnostics.some((d) => d.code === "KL3004" && d.severity === "error")).toBe(true);
  });

  it("warns (not errors) for OPEN_CONTACT without a FORM (KL3004 warning)", () => {
    const diagnostics = analyzeSource(
      pageWithBody('    BUTTON\n        TEXT "Contact"\n        ACTION "OPEN_CONTACT"\n    END'),
    );
    const kl3004 = diagnostics.filter((d) => d.code === "KL3004");
    expect(kl3004).toHaveLength(1);
    expect(kl3004[0]?.severity).toBe("warning");
  });

  it("rejects a string where a boolean is required (KL3010)", () => {
    const diagnostics = analyzeSource(
      pageWithBody(
        '    FORM "F"\n        INPUT\n            TYPE "TEXT"\n            NAME "Name"\n            REQUIRED "yes"\n        END\n    END',
      ),
    );
    expect(diagnostics.some((d) => d.code === "KL3010" && d.severity === "error")).toBe(true);
  });
});
