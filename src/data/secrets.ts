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

import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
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
  const secrets = readSecrets(dir);
  secrets.sealKeys[repo] = {
    privateKey: pair.privateKey.trim(),
    publicKey: pair.publicKey.trim(),
    created: new Date().toISOString(),
  };
  const filePath = secretsFilePath(dir);
  writeFileSync(filePath, `${JSON.stringify(secrets, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(filePath, 0o600);
  } catch {
    /* permissions are best-effort on filesystems without modes */
  }
  ensureGitignoreEntry(dir);
}

/** True when a secrets file exists in the project directory. */
export function secretsFileExists(dir: string): boolean {
  return existsSync(secretsFilePath(dir));
}
