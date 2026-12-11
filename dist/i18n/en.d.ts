/**
 * English message catalog (spec 2.2, §13.1) — the complete catalog.
 *
 * Keys are stable message IDs: diagnostic codes (`KL####`, whose
 * English templates are the code meanings from grammar.ts, merged
 * in by index.ts) and EXPLAIN strings (`explain.*`). Templates may
 * carry `{placeholder}` slots filled at render time; diagnostic
 * templates receive `{message}` (the instance-specific English
 * message) and `{code}`.
 *
 * English is the fallback language: a key missing from another
 * catalog renders its English text and is marked as a fallback.
 */
export declare const en: Record<string, string>;
