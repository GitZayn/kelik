/**
 * Kelik Client Editor — breached-password screening (P0 #1).
 *
 * Setup and password change reject passwords that appear in known
 * breaches, because credential stuffing replays exactly those.
 * Two layers:
 * 1. A built-in denylist of the most common passwords (offline,
 *    always on).
 * 2. Have I Been Pwned k-anonymity range check: only the first 5
 *    hex chars of the SHA-1 hash leave the machine; the password
 *    itself never does. The single allowlisted host is
 *    api.pwnedpasswords.com. If the network check cannot run, the
 *    denylist result stands and the caller is told screening was
 *    partial (fail-open on network, fail-closed on a known hit).
 */

import { createHash } from "node:crypto";

/** The most common breached passwords (lowercase). */
const COMMON = new Set([
  "password", "password1", "password123", "123456", "123456789", "12345678",
  "12345", "1234567", "qwerty", "qwerty123", "abc123", "111111", "123123",
  "admin", "admin123", "letmein", "welcome", "welcome1", "monkey", "dragon",
  "football", "baseball", "sunshine", "master", "shadow", "superman",
  "trustno1", "iloveyou", "starwars", "whatever", "freedom", "hello123",
  "world123", "login123", "passw0rd", "p@ssw0rd", "changeme", "secret",
  "secret123", "company1", "business", "website", "website1", "driving",
  "driving1", "lessons", "lesson123", "instructor", "london123", "manchester",
  "birmingham", "arsenal", "liverpool", "chelsea", "united123", "qwertyuiop",
  "zxcvbnm", "asdfghjkl", "1q2w3e4r", "1qaz2wsx", "qazwsx", "123qwe",
  "killer", "george", "charlie", "thomas", "jordan", "michael", "hunter",
  "ranger", "buster", "soccer", "hockey", "killer1", "george1", "computer",
  "internet", "samsung", "google123", "facebook", "instagram", "tiktok123",
  "pakistan", "pakistan1", "karachi", "lahore123", "islamabad", "hyderabad",
  "cricket", "cricket1", "shahid123", "ahmed123", "ali12345", "khan1234",
]);

export interface BreachCheck {
  breached: boolean;
  /** True when the HIBP range check actually ran. */
  onlineChecked: boolean;
}

export async function checkBreachedPassword(
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<BreachCheck> {
  if (COMMON.has(password.toLowerCase())) {
    return { breached: true, onlineChecked: false };
  }
  const sha1 = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "add-padding": "true" },
    });
    if (!res.ok) return { breached: false, onlineChecked: false };
    const text = await res.text();
    for (const line of text.split("\n")) {
      const [candidate, count] = line.trim().split(":");
      if (candidate === suffix && Number(count) > 0) {
        return { breached: true, onlineChecked: true };
      }
    }
    return { breached: false, onlineChecked: true };
  } catch {
    return { breached: false, onlineChecked: false };
  }
}

export const BREACHED_MESSAGE =
  "That password has appeared in known data breaches, so attackers try it first. Please choose a different one — a short sentence you can remember works well.";
