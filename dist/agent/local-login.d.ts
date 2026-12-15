import { SessionStore, type AuthRecord } from "../editor/auth.js";
export interface LocalProfile extends AuthRecord {
    displayName: string;
    recoveryHash?: string;
    recoverySalt?: string;
    recoveryUsedAt?: string;
}
export interface LocalLoginState {
    profile: LocalProfile | null;
    lockEnabled: boolean;
}
export declare const LOGIN_PRIVACY = "Log in with your Kelik account. Your password is stored hashed, never as plain text.";
export declare function newRecoveryCode(): string;
export declare class LocalLoginStore {
    private file;
    private limiter;
    readonly sessions: SessionStore;
    constructor(file: string);
    load(): LocalLoginState;
    private save;
    status(): {
        hasProfile: boolean;
        lockEnabled: boolean;
        displayName: string;
        username: string;
        privacy: string;
    };
    create(input: {
        username: string;
        displayName?: string;
        password: string;
        lockEnabled?: boolean;
    }): {
        token: string;
        recoveryCode: string;
        status: {
            hasProfile: boolean;
            lockEnabled: boolean;
            displayName: string;
            username: string;
            privacy: string;
        };
    };
    login(username: string, password: string): {
        token: string;
        status: {
            hasProfile: boolean;
            lockEnabled: boolean;
            displayName: string;
            username: string;
            privacy: string;
        };
    };
    recover(username: string, recoveryCode: string, newPassword: string): {
        token: string;
        recoveryCode: string;
        status: {
            hasProfile: boolean;
            lockEnabled: boolean;
            displayName: string;
            username: string;
            privacy: string;
        };
    };
    setLock(enabled: boolean): {
        hasProfile: boolean;
        lockEnabled: boolean;
        displayName: string;
        username: string;
        privacy: string;
    };
    /** Gate only when a profile exists AND the user turned the lock on. */
    needsLogin(token: string | null): boolean;
}
export declare function loginHtml(version?: string): string;
