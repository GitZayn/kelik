/**
 * Chat history (Zain): chats are created and kept on the
 * user's own PC only — a JSON file in the app's userData
 * folder. Nothing is sent to Kelik/Zee Developers servers.
 * List, new chat, open an old chat, delete a chat.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

export interface ChatTurn {
  role: "user" | "kelik"; text: string; at: number;
  /** Attached image preview, kept only in this PC chat file.
   * Capped small; the full image is never stored or sent to
   * Kelik servers (vision reads it once, then it is gone). */
  image?: { name: string; mimeType: string; dataUrl: string };
}
export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: ChatTurn[];
}
export interface ChatSummary { id: string; title: string; createdAt: number; updatedAt: number; turns: number }

export const MAX_CHATS = 100;
export const MAX_TURNS_PER_CHAT = 500;

function titleFrom(text: string): string {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t ? (t.length > 60 ? t.slice(0, 57) + "…" : t) : "New chat";
}

export class ChatHistoryStore {
  private chats: Chat[] = [];
  constructor(private file: string) { this.load(); }

  private load(): void {
    try {
      if (!existsSync(this.file)) return;
      const parsed = JSON.parse(readFileSync(this.file, "utf8"));
      if (Array.isArray(parsed?.chats)) {
        this.chats = parsed.chats.filter((c: any) => c && typeof c.id === "string" && Array.isArray(c.turns));
      }
    } catch { this.chats = []; }
  }
  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify({ chats: this.chats }, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  list(): ChatSummary[] {
    return [...this.chats]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((c) => ({ id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt, turns: c.turns.length }));
  }
  get(id: string): Chat | null { return this.chats.find((c) => c.id === id) ?? null; }

  create(now: number = Date.now()): Chat {
    const chat: Chat = { id: randomUUID(), title: "New chat", createdAt: now, updatedAt: now, turns: [] };
    this.chats = [chat, ...this.chats].slice(0, MAX_CHATS);
    this.save();
    return chat;
  }

  /** Append a user+Kelik exchange; creates the chat if id is unknown/missing. */
  append(id: string | null | undefined, userText: string, kelikText: string, now: number = Date.now(),
    image?: { name: string; mimeType: string; dataUrl: string },
    kelikImage?: { name: string; mimeType: string; dataUrl: string }): Chat {
    let chat = id ? this.get(id) : null;
    if (!chat) chat = this.create(now);
    if (!chat.turns.length && userText.trim()) chat.title = titleFrom(userText);
    const safe = (im?: { name: string; mimeType: string; dataUrl: string }) =>
      im && typeof im.dataUrl === "string"
      && /^data:image\/(png|jpeg|webp|gif);base64,/.test(im.dataUrl)
      && im.dataUrl.length <= 400_000
      ? { name: String(im.name || "image").slice(0, 120), mimeType: im.mimeType, dataUrl: im.dataUrl }
      : undefined;
    const safeImage = safe(image);
    const safeKelikImage = safe(kelikImage);
    if (userText.trim() || safeImage) {
      chat.turns.push({ role: "user", text: userText.slice(0, 4000), at: now, ...(safeImage ? { image: safeImage } : {}) });
    }
    if (kelikText.trim() || safeKelikImage) {
      chat.turns.push({ role: "kelik", text: kelikText.slice(0, 4000), at: now, ...(safeKelikImage ? { image: safeKelikImage } : {}) });
    }
    chat.turns = chat.turns.slice(-MAX_TURNS_PER_CHAT);
    chat.updatedAt = now;
    this.chats = [chat, ...this.chats.filter((c) => c.id !== chat!.id)].slice(0, MAX_CHATS);
    this.save();
    return chat;
  }

  delete(id: string): boolean {
    const before = this.chats.length;
    this.chats = this.chats.filter((c) => c.id !== id);
    if (this.chats.length === before) return false;
    this.save();
    return true;
  }
}
