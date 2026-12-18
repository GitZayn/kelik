/**
 * Kelik "kaam yaad rakhna" (work memory): reminders, file
 * summaries and project resume — PC-only, consent-first.
 *
 * Privacy contract:
 * - Reminders/projects live in ONE JSON file in the app's
 *   userData folder on the user's own PC. Nothing is sent to
 *   Kelik/Zee Developers servers, ever.
 * - A reminder is saved only when the user explicitly asks for
 *   one ("kal 10 baje yaad dilana…") — that ask is the consent
 *   for that item. List and cancel/delete any time by voice.
 * - Project context is saved only when the user tells Kelik
 *   where they left off; resume reads it back. Delete any time.
 * - File summaries are computed locally from the attached
 *   file's text; the file content is not stored.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";
const DAY = 24 * 60 * 60 * 1000;
const RU_NUMBERS = {
    ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5,
    chhe: 6, chhay: 6, saat: 7, aath: 8, nau: 9, dus: 10, das: 10,
    gyarah: 11, barah: 12, pandrah: 15, bees: 20, tees: 30, chalees: 40,
};
const EN_NUMBERS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
    twenty: 20, thirty: 30, forty: 40, fortyfive: 45, sixty: 60,
};
function numWord(w) {
    const t = w.toLowerCase().replace(/[\s-]/g, "");
    if (/^\d+$/.test(t))
        return Number(t);
    return RU_NUMBERS[t] ?? EN_NUMBERS[t] ?? null;
}
/**
 * Parse a reminder ask in English or Roman Urdu. Returns null
 * when it is not a reminder ask; returns {needsTime} shape via
 * parseWorkCommand when the ask has no usable time.
 * Examples:
 *  "remind me tomorrow at 10 to call Ali"
 *  "kal 10 baje yaad dilana, Ali ko call karni hai"
 *  "in 30 minutes remind me to drink water"
 *  "10 minute baad yaad dilana chai peeni hai"
 *  "roz subah 9 baje yaad dilana exercise karni hai"
 *  "aaj shaam 7 baje yaad dila dena meeting hai"
 */
export function parseReminder(raw, now = Date.now()) {
    const original = String(raw ?? "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
    const text = original.toLowerCase();
    const isAsk = /\b(remind me|reminder|yaad dila|yaad dilana|yaad dila dena|yaad dilao|yaad karana|yaad kara dena)\b/i.test(text);
    if (!isAsk)
        return null;
    const repeat = /\b(roz|har roz|daily|every day|rozana)\b/i.test(text) ? "daily" : undefined;
    // Relative: "in 30 minutes", "10 minute baad", "2 ghante baad", "an hour"
    let dueAt = null;
    const rel = /\b(?:in|after)\s+(\d+|[a-z-]+)\s*(minutes?|mins?|hours?|hrs?)\b/i.exec(text) ||
        /\b(\d+|[a-z]+)\s*(minute|minutes|min|ghante|ghanta|hour|hours)\s+(baad|bad|later)\b/i.exec(text);
    if (rel) {
        const n = numWord(rel[1]);
        if (n !== null && n > 0) {
            const unit = rel[2].toLowerCase();
            dueAt = now + n * (/hour|ghant/.test(unit) ? 60 * 60 * 1000 : 60 * 1000);
        }
    }
    if (dueAt === null && /\b(ek ghante baad|an hour|one hour)\b/i.test(text))
        dueAt = now + 60 * 60 * 1000;
    if (dueAt === null && /\b(aadhe ghante|aadha ghanta|half an hour)\b/i.test(text))
        dueAt = now + 30 * 60 * 1000;
    // Clock time: "10 baje", "10:30", "at 10", "10 am/pm", "subah 9"
    if (dueAt === null) {
        const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bajay|baj kar)?\b/i.exec(text.replace(/\b(kal|aaj|parso|tomorrow|today|roz|daily)\b/g, " "));
        // Only trust a bare number when a time cue is present.
        const hasCue = /\b(baje|am|pm|at|subah|shaam|sham|raat|dopahar|morning|evening|night|noon)\b/i.test(text)
            || /(\d{1,2}):(\d{2})/.test(text);
        if (clock && hasCue) {
            let hour = Number(clock[1]);
            const minute = clock[2] ? Number(clock[2]) : 0;
            const marker = (clock[3] || "").toLowerCase();
            if (hour >= 1 && hour <= 24 && minute <= 59) {
                if (marker === "pm" && hour < 12)
                    hour += 12;
                if (marker === "am" && hour === 12)
                    hour = 0;
                if (/\b(shaam|sham|raat|evening|night)\b/i.test(text) && hour < 12)
                    hour += 12;
                if (/\bdopahar\b/i.test(text) && hour < 12)
                    hour += 12;
                const d = new Date(now);
                d.setHours(hour % 24, minute, 0, 0);
                let t = d.getTime();
                if (/\bparso\b/i.test(text))
                    t += 2 * DAY;
                else if (/\b(kal|tomorrow)\b/i.test(text))
                    t += DAY;
                else if (t <= now)
                    t += DAY; // time already passed today -> tomorrow
                dueAt = t;
            }
        }
    }
    // Day only, no clock: "kal yaad dilana" -> tomorrow 9am.
    if (dueAt === null && /\b(kal|tomorrow)\b/i.test(text)) {
        const d = new Date(now + DAY);
        d.setHours(9, 0, 0, 0);
        dueAt = d.getTime();
    }
    if (dueAt === null)
        return null;
    // Reminder body: strip the ask + time words, keep the task.
    let body = original
        .replace(/\b(remind me|set a reminder|reminder|yaad dila do|yaad dila dena|yaad dilana|yaad dilao|yaad dila|yaad karana|yaad kara dena)\b/gi, " ")
        .replace(/\b(kal|aaj|parso|tomorrow|today|roz|har roz|daily|every day|rozana)\b/gi, " ")
        .replace(/\b(subah|shaam|sham|raat|dopahar|morning|evening|night|noon)\b/gi, " ")
        .replace(/\b(?:in|after)\s+(\d+|[a-z-]+)\s*(minutes?|mins?|hours?|hrs?)\b/gi, " ")
        .replace(/\b(\d+|[a-z]+)\s*(minute|minutes|min|ghante|ghanta|hour|hours)\s+(baad|bad|later)\b/gi, " ")
        .replace(/\b(at\s+)?\d{1,2}(:\d{2})?\s*(am|pm|baje|bajay)?\b/gi, " ")
        .replace(/^\s*(to|ke|ki|ka|,|-)\s+/i, "")
        .replace(/\s+/g, " ")
        .replace(/^[,.\s-]+|[,.\s-]+$/g, "")
        .trim();
    if (!body)
        body = "Reminder";
    return { text: body.slice(0, 300), dueAt, ...(repeat ? { repeat } : {}) };
}
export function formatDue(dueAt, now = Date.now(), romanUrdu = false) {
    const d = new Date(dueAt);
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    const today = new Date(now);
    const tomorrow = new Date(now + DAY);
    if (sameDay(d, today))
        return romanUrdu ? `aaj ${time}` : `today at ${time}`;
    if (sameDay(d, tomorrow))
        return romanUrdu ? `kal ${time}` : `tomorrow at ${time}`;
    const date = d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
    return romanUrdu ? `${date} ${time}` : `${date} at ${time}`;
}
/* ---------------- store (PC-only JSON file) ---------------- */
export class WorkMemoryStore {
    file;
    state = { reminders: [], projects: [] };
    constructor(file) {
        this.file = file;
        this.load();
    }
    load() {
        try {
            if (!existsSync(this.file))
                return;
            const parsed = JSON.parse(readFileSync(this.file, "utf8"));
            if (parsed && Array.isArray(parsed.reminders)) {
                this.state.reminders = parsed.reminders.filter((r) => r && typeof r.text === "string" && Number(r.dueAt) > 0);
            }
            if (parsed && Array.isArray(parsed.projects)) {
                this.state.projects = parsed.projects.filter((p) => p && typeof p.name === "string" && typeof p.lastStep === "string");
            }
            if (typeof parsed?.activeProject === "string")
                this.state.activeProject = parsed.activeProject;
        }
        catch {
            this.state = { reminders: [], projects: [] };
        }
    }
    save() {
        mkdirSync(dirname(this.file), { recursive: true });
        const tmp = this.file + ".tmp";
        writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
        renameSync(tmp, this.file);
    }
    addReminder(parsed, now = Date.now()) {
        const r = {
            id: randomUUID(), text: parsed.text, dueAt: parsed.dueAt,
            createdAt: now, ...(parsed.repeat ? { repeat: parsed.repeat } : {}),
        };
        this.state.reminders = [...this.state.reminders, r]
            .sort((a, b) => a.dueAt - b.dueAt).slice(0, 200);
        this.save();
        return r;
    }
    listReminders() {
        return [...this.state.reminders].sort((a, b) => a.dueAt - b.dueAt);
    }
    cancelReminder(match) {
        const m = match.trim().toLowerCase();
        const hit = this.state.reminders.find((r) => r.id === match || (m && r.text.toLowerCase().includes(m)));
        if (!hit)
            return null;
        this.state.reminders = this.state.reminders.filter((r) => r.id !== hit.id);
        this.save();
        return hit;
    }
    clearReminders() {
        const n = this.state.reminders.length;
        this.state.reminders = [];
        this.save();
        return n;
    }
    /** Reminders due now; firing marks one-offs done and rolls
     * daily ones to tomorrow. Returns what fired (notify these). */
    dueReminders(now = Date.now()) {
        const due = this.state.reminders.filter((r) => r.dueAt <= now);
        if (!due.length)
            return [];
        const firedIds = new Set(due.map((r) => r.id));
        this.state.reminders = this.state.reminders
            .filter((r) => !firedIds.has(r.id) || r.repeat === "daily")
            .map((r) => {
            if (!firedIds.has(r.id))
                return r;
            let next = r.dueAt;
            while (next <= now)
                next += DAY;
            return { ...r, dueAt: next, firedAt: now };
        });
        this.save();
        return due;
    }
    setProject(name, lastStep, nextStep, now = Date.now()) {
        const clean = name.trim().slice(0, 120) || "My project";
        const p = {
            name: clean, lastStep: lastStep.trim().slice(0, 500),
            ...(nextStep?.trim() ? { nextStep: nextStep.trim().slice(0, 500) } : {}),
            updatedAt: now,
        };
        this.state.projects = [p, ...this.state.projects.filter((x) => x.name.toLowerCase() !== clean.toLowerCase())].slice(0, 50);
        this.state.activeProject = clean;
        this.save();
        return p;
    }
    getProject(name) {
        if (name?.trim()) {
            const n = name.trim().toLowerCase();
            return this.state.projects.find((p) => p.name.toLowerCase().includes(n)) ?? null;
        }
        if (this.state.activeProject) {
            const active = this.state.projects.find((p) => p.name.toLowerCase() === this.state.activeProject.toLowerCase());
            if (active)
                return active;
        }
        return this.state.projects[0] ?? null;
    }
    listProjects() { return [...this.state.projects]; }
    deleteProject(name) {
        const n = name.trim().toLowerCase();
        const before = this.state.projects.length;
        this.state.projects = this.state.projects.filter((p) => !p.name.toLowerCase().includes(n));
        if (this.state.activeProject && this.state.activeProject.toLowerCase().includes(n)) {
            delete this.state.activeProject;
        }
        if (this.state.projects.length === before)
            return false;
        this.save();
        return true;
    }
}
const RU_HINT = /\b(kal|aaj|yaad|baje|karo|karna|hai|mera|meri|kahan|chora|agla|kaam|batao|dilana|subah|shaam|baad|hata|mita|saare|roz|parso)\b/i;
export function parseWorkCommand(raw, now = Date.now()) {
    const original = String(raw ?? "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
    const text = original.toLowerCase();
    const romanUrdu = RU_HINT.test(text);
    // Action priority (Zain PC 3.20.71): "Vercel kholo aur kelik
    // project kholo, agla step deployments dekho" is a browser
    // command, never a saved project note.
    if (/\b(open|kholo|khol do|click|search|dhundo|find|play|chalao)\b[^.]*\b(vercel|github|youtube|chrome|browser|project|repo|page|site|deployments?)\b/i.test(text)
        || /\b(vercel|github|youtube|chrome|browser|project|repo)\b[^.]*\b(kholo|khol do|open karo)\b/i.test(text))
        return null;
    // Project resume: "kahan chora tha", "where did we leave off"
    if (/\b(kahan chora|kahan chorha|kahan tak pohnche|where did (we|i) leave|where were we|resume( the)? project|project (resume|continue) karo|kaam wahi se|wahi se shuru)\b/i.test(text)) {
        const m = /\bproject\s+([a-z0-9 _-]{2,60}?)(?:\s+(par|ka|ki|resume|continue)|$)/i.exec(original);
        return { type: "project-resume", ...(m ? { name: m[1].trim() } : {}), romanUrdu };
    }
    if (/\b(mere projects|my projects|projects batao|project list|list (my )?projects)\b/i.test(text)) {
        return { type: "project-list", romanUrdu };
    }
    const delProject = /\b(?:delete|remove|hata do|mita do)\s+(?:the\s+)?project\s+(.+)$/i.exec(original)
        || /\bproject\s+(.+?)\s+(delete|hata do|mita do)\b/i.exec(original);
    if (delProject)
        return { type: "project-delete", name: delProject[1].trim(), romanUrdu };
    // Project set: "project Apex par kaam kar raha hun, homepage ho gaya,
    // agla step prices page hai" / "I'm working on project Apex,
    // homepage is done, next step is the prices page"
    const projSet = /\bproject\s+([a-z0-9][a-z0-9 _-]{0,60}?)\s+(?:par|pe|ka|ki)\s+kaam\b[^,.]*[,.-]?\s*(.*)$/i.exec(original)
        || /\b(?:i'?m|i am)\s+working on\s+(?:the\s+)?project\s+([a-z0-9][a-z0-9 _-]{0,60}?)[,.]\s*(.*)$/i.exec(original)
        || /\bproject\s+([a-z0-9][a-z0-9 _-]{0,60}?)\s*[:,-]\s*(.+)$/i.exec(original);
    if (projSet && /\b(kaam|working|ho gaya|done|agla|next|step|chora|left)\b/i.test(text)) {
        const rest = (projSet[2] || "").trim();
        const nextM = /\b(?:agla step|next step|agla kaam|next)\s*(?:hai|is|:)?\s*(.+)$/i.exec(rest);
        const lastStep = (nextM ? rest.slice(0, nextM.index) : rest)
            .replace(/[,.\s-]+$/, "").trim() || "Kaam chal raha hai";
        return {
            type: "project-set", name: projSet[1].trim(), lastStep,
            ...(nextM ? { nextStep: nextM[1].replace(/[,.\s]+$/, "").trim() } : {}),
            romanUrdu,
        };
    }
    // Reminders list / cancel / clear (before add: "reminder hata do")
    if (/\b(mere reminders|my reminders|reminders batao|reminder list|list (my )?reminders|kya yaad dilana hai)\b/i.test(text)) {
        return { type: "reminder-list", romanUrdu };
    }
    if (/\b(saare|saaray|saray|all)\s+reminders?\s+(hata|delete|clear|cancel|mita)/i.test(text)
        || /\b(clear|delete all|hata do saare)\b.*\breminders?\b/i.test(text)) {
        return { type: "reminder-clear", romanUrdu };
    }
    const cancel = /\b(?:cancel|delete|remove|hata do|mita do)\s+(?:the\s+)?reminder\s*(?:for\s+)?(.*)$/i.exec(original)
        || /\breminder\s+(.+?)\s+(hata do|mita do|cancel karo|delete karo)\b/i.exec(original);
    if (cancel)
        return { type: "reminder-cancel", match: (cancel[1] || "").trim(), romanUrdu };
    const reminder = parseReminder(original, now);
    if (reminder)
        return { type: "reminder-add", reminder, romanUrdu };
    if (/\b(remind me|yaad dila|yaad dilana|yaad dilao)\b/i.test(text)) {
        return { type: "reminder-needs-time", romanUrdu };
    }
    return null;
}
/** Run a parsed command against the store; returns the reply. */
export function runWorkCommand(store, cmd, now = Date.now()) {
    const ru = false;
    switch (cmd.type) {
        case "reminder-add": {
            const r = store.addReminder(cmd.reminder, now);
            const when = formatDue(r.dueAt, now, ru);
            const rep = r.repeat === "daily" ? (ru ? ", roz" : ", every day") : "";
            return ru
                ? `Theek hai, yaad dila dunga: "${r.text}" — ${when}${rep}. Ye reminder isi computer par save hai, kahin bahar nahi jata. "Mere reminders batao" keh kar dekh sakte ho.`
                : `Done — I'll remind you: "${r.text}" ${when}${rep}. It's saved only on this computer. Say "my reminders" to see them.`;
        }
        case "reminder-needs-time":
            return ru
                ? "Zaroor yaad dila dunga — bas waqt bata do, jaise \"kal 10 baje\" ya \"30 minute baad\"."
                : "Happy to remind you — just tell me when, like \"tomorrow at 10\" or \"in 30 minutes\".";
        case "reminder-list": {
            const list = store.listReminders();
            if (!list.length)
                return ru ? "Abhi koi reminder nahi hai." : "You have no reminders right now.";
            const lines = list.slice(0, 10).map((r, i) => `${i + 1}. ${r.text} — ${formatDue(r.dueAt, now, ru)}${r.repeat === "daily" ? (ru ? " (roz)" : " (daily)") : ""}`);
            return (ru ? "Tumhare reminders:\n" : "Your reminders:\n") + lines.join("\n");
        }
        case "reminder-cancel": {
            if (!cmd.match) {
                return ru
                    ? "Konsa reminder hataun? Naam bata do, jaise \"reminder Ali hata do\"."
                    : "Which reminder should I cancel? Say its name, like \"cancel reminder Ali\".";
            }
            const hit = store.cancelReminder(cmd.match);
            if (!hit)
                return ru ? `Us naam ka reminder nahi mila: "${cmd.match}".` : `I couldn't find a reminder matching "${cmd.match}".`;
            return ru ? `Reminder hata diya: "${hit.text}".` : `Reminder cancelled: "${hit.text}".`;
        }
        case "reminder-clear": {
            const n = store.clearReminders();
            return ru ? `Saare ${n} reminders hata diye.` : `Cleared all ${n} reminders.`;
        }
        case "project-set": {
            const p = store.setProject(cmd.name, cmd.lastStep, cmd.nextStep, now);
            return ru
                ? `Note kar liya. Project "${p.name}": ${p.lastStep}${p.nextStep ? `. Agla step: ${p.nextStep}` : ""}. Ye isi computer par save hai — "kahan chora tha" kehna, main yahi se agay bata dunga.`
                : `Noted. Project "${p.name}": ${p.lastStep}${p.nextStep ? `. Next step: ${p.nextStep}` : ""}. Saved only on this computer — ask "where did we leave off" any time.`;
        }
        case "project-resume": {
            const p = store.getProject(cmd.name);
            if (!p) {
                return ru
                    ? "Abhi koi project note nahi hai. Bata do jaise: \"project Apex par kaam kar raha hun, homepage ho gaya, agla step prices page hai\" — phir main yaad rakhunga."
                    : "No project noted yet. Tell me like: \"I'm working on project Apex, homepage is done, next step is the prices page\" — then I'll remember.";
            }
            const when = formatDue(p.updatedAt, now, ru);
            return ru
                ? `Project "${p.name}" yahan chora tha (${when}): ${p.lastStep}.${p.nextStep ? ` Agla step: ${p.nextStep}.` : ""} Wahi se shuru karte hain?`
                : `Project "${p.name}" — you left off here (${when}): ${p.lastStep}.${p.nextStep ? ` Next step: ${p.nextStep}.` : ""} Shall we continue from there?`;
        }
        case "project-list": {
            const list = store.listProjects();
            if (!list.length)
                return ru ? "Abhi koi project note nahi hai." : "No projects noted yet.";
            return (ru ? "Tumhare projects:\n" : "Your projects:\n")
                + list.slice(0, 10).map((p, i) => `${i + 1}. ${p.name} — ${p.lastStep}`).join("\n");
        }
        case "project-delete": {
            const ok = store.deleteProject(cmd.name);
            return ok
                ? (ru ? `Project "${cmd.name}" hata diya.` : `Project "${cmd.name}" deleted.`)
                : (ru ? `Us naam ka project nahi mila: "${cmd.name}".` : `No project matching "${cmd.name}".`);
        }
    }
}
/* ---------------- file summaries (local, extractive) ---------------- */
export const SUMMARY_EXTENSIONS = [".txt", ".md", ".csv", ".json", ".log", ".pdf"];
function keySentences(text, max = 4) {
    const sentences = text
        .replace(/\s+/g, " ")
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 30 && s.length <= 300);
    if (!sentences.length)
        return [];
    const freq = new Map();
    for (const w of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) {
        freq.set(w, (freq.get(w) ?? 0) + 1);
    }
    return sentences
        .map((s, i) => ({
        s, i,
        score: (s.toLowerCase().match(/[a-z]{4,}/g) ?? [])
            .reduce((a, w) => a + Math.min(freq.get(w) ?? 0, 5), 0),
    }))
        .sort((a, b) => b.score - a.score)
        .slice(0, max)
        .sort((a, b) => a.i - b.i)
        .map((x) => x.s);
}
/** Summarise attached file text locally. Honest extractive
 * summary — real lines/numbers from the file, nothing invented. */
export function summarizeFileText(name, content) {
    const ext = (name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "");
    const text = String(content ?? "").slice(0, 200_000);
    if (!text.trim())
        return `"${name}" khaali hai — is mein parhne ko kuch nahi.`;
    if (ext === ".csv") {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        const header = (lines[0] ?? "").split(",").map((h) => h.trim()).filter(Boolean);
        const rows = lines.slice(1);
        const numeric = [];
        header.forEach((h, col) => {
            const vals = rows
                .map((r) => Number((r.split(",")[col] ?? "").trim()))
                .filter((v) => Number.isFinite(v));
            if (vals.length >= 2 && vals.length >= rows.length / 2) {
                const sum = vals.reduce((a, b) => a + b, 0);
                numeric.push(`${h}: total ${Math.round(sum * 100) / 100}, average ${Math.round((sum / vals.length) * 100) / 100}, min ${Math.min(...vals)}, max ${Math.max(...vals)}`);
            }
        });
        return [
            `"${name}" — CSV file, ${rows.length} rows, ${header.length} columns: ${header.join(", ")}.`,
            ...(numeric.length ? ["Numbers: " + numeric.join("; ") + "."] : []),
            rows[0] ? `First row: ${rows[0].slice(0, 200)}` : "",
        ].filter(Boolean).join("\n");
    }
    if (ext === ".json") {
        try {
            const data = JSON.parse(text);
            if (Array.isArray(data)) {
                const first = data[0] && typeof data[0] === "object"
                    ? Object.keys(data[0]).slice(0, 12).join(", ") : typeof data[0];
                return `"${name}" — JSON list with ${data.length} items. Each item has: ${first}.`;
            }
            if (data && typeof data === "object") {
                const keys = Object.keys(data);
                const preview = keys.slice(0, 8).map((k) => {
                    const v = data[k];
                    return `${k}: ${Array.isArray(v) ? `[${v.length} items]` : typeof v === "object" && v ? "{…}" : String(v).slice(0, 60)}`;
                });
                return `"${name}" — JSON object with ${keys.length} fields (${keys.slice(0, 12).join(", ")}).\n${preview.join("\n")}`;
            }
            return `"${name}" — JSON value: ${String(data).slice(0, 200)}`;
        }
        catch {
            return `"${name}" looks like JSON but did not parse correctly — the file may have an error. First lines:\n${text.split(/\r?\n/).slice(0, 5).join("\n").slice(0, 500)}`;
        }
    }
    if (ext === ".log") {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        const errors = lines.filter((l) => /\b(error|failed|exception|fatal)\b/i.test(l));
        const warnings = lines.filter((l) => /\b(warn|warning)\b/i.test(l));
        return [
            `"${name}" — log file, ${lines.length} lines, ${errors.length} error lines, ${warnings.length} warnings.`,
            ...(errors.length ? ["Latest errors:\n" + errors.slice(-3).map((l) => "- " + l.slice(0, 200)).join("\n")] : ["No errors found."]),
            `Last line: ${(lines[lines.length - 1] ?? "").slice(0, 200)}`,
        ].join("\n");
    }
    // txt / md / pdf-extracted text
    const headings = text.split(/\r?\n/)
        .map((l) => /^#{1,3}\s+(.+)$/.exec(l.trim())?.[1]?.trim())
        .filter(Boolean);
    const words = (text.match(/\S+/g) ?? []).length;
    const keys = keySentences(text.replace(/^#.*$/gm, ""));
    return [
        `"${name}" — ${words} words${headings.length ? `, sections: ${headings.slice(0, 8).join(" · ")}` : ""}.`,
        ...(keys.length ? ["Main points:\n" + keys.map((s) => "- " + s).join("\n")] : ["First lines:\n" + text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 4).join("\n").slice(0, 600)]),
    ].join("\n");
}
/**
 * Best-effort PDF text extraction with no dependency: inflate
 * FlateDecode streams and pull Tj/TJ text-showing strings.
 * Returns "" when the PDF has no extractable text (scanned
 * image PDFs) — caller must say so honestly, never invent.
 */
export function extractPdfText(bytes) {
    const buf = Buffer.from(bytes);
    const raw = buf.toString("latin1");
    const chunks = [];
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m;
    while ((m = streamRe.exec(raw)) !== null) {
        let content = m[1];
        try {
            content = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
        }
        catch { /* uncompressed stream: use as-is */ }
        if (!/\b(Tj|TJ|BT)\b/.test(content))
            continue;
        const parts = [];
        const strRe = /\((?:\\.|[^()\\])*\)\s*(?:Tj|'|")|\[(?:[^\]]*)\]\s*TJ/g;
        let s;
        while ((s = strRe.exec(content)) !== null) {
            const strings = s[0].match(/\((?:\\.|[^()\\])*\)/g) ?? [];
            for (const lit of strings) {
                parts.push(lit.slice(1, -1)
                    .replace(/\\n/g, " ").replace(/\\r/g, " ").replace(/\\t/g, " ")
                    .replace(/\\([()\\])/g, "$1")
                    .replace(/\\(\d{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8))));
            }
            parts.push(" ");
        }
        const joined = parts.join("").replace(/\s+/g, " ").trim();
        if (joined)
            chunks.push(joined);
    }
    return chunks.join("\n").trim();
}
export function summarizePdf(name, bytes) {
    const text = extractPdfText(bytes);
    if (!text) {
        return `"${name}" PDF hai lekin is mein se text nahi nikla — ye scanned/tasveer wali PDF ho sakti hai. Main andaza nahi lagaunga. Text wali PDF ya .txt bhej do, summary kar dunga.`;
    }
    return summarizeFileText(name.replace(/\.pdf$/i, ".txt"), text)
        .replace(/^"[^"]+"/, `"${name}" (PDF)`);
}
//# sourceMappingURL=work-memory.js.map