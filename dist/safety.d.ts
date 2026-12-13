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
/** Detection copy: every C0 control, space and DEL removed. */
export declare function urlDetectionCopy(raw: string): string;
/**
 * True when a URL is relative (no scheme, not protocol-relative)
 * or uses an allowlisted scheme. Empty is not valid here;
 * callers that allow empty check before calling.
 */
export declare function isAllowedUrl(raw: string): boolean;
/**
 * URL for emission into href/src/action/poster attributes and
 * runtime navigation: the trimmed original when allowed, "#"
 * when it carries a disallowed scheme or a protocol-relative
 * host. Empty stays empty (an absent optional source).
 */
export declare function safeUrl(url: string): string;
/**
 * True when a CSS declaration value cannot break out of its
 * declaration, comment out following rules, or load a remote
 * resource. Semantic analysis reports KL3019 for the same
 * shapes; codegen drops unsafe values regardless.
 */
export declare function isSafeCssValue(value: string): boolean;
/** Escape a value for a double-quoted CSS string inside <style>. */
export declare function escapeCssString(value: string): string;
