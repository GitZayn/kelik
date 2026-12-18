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

export const PC_SCOPES = [
  "pc.screen.view",
  "pc.mouse",
  "pc.keyboard",
  "pc.apps.open",
  "files.read",
  "files.write",
  "files.delete",
  "terminal.run",
  "browser.use",
  "network.access",
  "install.software",
  "publish.deploy",
  "credentials.use",
  "payments.make",
] as const;
export type PcScope = (typeof PC_SCOPES)[number];

export type RiskLevel = "low" | "medium" | "high" | "critical";

export const SCOPE_RISK: Record<PcScope, RiskLevel> = {
  "pc.screen.view": "medium",
  "pc.mouse": "high",
  "pc.keyboard": "high",
  "pc.apps.open": "medium",
  "files.read": "medium",
  "files.write": "high",
  "files.delete": "critical",
  "terminal.run": "critical",
  "browser.use": "medium",
  "network.access": "medium",
  "install.software": "high",
  "publish.deploy": "high",
  "credentials.use": "critical",
  "payments.make": "critical",
};

export const SCOPE_LABEL: Record<PcScope, string> = {
  "pc.screen.view": "See your screen",
  "pc.mouse": "Move and click your mouse",
  "pc.keyboard": "Type on your keyboard",
  "pc.apps.open": "Open apps on your PC",
  "files.read": "Read files on your PC",
  "files.write": "Create or change files on your PC",
  "files.delete": "Delete files on your PC",
  "terminal.run": "Run terminal commands on your PC",
  "browser.use": "Use your browser",
  "network.access": "Use the internet from your PC",
  "install.software": "Install software on your PC",
  "publish.deploy": "Publish or deploy from your PC",
  "credentials.use": "Use your saved logins",
  "payments.make": "Make payments",
};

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

export function createPolicy(): PermissionPolicy {
  return { version: 1, grants: [], denied: [], audit: [] };
}

function clone(policy: PermissionPolicy): PermissionPolicy {
  return {
    version: 1,
    grants: policy.grants.map((g) => ({ ...g })),
    denied: [...policy.denied],
    audit: policy.audit.map((a) => ({ ...a })),
  };
}

function audit(policy: PermissionPolicy, entry: AuditEntry): void {
  policy.audit.push(entry);
}

function isExpired(grant: PermissionGrant, now: number): boolean {
  if (grant.duration === "once" && grant.used) return true;
  return grant.expiresAt !== undefined && now >= grant.expiresAt;
}

function grantMatches(grant: PermissionGrant, req: PermissionRequest): boolean {
  if (grant.scope !== req.scope) return false;
  if (grant.target !== undefined && grant.target !== req.target) return false;
  if (grant.taskId !== undefined && grant.taskId !== req.taskId) return false;
  return true;
}

/** Plain-English approval card text for one request. */
export function permissionPrompt(req: PermissionRequest): string {
  const risk = SCOPE_RISK[req.scope];
  const lines = [
    `Allow Kelik AI to: ${SCOPE_LABEL[req.scope]}?`,
    `Why: ${req.reason}`,
  ];
  if (req.target) lines.push(`Only for: ${req.target}`);
  lines.push(`Risk: ${risk}. Allow once only, or deny. Kelik asks again next time.`);
  if (risk === "critical") lines.push("This can change or remove things on your PC. Only allow it if you asked for this task.");
  return lines.join("\n");
}

/**
 * Ask the policy. Returns allowed only with a live matching grant;
 * denied when the user refused the scope; otherwise
 * needs-approval with the prompt to show. Appends to the audit log
 * (returns the updated policy — policies are immutable values).
 */
export function requestPermission(
  policy: PermissionPolicy,
  req: PermissionRequest,
  now: number = Date.now(),
): { policy: PermissionPolicy; decision: PermissionDecision } {
  if (!PC_SCOPES.includes(req.scope)) throw new TypeError(`unknown PC scope: ${String(req.scope)}`);
  if (!req.reason || !req.reason.trim()) throw new TypeError("a permission request must state its reason");
  const next = clone(policy);
  const risk = SCOPE_RISK[req.scope];
  audit(next, { at: now, event: "requested", scope: req.scope, target: req.target, taskId: req.taskId, reason: req.reason, risk });

  if (next.denied.includes(req.scope)) {
    audit(next, { at: now, event: "denied", scope: req.scope, target: req.target, taskId: req.taskId, risk });
    return { policy: next, decision: { decision: "denied", scope: req.scope, risk, prompt: `You previously denied: ${SCOPE_LABEL[req.scope]}. Kelik AI will not do this.` } };
  }
  const grant = next.grants.find((g) => grantMatches(g, req) && !isExpired(g, now));
  if (grant) {
    audit(next, { at: now, event: "allowed", scope: req.scope, target: req.target, taskId: req.taskId, risk });
    return { policy: next, decision: { decision: "allowed", scope: req.scope, risk, prompt: `Allowed by your earlier grant (${grant.duration}).`, grantId: grant.id } };
  }
  audit(next, { at: now, event: "needs-approval", scope: req.scope, target: req.target, taskId: req.taskId, risk });
  return { policy: next, decision: { decision: "needs-approval", scope: req.scope, risk, prompt: permissionPrompt(req) } };
}

let grantSeq = 0;

/** Record the user's yes. Clears any earlier denial of the scope. */
export function grantPermission(
  policy: PermissionPolicy,
  scope: PcScope,
  opts: { duration?: GrantDuration; minutes?: number; target?: string; taskId?: string; now?: number } = {},
): { policy: PermissionPolicy; grant: PermissionGrant } {
  if (!PC_SCOPES.includes(scope)) throw new TypeError(`unknown PC scope: ${String(scope)}`);
  const now = opts.now ?? Date.now();
  const duration = opts.duration ?? "once";
  const grant: PermissionGrant = {
    id: `grant-${++grantSeq}-${now.toString(36)}`,
    scope,
    duration,
    target: opts.target,
    taskId: opts.taskId,
    grantedAt: now,
    expiresAt: duration === "timed" ? now + Math.max(1, opts.minutes ?? 30) * 60_000 : undefined,
  };
  const next = clone(policy);
  next.denied = next.denied.filter((s) => s !== scope);
  next.grants.push(grant);
  audit(next, { at: now, event: "granted", scope, target: opts.target, taskId: opts.taskId, risk: SCOPE_RISK[scope] });
  return { policy: next, grant };
}

/** Record the user's no. Beats grants until the user grants again. */
export function denyPermission(policy: PermissionPolicy, scope: PcScope, now: number = Date.now()): PermissionPolicy {
  if (!PC_SCOPES.includes(scope)) throw new TypeError(`unknown PC scope: ${String(scope)}`);
  const next = clone(policy);
  if (!next.denied.includes(scope)) next.denied.push(scope);
  next.grants = next.grants.filter((g) => g.scope !== scope);
  audit(next, { at: now, event: "denied", scope, risk: SCOPE_RISK[scope] });
  return next;
}

/** Revoke one grant, or every grant for a scope when id is a scope. */
export function revokePermission(policy: PermissionPolicy, idOrScope: string, now: number = Date.now()): PermissionPolicy {
  const next = clone(policy);
  const removed = next.grants.filter((g) => g.id === idOrScope || g.scope === idOrScope);
  next.grants = next.grants.filter((g) => !(g.id === idOrScope || g.scope === idOrScope));
  for (const g of removed) audit(next, { at: now, event: "revoked", scope: g.scope, target: g.target, risk: SCOPE_RISK[g.scope] });
  return next;
}

/**
 * Mark a grant used after the action ran. "once" grants are then
 * spent; other durations stay live. Returns updated policy.
 */
export function consumeGrant(policy: PermissionPolicy, grantId: string, now: number = Date.now()): PermissionPolicy {
  const next = clone(policy);
  const grant = next.grants.find((g) => g.id === grantId);
  if (!grant) return next;
  if (grant.duration === "once") grant.used = true;
  audit(next, { at: now, event: "consumed", scope: grant.scope, target: grant.target, taskId: grant.taskId, risk: SCOPE_RISK[grant.scope] });
  return next;
}

/** Live grants at `now` (expired/used ones pruned from the view). */
export function activeGrants(policy: PermissionPolicy, now: number = Date.now()): PermissionGrant[] {
  return policy.grants.filter((g) => !isExpired(g, now)).map((g) => ({ ...g }));
}

/** Classify a free-text action/command into scope + risk. */
export function classifyAction(action: string): { scope: PcScope; risk: RiskLevel; why: string } {
  const a = action.toLowerCase();
  // Build spec first: payment/invoice/login words inside an
  // app specification are features, not actions.
  if (/\b(create|make|build|develop|design)\b[^]*\b(web ?app|website|app|system|dashboard|crm|management|portal|software)\b/.test(a))
    return { scope: "files.write", risk: SCOPE_RISK["files.write"], why: "builds your app/website (no real payment)" };
  const rules: [RegExp, PcScope, string][] = [
    [/\b(rm\s+-rf|del\s+\/|format\s|wipe|erase|delete|remove|trash|uninstall)\b/, "files.delete", "deletes things"],
    [/\b(pay|payment|checkout|buy|purchase|transfer money|bank)\b/, "payments.make", "moves money"],
    // Own-browser click first: "click sign in" clicks the visible
    // Sign in button in Kelik Browser — it never uses saved
    // logins, so it must not trigger credentials permission.
    [/\b(click|drag|scroll|mouse)\b/, "pc.mouse", "controls the mouse"],
    [/\b(passwords?|credentials?|api[- ]?keys?|access tokens?|tokens?|secrets?|secret keys?|saved logins?|login details|log in as me|sign in as me)\b/, "credentials.use", "touches logins or secrets"],
    [/\b(install|setup\.exe|msi|apt(-get)? install|brew install|winget|pip install|npm i(nstall)?\s+-g)\b/, "install.software", "installs software"],
    [/\b(sudo|powershell|cmd\.exe|terminal|shell|bash|command line|run command|exec)\b/, "terminal.run", "runs terminal commands"],
    [/\b(play .*song|youtube|music)\b/, "browser.use", "plays music in the browser"],
    [/\b(devices? .*network|network devices?)\b/, "network.access", "lists devices on your network"],
    [/\b(type|typing|keyboard|press keys?|hotkey)\b/, "pc.keyboard", "types on the keyboard"],
    [/\b(screenshot|see (the )?screen|screen (view|capture)|look at (the )?screen)\b/, "pc.screen.view", "sees the screen"],
    [/\b(open|launch|start)\b.*\b(app|application|program|chrome|browser|editor|word|excel)\b/, "pc.apps.open", "opens an app"],
    [/\b(npm publish|deploy|publish|release|push to production|go live)\b/, "publish.deploy", "publishes to the world"],
    [/\b(browse|browser|website|web page|url)\b/, "browser.use", "uses the browser"],
    [/\b(write|save|create|edit|modify|rename|move|copy)\b.*\b(file|folder|document)\b/, "files.write", "changes files"],
    [/\b(read|open|view|list)\b.*\b(file|folder|document)\b/, "files.read", "reads files"],
    [/\b(download|upload|fetch|http|internet|online)\b/, "network.access", "uses the internet"],
  ];
  for (const [re, scope, why] of rules) {
    if (re.test(a)) return { scope, risk: SCOPE_RISK[scope], why };
  }
  return { scope: "terminal.run", risk: "critical", why: "unclassified PC action — treated as highest risk" };
}

/**
 * One-call guard for an action the agent wants to take: classify,
 * check the policy, return the decision the host must obey.
 * The agent must not run the action unless decision is "allowed".
 */
export function guardAction(
  policy: PermissionPolicy,
  action: string,
  opts: { target?: string; taskId?: string; now?: number } = {},
): { policy: PermissionPolicy; decision: PermissionDecision; scope: PcScope; why: string } {
  const { scope, why } = classifyAction(action);
  const { policy: next, decision } = requestPermission(
    policy,
    { scope, reason: `${action} (this ${why})`, target: opts.target, taskId: opts.taskId },
    opts.now ?? Date.now(),
  );
  return { policy: next, decision, scope, why };
}

/** Serialize for storage (e.g. ~/.kelik/permissions.json). */
export function serializePolicy(policy: PermissionPolicy): string {
  return JSON.stringify(policy, null, 2);
}

/** Parse + validate a stored policy; unknown scopes are dropped. */
export function parsePolicy(json: string): PermissionPolicy {
  const raw = JSON.parse(json) as Partial<PermissionPolicy>;
  const policy = createPolicy();
  if (Array.isArray(raw.grants)) {
    policy.grants = raw.grants.filter(
      (g): g is PermissionGrant => !!g && PC_SCOPES.includes(g.scope) && typeof g.id === "string",
    );
  }
  if (Array.isArray(raw.denied)) policy.denied = raw.denied.filter((s): s is PcScope => PC_SCOPES.includes(s));
  if (Array.isArray(raw.audit)) policy.audit = raw.audit.filter((a) => !!a && PC_SCOPES.includes(a.scope));
  return policy;
}
