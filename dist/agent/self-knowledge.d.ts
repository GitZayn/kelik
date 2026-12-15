/**
 * Kelik self-knowledge: what Kelik can/cannot do, its limits and
 * version — generated from the repo (package version + tool registry)
 * so it never drifts from the shipped product. Regenerate with
 * scripts/build-self-knowledge.mjs; the generated JSON is the source
 * the agent answers from, with the version it was synced at.
 */
export interface SelfKnowledge {
    version: string;
    syncedFrom: string;
    can: string[];
    cannot: string[];
    limits: string[];
    tools: string[];
}
export declare function selfKnowledgeAnswer(k: SelfKnowledge, question: string): string;
