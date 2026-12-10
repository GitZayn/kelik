import { describe, it, expect } from "vitest";
import { tokenize } from "../src/lexer.js";
import type { Token } from "../src/lexer.js";

function tokensOfKind(tokens: Token[], kind: Token["kind"]): Token[] {
  return tokens.filter((t) => t.kind === kind);
}

function codes(diagnostics: { code: string }[]): string[] {
  return diagnostics.map((d) => d.code);
}

const SMALL_PROGRAM = [
  'PAGE "Test"',
  "HEAD",
  '    TITLE "Hi"',
  "END HEAD",
  "BODY",
  '    H1 "Hello"',
  "    INPUT",
  "        REQUIRED TRUE",
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

describe("lexer: small program", () => {
  it("produces keywords, strings, booleans, newlines and a final EOF", () => {
    const { tokens, diagnostics } = tokenize(SMALL_PROGRAM);

    expect(diagnostics).toEqual([]);
    expect(tokens.length).toBeGreaterThan(0);

    // First token is the PAGE keyword.
    expect(tokens[0]).toMatchObject({ kind: "Keyword", value: "PAGE" });

    // Structural keywords are all present as Keyword tokens.
    const keywordValues = tokensOfKind(tokens, "Keyword").map((t) => t.value);
    for (const kw of ["PAGE", "HEAD", "END", "BODY", "H1"]) {
      expect(keywordValues).toContain(kw);
    }

    // String tokens carry their unquoted content.
    const stringValues = tokensOfKind(tokens, "String").map((t) => t.value);
    expect(stringValues).toContain("Test");
    expect(stringValues).toContain("Hi");
    expect(stringValues).toContain("Hello");

    // TRUE is a Boolean token.
    const booleans = tokensOfKind(tokens, "Boolean");
    expect(booleans.map((t) => t.value)).toContain("TRUE");

    // Line breaks are significant: Newline tokens separate the lines.
    expect(tokensOfKind(tokens, "Newline").length).toBeGreaterThan(0);

    // The token stream always ends with exactly one EOF token.
    expect(tokens[tokens.length - 1].kind).toBe("EOF");
    expect(tokensOfKind(tokens, "EOF")).toHaveLength(1);
  });

  it("tokenizes FALSE as a Boolean", () => {
    const { tokens, diagnostics } = tokenize("REQUIRED FALSE\n");
    expect(diagnostics).toEqual([]);
    expect(tokensOfKind(tokens, "Boolean").map((t) => t.value)).toEqual([
      "FALSE",
    ]);
  });

  it("tokenizes an unknown word as an Identifier without an error", () => {
    const { tokens, diagnostics } = tokenize('WIDGET "x"\n');
    expect(diagnostics).toEqual([]);
    expect(tokens[0]).toMatchObject({ kind: "Identifier", value: "WIDGET" });
  });

  it("returns just EOF for empty source", () => {
    const { tokens, diagnostics } = tokenize("");
    expect(diagnostics).toEqual([]);
    expect(tokens).toHaveLength(1);
    expect(tokens[0].kind).toBe("EOF");
  });
});

describe("lexer: string escapes", () => {
  it('unescapes \\" and \\n inside string literals', () => {
    // Source text: P "Say \"hi\"\nbye"
    const { tokens, diagnostics } = tokenize('P "Say \\"hi\\"\\nbye"\n');

    expect(diagnostics).toEqual([]);
    const strings = tokensOfKind(tokens, "String");
    expect(strings).toHaveLength(1);
    // \" becomes a literal quote, \n becomes a real newline character.
    expect(strings[0].value).toBe('Say "hi"\nbye');
  });

  it("keeps a plain string untouched", () => {
    const { tokens } = tokenize('H1 "We Build Modern Websites"\n');
    expect(tokensOfKind(tokens, "String")[0].value).toBe(
      "We Build Modern Websites",
    );
  });
});

describe("lexer: comments", () => {
  it("strips whole-line and trailing // comments", () => {
    const source = [
      "// this is a comment",
      'PAGE "X" // trailing comment',
      "BODY",
      '    H1 "Hello"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");

    const { tokens, diagnostics } = tokenize(source);

    expect(diagnostics).toEqual([]);
    // No token carries comment text.
    for (const t of tokens) {
      expect(t.value).not.toContain("comment");
      expect(t.value).not.toContain("//");
    }
    // The real program tokens survive (the comment line leaves a Newline).
    const firstReal = tokens.find((t) => t.kind !== "Newline");
    expect(firstReal).toMatchObject({ kind: "Keyword", value: "PAGE" });
    expect(tokensOfKind(tokens, "String").map((t) => t.value)).toContain(
      "Hello",
    );
  });
});

describe("lexer: errors", () => {
  it("reports KL1001 for an unterminated string", () => {
    const { diagnostics } = tokenize('P "oops\n');
    expect(codes(diagnostics)).toContain("KL1001");
    const diag = diagnostics.find((d) => d.code === "KL1001");
    expect(diag?.severity).toBe("error");
    expect(diag?.span.line).toBe(1);
  });

  it("reports KL1002 for a stray @ character", () => {
    const { diagnostics } = tokenize('PAGE "X"\n@\n');
    expect(codes(diagnostics)).toContain("KL1002");
    const diag = diagnostics.find((d) => d.code === "KL1002");
    expect(diag?.severity).toBe("error");
    expect(diag?.span.line).toBe(2);
    expect(diag?.span.column).toBe(1);
  });
});

describe("lexer: positions", () => {
  it("reports correct line/column for tokens on line 3", () => {
    const source = ['PAGE "Test"', "HEAD", '    TITLE "Hi"', "END HEAD"].join(
      "\n",
    );
    const { tokens } = tokenize(source);

    const title = tokens.find((t) => t.value === "TITLE");
    expect(title).toBeDefined();
    expect(title?.span.line).toBe(3);
    expect(title?.span.column).toBe(5); // four leading spaces

    const hi = tokens.find((t) => t.kind === "String" && t.value === "Hi");
    expect(hi).toBeDefined();
    expect(hi?.span.line).toBe(3);
    expect(hi?.span.column).toBe(11); // after '    TITLE '
    expect(hi?.span.endLine).toBe(3);
    expect(hi?.span.endColumn).toBeGreaterThan(hi?.span.column ?? 0);
  });

  it("tracks positions across multiple lines", () => {
    const { tokens } = tokenize(SMALL_PROGRAM);
    const h1 = tokens.find((t) => t.value === "H1");
    expect(h1?.span.line).toBe(6);
    expect(h1?.span.column).toBe(5);

    const eof = tokens[tokens.length - 1];
    expect(eof.kind).toBe("EOF");
    expect(eof.span.line).toBeGreaterThanOrEqual(11);
  });
});
