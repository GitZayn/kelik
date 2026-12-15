export interface ChatTurn {
    role: "user" | "kelik";
    text: string;
    at: number;
    /** Attached image preview, kept only in this PC chat file.
     * Capped small; the full image is never stored or sent to
     * Kelik servers (vision reads it once, then it is gone). */
    image?: {
        name: string;
        mimeType: string;
        dataUrl: string;
    };
}
export interface Chat {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    turns: ChatTurn[];
}
export interface ChatSummary {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    turns: number;
}
export declare const MAX_CHATS = 100;
export declare const MAX_TURNS_PER_CHAT = 500;
export declare class ChatHistoryStore {
    private file;
    private chats;
    constructor(file: string);
    private load;
    private save;
    list(): ChatSummary[];
    get(id: string): Chat | null;
    create(now?: number): Chat;
    /** Append a user+Kelik exchange; creates the chat if id is unknown/missing. */
    append(id: string | null | undefined, userText: string, kelikText: string, now?: number, image?: {
        name: string;
        mimeType: string;
        dataUrl: string;
    }, kelikImage?: {
        name: string;
        mimeType: string;
        dataUrl: string;
    }): Chat;
    delete(id: string): boolean;
}
