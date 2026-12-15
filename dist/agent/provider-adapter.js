export class ProviderRouter {
    providers;
    calls = new Map();
    constructor(providers) {
        this.providers = providers;
    }
    rateLimited(id, limit, now) {
        const recent = (this.calls.get(id) ?? []).filter((t) => now - t < 60_000);
        this.calls.set(id, recent);
        return recent.length >= limit;
    }
    estimateCost(spec, tokens) {
        return Number(((tokens / 1000) * spec.costPer1kTokens).toFixed(6));
    }
    /** Try providers in order; skip rate-limited; fall back on error. */
    async complete(prompt, now = Date.now()) {
        const tried = [];
        let lastError = null;
        for (const { spec, call } of this.providers) {
            if (this.rateLimited(spec.id, spec.rateLimitPerMinute, now)) {
                tried.push(`${spec.id}:rate-limited`);
                continue;
            }
            tried.push(spec.id);
            try {
                const result = await call(prompt);
                this.calls.set(spec.id, [...(this.calls.get(spec.id) ?? []), now]);
                return { text: result.text, provider: spec.id, estimatedCostUsd: this.estimateCost(spec, result.tokens ?? Math.ceil(prompt.length / 4)), tried };
            }
            catch (e) {
                lastError = e;
            }
        }
        throw new Error(`All providers unavailable (${tried.join(", ")}). ${lastError instanceof Error ? lastError.message : ""}`.trim());
    }
}
//# sourceMappingURL=provider-adapter.js.map