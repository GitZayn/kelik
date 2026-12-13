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
import type { SealKeyPair } from "./crypto.js";
export declare const SECRETS_FILE = ".kelik-secrets.json";
export interface StoredSealKey {
    privateKey: string;
    publicKey: string;
    created: string;
}
export interface KelikSecrets {
    kelikSecrets: 1;
    sealKeys: Record<string, StoredSealKey>;
}
export declare function secretsFilePath(dir: string): string;
/** Read the secrets file; an absent or malformed file reads as empty. */
export declare function readSecrets(dir: string): KelikSecrets;
/** The stored seal keypair for a repository, or null. */
export declare function getSealKeyPair(dir: string, repo: string): SealKeyPair | null;
/**
 * Make sure `.kelik-secrets.json` is gitignored in the project:
 * appends the entry to an existing `.gitignore`, or creates one
 * containing just that entry. Returns true when the file was
 * created or changed.
 */
export declare function ensureGitignoreEntry(dir: string): boolean;
/**
 * Store (or replace) the seal keypair for a repository. Writes
 * `.kelik-secrets.json` with 0600 permissions and gitignores it.
 * The private key is never returned in any message by callers
 * except an explicit `kelik db sealkey --export`.
 */
export declare function storeSealKeyPair(dir: string, repo: string, pair: SealKeyPair): void;
/**
 * Seal-key rotation staging: the new pair is stored under a
 * pending slot BEFORE its public key is published, then promoted
 * over the current pair once publishing succeeds. A crash between
 * publish and promote therefore never strands submissions sealed
 * to a key whose private half existed only in memory, and a
 * failed publish leaves the current pair untouched.
 */
export declare function pendingSealKeySlot(repo: string): string;
export declare function promotePendingSealKeyPair(dir: string, repo: string): SealKeyPair | null;
/** True when a secrets file exists in the project directory. */
export declare function secretsFileExists(dir: string): boolean;
