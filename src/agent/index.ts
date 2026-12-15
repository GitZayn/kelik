/** Kelik AI agent framework (3.20.27, voice interface 3.20.28): project memory, self-debug,
 * regression protection, structured contracts, database intelligence,
 * requirement verification, multi-agent orchestration, security /
 * performance / dependency audits, visual test planning, automatic
 * documentation, checkpoint recovery — and PC-use permissions:
 * the agent never touches the user's computer without a grant. */
export * from "./types.js";
export * from "./memory.js";
export * from "./verify.js";
export * from "./orchestrate.js";
export * from "./permissions.js";
export * from "./voice-interface.js";
export * from "./desktop-features.js";
export * from "./settings.js";
export * from "./settings-page.js";

export * from "./kelik-mini.js";
export * from "./learning-loop.js";
export * from "./model-tiers.js";
export * from "./brain.js";
export * from "./heard.js";
// whisper.js is Node/desktop-only (downloads + spawns the offline
// hearing engine); it is loaded directly by the desktop app and
// CLI, never through this browser-safe index.
