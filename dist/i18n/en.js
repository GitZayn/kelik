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
export const en = {
    // EXPLAIN headings and fixed lines.
    "explain.title": "Explain: {file}",
    "explain.pageSummary": "Page summary",
    "explain.structure": "Structure",
    "explain.outline": "Heading outline",
    "explain.forms": "Forms",
    "explain.data": "Data (GitHub database)",
    "explain.links": "Links",
    "explain.style": "Style",
    "explain.interactions": "Interactions",
    "explain.accessibility": "Accessibility report",
    "explain.checks": "Accessibility & SEO checks",
    "explain.suggestions": "Suggestions",
    "explain.diagnostics": "Diagnostics",
    "explain.noSuggestions": "No suggestions — this page passes all checks.",
    "explain.noDiagnostics": "No errors or warnings.",
    "explain.noForms": "This page has no forms.",
    "explain.noLinks": "This page has no links.",
    "explain.noHeadings": "This page has no headings.",
    "explain.noDescription": "no description — add one for Google",
    "explain.whatToDo": "What to do",
};
//# sourceMappingURL=en.js.map