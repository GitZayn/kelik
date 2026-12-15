/**
 * Provider-agnostic model adapter: one interface, ordered fallback,
 * per-provider rate-limit window and rough cost estimate. Keys are
 * never stored here — the caller supplies a call function per provider
 * (key stays in the user's settings on their PC).
 */
export interface ProviderSpec {
    id: string;
    label: string;
    /** USD per 1k tokens, 0 = free. Rough planning estimate only. */
    costPer1kTokens: number;
    /** Max calls per minute before this provider is skipped. */
    rateLimitPerMinute: number;
}
export interface ProviderCallResult {
    text: string;
    tokens?: number;
}
export type ProviderCall = (prompt: string) => Promise<ProviderCallResult>;
export declare class ProviderRouter {
    private providers;
    private calls;
    constructor(providers: {
        spec: ProviderSpec;
        call: ProviderCall;
    }[]);
    private rateLimited;
    estimateCost(spec: ProviderSpec, tokens: number): number;
    /** Try providers in order; skip rate-limited; fall back on error. */
    complete(prompt: string, now?: number): Promise<{
        text: string;
        provider: string;
        estimatedCostUsd: number;
        tried: string[];
    }>;
}
