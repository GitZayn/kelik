/**
 * Kelik Studio — application passwords (parity depth).
 * Pure and browser-safe.
 *
 * Per-user, per-application credentials for external tools
 * (mobile app, desktop editor, scripts) so nobody pastes their
 * real sign-in password into a third-party app. Rules, mirroring
 * the content-API keys in content-api.ts:
 *  - the plaintext is shown exactly once, stored only as a
 *    SHA-256 hash in the website's own database;
 *  - scopes are capped by the user's role capabilities — an
 *    application password can never do more than its owner;
 *  - revoking one app never touches the account password or
 *    other apps; disabled/invited accounts cannot authenticate;
 *  - optional expiry, last-used stamp, per-user active cap.
 *
 * This module decides; the caller's backend stores records and
 * calls authenticateApplicationPassword on each external
 * request (e.g. HTTP Basic username:app-password).
 */
import { sha256Hex } from "./content-api.js";
import { accountStatus, roleCan } from "./users.js";
/** Capability a scope requires from the owner's role. */
export const APP_SCOPE_CAPABILITY = {
    read: "view_dashboard",
    write: "edit_posts",
    publish: "publish_posts",
    media: "upload_media",
    shop: "manage_shop",
};
export const APP_PASSWORD_SCOPES = [
    { id: "read", label: "Read content" },
    { id: "write", label: "Create and edit drafts" },
    { id: "publish", label: "Publish posts" },
    { id: "media", label: "Upload media" },
    { id: "shop", label: "Manage shop" },
];
export const MAX_APP_PASSWORDS_PER_USER = 10;
function randomHex(bytes) {
    const array = new Uint8Array(bytes);
    const cryptoObj = globalThis.crypto;
    if (!cryptoObj?.getRandomValues)
        throw new Error("Secure random numbers are not available in this environment.");
    cryptoObj.getRandomValues(array);
    return [...array].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqual(a, b) {
    if (a.length !== b.length)
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1)
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}
/** Scopes this account is allowed to grant (role-capped). */
export function grantableScopes(account) {
    if (accountStatus(account) !== "active")
        return [];
    return APP_PASSWORD_SCOPES.map((s) => s.id).filter((scope) => roleCan(account.role, APP_SCOPE_CAPABILITY[scope]));
}
/**
 * Create an application password. Returns the plaintext once —
 * show it, then store only `record`.
 */
export function createApplicationPassword(account, existing, input, now = new Date()) {
    if (accountStatus(account) !== "active")
        throw new Error("Only an active account can create application passwords.");
    const name = input.name.trim();
    if (name === "")
        throw new Error("Name the app this password is for (for example \"Phone app\").");
    if (name.length > 80)
        throw new Error("The app name is over 80 characters.");
    const scopes = [...new Set(input.scopes)];
    if (scopes.length === 0)
        throw new Error("Choose at least one scope for this app.");
    const grantable = grantableScopes(account);
    for (const scope of scopes) {
        if (!grantable.includes(scope))
            throw new Error(`Your role cannot grant the "${scope}" scope — an application password can never do more than its owner.`);
    }
    const mine = existing.filter((r) => r.username.toLowerCase() === account.username.toLowerCase() && !r.revoked);
    if (mine.length >= MAX_APP_PASSWORDS_PER_USER)
        throw new Error(`You already have ${MAX_APP_PASSWORDS_PER_USER} active application passwords. Revoke one you no longer use first.`);
    if (mine.some((r) => r.name.toLowerCase() === name.toLowerCase()))
        throw new Error(`You already have an application password named "${name}". Revoke it or pick a different name.`);
    const expiresAt = input.expiresAt ?? null;
    if (expiresAt !== null && (Number.isNaN(Date.parse(expiresAt)) || Date.parse(expiresAt) <= now.getTime()))
        throw new Error("The expiry date must be in the future.");
    // Grouped for copy/paste accuracy: kelik-app-xxxx-xxxx-xxxx-xxxx
    const raw = randomHex(12);
    const password = `kelik-app-${raw.slice(0, 6)}-${raw.slice(6, 12)}-${raw.slice(12, 18)}-${raw.slice(18, 24)}`;
    return {
        password,
        record: {
            id: `app-${randomHex(6)}`,
            username: account.username,
            name,
            prefix: password.slice(0, 16),
            hash: sha256Hex(password),
            scopes,
            createdAt: now.toISOString(),
            lastUsedAt: null,
            expiresAt,
            revoked: false,
        },
    };
}
/**
 * Authenticate one external request. Failure messages are
 * deliberately generic to the caller-facing side; `reason` is
 * for the owner's logs. Scope is checked when requiredScope
 * is given.
 */
export function authenticateApplicationPassword(records, account, presented, options = {}) {
    const now = options.now ?? new Date();
    const fail = (reason, message) => ({
        ok: false, records, reason, message,
    });
    if (!account)
        return fail("unknown-user", "Sign-in failed. Check the username and application password.");
    if (accountStatus(account) !== "active")
        return fail("account-not-active", "Sign-in failed. Check the username and application password.");
    const hash = sha256Hex(presented.trim());
    const record = records.find((r) => r.username.toLowerCase() === account.username.toLowerCase() && timingSafeEqual(r.hash, hash));
    if (!record)
        return fail("bad-password", "Sign-in failed. Check the username and application password.");
    if (record.revoked)
        return fail("revoked", "That application password was revoked. Create a new one in Studio → Users.");
    if (record.expiresAt !== null && Date.parse(record.expiresAt) <= now.getTime())
        return fail("expired", "That application password has expired. Create a new one in Studio → Users.");
    if (options.requiredScope && !record.scopes.includes(options.requiredScope))
        return fail("scope-not-granted", `The "${record.name}" application password does not have the "${options.requiredScope}" scope.`);
    // Role may have been reduced since creation: scopes shrink with it.
    const stillGrantable = grantableScopes(account);
    if (options.requiredScope && !stillGrantable.includes(options.requiredScope))
        return fail("scope-not-granted", `Your role no longer allows the "${options.requiredScope}" scope, so this application password cannot use it.`);
    const stamped = records.map((r) => r.id === record.id ? { ...r, lastUsedAt: now.toISOString() } : r);
    return {
        ok: true,
        record: stamped.find((r) => r.id === record.id),
        records: stamped,
        message: `Signed in as ${account.username} via "${record.name}".`,
    };
}
export function revokeApplicationPassword(records, id, actor) {
    const record = records.find((r) => r.id === id);
    if (!record)
        throw new Error("That application password was not found.");
    const isOwn = record.username.toLowerCase() === actor.username.toLowerCase();
    if (!isOwn && !roleCan(actor.role, "manage_users"))
        throw new Error("You can only revoke your own application passwords.");
    return records.map((r) => (r.id === id ? { ...r, revoked: true } : r));
}
/** List view — never the hash. */
export function publicAppPasswords(records, username) {
    return records
        .filter((r) => username === undefined || r.username.toLowerCase() === username.toLowerCase())
        .map(({ hash: _hash, ...rest }) => rest)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** Parse an HTTP Basic header into username + application password. */
export function parseBasicAuth(header) {
    if (!header)
        return null;
    const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header.trim());
    if (!match)
        return null;
    let decoded;
    try {
        decoded = typeof atob === "function"
            ? atob(match[1])
            : Buffer.from(match[1], "base64").toString("utf8");
    }
    catch {
        return null;
    }
    const colon = decoded.indexOf(":");
    if (colon <= 0)
        return null;
    return { username: decoded.slice(0, colon), password: decoded.slice(colon + 1) };
}
/** Tolerant read of persisted records. */
export function parseAppPasswordRecords(value) {
    if (!Array.isArray(value))
        return [];
    const validScopes = new Set(APP_PASSWORD_SCOPES.map((s) => s.id));
    const out = [];
    for (const row of value) {
        if (row === null || typeof row !== "object" || Array.isArray(row))
            continue;
        const r = row;
        if (typeof r.id !== "string" || typeof r.username !== "string" ||
            typeof r.hash !== "string" || !/^[0-9a-f]{64}$/.test(r.hash))
            continue;
        out.push({
            id: r.id,
            username: r.username,
            name: typeof r.name === "string" ? r.name : "App",
            prefix: typeof r.prefix === "string" ? r.prefix : "",
            hash: r.hash,
            scopes: Array.isArray(r.scopes)
                ? r.scopes.filter((s) => validScopes.has(s))
                : [],
            createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
            lastUsedAt: typeof r.lastUsedAt === "string" ? r.lastUsedAt : null,
            expiresAt: typeof r.expiresAt === "string" ? r.expiresAt : null,
            revoked: r.revoked === true,
        });
    }
    return out;
}
//# sourceMappingURL=application-passwords.js.map