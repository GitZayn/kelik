/**
 * Shared escaping / injection-safety primitives (security audit
 * part A). One implementation for every context that embeds
 * author, plugin, setting or record values into a page:
 *
 * - URL allowlist: browsers strip leading/trailing C0 controls
 *   and space, remove ASCII tab/LF/CR anywhere, and treat
 *   backslashes as slashes for special schemes. Detection must
 *   therefore run on a control-stripped copy, or obfuscations
 *   such as "java\tscript:", "\x01javascript:" and the
 *   protocol-relative forms "//evil.example", "\\evil.example",
 *   "/\evil.example" slip past a naive scheme regex while the
 *   browser still resolves them cross-origin / as script.
 * - CSS declaration values: a value must not break out of its
 *   declaration, comment out the rest of the stylesheet, or
 *   fetch a remote resource. CSS identifiers may carry escapes
 *   ("\75rl(…)" is url(…)), and image-set("https://…") fetches
 *   without url( at all, so detection runs on the
 *   escape-decoded value as well as the literal one.
 * - CSS strings: quoted strings inside a <style> element still
 *   end at a literal "</style>" (HTML raw-text parsing knows
 *   nothing of CSS quoting), so "<" is hex-escaped too.
 */
const ALLOWED_URL_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
/** Detection copy: every C0 control, space and DEL removed. */
export function urlDetectionCopy(raw) {
    return raw.replace(/[\u0000-\u0020\u007f]/g, "");
}
/**
 * True when a URL is relative (no scheme, not protocol-relative)
 * or uses an allowlisted scheme. Empty is not valid here;
 * callers that allow empty check before calling.
 */
export function isAllowedUrl(raw) {
    const cleaned = urlDetectionCopy(raw);
    if (cleaned === "")
        return false;
    // Protocol-relative: //host, \\host, /\host, \/host (and longer
    // slash runs) all resolve to another origin in a browser.
    if (/^[/\\]{2}/.test(cleaned))
        return false;
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(cleaned);
    if (schemeMatch === null)
        return true;
    return ALLOWED_URL_SCHEMES.has(schemeMatch[1].toLowerCase());
}
/**
 * URL for emission into href/src/action/poster attributes and
 * runtime navigation: the trimmed original when allowed, "#"
 * when it carries a disallowed scheme or a protocol-relative
 * host. Empty stays empty (an absent optional source).
 */
export function safeUrl(url) {
    const trimmed = url.trim();
    if (trimmed === "")
        return "";
    return isAllowedUrl(trimmed) ? trimmed : "#";
}
/** Decode CSS escapes for detection: "\75rl" -> "url", "\(" -> "(". */
function decodeCssEscapes(value) {
    return value.replace(/\\([0-9a-fA-F]{1,6}\s?|[\s\S])/g, (_m, esc) => {
        if (/^[0-9a-fA-F]/.test(esc)) {
            const code = Number.parseInt(esc.trim(), 16);
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
        }
        return esc;
    });
}
const CSS_FETCH_OR_EXEC = /(?:url|image-set|-webkit-image-set|cross-fade|element|paint|image|src|expression)\s*\(|javascript:|vbscript:/i;
/**
 * True when a CSS declaration value cannot break out of its
 * declaration, comment out following rules, or load a remote
 * resource. Semantic analysis reports KL3019 for the same
 * shapes; codegen drops unsafe values regardless.
 */
export function isSafeCssValue(value) {
    if (/[{};<>\n\r]/.test(value))
        return false;
    if (value.includes("/*") || value.includes("*/"))
        return false;
    if (CSS_FETCH_OR_EXEC.test(value))
        return false;
    if (CSS_FETCH_OR_EXEC.test(decodeCssEscapes(value)))
        return false;
    return true;
}
/** Escape a value for a double-quoted CSS string inside <style>. */
export function escapeCssString(value) {
    return value.replace(/[\u0000-\u001f\u007f"\\<>]/g, (ch) => {
        if (ch === "\\")
            return "\\\\";
        if (ch === '"')
            return '\\"';
        return `\\${ch.charCodeAt(0).toString(16)} `;
    });
}
//# sourceMappingURL=safety.js.map