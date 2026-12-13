/**
 * Default utility classes available on every site (Zain, MAK parity):
 * a Bootstrap-style flex row/column system usable anywhere a CLASS
 * prop is accepted — Builder elements, header/footer columns, plain
 * Kelik source — without defining anything in STYLES.
 *
 *   DIV
 *       CLASS "row"
 *       DIV
 *           CLASS "col-8 col-md-6 col-sm-12"
 *           ...
 *       END
 *       DIV
 *           CLASS "col-4 col-md-6 col-sm-12"
 *           ...
 *       END
 *   END
 *
 * col-N is N/12 of the row on desktop, col-md-N at tablet widths
 * (761–1024px), col-sm-N at mobile widths (≤760px). The container
 * system ships the same way: `.container` (mobile full width,
 * tablet max 720px, desktop max 1140px, centred), `.container-fluid`,
 * `.flex-row` and `.flex-col` — the default global CSS, emitted
 * only for classes a page actually uses. A site may still define
 * its own CLASS with the same name in STYLES; its declarations
 * layer over the utility defaults, and the owner's site-wide
 * custom CSS (Customizer / Global Styles) ships after both and
 * overrides them.
 */
import type { ClassDefNode } from "./ast.js";
export declare const UTILITY_CLASS_NAMES: string[];
export declare function isUtilityClass(name: string): boolean;
/** Synthetic class definition for a utility name, or null. */
export declare function utilityClassDef(name: string): ClassDefNode | null;
/**
 * Merge utility definitions under a site's own class definitions:
 * utilities the page references are included, and a site definition
 * with a utility name layers over the utility defaults.
 */
export declare function withUtilityClasses(defs: ClassDefNode[], referenced: ReadonlySet<string>): ClassDefNode[];
