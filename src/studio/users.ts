/**
 * Kelik Studio — users, roles and capabilities (parity depth).
 *
 * One shared, browser-safe model for both Studios. Accounts
 * themselves stay where they already live: in this website's
 * own selected database (or the clearly labelled local-only
 * store) — see studio-logins.ts. This module only decides what
 * a role may do and how invites / password resets move an
 * account through its life. It never stores anything and never
 * sees a plaintext password: callers pass password hashes in
 * and out, and invite/reset tokens are kept only as hashes
 * (the caller supplies the hash function — SHA-256 of a
 * high-entropy token on the server).
 */

export const STUDIO_ROLES = [
  "owner",
  "admin",
  "editor",
  "author",
  "contributor",
  "subscriber",
] as const;
export type StudioRole = (typeof STUDIO_ROLES)[number];

export const CAPABILITIES = [
  "manage_users",
  "manage_settings",
  "manage_database",
  "import_export",
  "publish_pages",
  "edit_pages",
  "publish_posts",
  "edit_posts",
  "edit_own_posts",
  "submit_for_review",
  "moderate_comments",
  "upload_media",
  "manage_media",
  "manage_shop",
  "view_dashboard",
  "comment",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const ROLE_CAPS: Record<StudioRole, Capability[]> = {
  owner: [...CAPABILITIES],
  admin: CAPABILITIES.filter((c) => c !== "manage_database"),
  editor: [
    "publish_pages", "edit_pages", "publish_posts", "edit_posts",
    "edit_own_posts", "moderate_comments", "upload_media",
    "manage_media", "manage_shop", "view_dashboard", "comment",
  ],
  author: [
    "publish_posts", "edit_own_posts", "upload_media",
    "view_dashboard", "comment",
  ],
  contributor: [
    "edit_own_posts", "submit_for_review", "view_dashboard", "comment",
  ],
  subscriber: ["view_dashboard", "comment"],
};

export const ROLE_LABELS: Record<StudioRole, string> = {
  owner: "Owner — everything, including the database and other users",
  admin: "Admin — everything except database setup",
  editor: "Editor — pages, posts, media, comments and shop",
  author: "Author — publish their own posts and upload media",
  contributor: "Contributor — write posts for review, cannot publish",
  subscriber: "Subscriber — sign in and comment only",
};

export function isStudioRole(value: unknown): value is StudioRole {
  return typeof value === "string" && (STUDIO_ROLES as readonly string[]).includes(value);
}

/** Unknown/legacy roles fail closed to the least privilege. */
export function normaliseRole(value: unknown): StudioRole {
  return isStudioRole(value) ? value : "subscriber";
}

export function capabilitiesFor(role: StudioRole): Capability[] {
  return [...ROLE_CAPS[role]];
}

export function roleCan(role: StudioRole, capability: Capability): boolean {
  return ROLE_CAPS[role].includes(capability);
}

export type AccountStatus = "active" | "invited" | "disabled";

/** The account shape this module reasons about (hashes only). */
export interface UserAccount {
  username: string;
  role: StudioRole;
  status?: AccountStatus;
  email?: string;
  displayName?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: string;
  resetTokenHash?: string;
  resetExpiresAt?: string;
  invitedBy?: string;
  createdAt: string;
  passwordChangedAt: string;
}

export function accountStatus(account: UserAccount): AccountStatus {
  return account.status ?? "active";
}

export function canSignIn(account: UserAccount): boolean {
  return accountStatus(account) === "active";
}

/** Public view — never hashes, salts, secrets or token hashes. */
export function publicUser(account: UserAccount): {
  username: string;
  role: StudioRole;
  status: AccountStatus;
  email: string;
  displayName: string;
  capabilities: Capability[];
  createdAt: string;
} {
  return {
    username: account.username,
    role: account.role,
    status: accountStatus(account),
    email: account.email ?? "",
    displayName: account.displayName ?? "",
    capabilities: capabilitiesFor(account.role),
    createdAt: account.createdAt,
  };
}

function findUser<T extends UserAccount>(accounts: T[], username: string): T | undefined {
  const wanted = username.trim().toLowerCase();
  return accounts.find((a) => a.username.toLowerCase() === wanted);
}

function activeOwners(accounts: UserAccount[]): UserAccount[] {
  return accounts.filter((a) => a.role === "owner" && accountStatus(a) === "active");
}

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESET_TTL_MS = 60 * 60 * 1000;

/**
 * Invite a new user. The account starts "invited" and cannot
 * sign in until the invite token is accepted and a password is
 * set. Only the token hash is kept on the account; the caller
 * shows/sends the token itself once.
 */
export function inviteUser<T extends UserAccount>(
  accounts: T[],
  actor: UserAccount,
  input: {
    username: string;
    email?: string;
    displayName?: string;
    role: StudioRole;
    tokenHash: string;
    now?: Date;
  },
  makeAccount: (base: UserAccount) => T,
): T {
  if (!roleCan(actor.role, "manage_users") || !canSignIn(actor)) {
    throw new Error("Your role cannot invite users. Ask the owner or an admin.");
  }
  if (input.role === "owner" && actor.role !== "owner") {
    throw new Error("Only the owner can invite another owner.");
  }
  const username = input.username.trim();
  if (username.length < 3 || !/^[A-Za-z0-9._@-]+$/.test(username)) {
    throw new Error("Choose a username of at least 3 characters (letters, numbers, dots, underscores, @ and hyphens).");
  }
  if (findUser(accounts, username)) {
    throw new Error("That username already exists in this website's Studio.");
  }
  const email = (input.email ?? "").trim();
  if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("That email address does not look right.");
  }
  const now = input.now ?? new Date();
  const account = makeAccount({
    username,
    role: input.role,
    status: "invited",
    email: email || undefined,
    displayName: (input.displayName ?? "").trim() || undefined,
    inviteTokenHash: input.tokenHash,
    inviteExpiresAt: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
    invitedBy: actor.username,
    createdAt: now.toISOString(),
    passwordChangedAt: now.toISOString(),
  });
  accounts.push(account);
  return account;
}

/** Accept an invite: token check (hash compare) + expiry, then active. */
export function acceptInvite<T extends UserAccount>(
  accounts: T[],
  username: string,
  tokenHash: string,
  now = new Date(),
): T {
  const account = findUser(accounts, username);
  if (
    !account ||
    accountStatus(account) !== "invited" ||
    !account.inviteTokenHash ||
    account.inviteTokenHash !== tokenHash ||
    !account.inviteExpiresAt ||
    Date.parse(account.inviteExpiresAt) < now.getTime()
  ) {
    throw new Error("That invite link is not valid any more. Ask for a new invite.");
  }
  account.status = "active";
  delete account.inviteTokenHash;
  delete account.inviteExpiresAt;
  account.passwordChangedAt = now.toISOString();
  return account;
}

/** Re-issue an invite token for a still-pending account. */
export function resendInvite<T extends UserAccount>(
  accounts: T[],
  actor: UserAccount,
  username: string,
  tokenHash: string,
  now = new Date(),
): T {
  if (!roleCan(actor.role, "manage_users")) {
    throw new Error("Your role cannot manage users. Ask the owner or an admin.");
  }
  const account = findUser(accounts, username);
  if (!account || accountStatus(account) !== "invited") {
    throw new Error("That user is not waiting on an invite.");
  }
  account.inviteTokenHash = tokenHash;
  account.inviteExpiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
  return account;
}

/**
 * Start a password reset. Returns the account to stamp, or null
 * for unknown/disabled users — callers answer generically either
 * way so usernames cannot be probed. Only the token hash is kept.
 */
export function startPasswordReset<T extends UserAccount>(
  accounts: T[],
  username: string,
  tokenHash: string,
  now = new Date(),
): T | null {
  const account = findUser(accounts, username);
  if (!account || !canSignIn(account)) return null;
  account.resetTokenHash = tokenHash;
  account.resetExpiresAt = new Date(now.getTime() + RESET_TTL_MS).toISOString();
  return account;
}

/** Finish a reset: single-use token, expiry checked, hash burned. */
export function finishPasswordReset<T extends UserAccount>(
  accounts: T[],
  username: string,
  tokenHash: string,
  now = new Date(),
): T {
  const account = findUser(accounts, username);
  if (
    !account ||
    !canSignIn(account) ||
    !account.resetTokenHash ||
    account.resetTokenHash !== tokenHash ||
    !account.resetExpiresAt ||
    Date.parse(account.resetExpiresAt) < now.getTime()
  ) {
    throw new Error("That reset link is not valid any more. Ask for a new one.");
  }
  delete account.resetTokenHash;
  delete account.resetExpiresAt;
  account.passwordChangedAt = now.toISOString();
  return account;
}

/** Change a role, guarding the last active owner. */
export function changeRole<T extends UserAccount>(
  accounts: T[],
  actor: UserAccount,
  username: string,
  role: StudioRole,
): T {
  if (!roleCan(actor.role, "manage_users")) {
    throw new Error("Your role cannot manage users. Ask the owner or an admin.");
  }
  const account = findUser(accounts, username);
  if (!account) throw new Error("That user was not found.");
  if (role === "owner" && actor.role !== "owner") {
    throw new Error("Only the owner can make another owner.");
  }
  if (
    account.role === "owner" &&
    role !== "owner" &&
    accountStatus(account) === "active" &&
    activeOwners(accounts).length <= 1
  ) {
    throw new Error("This is the only active owner — make someone else owner first, or the website would be locked out.");
  }
  account.role = role;
  return account;
}

/** Disable / re-enable an account, guarding self + last owner. */
export function setAccountStatus<T extends UserAccount>(
  accounts: T[],
  actor: UserAccount,
  username: string,
  status: "active" | "disabled",
): T {
  if (!roleCan(actor.role, "manage_users")) {
    throw new Error("Your role cannot manage users. Ask the owner or an admin.");
  }
  const account = findUser(accounts, username);
  if (!account) throw new Error("That user was not found.");
  if (status === "disabled") {
    if (account.username.toLowerCase() === actor.username.toLowerCase()) {
      throw new Error("You cannot disable your own account.");
    }
    if (account.role === "owner" && accountStatus(account) === "active" && activeOwners(accounts).length <= 1) {
      throw new Error("This is the only active owner — disabling it would lock the website out.");
    }
    delete account.resetTokenHash;
    delete account.resetExpiresAt;
  }
  account.status = status;
  return account;
}

/** Remove an account entirely (same guards as disabling). */
export function removeUser<T extends UserAccount>(
  accounts: T[],
  actor: UserAccount,
  username: string,
): T[] {
  const account = findUser(accounts, username);
  if (!account) throw new Error("That user was not found.");
  // Reuse the disable guards, then drop the row.
  setAccountStatus(accounts, actor, username, "disabled");
  return accounts.filter((a) => a !== account);
}

export function userCounts(accounts: UserAccount[]): Record<StudioRole, number> & { invited: number; disabled: number } {
  const counts = { owner: 0, admin: 0, editor: 0, author: 0, contributor: 0, subscriber: 0, invited: 0, disabled: 0 };
  for (const a of accounts) {
    counts[a.role] += 1;
    if (accountStatus(a) === "invited") counts.invited += 1;
    if (accountStatus(a) === "disabled") counts.disabled += 1;
  }
  return counts;
}
