export interface GuardRequest {
    method?: string;
    url?: string;
    headers: Record<string, string | string[] | undefined>;
}
export type GuardResult = {
    ok: true;
} | {
    ok: false;
    status: number;
    error: string;
};
export declare function isLoopbackHost(host: string | undefined): boolean;
export declare function isLoopbackOrigin(value: string | undefined, host?: string): boolean;
export declare function localApiGuard(req: GuardRequest, token: string): GuardResult;
export declare function newLocalToken(): string;
export declare function localTokenCookie(token: string): string;
