/**
 * Kelik Client Editor — TOTP two-factor authentication (RFC 6238).
 *
 * Mandatory for admin accounts (research P0 #1: credential abuse
 * is the top breach entry; a stolen password alone must never be
 * enough). Implemented from node:crypto primitives — no new
 * dependency. Secrets are 20 random bytes, base32-encoded for
 * authenticator apps; verification accepts ±1 time step and
 * rejects replays of an already-used step.
 *
 * Password-reset cannot bypass MFA: there is no email reset flow.
 * Recovery is by the site owner regenerating credentials in the
 * backend (local: delete .kelik-editor/auth.json and re-run setup
 * with filesystem access; live: rotate env vars) — documented in
 * docs/EDITOR-SECURITY.md.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(bytes) {
    let bits = 0;
    let value = 0;
    let out = "";
    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0)
        out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    return out;
}
export function base32Decode(text) {
    const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const out = [];
    for (const ch of clean) {
        value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return Buffer.from(out);
}
export function newTotpSecret() {
    return base32Encode(randomBytes(20));
}
function hotp(secret, counter) {
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const digest = createHmac("sha1", secret).update(msg).digest();
    const offset = digest[digest.length - 1] & 0x0f;
    const code = ((digest[offset] & 0x7f) << 24) |
        ((digest[offset + 1] & 0xff) << 16) |
        ((digest[offset + 2] & 0xff) << 8) |
        (digest[offset + 3] & 0xff);
    return String(code % 1_000_000).padStart(6, "0");
}
export function totpCode(secretBase32, nowMs = Date.now()) {
    return hotp(base32Decode(secretBase32), Math.floor(nowMs / 30_000));
}
/**
 * Verify a TOTP code. Returns the matched time step (for replay
 * tracking) or null. `lastUsedStep` rejects replays: a step at or
 * before it never verifies again.
 */
export function verifyTotp(secretBase32, code, lastUsedStep = -1, nowMs = Date.now()) {
    const presented = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(presented))
        return null;
    const secret = base32Decode(secretBase32);
    const step = Math.floor(nowMs / 30_000);
    for (const candidate of [step, step - 1, step + 1]) {
        if (candidate <= lastUsedStep)
            continue;
        const expected = hotp(secret, candidate);
        const a = Buffer.from(presented);
        const b = Buffer.from(expected);
        if (a.length === b.length && timingSafeEqual(a, b))
            return candidate;
    }
    return null;
}
export function otpauthUrl(secretBase32, username, siteName) {
    const label = encodeURIComponent(`Kelik Admin:${username}@${siteName}`);
    return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent("Kelik Admin")}&digits=6&period=30`;
}
//# sourceMappingURL=totp.js.map