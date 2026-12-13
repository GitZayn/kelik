/**
 * Kelik Studio logins live in the website's own selected
 * database (Zain rule, 2026-12-13): database setup comes FIRST,
 * one time per website, then the owner login is created and
 * stored in that database. One Studio = one website: every
 * website gets its own Studio instance with its own database,
 * its own logins and its own one-time setup. "My Sites" is only
 * a launcher listing separate Studios — accounts, sessions and
 * data never mix between websites, and nothing is ever stored
 * in a Kelik central database.
 *
 * - Passwords and recovery codes: scrypt hashes only (see
 *   editor/auth.ts), never plaintext, anywhere.
 * - MySQL/Postgres: accounts live in `<prefix>studio_logins`
 *   in the owner's database (additive CREATE, bound params).
 * - Supabase: same table in the owner's project, reached with
 *   the service key server-side only.
 * - Local: clearly labelled local-only mode — accounts in a
 *   0600 file on this computer, with an English warning that
 *   they do not travel with the website.
 * - GitHub: the data repository is public, so password hashes
 *   must never go there. Studio logins stay local-only (or the
 *   owner picks a private database) — said plainly, never faked.
 * - Owner recovery: a one-time recovery code shown once at
 *   setup, stored hashed. Kelik cannot reset a lost login —
 *   there is no central account to reset from. Honest by design.
 */

import { randomBytes } from "node:crypto";
import { hashPassword, passwordProblem, verifyPassword, type AuthRecord } from "../editor/auth.js";
import { newTotpSecret } from "../editor/totp.js";
import type { DatabaseBackendKind, SqlExecutor } from "./database.js";
import { normaliseRole, type AccountStatus, type StudioRole } from "./users.js";

export type StudioLoginRole = StudioRole;

export interface StudioLoginAccount extends AuthRecord {
  role: StudioLoginRole;
  status?: AccountStatus;
  email?: string;
  displayName?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: string;
  resetTokenHash?: string;
  resetExpiresAt?: string;
  invitedBy?: string;
  /** scrypt hash of the one-time recovery code (owner only). */
  recoveryHash?: string;
  recoverySalt?: string;
  recoveryUsedAt?: string;
}

export type LoginStorageKind = "database" | "local-only" | "needs-database";

/** Where this website's Studio logins will live, and the honest label. */
export function loginStorageFor(backend: DatabaseBackendKind | null): {
  kind: LoginStorageKind;
  label: string;
  warning: string | null;
} {
  if (backend === null) {
    return {
      kind: "needs-database",
      label: "Set up this website's database first",
      warning:
        "Studio logins are stored in this website's own database, so database setup comes first — one time for this website, and the choice is permanent. Choose and connect a database below, then create the owner login.",
    };
  }
  if (backend === "mysql" || backend === "postgres" || backend === "supabase") {
    return {
      kind: "database",
      label: `Stored in this website's ${backend === "supabase" ? "Supabase" : backend === "mysql" ? "MySQL" : "Postgres"} database`,
      warning: null,
    };
  }
  if (backend === "github") {
    return {
      kind: "local-only",
      label: "Local-only logins (this computer)",
      warning:
        "Your data repository is public, so password hashes must never be stored there. Studio logins for this website are local-only (this computer). This database choice is permanent — it cannot be changed or disconnected later in Studio; using a different database means starting over with a new website setup from scratch.",
    };
  }
  return {
    kind: "local-only",
    label: "Local-only logins (this computer)",
    warning:
      "Local-only mode: Studio logins for this website are stored on this computer only. They do not travel with the website and other computers cannot use them. Local is permanent for this website — it cannot be changed or disconnected later in Studio; using a different database means starting over with a new website setup from scratch. You can export and import your data at any time.",
  };
}

/** First-time setup order for one website's own Studio. */
export function studioSetupSteps(input: {
  backend: DatabaseBackendKind | null;
  hasOwnerLogin: boolean;
}): { id: string; label: string; done: boolean; current: boolean }[] {
  const dbDone = input.backend !== null;
  const loginDone = input.hasOwnerLogin;
  return [
    {
      id: "database",
      label: "Set up this website's database (one time)",
      done: dbDone,
      current: !dbDone,
    },
    {
      id: "owner-login",
      label: "Create the owner login (stored in that database)",
      done: loginDone,
      current: dbDone && !loginDone,
    },
    {
      id: "done",
      label: "This website's Studio is ready — one Studio, one website",
      done: dbDone && loginDone,
      current: false,
    },
  ];
}

export const ONE_STUDIO_ONE_WEBSITE =
  "One Studio, one website: this Studio belongs to this website only — its own database, its own logins, its own one-time setup. My Sites is only a launcher for separate Studios; accounts and data never mix between websites.";

/**
 * Database lock (Zain rule, 2026-12-13, supersedes switching):
 * once selected for a website, the database cannot be changed
 * or disconnected in Studio. Only export and import (into the
 * same database) are allowed. Changing database — for example
 * SQL to Supabase — means starting over with a new website
 * setup from scratch.
 */
export const DATABASE_LOCKED_WARNING =
  "Choose carefully: the database you select is permanent for this website. It cannot be changed or disconnected later in Studio — you can export and import your data at any time, but changing database (for example SQL to Supabase) means starting over with a new website setup from scratch.";

export function databaseLockedMessage(current: string): string {
  return `This website's database (${current}) is locked. It was selected in the one-time setup and cannot be changed or disconnected in Studio. You can export your data, or import data into this same database. To use a different database, start over with a new website setup from scratch.`;
}

export function databaseImportRiskLines(current: string): string[] {
  return [
    `Import writes into this website's existing ${current} database — the database itself does not change.`,
    "Imported rows can replace current rows with the same ID. Export your database first so you can go back.",
    "Studio logins are not imported or changed by a data import.",
    "Check the site after importing, then publish again.",
  ];
}

/* ------------------------------------------------------------------ */
/* Account creation / verification / recovery                          */
/* ------------------------------------------------------------------ */

/** Human recovery code, shown once: XXXX-XXXX-XXXX-XXXX. */
export function newRecoveryCode(): string {
  const raw = randomBytes(10).toString("hex").toUpperCase();
  return raw.replace(/(.{4})/g, "$1-").replace(/-$/, "");
}

export function createStudioLogin(input: {
  username: string;
  password: string;
  role?: StudioLoginRole;
  now?: Date;
}): { account: StudioLoginAccount; recoveryCode: string | null } {
  const username = input.username.trim();
  if (username.length < 3) throw new Error("Choose a username of at least 3 characters.");
  if (!/^[A-Za-z0-9._@-]+$/.test(username)) {
    throw new Error("The username may only contain letters, numbers, dots, underscores, @ and hyphens.");
  }
  const problem = passwordProblem(input.password);
  if (problem) throw new Error(problem);
  const role = input.role ?? "owner";
  const { hash, salt } = hashPassword(input.password);
  const nowIso = (input.now ?? new Date()).toISOString();
  const account: StudioLoginAccount = {
    username,
    hash,
    salt,
    totpSecret: newTotpSecret(),
    lastTotpStep: -1,
    createdAt: nowIso,
    passwordChangedAt: nowIso,
    role,
    status: "active",
  };
  let recoveryCode: string | null = null;
  if (role === "owner") {
    recoveryCode = newRecoveryCode();
    const rec = hashPassword(recoveryCode.replace(/-/g, ""));
    account.recoveryHash = rec.hash;
    account.recoverySalt = rec.salt;
  }
  return { account, recoveryCode };
}

/** Wrong password (or unknown user) is refused, generically. */
export function verifyStudioLogin(
  accounts: StudioLoginAccount[],
  username: string,
  password: string,
): StudioLoginAccount | null {
  const account = accounts.find((a) => a.username.toLowerCase() === username.trim().toLowerCase());
  if (!account || (account.status !== undefined && account.status !== "active")) return null;
  return verifyPassword(password, account) ? account : null;
}

/**
 * Owner recovery with the one-time code: sets a new password,
 * burns the code, returns the updated account. Kelik has no
 * central reset — without the code, only direct database access
 * by the owner can restore access. Said honestly in the UI.
 */
export function recoverStudioLogin(
  accounts: StudioLoginAccount[],
  username: string,
  recoveryCode: string,
  newPassword: string,
  now = new Date(),
): StudioLoginAccount {
  const account = accounts.find(
    (a) => a.username.toLowerCase() === username.trim().toLowerCase() && a.role === "owner",
  );
  if (!account || !account.recoveryHash || !account.recoverySalt || account.recoveryUsedAt) {
    throw new Error("That recovery code is not valid for this website's Studio.");
  }
  const probe: AuthRecord = { ...account, hash: account.recoveryHash, salt: account.recoverySalt };
  if (!verifyPassword(recoveryCode.replace(/[-\s]/g, "").toUpperCase(), probe)) {
    throw new Error("That recovery code is not valid for this website's Studio.");
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw new Error(problem);
  const { hash, salt } = hashPassword(newPassword);
  account.hash = hash;
  account.salt = salt;
  account.passwordChangedAt = now.toISOString();
  account.recoveryUsedAt = now.toISOString();
  delete account.recoveryHash;
  delete account.recoverySalt;
  return account;
}

/** Public view: never hashes, salts or secrets. */
export function publicStudioLogin(account: StudioLoginAccount): {
  username: string;
  role: StudioLoginRole;
  status: AccountStatus;
  email: string;
  displayName: string;
  createdAt: string;
} {
  return {
    username: account.username,
    role: account.role,
    status: account.status ?? "active",
    email: account.email ?? "",
    displayName: account.displayName ?? "",
    createdAt: account.createdAt,
  };
}

/* ------------------------------------------------------------------ */
/* SQL storage (owner's MySQL/Postgres/Supabase database)              */
/* ------------------------------------------------------------------ */

export function studioLoginsTableName(prefix: string): string {
  return `${prefix === "" ? "kelik_" : prefix}studio_logins`;
}

export function sqlCreateStudioLogins(dialect: "mysql" | "postgres", prefix: string): string {
  const table = studioLoginsTableName(prefix);
  if (dialect === "mysql") {
    return `CREATE TABLE IF NOT EXISTS \`${table}\` (\n  \`username\` VARCHAR(120) NOT NULL,\n  \`role\` VARCHAR(20) NOT NULL DEFAULT 'editor',\n  \`password_hash\` TEXT NOT NULL,\n  \`password_salt\` TEXT NOT NULL,\n  \`totp_secret\` TEXT NOT NULL,\n  \`last_totp_step\` BIGINT NOT NULL DEFAULT -1,\n  \`recovery_hash\` TEXT NULL,\n  \`recovery_salt\` TEXT NULL,\n  \`recovery_used_at\` VARCHAR(40) NULL,\n  \`created_at\` VARCHAR(40) NOT NULL,\n  \`password_changed_at\` VARCHAR(40) NOT NULL,\n  PRIMARY KEY (\`username\`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
  }
  return `create table if not exists ${table} (\n  username text primary key,\n  role text not null default 'editor',
  status text not null default 'active',
  email text,
  display_name text,
  invite_token_hash text,
  invite_expires_at text,
  reset_token_hash text,
  reset_expires_at text,
  invited_by text,\n  password_hash text not null,\n  password_salt text not null,\n  totp_secret text not null,\n  last_totp_step bigint not null default -1,\n  recovery_hash text,\n  recovery_salt text,\n  recovery_used_at text,\n  created_at text not null,\n  password_changed_at text not null\n);`;
}

function rowToAccount(row: Record<string, unknown>): StudioLoginAccount {
  return {
    username: String(row.username),
    role: normaliseRole(row.role),
    status: row.status === "invited" || row.status === "disabled" ? row.status : "active",
    email: row.email ? String(row.email) : undefined,
    displayName: row.display_name ? String(row.display_name) : undefined,
    inviteTokenHash: row.invite_token_hash ? String(row.invite_token_hash) : undefined,
    inviteExpiresAt: row.invite_expires_at ? String(row.invite_expires_at) : undefined,
    resetTokenHash: row.reset_token_hash ? String(row.reset_token_hash) : undefined,
    resetExpiresAt: row.reset_expires_at ? String(row.reset_expires_at) : undefined,
    invitedBy: row.invited_by ? String(row.invited_by) : undefined,
    hash: String(row.password_hash),
    salt: String(row.password_salt),
    totpSecret: String(row.totp_secret),
    lastTotpStep: Number(row.last_totp_step ?? -1),
    recoveryHash: row.recovery_hash ? String(row.recovery_hash) : undefined,
    recoverySalt: row.recovery_salt ? String(row.recovery_salt) : undefined,
    recoveryUsedAt: row.recovery_used_at ? String(row.recovery_used_at) : undefined,
    createdAt: String(row.created_at),
    passwordChangedAt: String(row.password_changed_at),
  };
}

const LOGIN_EXTRA_COLUMNS: [string, string, string][] = [
  ["status", "VARCHAR(20) NOT NULL DEFAULT 'active'", "text not null default 'active'"],
  ["email", "VARCHAR(200) NULL", "text"],
  ["display_name", "VARCHAR(120) NULL", "text"],
  ["invite_token_hash", "TEXT NULL", "text"],
  ["invite_expires_at", "VARCHAR(40) NULL", "text"],
  ["reset_token_hash", "TEXT NULL", "text"],
  ["reset_expires_at", "VARCHAR(40) NULL", "text"],
  ["invited_by", "VARCHAR(120) NULL", "text"],
];

/**
 * Additive migration for logins tables created before roles /
 * invites: ADD COLUMN one by one, ignoring "already exists".
 * Never drops or rewrites existing rows.
 */
export async function sqlEnsureStudioLoginColumns(
  executor: SqlExecutor,
  dialect: "mysql" | "postgres",
  prefix: string,
): Promise<void> {
  await executor.query(sqlCreateStudioLogins(dialect, prefix), []);
  const table = studioLoginsTableName(prefix);
  for (const [name, mysqlType, pgType] of LOGIN_EXTRA_COLUMNS) {
    try {
      await executor.query(
        dialect === "mysql"
          ? `ALTER TABLE \`${table}\` ADD COLUMN \`${name}\` ${mysqlType}`
          : `alter table ${table} add column if not exists ${name} ${pgType}`,
        [],
      );
    } catch {
      /* column already exists (MySQL has no ADD COLUMN IF NOT EXISTS) */
    }
  }
}

export async function sqlReadStudioLogins(
  executor: SqlExecutor,
  dialect: "mysql" | "postgres",
  prefix: string,
): Promise<StudioLoginAccount[]> {
  await sqlEnsureStudioLoginColumns(executor, dialect, prefix);
  const table = studioLoginsTableName(prefix);
  const sql =
    dialect === "mysql"
      ? `SELECT * FROM \`${table}\` ORDER BY \`created_at\``
      : `select * from ${table} order by created_at`;
  const rows = await executor.query(sql, []);
  return rows.map(rowToAccount);
}

export async function sqlWriteStudioLogin(
  executor: SqlExecutor,
  dialect: "mysql" | "postgres",
  prefix: string,
  account: StudioLoginAccount,
): Promise<void> {
  await sqlEnsureStudioLoginColumns(executor, dialect, prefix);
  const table = studioLoginsTableName(prefix);
  const values = [
    account.username,
    account.role,
    account.hash,
    account.salt,
    account.totpSecret,
    account.lastTotpStep,
    account.recoveryHash ?? null,
    account.recoverySalt ?? null,
    account.recoveryUsedAt ?? null,
    account.createdAt,
    account.passwordChangedAt,
    account.status ?? "active",
    account.email ?? null,
    account.displayName ?? null,
    account.inviteTokenHash ?? null,
    account.inviteExpiresAt ?? null,
    account.resetTokenHash ?? null,
    account.resetExpiresAt ?? null,
    account.invitedBy ?? null,
  ];
  if (dialect === "mysql") {
    await executor.query(
      `INSERT INTO \`${table}\` (username, role, password_hash, password_salt, totp_secret, last_totp_step, recovery_hash, recovery_salt, recovery_used_at, created_at, password_changed_at, status, email, display_name, invite_token_hash, invite_expires_at, reset_token_hash, reset_expires_at, invited_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE role=VALUES(role), password_hash=VALUES(password_hash), password_salt=VALUES(password_salt), totp_secret=VALUES(totp_secret), last_totp_step=VALUES(last_totp_step), recovery_hash=VALUES(recovery_hash), recovery_salt=VALUES(recovery_salt), recovery_used_at=VALUES(recovery_used_at), password_changed_at=VALUES(password_changed_at), status=VALUES(status), email=VALUES(email), display_name=VALUES(display_name), invite_token_hash=VALUES(invite_token_hash), invite_expires_at=VALUES(invite_expires_at), reset_token_hash=VALUES(reset_token_hash), reset_expires_at=VALUES(reset_expires_at), invited_by=VALUES(invited_by)`,
      values,
    );
  } else {
    await executor.query(
      `insert into ${table} (username, role, password_hash, password_salt, totp_secret, last_totp_step, recovery_hash, recovery_salt, recovery_used_at, created_at, password_changed_at, status, email, display_name, invite_token_hash, invite_expires_at, reset_token_hash, reset_expires_at, invited_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) on conflict (username) do update set role=excluded.role, password_hash=excluded.password_hash, password_salt=excluded.password_salt, totp_secret=excluded.totp_secret, last_totp_step=excluded.last_totp_step, recovery_hash=excluded.recovery_hash, recovery_salt=excluded.recovery_salt, recovery_used_at=excluded.recovery_used_at, password_changed_at=excluded.password_changed_at, status=excluded.status, email=excluded.email, display_name=excluded.display_name, invite_token_hash=excluded.invite_token_hash, invite_expires_at=excluded.invite_expires_at, reset_token_hash=excluded.reset_token_hash, reset_expires_at=excluded.reset_expires_at, invited_by=excluded.invited_by`,
      values,
    );
  }
}
