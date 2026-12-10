/**
 * Kelik Data (spec 3.3) — field encryption, Node side.
 *
 * This mirrors the browser runtime's format exactly so tests (and
 * tooling) can produce and read the ciphertext the runtime writes:
 *
 *   key   = PBKDF2(password, salt "kelik-data:<owner/repo>",
 *           210000 iterations, SHA-256) → AES-GCM-256
 *   value = { k: "aes-gcm", iv: base64(12 random bytes),
 *             ct: base64(AES-GCM ciphertext of the UTF-8 value) }
 *
 * The password never leaves the browser; GitHub only ever stores
 * ciphertext for PRIVATE fields. Anyone holding both the password
 * and a repository token can read PRIVATE fields — that shared-key
 * model is documented honestly in the SPEC and README.
 */

import { webcrypto } from "node:crypto";
import type { EncryptedValue } from "./schema.js";

export const PBKDF2_ITERATIONS = 210000;

/** An AES-GCM key derived from the user's password (WebCrypto). */
export type DataKey = Awaited<ReturnType<typeof webcrypto.subtle.deriveKey>>;

function subtle(): typeof webcrypto.subtle {
  return webcrypto.subtle;
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromBase64(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, "base64"));
}

export async function deriveDataKey(password: string, repo: string): Promise<DataKey> {
  const material = await subtle().importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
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

export async function encryptField(key: DataKey, plaintext: string): Promise<EncryptedValue> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { k: "aes-gcm", iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

export async function decryptField(key: DataKey, value: EncryptedValue): Promise<string> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromBase64(value.iv) },
    key,
    fromBase64(value.ct),
  );
  return new TextDecoder().decode(plain);
}
