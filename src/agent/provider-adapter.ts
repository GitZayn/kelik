/**
 * Provider-agnostic model adapter: one interface, ordered fallback,
 * per-provider rate-limit window and rough cost estimate. Keys are
 * never stored here — the caller supplies a call function per provider
 * (key stays in the user's settings on their PC).
 */
export interface ProviderSpec {
  id: string; label: string;
  /** USD per 1k tokens, 0 = free. Rough planning estimate only. */
  costPer1kTokens: number;
  /** Max calls per minute before this provider is skipped. */
  rateLimitPerMinute: number;
}
export interface ProviderCallResult { text: string; tokens?: number }
export type ProviderCall = (prompt: string) => Promise<ProviderCallResult>;

export class ProviderRouter {
  private calls = new Map<string, number[]>();
  constructor(private providers: { spec: ProviderSpec; call: ProviderCall }[]) {}

  private rateLimited(id: string, limit: number, now: number): boolean {
    const recent = (this.calls.get(id) ?? []).filter((t) => now - t < 60_000);
    this.calls.set(id, recent);
    return recent.length >= limit;
  }
  estimateCost(spec: ProviderSpec, tokens: number): number {
    return Number(((tokens / 1000) * spec.costPer1kTokens).toFixed(6));
  }
  /** Try providers in order; skip rate-limited; fall back on error. */
  async complete(prompt: string, now = Date.now()): Promise<{ text: string; provider: string; estimatedCostUsd: number; tried: string[] }> {
    const tried: string[] = [];
    let lastError: unknown = null;
    for (const { spec, call } of this.providers) {
      if (this.rateLimited(spec.id, spec.rateLimitPerMinute, now)) { tried.push(`${spec.id}:rate-limited`); continue; }
      tried.push(spec.id);
      try {
        const result = await call(prompt);
        this.calls.set(spec.id, [...(this.calls.get(spec.id) ?? []), now]);
        return { text: result.text, provider: spec.id, estimatedCostUsd: this.estimateCost(spec, result.tokens ?? Math.ceil(prompt.length / 4)), tried };
      } catch (e) { lastError = e; }
    }
    throw new Error(`All providers unavailable (${tried.join(", ")}). ${lastError instanceof Error ? lastError.message : ""}`.trim());
  }
}
