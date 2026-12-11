/**
 * Kelik recursive-descent parser.
 *
 * The language is line-oriented: every command occupies one line, blocks
 * are closed by END (optionally `END <NAME>`), and properties are
 * `NAME value` lines inside HEAD / STYLE / prop blocks.
 *
 * Error handling: the parser never throws. On an error it records a
 * Diagnostic and recovers by skipping to the next Newline token, so a
 * single pass can report several independent mistakes. It always builds
 * a best-effort AST; `ast` is null only when no PAGE block exists at all.
 *
 * Note on KL3005 (duplicate HEAD/STYLE/BODY/SCRIPT): the AST stores a
 * single slot per block kind, so a duplicate cannot survive into the
 * tree for the semantic analyzer to find. The parser therefore emits
 * KL3005 itself, keeps the FIRST block, and discards later duplicates
 * (still parsing them so token consumption stays in sync).
 */
import type { Diagnostic } from "./diagnostics.js";
import type { BodyNode, StylesNode, ComponentNode, LayoutNode, ProgramNode } from "./ast.js";
import type { PluginRegistry } from "./plugins.js";
export interface ParseResult {
    ast: ProgramNode | null;
    diagnostics: Diagnostic[];
}
export declare function parse(source: string, registry?: PluginRegistry): ParseResult;
/** Parse a LAYOUT file (spec 3.5). Never throws. */
export declare function parseLayoutFile(source: string, registry?: PluginRegistry): {
    layout: LayoutNode | null;
    diagnostics: Diagnostic[];
};
/**
 * Parse a project styles file (spec 3.4): a bare STYLES block, or a
 * PAGE/LAYOUT wrapper holding one. Returns the class library.
 * Never throws.
 */
export declare function parseStylesFile(source: string, registry?: PluginRegistry): {
    styles: StylesNode | null;
    diagnostics: Diagnostic[];
};
/**
 * Parse a component library file (spec 3.10): bare COMPONENT
 * blocks, as shipped by the component registry and installed by
 * `kelik add`. Never throws.
 */
export declare function parseComponentFile(source: string, registry?: PluginRegistry): {
    components: ComponentNode[];
    diagnostics: Diagnostic[];
};
/** Parse an INCLUDE partial (spec 3.5): bare body commands. Never throws. */
export declare function parseBodyFragment(source: string, registry?: PluginRegistry): {
    children: BodyNode[];
    diagnostics: Diagnostic[];
};
