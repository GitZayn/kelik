/**
 * Voice authoring (spec 2.3, §13.3): a deterministic, rule-based
 * parser that turns spoken-style command transcripts into Kelik
 * source. No LLM, no network, no randomness — the same transcript
 * always produces byte-identical source, exactly like the compiler
 * itself.
 *
 * Speech-to-text is out of scope: this module consumes TEXT (a
 * transcript). In Kelik Studio the browser's Web Speech API
 * (SpeechRecognition) produces the transcript and feeds it here
 * (docs/VOICE.md defines that contract); on the CLI,
 * `kelik voice --transcript <file|->` reads a transcript file or
 * stdin. Free-form intent ("make a website for my bakery…") is the
 * AI-agent path (grammar.json + AGENTS.md), not this parser — the
 * parser understands commands, not descriptions.
 *
 * Transcript format: UTF-8 text, one command per line OR
 * sentence-separated ("Add a heading Welcome. Add a paragraph …").
 * Matching is case-insensitive and punctuation-tolerant; payload
 * text keeps its spoken case. Unknown lines never abort the run:
 * the understood commands still generate source, and every skipped
 * line is reported with a reason and the closest understood command.
 */
import { type Diagnostic } from "./diagnostics.js";
/** One transcript line the parser could not turn into Kelik. */
export interface VoiceSkipped {
    /** 1-based line number in the transcript. */
    line: number;
    /** The line's text (trimmed), for display. */
    text: string;
    /** Why it was skipped, in plain English. */
    reason: string;
    /** Closest understood command example, when one is near. */
    suggestion?: string;
}
export interface VoiceOptions {
    /** Page title used when the transcript never creates a page. */
    defaultTitle?: string;
    /**
     * Run the compiler's check on the generated source and merge its
     * diagnostics in (default true). Generated source is built only
     * from understood commands, so a check error here is a parser bug
     * — it is still reported, never hidden.
     */
    check?: boolean;
}
export interface VoiceResult {
    /** Generated Kelik source (always a complete, checkable page). */
    source: string;
    /**
     * Voice diagnostics (KV#### codes, spans point at transcript
     * lines) followed by any diagnostics from checking the generated
     * source (KL#### codes, spans point at the generated source).
     */
    diagnostics: Diagnostic[];
    /** Lines that were not understood, with reasons. */
    skipped: VoiceSkipped[];
    /** True when every line was understood and the source checks clean. */
    ok: boolean;
    /** True when some lines were skipped but source was generated. */
    partial: boolean;
    /** How many transcript commands were understood. */
    commands: number;
    /** The page title in the generated source. */
    title: string;
}
/**
 * Spoken colour names → hex. Values are the standard CSS colour
 * keywords (so "green" is CSS green #008000, not lime), plus two
 * documented extras: "kelik green" #04AA6D (the Kelik brand green)
 * and "cream" #FFFDD0. A literal hex ("#04AA6D", or "hash 04AA6D")
 * is accepted as-is. docs/VOICE.md carries the same table.
 */
export declare const VOICE_COLOURS: Record<string, string>;
/** Resolve a spoken colour (name or hex) to a hex string, or null. */
export declare function resolveColour(raw: string): string | null;
interface TranscriptCommand {
    /** 1-based line number the command came from. */
    line: number;
    /** Command text, trailing sentence punctuation stripped. */
    text: string;
}
/**
 * Split a transcript into commands: one per line, and within a line
 * one per sentence. Sentence splits happen on ". "/"! "/"? " before
 * a letter, so URLs ("example.com/menu.") and decimals ("1.5 MB")
 * survive. Blank lines and `//` comment lines are ignored.
 */
export declare function splitTranscript(transcript: string): TranscriptCommand[];
/** Every understood command shape, as a spoken example. */
export declare const VOICE_COMMANDS: {
    example: string;
    does: string;
}[];
/** The closest understood command example for an unknown phrase. */
export declare function closestCommand(text: string): string | null;
/**
 * Normalise a spoken URL: "example dot com slash menu" →
 * "example.com/menu"; bare domains gain https://. Returns null for
 * anything outside the Kelik URL allowlist (http:, https:, mailto:,
 * tel:, relative) so voice can never emit a KL3003 page.
 */
export declare function normalizeUrl(raw: string): string | null;
/**
 * Convert a spoken-style command transcript into Kelik source.
 * Deterministic and offline. Never throws on a bad transcript:
 * ununderstood lines land in `skipped` with reasons, and the
 * understood commands still produce a complete page.
 */
export declare function voiceToKelik(transcript: string, options?: VoiceOptions): VoiceResult;
/** The `kelik voice --help` text: grammar summary for humans. */
export declare function voiceHelpText(): string;
export {};
