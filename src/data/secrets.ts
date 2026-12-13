/**
 * Kelik Data — the owner's local seal-key store.
 *
 * `.kelik-secrets.json` lives in the project directory, beside
 * `kelik.json`, and holds the seal PRIVATE key(s) that open
 * sealed PR submissions. It is:
 *   - never committed to the data repository (it is not part of
 *     any GitHub payload),
 *   - never embedded in compiled output,
 *   - added to the project's `.gitignore` when written,
 *   - written with owner-only permissions (0600) where the
 *     filesystem supports it.
 *
 * Losing this file (and any exported backup) makes sealed
 * PRIVATE values unrecoverable — see SECURITY.md. Back the key
 * up with `kelik db sealkey --export` into a password manager.
 */

import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

import type { SealKeyPair } from "./crypto.js";
import { isValidSealKey } from "./schema.js";

export const SECRETS_FILE = ".kelik-secrets.json";

export interface StoredSealKey {
  privateKey: string;
  publicKey: string;
  created: string;
}

export interface KelikSecrets {
  kelikSecrets: 1;
  sealKeys: Record<string, StoredSealKey>;
}

export function secretsFilePath(dir: string): string {
  return path.join(dir, SECRETS_FILE);
}

/** Read the secrets file; an absent or malformed file reads as empty. */
export function readSecrets(dir: string): KelikSecrets {
  try {
    const parsed = JSON.parse(
      readFileSync(secretsFilePath(dir), "utf8").replace(/^\uFEFF/, ""),
    ) as Partial<KelikSecrets>;
    const sealKeys: Record<string, StoredSealKey> = {};
    if (parsed.sealKeys && typeof parsed.sealKeys === "object") {
      for (const [repo, entry] of Object.entries(parsed.sealKeys)) {
        const candidate = entry as Partial<StoredSealKey>;
        if (isValidSealKey(candidate.privateKey) && isValidSealKey(candidate.publicKey)) {
          sealKeys[repo] = {
            privateKey: (candidate.privateKey as string).trim(),
            publicKey: (candidate.publicKey as string).trim(),
            created: typeof candidate.created === "string" ? candidate.created : "",
          };
        }
      }
    }
    return { kelikSecrets: 1, sealKeys };
  } catch {
    return { kelikSecrets: 1, sealKeys: {} };
  }
}

/** The stored seal keypair for a repository, or null. */
export function getSealKeyPair(dir: string, repo: string): SealKeyPair | null {
  const entry = readSecrets(dir).sealKeys[repo];
  return entry ? { publicKey: entry.publicKey, privateKey: entry.privateKey } : null;
}

/**
 * Make sure `.kelik-secrets.json` is gitignored in the project:
 * appends the entry to an existing `.gitignore`, or creates one
 * containing just that entry. Returns true when the file was
 * created or changed.
 */
export function ensureGitignoreEntry(dir: string): boolean {
  const gitignorePath = path.join(dir, ".gitignore");
  let current = "";
  try {
    current = readFileSync(gitignorePath, "utf8");
  } catch {
    /* absent: created below */
  }
  const lines = current.split(/\r?\n/).map((line) => line.trim());
  if (lines.includes(SECRETS_FILE)) return false;
  const prefix = current === "" || current.endsWith("\n") ? current : `${current}\n`;
  writeFileSync(
    gitignorePath,
    `${prefix}# Kelik Data seal private key — never commit\n${SECRETS_FILE}\n`,
    "utf8",
  );
  return true;
}

/**
 * Store (or replace) the seal keypair for a repository. Writes
 * `.kelik-secrets.json` with 0600 permissions and gitignores it.
 * The private key is never returned in any message by callers
 * except an explicit `kelik db sealkey --export`.
 */
export function storeSealKeyPair(dir: string, repo: string, pair: SealKeyPair): void {
  if (!isValidSealKey(pair.privateKey) || !isValidSealKey(pair.publicKey)) {
    throw new Error("storeSealKeyPair: keys must be base64 encoding 32 bytes");
  }
  // Refuse to overwrite a malformed secrets file: readSecrets
  // reads it as empty, so writing would silently destroy every
  // other stored private key. The owner must repair/remove it.
  const filePath = secretsFilePath(dir);
  if (existsSync(filePath)) {
    try {
      JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      throw new Error(
        ".kelik-secrets.json exists but is not valid JSON; refusing to overwrite it (stored seal private keys would be lost). Repair or remove it first.",
      );
    }
  }
  // Gitignore BEFORE the secret lands, so no crash window leaves
  // an unignored private key for a stray `git add -A` to commit.
  ensureGitignoreEntry(dir);
  const secrets = readSecrets(dir);
  secrets.sealKeys[repo] = {
    privateKey: pair.privateKey.trim(),
    publicKey: pair.publicKey.trim(),
    created: new Date().toISOString(),
  };
  writeSecretsAtomic(dir, secrets);
}

/** Atomic 0600 write: temp file in the same directory + rename. */
function writeSecretsAtomic(dir: string, secrets: KelikSecrets): void {
  const filePath = secretsFilePath(dir);
  const tmpPath = `${filePath}.tmp-${randomBytes(6).toString("hex")}`;
  try {
    writeFileSync(tmpPath, `${JSON.stringify(secrets, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      rmSync(tmpPath, { force: true });
    } catch {
      /* best effort */
    }
    throw err;
  }
  try {
    chmodSync(filePath, 0o600);
  } catch {
    /* permissions are best-effort on filesystems without modes */
  }
}

/**
 * Seal-key rotation staging: the new pair is stored under a
 * pending slot BEFORE its public key is published, then promoted
 * over the current pair once publishing succeeds. A crash between
 * publish and promote therefore never strands submissions sealed
 * to a key whose private half existed only in memory, and a
 * failed publish leaves the current pair untouched.
 */
export function pendingSealKeySlot(repo: string): string {
  return `${repo}#pending-rotation`;
}

export function promotePendingSealKeyPair(dir: string, repo: string): SealKeyPair | null {
  const pending = getSealKeyPair(dir, pendingSealKeySlot(repo));
  if (pending === null) return null;
  const secrets = readSecrets(dir);
  const entry = secrets.sealKeys[pendingSealKeySlot(repo)] as StoredSealKey;
  secrets.sealKeys[repo] = entry;
  delete secrets.sealKeys[pendingSealKeySlot(repo)];
  writeSecretsAtomic(dir, secrets);
  return pending;
}

/** True when a secrets file exists in the project directory. */
export function secretsFileExists(dir: string): boolean {
  return existsSync(secretsFilePath(dir));
}
