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
export interface BreachCheck {
    breached: boolean;
    /** True when the HIBP range check actually ran. */
    onlineChecked: boolean;
}
export declare function checkBreachedPassword(password: string, fetchFn?: typeof fetch): Promise<BreachCheck>;
export declare const BREACHED_MESSAGE = "That password has appeared in known data breaches, so attackers try it first. Please choose a different one \u2014 a short sentence you can remember works well.";
