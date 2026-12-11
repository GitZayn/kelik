/**
 * Kelik internationalisation (spec 2.2, §13.1).
 *
 * Messages live in catalogs keyed by stable message IDs:
 * diagnostic codes (`KL####`) and EXPLAIN strings (`explain.*`).
 * English (`en.ts`, plus the KL code meanings from grammar.ts) is
 * complete; other locales (`ur.ts`) translate a subset. A key
 * missing from the requested locale falls back to English and is
 * marked `fallback: true` so tools can tell translated text from
 * fallback text. The CLI selects a locale with `--lang <code>` on
 * `check`, `compile` and `explain`; an unknown code is a usage
 * error listing the available languages.
 *
 * Diagnostic localisation is additive: the `code`, span and `fix`
 * never change, only `message` is replaced by the localised
 * template (which keeps the instance detail via `{message}`), and
 * JSON output gains `lang` / `fallback` fields. With the default
 * English locale, output is byte-identical to spec 2.1.
 */
import type { Diagnostic } from "../diagnostics.js";
/** Locales the compiler ships, in catalogue order. */
export declare const AVAILABLE_LANGS: readonly string[];
/** The fallback locale; also the default when no --lang is given. */
export declare const DEFAULT_LANG = "en";
/** True when `lang` names a shipped locale. */
export declare function isSupportedLang(lang: string): boolean;
/** Message IDs translated in a locale (diagnostic codes + explain keys). */
export declare function translatedKeys(lang: string): string[];
export interface Translated {
    text: string;
    /** True when the requested locale lacked the key and English was used. */
    fallback: boolean;
}
/**
 * Translate one message ID. Unknown locales behave as English;
 * the CLI rejects them before reaching here.
 */
export declare function translate(lang: string, id: string, params?: Record<string, string | number>): Translated;
/** Translate one message ID to plain text (fallback marking dropped). */
export declare function tr(lang: string, id: string, params?: Record<string, string | number>): string;
/**
 * Localise one diagnostic's message. English returns the
 * diagnostic unchanged; other locales return a copy whose
 * `message` is the localised template (instance detail preserved
 * through `{message}`), with `lang` set and `fallback` marking
 * whether the code is untranslated in that locale (in which case
 * the original English message is kept).
 */
export declare function localizeDiagnostic(diagnostic: Diagnostic, lang: string): Diagnostic;
/** Localise a diagnostic list (order preserved). */
export declare function localizeDiagnostics(diagnostics: Diagnostic[], lang: string): Diagnostic[];
