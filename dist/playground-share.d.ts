/**
 * Playground share links (spec 3.10): the Try playground encodes
 * the editor source into the URL hash so a link carries the
 * exact program.
 *
 * Format: `#k1.<base64url>` — the source is UTF-8 encoded,
 * deflated (zlib format via CompressionStream "deflate"), then
 * base64url-encoded. When CompressionStream is unavailable the
 * fallback is `#k0.<base64url>` over the raw UTF-8 bytes.
 * Decoding accepts both; anything malformed decodes to null and
 * the playground loads its default preset instead.
 *
 * This module holds the TypeScript implementation (used by
 * tests and available to embedders) and PLAYGROUND_SHARE_JS,
 * the equivalent fixed JavaScript string the HTML codegen
 * emits into PLAYGROUND pages. The two must stay format-
 * compatible: the test suite round-trips both directions.
 */
export declare const SHARE_PREFIX_COMPRESSED = "k1.";
export declare const SHARE_PREFIX_RAW = "k0.";
/** Cap on decoded source size accepted from a hash (256 KB). */
export declare const MAX_SHARE_SOURCE_BYTES: number;
/**
 * Encode playground source into a hash payload ("k1.…" or the
 * "k0.…" raw fallback). The payload excludes the leading '#'.
 */
export declare function encodePlaygroundSource(source: string): Promise<string>;
/**
 * Decode a URL hash ("#k1.…" / "k1.…" / "#k0.…" / "k0.…") back
 * to playground source. Returns null for anything that is not
 * a well-formed share payload — callers load their default.
 */
export declare function decodePlaygroundHash(hash: string): Promise<string | null>;
/**
 * The share-link helpers as fixed JavaScript for PLAYGROUND
 * pages (spec 3.10). Defines kpgEncode(source)->Promise<payload>
 * and kpgDecode(hash)->Promise<source|null> in the playground
 * runtime scope. Mirrors encodePlaygroundSource /
 * decodePlaygroundHash above exactly.
 */
export declare const PLAYGROUND_SHARE_JS: string;
