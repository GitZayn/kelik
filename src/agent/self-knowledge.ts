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
  // Identity is Kelik AI; the model named to users is Kelik Mini only.
  if (/\bwho\s+(created|create|made|make|built|build|developed|designed|founded|owns?)\s+(you|kelik)\b|\bwho\s+is\s+(your|the)\s+(creator|maker|developer|owner|founder)\b|\b(tumhe|tumhein|aap ko|kelik ko)\s+kis\s+ne\s+banaya\b|\bkis\s+ne\s+banaya\b/.test(q))
    return /kis ne banaya|tumhe|tumhein/.test(q)
      ? "Main Kelik AI hun, mujhe Zee Developers ne banaya hai. Main Kelik Mini par chalta hun, jo Kelik ka apna model hai."
      : "I'm Kelik AI, created by Zee Developers. I run on Kelik Mini, Kelik's own model.";
  if (/\b(what|which)\s+model\b|\b(konsa|kounsa|kaunsa)\s+model\b|\b(tumhara|aap ka)\s+model\b/.test(q))
    return /konsa|kounsa|kaunsa|tumhara/.test(q)
      ? "Main Kelik Mini par chalta hun, jo Kelik ka apna model hai."
      : "I run on Kelik Mini, Kelik's own model.";
  if (/version|which release/.test(q)) return `I am Kelik ${k.version} (self-knowledge synced from ${k.syncedFrom}).`;
  if (/cannot|can't|limit|not do/.test(q)) return `Honest limits of Kelik ${k.version}:\n` + [...k.cannot, ...k.limits].map((s) => `- ${s}`).join("\n");
  return `Kelik ${k.version} can:\n` + k.can.map((s) => `- ${s}`).join("\n");
}
