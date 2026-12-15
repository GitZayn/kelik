/**
 * Kelik self-knowledge: what Kelik can/cannot do, its limits and
 * version — generated from the repo (package version + tool registry)
 * so it never drifts from the shipped product. Regenerate with
 * scripts/build-self-knowledge.mjs; the generated JSON is the source
 * the agent answers from, with the version it was synced at.
 */
export interface SelfKnowledge {
  version: string; syncedFrom: string;
  can: string[]; cannot: string[]; limits: string[]; tools: string[];
}
export function selfKnowledgeAnswer(k: SelfKnowledge, question: string): string {
  const q = question.toLowerCase();
  if (/version|which release/.test(q)) return `I am Kelik ${k.version} (self-knowledge synced from ${k.syncedFrom}).`;
  if (/cannot|can't|limit|not do/.test(q)) return `Honest limits of Kelik ${k.version}:\n` + [...k.cannot, ...k.limits].map((s) => `- ${s}`).join("\n");
  return `Kelik ${k.version} can:\n` + k.can.map((s) => `- ${s}`).join("\n");
}
