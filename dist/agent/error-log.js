/**
 * Kelik error log (Zain, 2026-12-15): users must never see
 * internal errors ("Failed to fetch", model-licence or
 * binding messages). They see one clean message; the real
 * error goes to a log file so it can be fixed.
 *
 * Privacy: entries are redacted before they are written or
 * sent anywhere — emails, tokens, passwords, API keys, long
 * numbers, URLs with query strings and home-folder paths are
 * stripped. Chat content, prompts and images are never
 * logged. Local file always (this PC only); the central
 * copy is sent only with the user's sharing consent.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { accountsUrl } from "./cloud-account.js";
export const CLEAN_ERROR_MESSAGE = "I couldn't do that just now. Please try again in a little while.";
export const CLEAN_NETWORK_MESSAGE = "I couldn't reach the service just now. Check your internet and try again.";
/** Messages safe to show a user exactly as written. */
const USER_SAFE = [
    /^log in/i, /^that email or password/i, /^current password/i,
    /^enter a valid email/i, /^use at least 10/i,
    /^an account with this email/i, /^write a message/i,
    /^tell me what picture/i, /^send a png/i, /^that image is too big/i,
    /^camera permission/i, /^no camera/i, /^microphone permission/i,
    /^your free daily .* limit is used up/i,
];
const REDACTIONS = [
    [/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]"],
    [/\bBearer\s+[A-Za-z0-9._-]+/gi, "Bearer [token]"],
    [/\b(password|passwd|otp|api[_ -]?key|secret|token|authorization)\b\s*[:=]\s*\S+/gi, "$1=[redacted]"],
    [/\b(sk|pk|ghp|gsk|xai)-[A-Za-z0-9_-]{8,}\b/g, "[key]"],
    [/https?:\/\/[^\s"']+/gi, "[url]"],
    [/(?:\d[\s-]?){9,}\d/g, "[number]"],
    [/(?:[A-Za-z]:\\Users\\|\/home\/|\/Users\/)[^\\/\s"']+/g, "[home]"],
    [/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, "[image]"],
];
export function redactErrorText(raw, max = 500) {
    let text = String(raw?.message ?? raw ?? "unknown error")
        .replace(/\s+/g, " ").trim();
    for (const [re, sub] of REDACTIONS)
        text = text.replace(re, sub);
    return text.slice(0, max) || "unknown error";
}
/** Clean message for the user; raw detail stays in the log. */
export function cleanUserError(raw) {
    const msg = String(raw?.message ?? raw ?? "");
    if (USER_SAFE.some((re) => re.test(msg.trim())))
        return msg.trim().slice(0, 200);
    if (/failed to fetch|network|fetch failed|econn|enotfound|timed out|timeout/i.test(msg))
        return CLEAN_NETWORK_MESSAGE;
    return CLEAN_ERROR_MESSAGE;
}
const cleanField = (v, max) => redactErrorText(v, max).replace(/[^a-zA-Z0-9 ._\/:-]/g, "").slice(0, max);
export function buildErrorEntry(source, code, error, extra = {}) {
    return {
        at: new Date().toISOString(),
        source: cleanField(source || "kelik", 40),
        code: cleanField(code || "error", 60),
        message: redactErrorText(error),
        ...(extra.route ? { route: cleanField(String(extra.route).split(/[?#]/)[0], 80) } : {}),
        ...(extra.appVersion ? { appVersion: cleanField(extra.appVersion, 24) } : {}),
        ...(extra.platform ? { platform: cleanField(extra.platform, 40) } : {}),
    };
}
const MAX_BYTES = 512 * 1024;
/** Append one JSON line; rotate by keeping the newest half. */
export function appendErrorLog(file, entry) {
    try {
        mkdirSync(dirname(file), { recursive: true });
        if (existsSync(file) && statSync(file).size > MAX_BYTES) {
            const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
            writeFileSync(file, lines.slice(-Math.floor(lines.length / 2)).join("\n") + "\n");
        }
        appendFileSync(file, JSON.stringify(entry) + "\n");
    }
    catch { /* logging must never break Kelik */ }
}
export function readErrorLog(file, limit = 100) {
    try {
        return readFileSync(file, "utf8").split("\n").filter(Boolean)
            .slice(-limit).map((l) => JSON.parse(l));
    }
    catch {
        return [];
    }
}
/**
 * Central copy: only with explicit sharing consent + login.
 * Server re-checks consent and re-redacts. Fire-and-forget.
 */
export async function reportErrorCentral(entry, token, consent, env = process.env, settingsUrl = "") {
    if (!consent || !token)
        return false;
    try {
        const res = await fetch(accountsUrl(env, settingsUrl) + "/errors/report", {
            method: "POST",
            headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
            body: JSON.stringify({ errors: [entry] }),
        });
        return res.ok;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=error-log.js.map