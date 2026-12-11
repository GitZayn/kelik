/**
 * Generate live-admin credentials (run once, locally):
 *   node gen-credentials.mjs "username" "a strong password"
 * Prints the env vars to paste into Vercel. The TOTP secret is
 * shown once — add it to the owner's authenticator app now.
 */
import { randomBytes, scryptSync } from "node:crypto";

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 10) {
  console.error('Usage: node gen-credentials.mjs "username" "password (10+ chars)"');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(bytes) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
const totp = base32(randomBytes(20));
console.log(`KELIK_ADMIN_USER=${username}`);
console.log(`KELIK_ADMIN_PASSWORD_HASH=${hash.toString("base64")}`);
console.log(`KELIK_ADMIN_PASSWORD_SALT=${salt.toString("base64")}`);
console.log(`KELIK_ADMIN_TOTP_SECRET=${totp}`);
console.log(`KELIK_SESSION_SECRET=${randomBytes(32).toString("hex")}`);
console.log(`\nAuthenticator key (add now, shown once): ${totp.replace(/(.{4})/g, "$1 ").trim()}`);
console.log(`otpauth://totp/Kelik%20Admin%3A${encodeURIComponent(username)}?secret=${totp}&issuer=Kelik%20Admin&digits=6&period=30`);
