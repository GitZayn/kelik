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
import { teamCan } from "../shop.js";
/** Newest first. */
export function listVersions(versions) {
    return [...versions].sort((a, b) => b.at.localeCompare(a.at));
}
function assertCanPublish(actor, action) {
    if (!teamCan(actor.role, "publish")) {
        throw new Error(`Role "${actor.role}" is read-only and cannot ${action}`);
    }
}
/**
 * Take the publish snapshot. Refused for viewers, and refused
 * when the publish did not pass verify — history only ever
 * holds versions that proved themselves, so rollback targets
 * start from a known-good state (they are still re-verified on
 * restore: the compiler may have moved on since).
 */
export function createVersionSnapshot(actor, input, now = new Date().toISOString(), id = `v-${now.replace(/[^0-9]/g, "").slice(0, 17)}`) {
    assertCanPublish(actor, "publish");
    if (!input.verify.ok) {
        throw new Error(`Publish stopped by the verify gate — no snapshot taken. ${input.verify.problems[0] ?? "The site did not pass its proof check."}`);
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
export function addVersion(versions, snapshot, cap = 20) {
    const next = listVersions([
        snapshot,
        ...versions.filter((version) => version.id !== snapshot.id),
    ]);
    return next.slice(0, Math.max(1, cap));
}
/**
 * Plan a one-click rollback: re-verify the target snapshot
 * first (the caller supplies the gate — compile + proof check
 * of every page). Only a PASS returns ok:true; anything else
 * keeps the current version and explains why. Nothing is
 * mutated here — the caller applies `restored` only on ok.
 */
export function planRollback(versions, actor, versionId, verifySnapshot) {
    assertCanPublish(actor, "roll back");
    const target = versions.find((version) => version.id === versionId);
    if (!target) {
        return {
            ok: false,
            error: `Version "${versionId}" was not found — your current version is unchanged.`,
            verify: null,
        };
    }
    let verify;
    try {
        verify = verifySnapshot(target);
    }
    catch (err) {
        return {
            ok: false,
            error: `Rollback stopped: that version could not be checked (${err instanceof Error ? err.message : String(err)}). Your current version is unchanged.`,
            verify: null,
        };
    }
    if (!verify.ok) {
        return {
            ok: false,
            error: `Rollback stopped by the verify gate — that version no longer passes, so your current version is unchanged. ` +
                (verify.problems[0] ?? "The proof check failed."),
            verify,
        };
    }
    return { ok: true, restored: target, verify };
}
/** One-line history label for the Studio list. */
export function versionLabel(version) {
    const when = version.at.slice(0, 16).replace("T", " ");
    const pages = `${version.pages.length} page${version.pages.length === 1 ? "" : "s"}`;
    const proof = `verify ${version.verify.claimsPassed}/${version.verify.claimsTotal}`;
    const restored = version.rollbackOf ? ` · restored ${version.rollbackOf}` : "";
    return `${when} · ${version.summary} · ${pages} · ${proof}${restored}`;
}
//# sourceMappingURL=versions.js.map