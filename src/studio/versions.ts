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

import { teamCan, type TeamMember } from "../shop.js";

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
export function listVersions(versions: VersionSnapshot[]): VersionSnapshot[] {
  return [...versions].sort((a, b) => b.at.localeCompare(a.at));
}

function assertCanPublish(actor: TeamMember, action: string): void {
  if (!teamCan(actor.role, "publish")) {
    throw new Error(`Role "${actor.role}" is read-only and cannot ${action}`);
  }
}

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
export function createVersionSnapshot(
  actor: TeamMember,
  input: SnapshotInput,
  now: string = new Date().toISOString(),
  id: string = `v-${now.replace(/[^0-9]/g, "").slice(0, 17)}`,
): VersionSnapshot {
  assertCanPublish(actor, "publish");
  if (!input.verify.ok) {
    throw new Error(
      `Publish stopped by the verify gate — no snapshot taken. ${input.verify.problems[0] ?? "The site did not pass its proof check."}`,
    );
  }
  if (input.pages.length === 0) {
    throw new Error("There are no pages to snapshot.");
  }
  return {
    id,
    at: now,
    by: actor.email,
    summary: input.summary.trim() || "Published from Kelik Studio",
    projectName: input.projectName,
    pages: input.pages.map((page) => ({ ...page })),
    files: { ...input.files },
    verify: { ...input.verify, problems: [...input.verify.problems] },
    ...(input.rollbackOf ? { rollbackOf: input.rollbackOf } : {}),
  };
}

/**
 * Add a snapshot to history, newest first, capped (default 20).
 * The cap drops the oldest entries only — never the one just
 * published.
 */
export function addVersion(
  versions: VersionSnapshot[],
  snapshot: VersionSnapshot,
  cap = 20,
): VersionSnapshot[] {
  const next = listVersions([
    snapshot,
    ...versions.filter((version) => version.id !== snapshot.id),
  ]);
  return next.slice(0, Math.max(1, cap));
}

export type RollbackPlan =
  | {
      ok: true;
      /** The snapshot being restored. */
      restored: VersionSnapshot;
      verify: VersionVerify;
    }
  | {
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
export function planRollback(
  versions: VersionSnapshot[],
  actor: TeamMember,
  versionId: string,
  verifySnapshot: (snapshot: VersionSnapshot) => VersionVerify,
): RollbackPlan {
  assertCanPublish(actor, "roll back");
  const target = versions.find((version) => version.id === versionId);
  if (!target) {
    return {
      ok: false,
      error: `Version "${versionId}" was not found — your current version is unchanged.`,
      verify: null,
    };
  }
  let verify: VersionVerify;
  try {
    verify = verifySnapshot(target);
  } catch (err) {
    return {
      ok: false,
      error: `Rollback stopped: that version could not be checked (${err instanceof Error ? err.message : String(err)}). Your current version is unchanged.`,
      verify: null,
    };
  }
  if (!verify.ok) {
    return {
      ok: false,
      error:
        `Rollback stopped by the verify gate — that version no longer passes, so your current version is unchanged. ` +
        (verify.problems[0] ?? "The proof check failed."),
      verify,
    };
  }
  return { ok: true, restored: target, verify };
}

/** One-line history label for the Studio list. */
export function versionLabel(version: VersionSnapshot): string {
  const when = version.at.slice(0, 16).replace("T", " ");
  const pages = `${version.pages.length} page${version.pages.length === 1 ? "" : "s"}`;
  const proof = `verify ${version.verify.claimsPassed}/${version.verify.claimsTotal}`;
  const restored = version.rollbackOf ? ` · restored ${version.rollbackOf}` : "";
  return `${when} · ${version.summary} · ${pages} · ${proof}${restored}`;
}
