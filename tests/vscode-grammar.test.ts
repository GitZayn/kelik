/**
 * VS Code extension assets (Milestone 0, FIX 4): the generated
 * TextMate grammar is valid JSON and covers every command and
 * property in grammar.json, so highlighting cannot drift from the
 * language definition.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGrammarJson } from "../src/grammar.js";
import { parse } from "../src/parser.js";

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

describe("vscode TextMate grammar", () => {
  const tm = readJson("../editors/vscode/syntaxes/kelik.tmLanguage.json") as {
    scopeName: string;
    repository: Record<string, { patterns: { match?: string; name?: string }[] }>;
  };
  const grammar = buildGrammarJson();

  it("is valid JSON with the kelik scope", () => {
    expect(tm.scopeName).toBe("source.kelik");
    expect(tm.repository.command).toBeDefined();
    expect(tm.repository.string).toBeDefined();
    expect(tm.repository.comment).toBeDefined();
  });

  it("covers every grammar.json command name", () => {
    const commandPattern = tm.repository.command.patterns.map((p) => p.match ?? "").join(" ");
    for (const cmd of grammar.commands) {
      expect(commandPattern, `TextMate grammar should highlight ${cmd.name}`).toContain(cmd.name);
    }
  });

  it("covers every head/style property name, including TARGET", () => {
    const propPattern = tm.repository.property.patterns.map((p) => p.match ?? "").join(" ");
    for (const prop of [...grammar.headProps, ...grammar.styleProps]) {
      expect(propPattern, `TextMate grammar should highlight ${prop.name}`).toContain(prop.name);
    }
    expect(propPattern).toContain("TARGET");
  });

  it("extension manifest wires language, grammar, snippets and cliPath", () => {
    const pkg = readJson("../editors/vscode/package.json") as {
      contributes: {
        languages: { id: string; extensions: string[] }[];
        grammars: { path: string }[];
        snippets: { path: string }[];
        configuration: { properties: Record<string, { default: string }> };
      };
    };
    expect(pkg.contributes.languages[0]?.id).toBe("kelik");
    expect(pkg.contributes.languages[0]?.extensions).toContain(".kelik");
    expect(pkg.contributes.grammars[0]?.path).toContain("kelik.tmLanguage.json");
    expect(pkg.contributes.snippets[0]?.path).toContain("kelik.json");
    expect(pkg.contributes.configuration.properties["kelik.cliPath"]?.default).toBe("kelik");
  });

  it("snippets and language configuration are valid JSON", () => {
    const snippets = readJson("../editors/vscode/snippets/kelik.json") as Record<string, unknown>;
    expect(Object.keys(snippets)).toContain("Page skeleton");
    expect(Object.keys(snippets)).toContain("Contact form");
    const langConfig = readJson("../editors/vscode/language-configuration.json") as {
      comments: { lineComment: string };
    };
    expect(langConfig.comments.lineComment).toBe("//");
  });

  it("manifest wires the language server client (spec 3.10)", () => {
    const pkg = readJson("../editors/vscode/package.json") as {
      dependencies?: Record<string, string>;
      contributes: {
        commands?: { command: string }[];
        configuration: {
          properties: Record<string, { default: unknown }>;
        };
      };
    };
    expect(pkg.dependencies?.["vscode-languageclient"]).toBeDefined();
    expect(
      pkg.contributes.configuration.properties["kelik.useLanguageServer"]?.default,
    ).toBe(true);
    expect(pkg.contributes.commands?.map((c) => c.command)).toContain("kelik.restartServer");
  });

  it("language configuration folds and indents the full block set", () => {
    const langConfig = readJson("../editors/vscode/language-configuration.json") as {
      folding: { markers: { start: string; end: string } };
      indentationRules: { increaseIndentPattern: string; decreaseIndentPattern: string };
      wordPattern: string;
    };
    const start = new RegExp(langConfig.folding.markers.start);
    for (const line of ["SECTION", "    COLUMNS", "CAROUSEL", 'DATA "orders" GITHUB "o/r"', 'TAB "Manual"', "HOVER", 'CLASS "card"', "OPENHOURS", "    IMAGE"]) {
      expect(start.test(line), `folding should start at: ${line}`).toBe(true);
    }
    for (const line of ['H1 "Inline heading"', '    TITLE "x"', '    SOURCE "/x.jpg"']) {
      // Inline leaf lines and property lines must not start folds.
      // (CLASS "card" prop lines share their spelling with CLASS
      // block openers, which regex folding cannot distinguish.)
      expect(start.test(line), `folding should not start at: ${line}`).toBe(false);
    }
    expect(new RegExp(langConfig.indentationRules.decreaseIndentPattern).test("END SECTION")).toBe(true);
    expect(langConfig.wordPattern).toContain(":");
  });
});

describe("vscode snippets parse as Kelik", () => {
  interface Snippet {
    prefix: string;
    body: string[];
  }
  const snippets = readJson("../editors/vscode/snippets/kelik.json") as Record<string, Snippet>;

  /** Substitute snippet placeholders with their defaults. */
  function expand(body: string[]): string {
    return body
      .join("\n")
      .replace(/\$\{\d+\|([^,}]+)[^}]*\}/g, "$1")
      .replace(/\$\{\d+:([^}]*)\}/g, "$1")
      .replace(/\$\d+/g, "x");
  }

  function syntaxErrors(source: string): string[] {
    return parse(source)
      .diagnostics.filter((d) => d.severity === "error" && /^KL[12]/.test(d.code))
      .map((d) => `${d.code}: ${d.message}`);
  }

  const wrapBody = (inner: string): string =>
    `PAGE "T"\nHEAD\n    TITLE "T"\nEND HEAD\nBODY\n${inner}\nEND BODY\nEND PAGE\n`;
  const wrapPageLevel = (inner: string): string =>
    `PAGE "T"\n${inner}\nBODY\n    H1 "T"\nEND BODY\nEND PAGE\n`;

  const PAGE_SNIPPETS = new Set(["Page skeleton", "Canvas page", "Layout page"]);
  const PAGE_LEVEL_SNIPPETS = new Set([
    "Budget head",
    "Business schema",
    "Styles class",
    "Style block",
    "Component",
  ]);

  for (const [name, snippet] of Object.entries(snippets)) {
    it(`snippet "${name}" (${snippet.prefix}) has no syntax errors`, () => {
      const expanded = expand(snippet.body);
      let source: string;
      if (PAGE_SNIPPETS.has(name)) {
        source = expanded;
      } else if (PAGE_LEVEL_SNIPPETS.has(name)) {
        source = wrapPageLevel(expanded);
      } else if (name === "Data table") {
        const [data, view] = expanded.split("\n\n");
        source = `PAGE "T"\nHEAD\n    TITLE "T"\nEND HEAD\n${data}\nBODY\n${view}\nEND BODY\nEND PAGE\n`;
      } else if (name === "Use component") {
        source =
          `PAGE "T"\nHEAD\n    TITLE "T"\nEND HEAD\n` +
          `COMPONENT "PriceCard"\n    PROP "title" TEXT\n    PROP "price" TEXT\n    H3 "{{title}}"\n    SLOT "content"\nEND COMPONENT\n` +
          `BODY\n${expanded}\nEND BODY\nEND PAGE\n`;
      } else {
        source = wrapBody(expanded);
      }
      expect(syntaxErrors(source), `snippet ${name} should parse`).toEqual([]);
    });
  }
});
