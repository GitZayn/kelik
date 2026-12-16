/** Kelik AI agent framework (3.20.27, voice interface 3.20.28): project memory, self-debug,
 * regression protection, structured contracts, database intelligence,
 * requirement verification, multi-agent orchestration, security /
 * performance / dependency audits, visual test planning, automatic
 * documentation, checkpoint recovery — and PC-use permissions:
 * the agent never touches the user's computer without a grant. */
export * from "./types.js";
export * from "./memory.js";
export * from "./knowledge.js";
export * from "./knowledge-corpus.js";
export * from "./knowledge-routing.js";
export * from "./long-memory.js";
export * from "./work-memory.js";
export * from "./leads-research.js";
export * from "./leads-search.js";
export * from "./self-knowledge.js";
export * from "./provider-adapter.js";
export * from "./verify.js";
export * from "./action-verify.js";
export * from "./reply-style.js";
export * from "./image-point.js";
export * from "./orchestrate.js";
export * from "./goal-planner.js";
export * from "./permissions.js";
export * from "./voice-interface.js";
export * from "./design-edit.js";
// design-edit-fs.js is Node/desktop-only (reads/writes the project
// on disk); loaded directly by the executor, like whisper.js.
export * from "./desktop-features.js";
export * from "./settings.js";
export * from "./settings-page.js";
export * from "./kelik-mini.js";
export * from "./learning-loop.js";
export * from "./model-tiers.js";
export * from "./causal-reasoning.js";
export * from "./adaptive-capabilities.js";
export * from "./transfer-learning.js";
export * from "./watch-learn.js";
export * from "./brain.js";
export * from "./heard.js";
// whisper.js is Node/desktop-only (downloads + spawns the offline
// hearing engine); it is loaded directly by the desktop app and
// CLI, never through this browser-safe index.
//# sourceMappingURL=index.js.map