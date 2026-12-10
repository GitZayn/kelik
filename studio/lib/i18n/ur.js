/**
 * Urdu message catalog (spec 2.2, §13.1) — a STUB locale.
 *
 * Kelik is a world project: English is complete, and this catalog
 * proves the i18n mechanism with a small translated subset (the
 * EXPLAIN headings and the most common diagnostics). Any key not
 * translated here falls back to English and is marked
 * `fallback: true` in JSON output. Diagnostic templates keep the
 * instance-specific English detail in `{message}` so no
 * information (property names, byte counts) is lost.
 */
export const ur = {
    // EXPLAIN headings.
    "explain.pageSummary": "صفحے کا خلاصہ",
    "explain.structure": "ساخت",
    "explain.outline": "سرخیوں کا خاکہ",
    "explain.forms": "فارم",
    "explain.links": "لنکس",
    "explain.style": "اسٹائل",
    "explain.interactions": "تعاملات",
    "explain.accessibility": "رسائی کی رپورٹ",
    "explain.checks": "رسائی اور SEO جانچ",
    "explain.suggestions": "تجاویز",
    "explain.diagnostics": "تشخیص",
    "explain.noSuggestions": "کوئی تجویز نہیں — یہ صفحہ تمام جانچ پاس کرتا ہے۔",
    "explain.whatToDo": "کیا کرنا ہے",
    // Diagnostics (most common first).
    KL2002: "بلاک بند نہیں ہوا: فائل کے اختتام پر ایک بلاک کھلا رہ گیا ہے۔ ہر کھلے بلاک کے لیے END شامل کریں۔ ({message})",
    KL3002: "ضروری پراپرٹی غائب ہے: بلاک میں مطلوبہ پراپرٹی شامل کریں۔ ({message})",
    KL3022: "بجٹ سے تجاوز: صفحہ مقررہ وزن کی حد سے بڑا ہے۔ مواد کم کریں یا BUDGET بڑھائیں۔ ({message})",
    KL3009: "TITLE غائب ہے: HEAD میں صفحے کا عنوان شامل کریں۔ ({message})",
    KL3014: "IMAGE میں ALT متن غائب ہے: رسائی کے لیے ALT شامل کریں۔ ({message})",
    KL1001: "سٹرنگ بند نہیں ہوئی: سطر کے اختتام سے پہلے اختتامی کوٹ شامل کریں۔ ({message})",
};
//# sourceMappingURL=ur.js.map