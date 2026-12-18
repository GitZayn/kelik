/**
 * Kelik Accounts client: central login on Cloudflare
 * (Workers + D1, cloud/accounts). The app talks to the
 * accounts endpoint Zain deploys; the session token is kept
 * only on this PC. Until the endpoint is deployed, calls
 * fail honestly with setup guidance — never fake a login.
 */
export interface CloudUser {
    id: string;
    email: string;
    displayName: string;
}
/** Built-in endpoint: the app ships connected. Zain points this
 * hostname at the deployed Worker (custom domain) at deploy time;
 * KELIK_ACCOUNTS_URL or Settings account.accountsUrl override it. */
export declare const DEFAULT_ACCOUNTS_URL = "https://kelik-accounts.pages.dev";
/** HTTPS only (loopback http allowed for local dev): the
 * account password/session token must never travel in clear
 * text because an env/settings override pointed at http://. */
export declare function safeAccountsUrl(raw: string): string;
export declare function accountsUrl(env?: Record<string, string | undefined>, settingsUrl?: string): string;
export declare const cloudSignup: (email: string, password: string, displayName?: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    token?: string;
    user?: CloudUser;
    verificationRequired?: boolean;
    email?: string;
    message?: string;
}>;
export declare const cloudLogin: (email: string, password: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    token: string;
    user: CloudUser;
}>;
export declare const cloudMe: (token: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    user: CloudUser;
}>;
export declare const cloudLogout: (token: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    ok: boolean;
}>;
/** Register finishes with the emailed 6-digit code (Zain). */
export declare const cloudVerify: (email: string, code: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    token: string;
    user: CloudUser;
}>;
export declare const cloudResendVerification: (email: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    ok: boolean;
    message: string;
}>;
/** Forgot password: emailed 6-digit reset code, then set a new password. */
export declare const cloudForgot: (email: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    ok: boolean;
    message: string;
}>;
export declare const cloudReset: (email: string, code: string, newPassword: string, env?: Record<string, string | undefined>, settingsUrl?: string) => Promise<{
    ok: boolean;
    message: string;
}>;
