/**
 * Browser bundle entry (spec 3.9): exposes the real Kelik compiler
 * as window.Kelik for PLAYGROUND pages. Built by
 * scripts/build-browser.mjs (esbuild, node:crypto/node:zlib shimmed
 * with real SHA-256 / DEFLATE implementations).
 */

import { compile } from "../compiler.js";
import { verifyDocument } from "../verify.js";
import { COMPILER_VERSION, SPEC_VERSION } from "../grammar.js";

const Kelik = { compile, verifyDocument, COMPILER_VERSION, SPEC_VERSION };

(globalThis as { Kelik?: typeof Kelik }).Kelik = Kelik;

export default Kelik;
