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
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { applyDesignEdit, parseDesignEditCommand, } from "./design-edit.js";
import { buildProject } from "../engine/project-io.js";
function isProject(dir) {
    return existsSync(join(dir, "design.json")) && existsSync(join(dir, "kelik.json"));
}
/**
 * Find the website to edit: an explicit directory first, then the
 * current directory or an ancestor that is a Kelik project, then
 * the most recently modified project under
 * ~/Documents/Kelik Websites (where create-website puts sites).
 * Returns null when there is nothing to edit — never guesses a
 * random folder.
 */
export function findKelikProject(options = {}) {
    if (options.explicit) {
        const dir = resolve(options.explicit);
        return isProject(dir) ? dir : null;
    }
    let dir = resolve(options.cwd ?? process.cwd());
    for (let i = 0; i < 8; i += 1) {
        if (isProject(dir))
            return dir;
        const parent = dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    const root = join(options.home ?? homedir(), "Documents", "Kelik Websites");
    try {
        const candidates = readdirSync(root, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => join(root, e.name))
            .filter(isProject)
            .map((path) => ({ path, mtime: statSync(join(path, "design.json")).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
        return candidates[0]?.path ?? null;
    }
    catch {
        return null;
    }
}
/** Read the project files an edit may touch: the design record,
 *  tokens, brief (read-only seed), layout, styles, home page and
 *  every other .kelik source (for exact brand-hex swaps). Build
 *  output and dependencies are never read or written. */
function readProjectFiles(dir) {
    const files = {};
    const read = (rel) => {
        try {
            files[rel] = readFileSync(join(dir, rel), "utf8");
        }
        catch { /* absent is fine */ }
    };
    for (const rel of ["design.json", "kelik.json", "brief.json", "styles.kelik",
        "layouts/main.kelik", "index.kelik"])
        read(rel);
    const walk = (abs, depth) => {
        if (depth < 0 || Object.keys(files).length > 200)
            return;
        let entries;
        try {
            entries = readdirSync(abs, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (entry.name === "dist" || entry.name === "node_modules" || entry.name.startsWith("."))
                continue;
            const full = join(abs, entry.name);
            if (entry.isDirectory())
                walk(full, depth - 1);
            else if (/\.(kelik|json|svg|txt|xml|md)$/.test(entry.name) && !entry.name.endsWith(".html")) {
                const rel = relative(dir, full).split(sep).join("/");
                if (!(rel in files))
                    read(rel);
            }
        }
    };
    walk(dir, 2);
    return files;
}
/**
 * Apply one chat design command (raw text or parsed) to the
 * project at `dir`. Writes only changed files, each via a
 * temp file + rename so a crash cannot leave a half-written
 * design.json. Clarifications and already-done edits write
 * nothing at all.
 */
export function applyDesignEditToProject(dir, command) {
    const cmd = typeof command === "string" ? parseDesignEditCommand(command) : command;
    if (!cmd) {
        return {
            ok: false, changed: {}, changedFiles: [], projectDir: dir,
            message: "That is not a design change I understand yet. Try: make the hero bigger, change the colour, add a testimonials section, change the font, make it dark.",
            detail: "not a design-edit command",
        };
    }
    const files = readProjectFiles(dir);
    // Undo: restore the snapshot taken before the last edit.
    const historyPath = join(dir, ".kelik-edit-history.json");
    if (cmd.kind === "undo") {
        let history = [];
        try {
            history = JSON.parse(readFileSync(historyPath, "utf8"));
        }
        catch { /* none */ }
        const snapshot = history.pop();
        if (!snapshot)
            return { ok: false, changed: {}, changedFiles: [], projectDir: dir,
                message: cmd.urdu ? "Wapas karne ke liye koi pichli tabdeeli nahi hai." : "There is no previous website change to undo.",
                detail: "no edit history" };
        for (const [rel, content] of Object.entries(snapshot)) {
            const target = join(dir, rel);
            if (content === null) {
                try {
                    rmSync(target);
                }
                catch { /* gone */ }
            }
            else {
                mkdirSync(dirname(target), { recursive: true });
                writeFileSync(target, content, "utf8");
            }
        }
        writeFileSync(historyPath, JSON.stringify(history), "utf8");
        const rebuilt = rebuildProject(dir);
        return { ok: rebuilt.ok, changed: {}, changedFiles: Object.keys(snapshot), projectDir: dir,
            message: (cmd.urdu ? "Ho gaya — pichli tabdeeli wapas kar di hai." : "Done — the last website change is undone.")
                + rebuilt.note, detail: "undo restored previous files" };
    }
    const result = applyDesignEdit(files, cmd);
    if (result.ok && !result.alreadyDone) {
        // Snapshot everything this edit touches, for undo.
        const snapshot = {};
        for (const rel of [...Object.keys(result.changed), ...(result.deletedFiles ?? [])])
            snapshot[rel] = files[rel] ?? null;
        let history = [];
        try {
            history = JSON.parse(readFileSync(historyPath, "utf8"));
        }
        catch { /* fresh */ }
        history.push(snapshot);
        writeFileSync(historyPath, JSON.stringify(history.slice(-20)), "utf8");
        for (const [rel, content] of Object.entries(result.changed)) {
            const target = join(dir, rel);
            mkdirSync(dirname(target), { recursive: true });
            const tmp = `${target}.kelik-edit-tmp`;
            writeFileSync(tmp, content, "utf8");
            renameSync(tmp, target);
        }
        for (const rel of result.deletedFiles ?? []) {
            try {
                rmSync(join(dir, rel));
            }
            catch { /* already gone */ }
            const html = join(dir, rel.replace(/\.kelik$/, ".html"));
            try {
                rmSync(html);
            }
            catch { /* no html */ }
        }
        // Rebuild every page, verify the change is in the HTML, and
        // give the preview path. A failed build is reported, never
        // claimed as done.
        const rebuilt = rebuildProject(dir, result.verifyNeedle);
        if (!rebuilt.ok)
            return { ...result, ok: false, projectDir: dir,
                message: result.message + rebuilt.note };
        return { ...result, projectDir: dir, message: result.message + rebuilt.note };
    }
    return { ...result, projectDir: dir };
}
/**
 * One-call chat entry: parse the line, find the project, edit it.
 * Honest plain message when there is no project yet — the caller
 * shows it as-is and nothing is created or regenerated.
 */
export function applyDesignEditCommand(text, options = {}) {
    const cmd = parseDesignEditCommand(text);
    if (!cmd)
        return applyDesignEditToProject(options.explicit ?? "", text);
    const dir = findKelikProject(options);
    if (!dir) {
        return {
            ok: false, changed: {}, changedFiles: [],
            message: cmd.urdu
                ? "Abhi koi website project nahi mila jise edit karun. Pehle website banao, phir main usi ko chat se badalta rahunga."
                : "I could not find an existing website project to edit. Create the website first, then I can keep changing it from chat.",
            detail: "no Kelik project found",
        };
    }
    return applyDesignEditToProject(dir, cmd);
}
/** Compile the project to HTML in place and verify a needle. */
function rebuildProject(dir, needle) {
    try {
        const files = readProjectFiles(dir);
        const build = buildProject(files);
        let allHtml = "";
        for (const page of build.pages) {
            if (page.result.html) {
                const out = join(dir, page.path);
                mkdirSync(dirname(out), { recursive: true });
                writeFileSync(out, page.result.html, "utf8");
                allHtml += page.result.html + "\n";
            }
        }
        const preview = join(dir, "index.html");
        const compiled = build.pages.filter((pg) => pg.result.html).length;
        if (!compiled)
            return { ok: true, note: ` The change is in, but not all project files are here so the preview could not be rebuilt: ${preview}` };
        if (needle && !allHtml.includes(needle))
            return { ok: false, note: ` But "${needle}" did not appear in the rebuilt pages — preview: ${preview}` };
        return { ok: true, note: ` The website was rebuilt (${build.pages.length} pages), preview: ${preview}` };
    }
    catch (error) {
        return { ok: false, note: ` The rebuild did not work (${String(error?.message || error)}).` };
    }
}
//# sourceMappingURL=design-edit-fs.js.map