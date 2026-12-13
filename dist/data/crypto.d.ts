/**
 * Kelik Data (spec 3.3) — field encryption, Node side.
 *
 * This mirrors the browser runtime's formats exactly so tests (and
 * tooling) can produce and read the ciphertext the runtime writes:
 *
 * Password encryption (direct writes):
 *   key   = PBKDF2(password, salt "kelik-data:<owner/repo>",
 *           210000 iterations, SHA-256) → AES-GCM-256
 *   value = { k: "aes-gcm", iv: base64(12 random bytes),
 *             ct: base64(AES-GCM ciphertext of the UTF-8 value) }
 *
 * Sealed-box encryption (PR submissions): the submitter cannot
 * know the owner's password, so each PRIVATE value is sealed to
 * the owner's X25519 public key (published as `sealKey` in
 * schema.json, base64 raw 32 bytes):
 *   ephemeral X25519 keypair per value
 *   shared = X25519(ephemeral private, owner public)
 *   key    = HKDF-SHA256(shared, salt "kelik-seal:<owner/repo>",
 *            info "kelik-sealed-field") → AES-GCM-256
 *   value  = { k: "sealed", epk: base64(ephemeral public key),
 *              iv: base64(12 random bytes), ct: base64(ciphertext) }
 * Only the owner's seal private key can open a sealed value; the
 * owner unseals on sign-in (or via `kelik db unseal`) and the
 * value is re-encrypted under the password key. A PR branch
 * therefore never carries plaintext PRIVATE values.
 *
 * The password and the seal private key never leave the owner's
 * machine/browser; GitHub only ever stores ciphertext for PRIVATE
 * fields. Anyone holding both the password and a repository token
 * can read PRIVATE fields — that shared-key model, and the full
 * threat model, are documented honestly in SECURITY.md.
 */
import { webcrypto } from "node:crypto";
import { type AesGcmValue, type DataRecord, type DataTableSchema, type EncryptedValue, type SealedValue } from "./schema.js";
export declare const PBKDF2_ITERATIONS = 210000;
/** Format v2 iterations (OWASP 2023 guidance for PBKDF2-HMAC-SHA256). */
export declare const PBKDF2_ITERATIONS_V2 = 600000;
/** HKDF info string for sealed fields (shared with the runtime). */
export declare const SEAL_HKDF_INFO = "kelik-sealed-field";
/** HKDF info strings for format v2 key separation. */
export declare const FIELD_HKDF_INFO_V2 = "kelik-field-v2";
export declare const TOKEN_HKDF_INFO_V2 = "kelik-token-v2";
export declare const SEAL_HKDF_INFO_V2 = "kelik-sealed-field-v2";
/** Known plaintext of the password verifier stored in schema.json. */
export declare const VERIFIER_PLAINTEXT = "kelik-verifier-v2";
/**
 * Where a ciphertext belongs. Format v2 binds every ciphertext to
 * its context with AES-GCM AAD, so a value copied to another field,
 * record, table or repository will not decrypt.
 */
export interface FieldContext {
    repo: string;
    table: string;
    recordId: string;
    field: string;
}
export declare function fieldAad(ctx: FieldContext): Uint8Array;
export declare function verifierAad(repo: string): Uint8Array;
/**
 * Pad plaintext to a 32-byte multiple (4-byte big-endian length
 * prefix) so ciphertext length leaks less about value length.
 */
export declare function padPlaintext(text: string): Uint8Array;
export declare function unpadPlaintext(bytes: Uint8Array): string;
/**
 * Password policy for new sign-ins / password rotation. Existing
 * databases keep working with their current password (the runtime
 * warns instead of locking the owner out); this gates setting a
 * new one. Returns an error message, or null when acceptable.
 */
export declare function passwordPolicyError(password: string): string | null;
/** An AES-GCM key derived from the user's password (WebCrypto). */
export type DataKey = Awaited<ReturnType<typeof webcrypto.subtle.deriveKey>>;
/** An owner seal keypair; both halves are base64 raw 32 bytes. */
export interface SealKeyPair {
    publicKey: string;
    privateKey: string;
}
export declare function deriveDataKey(password: string, repo: string): Promise<DataKey>;
/**
 * Format v2 keys: PBKDF2 (600k) derives 256 master bits, HKDF then
 * separates them by purpose — the field key can never decrypt the
 * stored-token blob and vice versa. The legacy v1 key is derived
 * lazily, only to read pre-v2 ciphertexts.
 */
export interface DataKeys {
    repo: string;
    fieldKey: DataKey;
    tokenKey: DataKey;
    legacyKey: () => Promise<DataKey>;
    /**
     * Zero the retained password bytes (kept only so the legacy v1
     * key can be derived lazily). Call on lock/sign-out; afterwards
     * legacyKey() rejects unless it was already derived. The
     * derived CryptoKeys themselves are non-extractable and are
     * dropped by releasing the DataKeys object — WebCrypto offers
     * no explicit key destruction.
     */
    dispose?: () => void;
}
export declare function deriveDataKeys(password: string, repo: string): Promise<DataKeys>;
/** Encrypt a PRIVATE value in format v2 (AAD-bound, padded). */
export declare function encryptFieldV2(keys: DataKeys, ctx: FieldContext, plaintext: string): Promise<AesGcmValue>;
/**
 * Decrypt a password-encrypted value of either format. v2 values
 * require the exact field context (AAD) — a swapped ciphertext
 * fails authentication. Throws on wrong password/tampering.
 */
export declare function decryptFieldAny(keys: DataKeys, ctx: FieldContext, value: EncryptedValue): Promise<string>;
/** Create the schema.json password verifier for a repository. */
export declare function makeVerifier(keys: DataKeys): Promise<AesGcmValue>;
/** True when the password behind `keys` opens the verifier. */
export declare function checkVerifier(keys: DataKeys, verifier: AesGcmValue): Promise<boolean>;
export declare function encryptField(key: DataKey, plaintext: string): Promise<AesGcmValue>;
/**
 * Decrypt a password-encrypted value. Sealed values are refused
 * here (they need the seal private key — see unsealField) so a
 * sealed value can never be silently treated as password data.
 * Throws on a wrong password or tampered ciphertext (AES-GCM
 * authentication): callers must fail closed, never fall back to
 * showing or storing anything.
 */
export declare function decryptField(key: DataKey, value: EncryptedValue): Promise<string>;
/**
 * Feature-detect WebCrypto X25519 the same way the browser
 * runtime does (try generateKey, catch). Node ≥ 20 provides it;
 * older runtimes and some browsers do not.
 */
export declare function x25519Available(): Promise<boolean>;
/** Generate an owner seal keypair (base64 raw 32 bytes each half). */
export declare function generateSealKeypair(): Promise<SealKeyPair>;
/**
 * Derive the public key for a seal private key: X25519(private,
 * base point u=9) is the public key. Used to verify an imported
 * private key matches the published `sealKey` before trusting it.
 */
export declare function deriveSealPublicKey(privateKeyB64: string): Promise<string>;
/**
 * Seal one PRIVATE value to the owner's public key. A fresh
 * ephemeral keypair per value keeps each value's key independent.
 * With a field context the value is sealed in format v2 (AAD-bound,
 * padded); without one it uses the legacy v1 format.
 */
export declare function sealField(sealPublicKeyB64: string, repo: string, plaintext: string, ctx?: FieldContext): Promise<SealedValue>;
/**
 * Open a sealed value with the owner's private key. Format v2
 * values require the exact field context (AAD). Throws on a wrong
 * key, a wrong repository (HKDF salt) or tampered ciphertext —
 * callers must fail closed and leave the sealed value untouched.
 */
export declare function unsealField(sealPrivateKeyB64: string, repo: string, value: SealedValue, ctx?: FieldContext): Promise<string>;
/**
 * Build the stored `fields` object for a PR submission: PRIVATE
 * values are sealed to the owner's public key, everything else is
 * stored as-is. Throws when a PRIVATE value is present but no
 * valid seal key is available — a submission must never fall back
 * to plaintext.
 */
export declare function sealRecordValues(table: DataTableSchema, values: Record<string, unknown>, sealPublicKeyB64: string | null | undefined, recordId?: string): Promise<Record<string, unknown>>;
export interface UnsealResult {
    record: DataRecord;
    /** Sealed values converted to password encryption. */
    unsealed: number;
    /** Legacy plaintext PRIVATE values encrypted (pre-sealing data). */
    encryptedPlaintext: number;
}
/**
 * Re-encrypt one record's password-encrypted PRIVATE values from
 * `oldKeys` to `newKeys` (password rotation / format upgrade).
 * Sealed values are left sealed (they open with the seal key, not
 * the password). Throws on any value that will not open — callers
 * must not write a partially rotated table.
 */
export declare function rotateRecordKeys(table: DataTableSchema, record: DataRecord, oldKeys: DataKeys, newKeys: DataKeys): Promise<{
    record: DataRecord;
    rotated: number;
}>;
/**
 * Convert one record to password encryption: sealed PRIVATE
 * values are unsealed with the owner's private key and
 * re-encrypted with the password key; legacy plaintext PRIVATE
 * values are encrypted; legacy v1 ciphertexts are upgraded to v2
 * when `keys` is a DataKeys. A bare DataKey (legacy callers) keeps
 * v1 output. Throws if any sealed value cannot be opened — the
 * caller must not write a partially converted record (fail
 * closed). Malformed protected values also throw: they are never
 * re-encrypted as if they were plaintext.
 */
export declare function unsealRecord(table: DataTableSchema, record: DataRecord, sealPrivateKeyB64: string, keys: DataKeys | DataKey): Promise<UnsealResult>;
