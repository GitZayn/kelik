/**
 * Filesystem half of chat iteration editing (design-edit.ts):
 * find the user's existing Kelik website project, apply one chat
 * design command to it, and write back ONLY the files that
 * changed. Node/desktop only — loaded directly by the executor,
 * never through the browser-safe agent index (like whisper.ts).
 *
 * Chat-route wiring (parent/executor side, desktop/execute.cjs):
 * plan kind "edit-website" arrives from handleVoiceUtterance with
 * target = JSON of the parsed command; the executor case is:
 *
 *   case "edit-website": {
 *     const { applyDesignEditCommand } = await import(
 *       pathToFileURL(path.join(__dirname, "..", "dist", "agent",
 *         "design-edit-fs.js")).href);
 *     const r = applyDesignEditCommand(plan.request, { home });
 *     return r.ok ? done(r.message) : fail(r.message);
 *   }
 *
 * handleVoiceUtterance already marks the plan readyToRun with no
 * permission card (files.write, same as create-website), and
 * isEverydayCommand keeps it off the model brain, so both chat
 * routes (desktop/server.cjs and cli.ts /api/voice) reach the
 * executor with no other change.
 */
import { type DesignEditCommand, type DesignEditResult } from "./design-edit.js";
export interface ProjectDesignEditResult extends DesignEditResult {
    /** Project directory edited, when one was found. */
    projectDir?: string;
}
/**
 * Find the website to edit: an explicit directory first, then the
 * current directory or an ancestor that is a Kelik project, then
 * the most recently modified project under
 * ~/Documents/Kelik Websites (where create-website puts sites).
 * Returns null when there is nothing to edit — never guesses a
 * random folder.
 */
export declare function findKelikProject(options?: {
    explicit?: string;
    cwd?: string;
    home?: string;
}): string | null;
/**
 * Apply one chat design command (raw text or parsed) to the
 * project at `dir`. Writes only changed files, each via a
 * temp file + rename so a crash cannot leave a half-written
 * design.json. Clarifications and already-done edits write
 * nothing at all.
 */
export declare function applyDesignEditToProject(dir: string, command: string | DesignEditCommand): ProjectDesignEditResult;
/**
 * One-call chat entry: parse the line, find the project, edit it.
 * Honest plain message when there is no project yet — the caller
 * shows it as-is and nothing is created or regenerated.
 */
export declare function applyDesignEditCommand(text: string, options?: {
    explicit?: string;
    cwd?: string;
    home?: string;
}): ProjectDesignEditResult;
