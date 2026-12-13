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
import {
  isAesGcmValue,
  isSealedValue,
  isValidSealKey,
  type AesGcmValue,
  type DataRecord,
  type DataTableSchema,
  type EncryptedValue,
  type SealedValue,
} from "./schema.js";

export const PBKDF2_ITERATIONS = 210000;
/** Format v2 iterations (OWASP 2023 guidance for PBKDF2-HMAC-SHA256). */
export const PBKDF2_ITERATIONS_V2 = 600000;

/** HKDF info string for sealed fields (shared with the runtime). */
export const SEAL_HKDF_INFO = "kelik-sealed-field";
/** HKDF info strings for format v2 key separation. */
export const FIELD_HKDF_INFO_V2 = "kelik-field-v2";
export const TOKEN_HKDF_INFO_V2 = "kelik-token-v2";
export const SEAL_HKDF_INFO_V2 = "kelik-sealed-field-v2";
/** Known plaintext of the password verifier stored in schema.json. */
export const VERIFIER_PLAINTEXT = "kelik-verifier-v2";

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

export function fieldAad(ctx: FieldContext): Uint8Array {
  return new TextEncoder().encode(
    `kelik-v2\n${ctx.repo}\n${ctx.table}\n${ctx.recordId}\n${ctx.field}`,
  );
}

export function verifierAad(repo: string): Uint8Array {
  return new TextEncoder().encode(`kelik-verifier\n${repo}`);
}

/**
 * Pad plaintext to a 32-byte multiple (4-byte big-endian length
 * prefix) so ciphertext length leaks less about value length.
 */
export function padPlaintext(text: string): Uint8Array {
  const data = new TextEncoder().encode(text);
  const total = Math.max(32, Math.ceil((data.length + 4) / 32) * 32);
  const out = new Uint8Array(total);
  new DataView(out.buffer).setUint32(0, data.length, false);
  out.set(data, 4);
  return out;
}

export function unpadPlaintext(bytes: Uint8Array): string {
  if (bytes.length < 4) throw new Error("padded plaintext too short");
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  if (len > bytes.length - 4) throw new Error("padded plaintext length out of range");
  return new TextDecoder().decode(bytes.slice(4, 4 + len));
}

/**
 * Password policy for new sign-ins / password rotation. Existing
 * databases keep working with their current password (the runtime
 * warns instead of locking the owner out); this gates setting a
 * new one. Returns an error message, or null when acceptable.
 */
export function passwordPolicyError(password: string): string | null {
  if (typeof password !== "string" || password.length < 10) {
    return "Use a password of at least 10 characters — it protects every PRIVATE field.";
  }
  if (/^(.)\1+$/.test(password)) return "That password is one repeated character; choose something less guessable.";
  const common = new Set([
    "password123", "1234567890", "qwerty1234", "letmein123", "admin12345",
    "iloveyou12", "football12", "sunshine12", "princess12", "welcome123",
  ]);
  if (common.has(password.toLowerCase())) return "That password is on common-password lists; choose something less guessable.";
  return null;
}

/** An AES-GCM key derived from the user's password (WebCrypto). */
export type DataKey = Awaited<ReturnType<typeof webcrypto.subtle.deriveKey>>;

/** WebCrypto key types via @types/node (this project has no DOM lib). */
type SubtleCryptoKey = Awaited<ReturnType<typeof webcrypto.subtle.importKey>>;
interface SubtleKeyPair {
  publicKey: SubtleCryptoKey;
  privateKey: SubtleCryptoKey;
}

/** An owner seal keypair; both halves are base64 raw 32 bytes. */
export interface SealKeyPair {
  publicKey: string;
  privateKey: string;
}

function subtle(): typeof webcrypto.subtle {
  return webcrypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromBase64(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, "base64"));
}

function fromBase64Url(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, "base64url"));
}

/* ---------------- password encryption ---------------- */

export async function deriveDataKey(password: string, repo: string): Promise<DataKey> {
  const passwordBytes = new TextEncoder().encode(password);
  const material = await subtle()
    .importKey("raw", passwordBytes, "PBKDF2", false, ["deriveKey"])
    .finally(() => passwordBytes.fill(0));
  return subtle().deriveKey(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(`kelik-data:${repo}`),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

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

export async function deriveDataKeys(password: string, repo: string): Promise<DataKeys> {
  // The password is retained as bytes (not the immutable string)
  // solely for lazy legacy-key derivation, so dispose() can zero
  // it. Every other copy made here is zeroed as soon as WebCrypto
  // has imported it.
  const passwordBytes = new TextEncoder().encode(password);
  const material = await subtle()
    .importKey("raw", passwordBytes, "PBKDF2", false, ["deriveBits"])
    .catch((err: unknown) => {
      passwordBytes.fill(0);
      throw err;
    });
  const masterBits = await subtle().deriveBits(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(`kelik-data:${repo}`),
      iterations: PBKDF2_ITERATIONS_V2,
      hash: "SHA-256",
    },
    material,
    256,
  );
  const hkdfMaterial = await subtle()
    .importKey("raw", masterBits, "HKDF", false, ["deriveKey"])
    .finally(() => new Uint8Array(masterBits).fill(0));
  const derive = (info: string): Promise<DataKey> =>
    subtle().deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new TextEncoder().encode(`kelik-keys:${repo}`),
        info: new TextEncoder().encode(info),
      },
      hkdfMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  let legacy: Promise<DataKey> | null = null;
  let disposed = false;
  return {
    repo,
    fieldKey: await derive(FIELD_HKDF_INFO_V2),
    tokenKey: await derive(TOKEN_HKDF_INFO_V2),
    legacyKey: () => {
      if (legacy === null) {
        if (disposed) return Promise.reject(new Error("data keys disposed (locked)"));
        legacy = deriveDataKey(new TextDecoder().decode(passwordBytes), repo).finally(() =>
          passwordBytes.fill(0),
        );
      }
      return legacy;
    },
    dispose: () => {
      disposed = true;
      passwordBytes.fill(0);
    },
  };
}

/** Encrypt a PRIVATE value in format v2 (AAD-bound, padded). */
export async function encryptFieldV2(
  keys: DataKeys,
  ctx: FieldContext,
  plaintext: string,
): Promise<AesGcmValue> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: fieldAad(ctx) },
    keys.fieldKey,
    padPlaintext(plaintext),
  );
  return { k: "aes-gcm", v: 2, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/**
 * Decrypt a password-encrypted value of either format. v2 values
 * require the exact field context (AAD) — a swapped ciphertext
 * fails authentication. Throws on wrong password/tampering.
 */
export async function decryptFieldAny(
  keys: DataKeys,
  ctx: FieldContext,
  value: EncryptedValue,
): Promise<string> {
  if (!isAesGcmValue(value)) {
    throw new Error("decryptFieldAny: value is sealed to the owner seal key; use unsealField");
  }
  if (value.v === 2) {
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(value.iv), additionalData: fieldAad(ctx) },
      keys.fieldKey,
      fromBase64(value.ct),
    );
    return unpadPlaintext(new Uint8Array(plain));
  }
  return decryptField(await keys.legacyKey(), value);
}

/** Create the schema.json password verifier for a repository. */
export async function makeVerifier(keys: DataKeys): Promise<AesGcmValue> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: verifierAad(keys.repo) },
    keys.fieldKey,
    padPlaintext(VERIFIER_PLAINTEXT),
  );
  return { k: "aes-gcm", v: 2, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/** True when the password behind `keys` opens the verifier. */
export async function checkVerifier(keys: DataKeys, verifier: AesGcmValue): Promise<boolean> {
  try {
    if (verifier.v !== 2) return false;
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(verifier.iv), additionalData: verifierAad(keys.repo) },
      keys.fieldKey,
      fromBase64(verifier.ct),
    );
    return unpadPlaintext(new Uint8Array(plain)) === VERIFIER_PLAINTEXT;
  } catch {
    return false;
  }
}

export async function encryptField(key: DataKey, plaintext: string): Promise<AesGcmValue> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { k: "aes-gcm", iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/**
 * Decrypt a password-encrypted value. Sealed values are refused
 * here (they need the seal private key — see unsealField) so a
 * sealed value can never be silently treated as password data.
 * Throws on a wrong password or tampered ciphertext (AES-GCM
 * authentication): callers must fail closed, never fall back to
 * showing or storing anything.
 */
export async function decryptField(key: DataKey, value: EncryptedValue): Promise<string> {
  if (!isAesGcmValue(value)) {
    throw new Error("decryptField: value is sealed to the owner seal key; use unsealField");
  }
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromBase64(value.iv) },
    key,
    fromBase64(value.ct),
  );
  return new TextDecoder().decode(plain);
}

/* ---------------- sealed-box encryption ---------------- */

/**
 * Feature-detect WebCrypto X25519 the same way the browser
 * runtime does (try generateKey, catch). Node ≥ 20 provides it;
 * older runtimes and some browsers do not.
 */
export async function x25519Available(): Promise<boolean> {
  try {
    await subtle().generateKey({ name: "X25519" }, false, ["deriveBits"]);
    return true;
  } catch {
    return false;
  }
}

/** Generate an owner seal keypair (base64 raw 32 bytes each half). */
export async function generateSealKeypair(): Promise<SealKeyPair> {
  const pair = (await subtle().generateKey({ name: "X25519" }, true, [
    "deriveBits",
  ])) as SubtleKeyPair;
  const publicRaw = new Uint8Array(await subtle().exportKey("raw", pair.publicKey));
  // WebCrypto has no "raw" export for X25519 private keys; the JWK
  // `d` member is the raw 32-byte private scalar (base64url).
  const jwk = await subtle().exportKey("jwk", pair.privateKey);
  if (typeof jwk.d !== "string") throw new Error("generateSealKeypair: JWK export missing d");
  return { publicKey: toBase64(publicRaw), privateKey: toBase64(fromBase64Url(jwk.d)) };
}

const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");

async function importSealPrivateKey(privateKeyB64: string): Promise<SubtleCryptoKey> {
  if (!isValidSealKey(privateKeyB64)) {
    throw new Error("seal private key must be base64 encoding 32 bytes");
  }
  const pkcs8 = Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(privateKeyB64.trim(), "base64")]);
  return subtle().importKey("pkcs8", pkcs8, { name: "X25519" }, false, ["deriveBits"]);
}

async function importSealPublicKey(publicKeyB64: string): Promise<SubtleCryptoKey> {
  if (!isValidSealKey(publicKeyB64)) {
    throw new Error("seal public key must be base64 encoding 32 bytes");
  }
  return subtle().importKey("raw", fromBase64(publicKeyB64.trim()), { name: "X25519" }, false, []);
}

/**
 * Derive the public key for a seal private key: X25519(private,
 * base point u=9) is the public key. Used to verify an imported
 * private key matches the published `sealKey` before trusting it.
 */
export async function deriveSealPublicKey(privateKeyB64: string): Promise<string> {
  const privateKey = await importSealPrivateKey(privateKeyB64);
  const basePoint = new Uint8Array(32);
  basePoint[0] = 9;
  const baseKey = await subtle().importKey("raw", basePoint, { name: "X25519" }, false, []);
  const publicRaw = await subtle().deriveBits(
    { name: "X25519", public: baseKey },
    privateKey,
    256,
  );
  return toBase64(new Uint8Array(publicRaw));
}

async function sealAesKey(sharedSecret: ArrayBuffer, repo: string, v2 = false): Promise<DataKey> {
  const material = await subtle()
    .importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"])
    .finally(() => new Uint8Array(sharedSecret).fill(0));
  return subtle().deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(`kelik-seal:${repo}`),
      info: new TextEncoder().encode(v2 ? SEAL_HKDF_INFO_V2 : SEAL_HKDF_INFO),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Seal one PRIVATE value to the owner's public key. A fresh
 * ephemeral keypair per value keeps each value's key independent.
 * With a field context the value is sealed in format v2 (AAD-bound,
 * padded); without one it uses the legacy v1 format.
 */
export async function sealField(
  sealPublicKeyB64: string,
  repo: string,
  plaintext: string,
  ctx?: FieldContext,
): Promise<SealedValue> {
  const ownerPublic = await importSealPublicKey(sealPublicKeyB64);
  // Non-extractable: only the ephemeral *public* key is exported
  // (public keys are always exportable); the private half can
  // never be read back out of WebCrypto.
  const ephemeral = (await subtle().generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as SubtleKeyPair;
  const shared = await subtle().deriveBits(
    { name: "X25519", public: ownerPublic },
    ephemeral.privateKey,
    256,
  );
  const key = await sealAesKey(shared, repo, ctx !== undefined);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    ctx
      ? { name: "AES-GCM", iv, additionalData: fieldAad(ctx) }
      : { name: "AES-GCM", iv },
    key,
    ctx ? padPlaintext(plaintext) : new TextEncoder().encode(plaintext),
  );
  const epk = new Uint8Array(await subtle().exportKey("raw", ephemeral.publicKey));
  return {
    k: "sealed",
    ...(ctx ? { v: 2 as const } : {}),
    epk: toBase64(epk),
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ct)),
  };
}

/**
 * Open a sealed value with the owner's private key. Format v2
 * values require the exact field context (AAD). Throws on a wrong
 * key, a wrong repository (HKDF salt) or tampered ciphertext —
 * callers must fail closed and leave the sealed value untouched.
 */
export async function unsealField(
  sealPrivateKeyB64: string,
  repo: string,
  value: SealedValue,
  ctx?: FieldContext,
): Promise<string> {
  const privateKey = await importSealPrivateKey(sealPrivateKeyB64);
  const ephemeralPublic = await importSealPublicKey(value.epk);
  const shared = await subtle().deriveBits(
    { name: "X25519", public: ephemeralPublic },
    privateKey,
    256,
  );
  const key = await sealAesKey(shared, repo, value.v === 2);
  if (value.v === 2 && ctx === undefined) {
    throw new Error("unsealField: format v2 sealed value needs its field context");
  }
  const plain = await subtle().decrypt(
    value.v === 2 && ctx
      ? { name: "AES-GCM", iv: fromBase64(value.iv), additionalData: fieldAad(ctx) }
      : { name: "AES-GCM", iv: fromBase64(value.iv) },
    key,
    fromBase64(value.ct),
  );
  return value.v === 2 ? unpadPlaintext(new Uint8Array(plain)) : new TextDecoder().decode(plain);
}

/**
 * Build the stored `fields` object for a PR submission: PRIVATE
 * values are sealed to the owner's public key, everything else is
 * stored as-is. Throws when a PRIVATE value is present but no
 * valid seal key is available — a submission must never fall back
 * to plaintext.
 */
export async function sealRecordValues(
  table: DataTableSchema,
  values: Record<string, unknown>,
  sealPublicKeyB64: string | null | undefined,
  recordId?: string,
): Promise<Record<string, unknown>> {
  const fields: Record<string, unknown> = {};
  for (const field of table.fields) {
    const raw = values[field.name];
    const text = raw === undefined || raw === null ? "" : String(raw);
    if (field.private && text !== "") {
      if (!isValidSealKey(sealPublicKeyB64)) {
        throw new Error(
          `Cannot seal PRIVATE field "${field.name}": the database has no published seal key (run kelik db create or kelik db sealkey --regen). Refusing to submit it unsealed.`,
        );
      }
      fields[field.name] = await sealField(
        sealPublicKeyB64,
        table.repo,
        text,
        recordId !== undefined
          ? { repo: table.repo, table: table.name, recordId, field: field.name }
          : undefined,
      );
    } else {
      fields[field.name] = text;
    }
  }
  return fields;
}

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
export async function rotateRecordKeys(
  table: DataTableSchema,
  record: DataRecord,
  oldKeys: DataKeys,
  newKeys: DataKeys,
): Promise<{ record: DataRecord; rotated: number }> {
  const fields: Record<string, unknown> = { ...record.fields };
  let rotated = 0;
  for (const field of table.fields) {
    if (!field.private) continue;
    const value = fields[field.name];
    if (value === undefined || value === "" || isSealedValue(value)) continue;
    const ctx: FieldContext = {
      repo: table.repo,
      table: table.name,
      recordId: record.id,
      field: field.name,
    };
    if (isAesGcmValue(value)) {
      const plain = await decryptFieldAny(oldKeys, ctx, value);
      fields[field.name] = await encryptFieldV2(newKeys, ctx, plain);
      rotated += 1;
    } else if (typeof value === "string") {
      fields[field.name] = await encryptFieldV2(newKeys, ctx, value);
      rotated += 1;
    } else {
      throw new Error(
        `PRIVATE field "${field.name}" of record ${record.id} holds a damaged encrypted value; refusing to rotate it`,
      );
    }
  }
  return { record: { ...record, fields }, rotated };
}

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
export async function unsealRecord(
  table: DataTableSchema,
  record: DataRecord,
  sealPrivateKeyB64: string,
  keys: DataKeys | DataKey,
): Promise<UnsealResult> {
  const fields: Record<string, unknown> = { ...record.fields };
  let unsealed = 0;
  let encryptedPlaintext = 0;
  const v2 = typeof keys === "object" && keys !== null && "fieldKey" in keys;
  for (const field of table.fields) {
    if (!field.private) continue;
    const value = fields[field.name];
    if (value === undefined || value === "") continue;
    const ctx: FieldContext = {
      repo: table.repo,
      table: table.name,
      recordId: record.id,
      field: field.name,
    };
    if (isSealedValue(value)) {
      const plain = await unsealField(sealPrivateKeyB64, table.repo, value, ctx);
      fields[field.name] = v2
        ? await encryptFieldV2(keys as DataKeys, ctx, plain)
        : await encryptField(keys as DataKey, plain);
      unsealed += 1;
    } else if (isAesGcmValue(value)) {
      if (v2 && value.v !== 2) {
        // Upgrade legacy ciphertext to v2 (AAD + 600k keys).
        const plain = await decryptFieldAny(keys as DataKeys, ctx, value);
        fields[field.name] = await encryptFieldV2(keys as DataKeys, ctx, plain);
        encryptedPlaintext += 1;
      }
    } else if (typeof value === "string") {
      fields[field.name] = v2
        ? await encryptFieldV2(keys as DataKeys, ctx, value)
        : await encryptField(keys as DataKey, value);
      encryptedPlaintext += 1;
    } else {
      throw new Error(
        `PRIVATE field "${field.name}" of record ${record.id} holds a damaged encrypted value; refusing to convert it`,
      );
    }
  }
  return {
    record: { ...record, fields },
    unsealed,
    encryptedPlaintext,
  };
}
