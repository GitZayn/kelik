/**
 * CSS generation.
 *
 * Lightweight rule (locked): the stylesheet contains ONLY rules for
 * elements actually present on the page, user declarations are merged
 * into the matching base rule instead of repeating selectors, and the
 * output is minified (no whitespace beyond what CSS requires).
 */
import type { BodyNode, ProgramNode, Prop } from "../ast.js";
/**
 * Translate Kelik style props to CSS declarations (spec 3.4). Shared
 * by STYLE rules, class rules and inline instance styles so the HTML
 * target matches the canvas renderer's property coverage. Structural
 * props (RATIOS/VALIGN/JUSTIFY/WRAP/ANCHOR and breakpoint overrides)
 * are handled by the caller via generated classes / context.
 */
export declare function styleDecls(props: Prop[], opts?: {
    global?: boolean;
    selector?: string;
    classRule?: boolean;
}): [string, string][];
/** Ordered map of CSS property -> value for one selector. */
type Decls = Map<string, string>;
export interface GenClass {
    name: string;
    base: Decls;
    mobile: Decls;
    tablet: Decls;
    /** Extra raw rules (descendants, ::after, focus) for this class. */
    extra: string[];
}
/**
 * Generated classes (spec 3.4): elements whose styling needs media
 * queries or descendant rules (breakpoint overrides, RATIOS grids,
 * carousel colours, check lists, glow, focus colours) get a
 * deterministic `k-x<n>` class in document order. The HTML renderer
 * assigns the same names via this map (node identity keys).
 */
export declare function generatedClasses(ast: ProgramNode): Map<BodyNode, GenClass>;
export declare function generateCss(ast: ProgramNode): string;
export {};
