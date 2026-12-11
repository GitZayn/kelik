/**
 * Kelik MCP language card (spec 3.10): the compact, complete brief an
 * AI agent needs to author valid Kelik. Generated from the same
 * grammar tables the semantic analyzer uses (src/grammar.ts), so the
 * card can never drift from the compiler. Served by the
 * `kelik_grammar` MCP tool and as the `kelik://grammar` resource.
 */
/** Rules an agent must follow that are not visible from the tables alone. */
export declare const LANGUAGE_RULES: string[];
/** Build the full language card text (deterministic). */
export declare function buildLanguageCard(): string;
