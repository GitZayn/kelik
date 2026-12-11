/**
 * Kelik Plugin SDK — permission audit (spec 3.15).
 *
 * The audit is the structural guarantee behind the permissions
 * screen: it walks every component's AST and proves the extension
 * touches only what its manifest declares.
 *
 * - DATA access: BIND / DATATABLE / DATASTATS need the table in
 *   permissions.data.read; DATAFORM and editable tables need
 *   write. A manifest that declares "read" while a component
 *   writes is a lie and fails (KL3157). BIND placeholders must
 *   name declared schema fields; LIVE bindings need
 *   permissions.liveData.
 * - Forms: every ACTION / DESTINATION endpoint must match a
 *   declared form destination. An undeclared endpoint — the
 *   classic "send the enquiry to my server too" — fails.
 * - External hosts: LINK URLs and media sources with a static
 *   host must be declared under externalLinks / externalMedia.
 *   A URL built from a prop must still write its host literally
 *   (https://wa.me/{{phone}}) so owners can see the destination.
 * - Effects: particle counts sum against the declared budget;
 *   RELAXED (the budget-relaxation escape hatch) is forbidden in
 *   extensions — owners never inherit a relaxation they did not
 *   write (KL3156).
 * - Forbidden constructs (KL3156): plugin: commands (arbitrary
 *   compiler plugins), INCLUDE (file access), PLAYGROUND (loads
 *   a compiler bundle), CALL / PAYBUTTON (payments and backend
 *   actions are the site owner's declarations, never an
 *   extension's), and USE of components the package does not ship.
 *
 * The audit is static and total: it runs identically in
 * `kelik extension test`, in Studio before install, and in the
 * registry CI. Compilation and proof verification then re-check
 * the result on a real page (gauntlet.ts).
 */
import { type ComponentNode } from "../ast.js";
import { type ExtensionDiagnostic } from "./manifest.js";
import type { ExtensionPackage } from "./package.js";
export interface AuditResult {
    diagnostics: ExtensionDiagnostic[];
    /** Parsed components (empty when parsing failed). */
    components: ComponentNode[];
    /** Tables the components actually read / write (audit-derived). */
    usedData: {
        read: string[];
        write: string[];
    };
    /** Particle total across all components. */
    particles: number;
    /** External hosts actually referenced. */
    usedHosts: {
        links: string[];
        media: string[];
    };
}
/** Audit one extension package against its manifest. */
export declare function auditPackage(pkg: ExtensionPackage): AuditResult;
