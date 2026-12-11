/**
 * Kelik Plugin SDK — `kelik create-extension` scaffold (spec 3.15).
 *
 * Scaffolds a working testimonials extension a beginner can run
 * immediately: a manifest declaring a typed `reviews` table and
 * read permission, a component that BINDs the table, sample test
 * settings, and a README that walks through test → install →
 * publish. The scaffold passes `kelik extension test` out of the
 * box — the first thing a new author sees is green.
 */
export interface ScaffoldResult {
    dir: string;
    name: string;
    files: string[];
}
export declare function scaffoldExtension(name: string, parentDir?: string, options?: {
    force?: boolean;
}): ScaffoldResult;
