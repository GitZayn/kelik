/**
 * Build the in-browser compiler bundle (spec 3.9):
 * dist-browser/kelik-compiler.js — window.Kelik.compile for
 * PLAYGROUND pages. node:crypto / node:zlib are aliased to the
 * real pure-JS shims in src/browser/shims.
 */
import { build } from "esbuild";
import { statSync } from "node:fs";

const result = await build({
  entryPoints: ["src/browser/entry.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  outfile: "dist-browser/kelik-compiler.js",
  alias: {
    "node:crypto": "./src/browser/shims/crypto.ts",
    "node:zlib": "./src/browser/shims/zlib.ts",
  },
  logLevel: "info",
});

const bytes = statSync("dist-browser/kelik-compiler.js").size;
console.log(`kelik-compiler.js: ${bytes} bytes`);
if (result.errors.length > 0) process.exit(1);
