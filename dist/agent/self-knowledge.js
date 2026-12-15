export function selfKnowledgeAnswer(k, question) {
    const q = question.toLowerCase();
    if (/version|which release/.test(q))
        return `I am Kelik ${k.version} (self-knowledge synced from ${k.syncedFrom}).`;
    if (/cannot|can't|limit|not do/.test(q))
        return `Honest limits of Kelik ${k.version}:\n` + [...k.cannot, ...k.limits].map((s) => `- ${s}`).join("\n");
    return `Kelik ${k.version} can:\n` + k.can.map((s) => `- ${s}`).join("\n");
}
//# sourceMappingURL=self-knowledge.js.map