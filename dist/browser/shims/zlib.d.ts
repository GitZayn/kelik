/**
 * Browser shim for node:zlib (spec 3.9 playground bundle).
 * Implements gzipSync with a real DEFLATE compressor (LZ77 +
 * fixed Huffman, RFC 1951) and a gzip wrapper (RFC 1952), so the
 * proof record's gzip claim is a genuine compressed size measured
 * in the browser. Note: zlib (Node) and this compressor may choose
 * different encodings, so a browser-compiled file's gzip figure can
 * differ by a few bytes from `kelik verify` under Node — the
 * playground status line says sizes are measured in-browser.
 */
export declare function gzipSync(input: string | Uint8Array): Uint8Array;
declare const _default: {
    gzipSync: typeof gzipSync;
};
export default _default;
