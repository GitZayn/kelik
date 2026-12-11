/**
 * Kelik MCP language card (spec 3.9): the compact, complete brief an
 * AI agent needs to author valid Kelik. Generated from the same
 * grammar tables the semantic analyzer uses (src/grammar.ts), so the
 * card can never drift from the compiler. Served by the
 * `kelik_grammar` MCP tool and as the `kelik://grammar` resource.
 */

import { buildGrammarJson, COMPILER_VERSION, SPEC_VERSION, type CommandSpec, type PropSpec } from "../grammar.js";

function propLine(p: PropSpec): string {
  const bits = [p.name];
  if (p.required) bits.push("(required)");
  if (p.values && p.values.length > 0) bits.push(`one of: ${p.values.join(" | ")}`);
  if (p.description) bits.push(`— ${p.description}`);
  return bits.join(" ");
}

function commandLine(c: CommandSpec): string {
  const lines: string[] = [`${c.name} [${c.kind}]${c.description ? ` — ${c.description}` : ""}`];
  for (const p of c.props) lines.push(`  prop ${propLine(p)}`);
  if (c.children && c.children.length > 0) lines.push(`  children: ${c.children.join(", ")}`);
  lines.push(`  example: ${c.example.replace(/\n/g, "\\n")}`);
  return lines.join("\n");
}

/** Rules an agent must follow that are not visible from the tables alone. */
export const LANGUAGE_RULES: string[] = [
  "Line-oriented: one command per line. Blocks close with END (named END BODY also works). Strings are double-quoted; escapes \\\" \\\\ \\n. // starts a comment. Keywords are case-insensitive — write UPPERCASE. Numbers and sizes must be quoted strings (\"16px\", \"44px\").",
  "Start every file with `// kelik: 3.9`. Exactly one PAGE per file. Inside PAGE, each of HEAD / STYLE / BODY / SCRIPT / BUSINESS / STYLES appears at most once, in any order; BODY is required.",
  "Targets: html (default, semantic HTML/CSS, zero JS unless an action needs it) or canvas (canvas-drawn with a semantic mirror). Set per page with HEAD TARGET \"html\"|\"canvas\", or per compile call.",
  "HEAD props: TITLE, DESCRIPTION, LANGUAGE, AUTHOR, BUDGET (byte cap, e.g. \"30kb\"), BADGE, TARGET, EDIT (boolean), ANALYTICS (GA4 id \"G-…\"), CANONICAL, OGIMAGE.",
  "STYLE: page-global style props apply to the whole page; an element keyword line (H1, BUTTON, …) opens a rule closed by END. Page-level WIDTH sets the content column (480–1600px, default 860). Containers accept leading instance props before their first child, overriding the element rule for that instance only.",
  "Full-bleed bands: a page-flow HEADER/SECTION/FOOTER with BACKGROUND or BACKGROUNDIMAGE bleeds edge-to-edge; content stays in the WIDTH column. Nest in a DIV for an inset box.",
  "Never invent prices, reviews, ratings or facts. Missing business data must be left out or marked as a TODO for the owner — the compiler and engine enforce honesty by design.",
  "Diagnostics are structured: every problem has a stable KL code, a 1-based span, and usually a machine-applicable fix (text edits). Apply fixes, recompile, repeat — that is the repair loop. Never ship output when any error-severity diagnostic exists: compile returns output null in that case.",
  "Budgets: HEAD BUDGET caps output bytes. Over-budget is KL3022 (error, no output, stats still measured). Aim for small pages: a plain page compiles to ~2.5 KB.",
  "Forms: FORM blocks with FIELD lines; ACTION \"SUBMIT_FORM\" on the submit BUTTON. Forms can post to Web3Forms (kelik.json forms.web3formsKey) or any https endpoint. A form without a configured endpoint reports honestly that it is not connected — never fake success.",
  "Multi-page projects: kelik.json declares pages, layouts, tokens and styles. LAYOUT \"name\" wraps a page; INCLUDE pulls partials; TOKEN references design tokens from kelik.json. Pass the whole file map to kelik_compile to build a project.",
  "Accessibility is checked, not optional: contrast, alt text (BGALT for background images), 44px tap targets and heading order are diagnosed. Fix warnings too — QA treats them as findings.",
  "Determinism: same source + same options → byte-identical output, proof record included. Every compiled page embeds a proof record; kelik_verify recomputes it claim by claim.",
];

/** Build the full language card text (deterministic). */
export function buildLanguageCard(): string {
  const g = buildGrammarJson();
  const out: string[] = [];
  out.push(`# Kelik language card (compiler ${COMPILER_VERSION}, spec ${SPEC_VERSION})`);
  out.push("");
  out.push("## Rules");
  for (const r of LANGUAGE_RULES) out.push(`- ${r}`);
  out.push("");
  out.push("## Commands");
  for (const c of g.commands) out.push(commandLine(c));
  out.push("");
  out.push("## Style properties (STYLE globals, element rules, instance props)");
  for (const p of g.styleProps) out.push(`- ${propLine(p)}`);
  out.push("");
  out.push("## Head properties");
  for (const p of g.headProps) out.push(`- ${propLine(p)}`);
  out.push("");
  out.push("## Form properties");
  for (const p of g.formProps) out.push(`- ${propLine(p)}`);
  out.push("");
  out.push("## Business (schema.org) properties");
  for (const p of g.businessProps) out.push(`- ${propLine(p)}`);
  out.push("");
  out.push(`Actions: ${g.actions.join(", ")}`);
  out.push(`Input types: ${g.inputTypes.join(", ")}`);
  out.push(`Field types: ${g.fieldTypes.join(", ")}`);
  out.push(`Submit modes: ${g.submitModes.join(", ")}`);
  out.push(`Button variants: ${g.buttonVariants.join(", ")}`);
  out.push(`Shadow presets: ${g.shadowPresets.join(", ")}`);
  out.push(`Text transforms: ${g.textTransforms.join(", ")}`);
  out.push(`Image positions: ${g.imagePositions.join(", ")}`);
  out.push(`Business types: ${g.businessTypes.join(", ")}`);
  out.push(`Targets: ${g.targets.join(", ")} (default ${g.defaultTarget})`);
  out.push("");
  out.push("## Error codes");
  for (const e of g.errorCodes) out.push(`- ${e.code}: ${e.meaning}`);
  out.push("");
  out.push("## Minimal page");
  out.push("```");
  out.push(`// kelik: ${SPEC_VERSION}\nPAGE "Hello"\nHEAD\n    TITLE "Hello"\n    DESCRIPTION "A first Kelik page."\nEND HEAD\nBODY\n    MAIN\n        H1 "Hello"\n        P "Built with Kelik."\n    END\nEND BODY\nEND PAGE`);
  out.push("```");
  return out.join("\n");
}
