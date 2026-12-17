/**
 * Desktop chat knowledge wiring: Kelik/coding questions consult
 * the bundled corpus FIRST (grounded answer with exact Source
 * lines — doc + section + corpus version — honest no-guess +
 * internet offer when not found), self-knowledge questions answer
 * from self-knowledge.json (embedded in the corpus module), and
 * "remember that X" is parsed here so the desktop server can
 * persist it under the long-memory consent.
 *
 * Error questions are first-class: a KL#### code, or a missing
 * required prop named in English or Roman Urdu ("IMAGE SOURCE
 * missing error aa raha hai, fix batao", "tasveer ka source ghaib
 * hai, galti thek karo"), routes to the grounded why + fix + code
 * example from docs/AGENTS.md / docs/AGENT-LOOP.md — never to
 * generic conversation.
 *
 * Knowledge and long-term memory are stored and retrieved
 * separately. They meet only in buildChatContext below, which
 * assembles separately-labelled, character-capped sections:
 * official knowledge (top retrieved chunks only, SPEC/docs
 * outranking generic model knowledge) and the consent-gated
 * memory pack.
 *
 * This module only decides; voice-interface.ts turns the decision
 * into a plan, desktop/server.cjs owns settings load/save. PC
 * commands, who-is/PSL/math/conversation routing are untouched:
 * the detector below requires a question about a Kelik/coding
 * topic (or an error) and refuses command-shaped text.
 */
import { type KnowledgeContext, type KnowledgeIndex } from "./knowledge.js";
import { extractDurableFacts, type LongMemoryState } from "./long-memory.js";
/**
 * Bundled-corpus index, built once on first knowledge question.
 * Version-pinned to the current corpus version: any stale doc
 * that ever slips into the bundle is excluded and flagged on the
 * index instead of mixing old and new answers.
 */
export declare function bundledKnowledgeIndex(): KnowledgeIndex;
export interface KnowledgeRoute {
    /** "help" keeps the long-standing what-can-you-do kind. */
    kind: "greeting" | "help" | "question";
    summary: string;
    /** True when the corpus had no grounded answer (internet route). */
    notFound?: boolean;
}
/** Version / limits / what-can-you-do, from self-knowledge.json. */
export declare function selfKnowledgeRoute(raw: string): KnowledgeRoute | null;
export declare const isRomanUrduQuestion: (raw: string) => boolean;
/** KL#### diagnostic code named in the question, if any. */
export declare function parseErrorCode(raw: string): string | null;
export interface MissingPropQuestion {
    block: string;
    prop: string;
}
/**
 * "IMAGE SOURCE missing …", "tasveer ka source ghaib hai" — a named
 * required prop reported missing / erroring / needing a fix. That
 * is diagnostic KL3002 (missing required prop), whatever language
 * it was asked in.
 */
export declare function parseMissingPropQuestion(raw: string): MissingPropQuestion | null;
/**
 * Is this a Kelik-docs or coding how-to question? An error code or
 * a missing-required-prop report always counts (it is a question
 * about Kelik diagnostics, in either language). Otherwise it
 * requires a question shape AND a Kelik/coding topic, and refuses
 * commands and explicit web searches (those keep their routes).
 * "How do I make a button in HTML" is a question; "make a website
 * for my bakery" is a command and returns false.
 */
export declare function isKnowledgeDocsQuestion(raw: string): boolean;
/**
 * Consult the bundled corpus first. Found: grounded answer with
 * exact Source lines (kind greeting). Not found: honest no-guess
 * as the summary of a kind "question" plan, so the existing
 * internet route answers with a web source; if that fails, the
 * no-guess summary is what the user hears. No fabricated fallback.
 *
 * No-guess bar: when the question names a specific thing beyond
 * the topic area ("quantum teleporter block"), a hit must actually
 * mention that thing — generic Kelik/block matches never ground
 * an answer about something the corpus does not contain. A hit
 * must also match at least two of the user's own concepts (or one
 * distinctive term), so one common word never grounds an answer.
 */
export declare function knowledgeDocsRoute(raw: string): KnowledgeRoute | null;
/** Self-knowledge first, then Kelik/coding docs. Null = other routes. */
export declare function knowledgeRoute(raw: string): KnowledgeRoute | null;
/**
 * "remember that X" / "yaad rakho X" / "yaad rakhna ke X".
 * Returns the text to remember, or null. The command itself is
 * the user's approval for this one item; saving still requires
 * long-memory consent to be on (see rememberCommandReply).
 */
export declare function parseRememberCommand(raw: string): string | null;
export interface RememberReply {
    reply: string;
    saved: boolean;
    /** New long-memory state to persist, only when saved. */
    nextState?: LongMemoryState;
}
/**
 * Apply a remember-command under the consent gate. Consent off:
 * nothing is saved and the reply says how to turn it on. Consent
 * on: the command is the approval, so the item is saved (the
 * caller persists nextState through the settings save path).
 */
export declare function rememberCommandReply(state: LongMemoryState, text: string, at?: number): RememberReply;
/**
 * Long-memory context pack for the brain goal / conversational
 * context. Empty unless consent is on — consent off injects
 * nothing, ever. Accepts the whole settings object or the
 * longMemory state itself.
 */
export declare function longMemoryContextPack(settingsOrState: unknown): string;
export interface ChatContext {
    /** Official knowledge retrieval (top chunks, capped, cited). */
    knowledge: KnowledgeContext;
    /** Consent-gated memory pack, "" when consent is off. */
    memoryPack: string;
    /** Separately-labelled, character-capped combined context text. */
    text: string;
}
/**
 * The ONLY place knowledge and memory are combined. Retrieval and
 * storage stay separate: knowledge comes from the bundled official
 * corpus (automatic relevant retrieval — top chunks only, capped,
 * SPEC/docs outranking generic model knowledge, exact citations,
 * honest not-found), memory from the consent-gated long-memory
 * pack on this PC. Each section is labelled so a model can never
 * mistake a user memory for an official Kelik fact, or vice versa.
 */
export declare function buildChatContext(query: string, settingsOrState?: unknown, opts?: {
    maxChars?: number;
    knowledgeMaxChars?: number;
    memoryMaxChars?: number;
    includeNotFoundKnowledge?: boolean;
}): ChatContext;
/** Explicit alias: knowledge + memory assembly, separately labelled. */
export declare const assembleKnowledgeMemoryContext: typeof buildChatContext;
export interface DurableMemoryResult {
    /** Reply when the message was only a fact/recall/forget; null = keep routing normally. */
    reply: string | null;
    /** New state to persist locally, when something changed. */
    nextState?: LongMemoryState;
}
/**
 * Long-term memory chat path: stated durable facts (name,
 * business, preference, decision) are kept on this PC and a
 * correction replaces the old value; recall questions ("mera naam
 * kya hai") answer from memory in any new chat; "bhool jao X"
 * deletes. A fact embedded in a longer task is saved quietly and
 * routing continues (reply null).
 */
export declare function durableMemoryReply(state: LongMemoryState, raw: string, at?: number): DurableMemoryResult;
export { extractDurableFacts };
