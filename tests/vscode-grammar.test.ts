/**
 * VS Code extension assets (Milestone 0, FIX 4): the generated
 * TextMate grammar is valid JSON and covers every command and
 * property in grammar.json, so highlighting cannot drift from the
 * language definition.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildGrammarJson } from "../src/grammar.js";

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
});
