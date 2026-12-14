/**
 * Kelik AI — PC-use permissions (3.20.27).
 *
 * The agent never touches the user's computer silently. Every
 * PC capability (screen, mouse, keyboard, apps, files, terminal,
 * browser, network, installs, publishing, credentials, payments)
 * is a named scope with a risk level. Nothing is allowed by
 * default: a scope is usable only when the user has granted it,
 * grants can be once / session / timed / always, can be limited
 * to one target (a folder, an app, a command), can be revoked,
 * and every request and decision lands in an audit log.
 *
 * Pure and deterministic: time is passed in (`now`, ms epoch) so
 * hosts and tests control the clock. The host shows
 * `permissionPrompt(...)` to the user and records their answer
 * with `grantPermission` / `denyPermission`.
 */
export declare const PC_SCOPES: readonly ["pc.screen.view", "pc.mouse", "pc.keyboard", "pc.apps.open", "files.read", "files.write", "files.delete", "terminal.run", "browser.use", "network.access", "install.software", "publish.deploy", "credentials.use", "payments.make"];
export type PcScope = (typeof PC_SCOPES)[number];
export type RiskLevel = "low" | "medium" | "high" | "critical";
export declare const SCOPE_RISK: Record<PcScope, RiskLevel>;
export declare const SCOPE_LABEL: Record<PcScope, string>;
export type GrantDuration = "once" | "session" | "timed" | "always";
export interface PermissionGrant {
    id: string;
    scope: PcScope;
    duration: GrantDuration;
    /** Exact target this grant is limited to (folder, app, command…). Absent = any target. */
    target?: string;
    /** Task this grant belongs to; absent = any task. */
    taskId?: string;
    grantedAt: number;
    /** ms epoch; absent = no expiry (session/always, or once until used). */
    expiresAt?: number;
    /** For duration "once": true after the single use is consumed. */
    used?: boolean;
}
export interface AuditEntry {
    at: number;
    event: "requested" | "allowed" | "denied" | "needs-approval" | "granted" | "revoked" | "expired" | "consumed";
    scope: PcScope;
    target?: string;
    taskId?: string;
    reason?: string;
    risk: RiskLevel;
}
export interface PermissionPolicy {
    version: 1;
    grants: PermissionGrant[];
    /** Scopes the user explicitly refused; refusal beats any grant. */
    denied: PcScope[];
    audit: AuditEntry[];
}
export interface PermissionRequest {
    scope: PcScope;
    /** Plain-English why, shown to the user. Required — no silent use. */
    reason: string;
    target?: string;
    taskId?: string;
}
export interface PermissionDecision {
    decision: "allowed" | "denied" | "needs-approval";
    scope: PcScope;
    risk: RiskLevel;
    /** User-facing prompt when approval is needed (or why it was denied). */
    prompt: string;
    grantId?: string;
}
export declare function createPolicy(): PermissionPolicy;
/** Plain-English approval card text for one request. */
export declare function permissionPrompt(req: PermissionRequest): string;
/**
 * Ask the policy. Returns allowed only with a live matching grant;
 * denied when the user refused the scope; otherwise
 * needs-approval with the prompt to show. Appends to the audit log
 * (returns the updated policy — policies are immutable values).
 */
export declare function requestPermission(policy: PermissionPolicy, req: PermissionRequest, now?: number): {
    policy: PermissionPolicy;
    decision: PermissionDecision;
};
/** Record the user's yes. Clears any earlier denial of the scope. */
export declare function grantPermission(policy: PermissionPolicy, scope: PcScope, opts?: {
    duration?: GrantDuration;
    minutes?: number;
    target?: string;
    taskId?: string;
    now?: number;
}): {
    policy: PermissionPolicy;
    grant: PermissionGrant;
};
/** Record the user's no. Beats grants until the user grants again. */
export declare function denyPermission(policy: PermissionPolicy, scope: PcScope, now?: number): PermissionPolicy;
/** Revoke one grant, or every grant for a scope when id is a scope. */
export declare function revokePermission(policy: PermissionPolicy, idOrScope: string, now?: number): PermissionPolicy;
/**
 * Mark a grant used after the action ran. "once" grants are then
 * spent; other durations stay live. Returns updated policy.
 */
export declare function consumeGrant(policy: PermissionPolicy, grantId: string, now?: number): PermissionPolicy;
/** Live grants at `now` (expired/used ones pruned from the view). */
export declare function activeGrants(policy: PermissionPolicy, now?: number): PermissionGrant[];
/** Classify a free-text action/command into scope + risk. */
export declare function classifyAction(action: string): {
    scope: PcScope;
    risk: RiskLevel;
    why: string;
};
/**
 * One-call guard for an action the agent wants to take: classify,
 * check the policy, return the decision the host must obey.
 * The agent must not run the action unless decision is "allowed".
 */
export declare function guardAction(policy: PermissionPolicy, action: string, opts?: {
    target?: string;
    taskId?: string;
    now?: number;
}): {
    policy: PermissionPolicy;
    decision: PermissionDecision;
    scope: PcScope;
    why: string;
};
/** Serialize for storage (e.g. ~/.kelik/permissions.json). */
export declare function serializePolicy(policy: PermissionPolicy): string;
/** Parse + validate a stored policy; unknown scopes are dropped. */
export declare function parsePolicy(json: string): PermissionPolicy;
