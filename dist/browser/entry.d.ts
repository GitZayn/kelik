/**
 * Browser bundle entry (spec 3.9): exposes the real Kelik compiler
 * as window.Kelik for PLAYGROUND pages. Built by
 * scripts/build-browser.mjs (esbuild, node:crypto/node:zlib shimmed
 * with real SHA-256 / DEFLATE implementations).
 */
import { compile } from "../compiler.js";
import { verifyDocument } from "../verify.js";
declare const Kelik: {
    compile: typeof compile;
    verifyDocument: typeof verifyDocument;
    COMPILER_VERSION: string;
    SPEC_VERSION: string;
};
export default Kelik;
