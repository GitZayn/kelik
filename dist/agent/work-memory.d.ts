export interface Reminder {
    id: string;
    text: string;
    dueAt: number;
    createdAt: number;
    /** "daily" repeats every day at the same time. */
    repeat?: "daily";
    firedAt?: number;
}
export interface ProjectContext {
    name: string;
    /** Where the user left off / what was done last. */
    lastStep: string;
    /** What to do next, when the user said it. */
    nextStep?: string;
    updatedAt: number;
}
export interface WorkState {
    reminders: Reminder[];
    projects: ProjectContext[];
    activeProject?: string;
}
export interface ParsedReminder {
    text: string;
    dueAt: number;
    repeat?: "daily";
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
export declare function parseReminder(raw: string, now?: number): ParsedReminder | null;
export declare function formatDue(dueAt: number, now?: number, romanUrdu?: boolean): string;
export declare class WorkMemoryStore {
    private file;
    private state;
    constructor(file: string);
    private load;
    private save;
    addReminder(parsed: ParsedReminder, now?: number): Reminder;
    listReminders(): Reminder[];
    cancelReminder(match: string): Reminder | null;
    clearReminders(): number;
    /** Reminders due now; firing marks one-offs done and rolls
     * daily ones to tomorrow. Returns what fired (notify these). */
    dueReminders(now?: number): Reminder[];
    setProject(name: string, lastStep: string, nextStep?: string, now?: number): ProjectContext;
    getProject(name?: string): ProjectContext | null;
    listProjects(): ProjectContext[];
    deleteProject(name: string): boolean;
}
export type WorkCommand = {
    type: "reminder-add";
    reminder: ParsedReminder;
    romanUrdu: boolean;
} | {
    type: "reminder-needs-time";
    romanUrdu: boolean;
} | {
    type: "reminder-list";
    romanUrdu: boolean;
} | {
    type: "reminder-cancel";
    match: string;
    romanUrdu: boolean;
} | {
    type: "reminder-clear";
    romanUrdu: boolean;
} | {
    type: "project-set";
    name: string;
    lastStep: string;
    nextStep?: string;
    romanUrdu: boolean;
} | {
    type: "project-resume";
    name?: string;
    romanUrdu: boolean;
} | {
    type: "project-list";
    romanUrdu: boolean;
} | {
    type: "project-delete";
    name: string;
    romanUrdu: boolean;
};
export declare function parseWorkCommand(raw: string, now?: number): WorkCommand | null;
/** Run a parsed command against the store; returns the reply. */
export declare function runWorkCommand(store: WorkMemoryStore, cmd: WorkCommand, now?: number): string;
export declare const SUMMARY_EXTENSIONS: readonly [".txt", ".md", ".csv", ".json", ".log", ".pdf"];
/** Summarise attached file text locally. Honest extractive
 * summary — real lines/numbers from the file, nothing invented. */
export declare function summarizeFileText(name: string, content: string): string;
/**
 * Best-effort PDF text extraction with no dependency: inflate
 * FlateDecode streams and pull Tj/TJ text-showing strings.
 * Returns "" when the PDF has no extractable text (scanned
 * image PDFs) — caller must say so honestly, never invent.
 */
export declare function extractPdfText(bytes: Uint8Array): string;
export declare function summarizePdf(name: string, bytes: Uint8Array): string;
