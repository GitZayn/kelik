#!/usr/bin/env node
/**
 * Generate the VS Code TextMate grammar from grammar.json — the same
 * machine-readable language definition the compiler serializes from
 * src/grammar.ts, so editor highlighting can never drift from the
 * language. Run after regenerating grammar.json:
 *
 *   npm run build && node dist/cli.js grammar > grammar.json
 *   node scripts/gen-textmate.mjs
 *
 * Output: editors/vscode/syntaxes/kelik.tmLanguage.json
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const grammar = JSON.parse(readFileSync(join(root, "grammar.json"), "utf8"));

const commandNames = grammar.commands.map((c) => c.name);
const propNames = new Set();
for (const cmd of grammar.commands) {
  for (const prop of cmd.props ?? []) propNames.add(prop.name);
}
for (const prop of [...(grammar.styleProps ?? []), ...(grammar.headProps ?? [])]) {
  propNames.add(prop.name);
}
// Structural keywords that are not commands/props in grammar.json.
for (const extra of ["END", "TRUE", "FALSE"]) propNames.delete(extra);

const byLengthDesc = (names) => [...names].sort((a, b) => b.length - a.length).join("|");

const textmate = {
  $schema:
    "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
  name: "Kelik",
  scopeName: "source.kelik",
  fileTypes: ["kelik"],
  patterns: [
    { include: "#comment" },
    { include: "#string" },
    { include: "#plugin" },
    { include: "#command" },
    { include: "#property" },
    { include: "#boolean" },
    { include: "#number" },
  ],
  repository: {
    comment: {
      patterns: [
        {
          name: "comment.line.double-slash.kelik",
          match: "//.*$",
        },
      ],
    },
    string: {
      patterns: [
        {
          name: "string.quoted.double.kelik",
          begin: '"',
          end: '"',
          patterns: [
            { name: "constant.character.escape.kelik", match: "\\\\." },
            {
              name: "constant.numeric.kelik",
              match: "\\b[0-9]+(?:\\.[0-9]+)?(?:px|em|rem|%|KB|MB|KiB|MiB|B)?\\b",
            },
          ],
        },
      ],
    },
    plugin: {
      patterns: [
        {
          name: "support.type.plugin.kelik",
          match: "(?i)\\bplugin:[A-Za-z][A-Za-z0-9]*\\b",
        },
      ],
    },
    command: {
      patterns: [
        {
          name: "keyword.control.kelik",
          match: `(?i)\\b(?:${byLengthDesc(commandNames)}|END)\\b`,
        },
      ],
    },
    property: {
      patterns: [
        {
          name: "variable.parameter.kelik",
          match: `(?i)\\b(?:${byLengthDesc(propNames)})\\b`,
        },
      ],
    },
    boolean: {
      patterns: [
        {
          name: "constant.language.boolean.kelik",
          match: "(?i)\\b(?:TRUE|FALSE)\\b",
        },
      ],
    },
    number: {
      patterns: [
        {
          name: "constant.numeric.kelik",
          match: "\\b[0-9]+(?:\\.[0-9]+)?\\b",
        },
      ],
    },
  },
};

const outPath = join(root, "editors", "vscode", "syntaxes", "kelik.tmLanguage.json");
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(textmate, null, 2)}\n`, "utf8");
console.log(
  `Wrote ${outPath} (${commandNames.length} commands, ${propNames.size} properties, spec ${grammar.specVersion})`,
);
