/**
 * Playground share links (spec 3.10): source ⇄ URL hash
 * round-trips, invalid hashes fall back to the default, the
 * emitted JavaScript stays format-compatible with the
 * TypeScript implementation, and PLAYGROUND pages carrying the
 * Share button still verify.
 */

import { describe, it, expect } from "vitest";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  decodePlaygroundHash,
  encodePlaygroundSource,
  PLAYGROUND_SHARE_JS,
} from "../src/codegen/playground-share.js";

const SOURCE = `PAGE "Shared"\nHEAD\n    TITLE "Shared — café ☕"\nEND HEAD\nBODY\n    H1 "Shared page"\n    P "Encoded in the URL hash."\nEND BODY\nEND PAGE`;

describe("share link encoding", () => {
  it("round-trips source through the compressed payload", async () => {
    const payload = await encodePlaygroundSource(SOURCE);
    expect(payload.startsWith("k1.")).toBe(true);
    expect(payload).not.toMatch(/[+/=]/); // base64url, hash-safe
    expect(await decodePlaygroundHash(`#${payload}`)).toBe(SOURCE);
    expect(await decodePlaygroundHash(payload)).toBe(SOURCE);
  });

  it("compresses: the payload is shorter than the raw source encoding", async () => {
    const repetitive = SOURCE.repeat(8);
    const payload = await encodePlaygroundSource(repetitive);
    expect(payload.length).toBeLessThan(repetitive.length);
    expect(await decodePlaygroundHash(payload)).toBe(repetitive);
  });

  it("decodes the raw k0 fallback format", async () => {
    const bytes = new TextEncoder().encode(SOURCE);
    const raw =
      "k0." +
      btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    expect(await decodePlaygroundHash(`#${raw}`)).toBe(SOURCE);
  });

  it("returns null for invalid hashes (playground loads its default)", async () => {
    expect(await decodePlaygroundHash("")).toBeNull();
    expect(await decodePlaygroundHash("#")).toBeNull();
    expect(await decodePlaygroundHash("#garbage")).toBeNull();
    expect(await decodePlaygroundHash("#k1.!!!not-base64!!!")).toBeNull();
    expect(await decodePlaygroundHash("#k1.aGVsbG8")).toBeNull(); // valid base64, not deflate
    expect(await decodePlaygroundHash("#k2.aGVsbG8")).toBeNull();
    expect(await decodePlaygroundHash("#k0.")).toBeNull();
    expect(await decodePlaygroundHash("#k0.%%%")).toBeNull();
  });

  it("the emitted JS helpers are format-compatible both ways", async () => {
    const factory = new Function(
      `${PLAYGROUND_SHARE_JS}; return { encode: kpgEncode, decode: kpgDecode };`,
    ) as () => {
      encode: (s: string) => Promise<string>;
      decode: (h: string) => Promise<string | null>;
    };
    const js = factory();

    // JS encode -> TS decode
    const jsPayload = await js.encode(SOURCE);
    expect(await decodePlaygroundHash(jsPayload)).toBe(SOURCE);

    // TS encode -> JS decode
    const tsPayload = await encodePlaygroundSource(SOURCE);
    expect(await js.decode(`#${tsPayload}`)).toBe(SOURCE);

    // JS invalid-hash fallback
    expect(await js.decode("#nonsense")).toBeNull();
  });
});

describe("PLAYGROUND pages with share links", () => {
  const page = `PAGE "Try"\nHEAD\n    TITLE "Try"\n    DESCRIPTION "Try Kelik"\nEND HEAD\nBODY\n    MAIN\n        H1 "Try"\n        PLAYGROUND\n            COMPILER "kelik-compiler.js"\n            PRESET "Hello"\n                CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello\\"\\nEND BODY\\nEND PAGE"\n            END\n        END\n    END\nEND BODY\nEND PAGE\n`;

  it("emits the Share button and hash handling, and still verifies", () => {
    const result = compile(page);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html ?? "";
    expect(html).toContain("k-pg-share");
    expect(html).toContain("Copy share link");
    expect(html).toContain("kpgEncode");
    expect(html).toContain("kpgDecode(location.hash)");
    expect(html).toContain("navigator.clipboard");
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("canvas target still compiles (share links are an HTML feature)", () => {
    const result = compile(page, { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Live playground");
  });
});
