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
import { ERROR_CODES } from "../grammar.js";
import { en } from "./en.js";
import { ur } from "./ur.js";
/** Locales the compiler ships, in catalogue order. */
export const AVAILABLE_LANGS = ["en", "ur"];
/** The fallback locale; also the default when no --lang is given. */
export const DEFAULT_LANG = "en";
/** English catalog: EXPLAIN strings + every KL code's meaning. */
const enCatalog = {
    ...en,
    ...Object.fromEntries(ERROR_CODES.map((e) => [e.code, e.meaning])),
};
const catalogs = {
    en: enCatalog,
    ur,
};
/** True when `lang` names a shipped locale. */
export function isSupportedLang(lang) {
    return AVAILABLE_LANGS.includes(lang);
}
/** Message IDs translated in a locale (diagnostic codes + explain keys). */
export function translatedKeys(lang) {
    return Object.keys(catalogs[lang] ?? {}).sort();
}
function fill(template, params) {
    return template.replace(/\{(\w+)\}/g, (_, key) => params[key] === undefined ? "" : String(params[key]));
}
/**
 * Translate one message ID. Unknown locales behave as English;
 * the CLI rejects them before reaching here.
 */
export function translate(lang, id, params = {}) {
    const catalog = catalogs[lang];
    const localised = catalog?.[id];
    if (localised !== undefined) {
        return { text: fill(localised, params), fallback: false };
    }
    const english = enCatalog[id];
    if (english !== undefined) {
        return { text: fill(english, params), fallback: lang !== DEFAULT_LANG };
    }
    return { text: id, fallback: true };
}
/** Translate one message ID to plain text (fallback marking dropped). */
export function tr(lang, id, params = {}) {
    return translate(lang, id, params).text;
}
/**
 * Localise one diagnostic's message. English returns the
 * diagnostic unchanged; other locales return a copy whose
 * `message` is the localised template (instance detail preserved
 * through `{message}`), with `lang` set and `fallback` marking
 * whether the code is untranslated in that locale (in which case
 * the original English message is kept).
 */
export function localizeDiagnostic(diagnostic, lang) {
    if (lang === DEFAULT_LANG || !isSupportedLang(lang))
        return diagnostic;
    const catalog = catalogs[lang];
    const template = catalog[diagnostic.code];
    if (template === undefined) {
        return { ...diagnostic, lang, fallback: true };
    }
    return {
        ...diagnostic,
        message: fill(template, { message: diagnostic.message, code: diagnostic.code }),
        lang,
        fallback: false,
    };
}
/** Localise a diagnostic list (order preserved). */
export function localizeDiagnostics(diagnostics, lang) {
    if (lang === DEFAULT_LANG || !isSupportedLang(lang))
        return diagnostics;
    return diagnostics.map((d) => localizeDiagnostic(d, lang));
}
//# sourceMappingURL=index.js.map