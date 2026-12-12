/**
 * Kelik CMS/Studio — Version history + one-click rollback (3.20).
 * Pure and browser-safe, like src/studio/shop.ts.
 *
 * The rule, everywhere: a snapshot is taken on publish, and a
 * restore happens only when the restored version passes the
 * verify gate. If verify fails, the current version is kept
 * untouched and the caller gets a clear error — a broken old
 * version can never replace a working site. The editor server
 * (src/editor/api.ts) enforces the same rule over its publish
 * history; this module is the Studio-side model.
 *
 * Roles use TEAM_PERMISSIONS (src/shop.ts): publishing and
 * rolling back need "publish" (owner + editor; viewer is
 * read-only and can only look at the list). With a backend the
 * same matrix is enforced server-side.
 */
import { type TeamMember } from "../shop.js";
export interface VersionPage {
    name: string;
    file: string;
    path: string;
    source: string;
}
export interface VersionVerify {
    ok: boolean;
    claimsPassed: number;
    claimsTotal: number;
    /** Plain problems when ok is false (compile errors, failed claims). */
    problems: string[];
}
export interface VersionSnapshot {
    id: string;
    /** ISO timestamp of the publish that took this snapshot. */
    at: string;
    by: string;
    summary: string;
    projectName: string;
    pages: VersionPage[];
    /** Extra project files (kelik.json, partials, …), verbatim. */
    files: Record<string, string>;
    verify: VersionVerify;
    /** Set when this publish restored an earlier snapshot. */
    rollbackOf?: string;
}
/** Newest first. */
export declare function listVersions(versions: VersionSnapshot[]): VersionSnapshot[];
export interface SnapshotInput {
    projectName: string;
    pages: VersionPage[];
    files: Record<string, string>;
    summary: string;
    verify: VersionVerify;
    rollbackOf?: string;
}
/**
 * Take the publish snapshot. Refused for viewers, and refused
 * when the publish did not pass verify — history only ever
 * holds versions that proved themselves, so rollback targets
 * start from a known-good state (they are still re-verified on
 * restore: the compiler may have moved on since).
 */
export declare function createVersionSnapshot(actor: TeamMember, input: SnapshotInput, now?: string, id?: string): VersionSnapshot;
/**
 * Add a snapshot to history, newest first, capped (default 20).
 * The cap drops the oldest entries only — never the one just
 * published.
 */
export declare function addVersion(versions: VersionSnapshot[], snapshot: VersionSnapshot, cap?: number): VersionSnapshot[];
export type RollbackPlan = {
    ok: true;
    /** The snapshot being restored. */
    restored: VersionSnapshot;
    verify: VersionVerify;
} | {
    ok: false;
    /** Clear, user-facing reason; current version is kept. */
    error: string;
    verify: VersionVerify | null;
};
/**
 * Plan a one-click rollback: re-verify the target snapshot
 * first (the caller supplies the gate — compile + proof check
 * of every page). Only a PASS returns ok:true; anything else
 * keeps the current version and explains why. Nothing is
 * mutated here — the caller applies `restored` only on ok.
 */
export declare function planRollback(versions: VersionSnapshot[], actor: TeamMember, versionId: string, verifySnapshot: (snapshot: VersionSnapshot) => VersionVerify): RollbackPlan;
/** One-line history label for the Studio list. */
export declare function versionLabel(version: VersionSnapshot): string;
