/** Built-in endpoint: the app ships connected. Zain points this
 * hostname at the deployed Worker (custom domain) at deploy time;
 * KELIK_ACCOUNTS_URL or Settings account.accountsUrl override it. */
export const DEFAULT_ACCOUNTS_URL = "https://kelik-accounts.pages.dev";
/** HTTPS only (loopback http allowed for local dev): the
 * account password/session token must never travel in clear
 * text because an env/settings override pointed at http://. */
export function safeAccountsUrl(raw) {
    try {
        const u = new URL(raw);
        const loop = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
        if (u.protocol === "https:" || (u.protocol === "http:" && loop))
            return raw.replace(/\/$/, "");
    }
    catch { /* fall through */ }
    return DEFAULT_ACCOUNTS_URL;
}
export function accountsUrl(env = process.env, settingsUrl = "") {
    const pick = env.KELIK_ACCOUNTS_URL || settingsUrl || DEFAULT_ACCOUNTS_URL;
    return safeAccountsUrl(pick);
}
async function call(path, body, token, env, settingsUrl = "") {
    const base = accountsUrl(env, settingsUrl);
    let res;
    try {
        res = await fetchCall(base, path, body, token);
    }
    catch {
        throw new Error("Kelik Accounts could not be reached. Check your internet connection and try again.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(String(data.error || `Accounts service error (${res.status}).`));
        err.data = data; // e.g. verificationRequired, so the UI can ask for the code
        throw err;
    }
    return data;
}
async function fetchCall(base, path, body, token) {
    return fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}
export const cloudSignup = (email, password, displayName = "", env, settingsUrl = "") => call("/signup", { email, password, displayName }, undefined, env, settingsUrl);
export const cloudLogin = (email, password, env, settingsUrl = "") => call("/login", { email, password }, undefined, env, settingsUrl);
export const cloudMe = (token, env, settingsUrl = "") => call("/me", undefined, token, env, settingsUrl);
export const cloudLogout = (token, env, settingsUrl = "") => call("/logout", {}, token, env, settingsUrl);
/** Register finishes with the emailed 6-digit code (Zain). */
export const cloudVerify = (email, code, env, settingsUrl = "") => call("/verify", { email, code }, undefined, env, settingsUrl);
export const cloudResendVerification = (email, env, settingsUrl = "") => call("/verify/resend", { email }, undefined, env, settingsUrl);
/** Forgot password: emailed 6-digit reset code, then set a new password. */
export const cloudForgot = (email, env, settingsUrl = "") => call("/forgot", { email }, undefined, env, settingsUrl);
export const cloudReset = (email, code, newPassword, env, settingsUrl = "") => call("/reset", { email, code, newPassword }, undefined, env, settingsUrl);
//# sourceMappingURL=cloud-account.js.map