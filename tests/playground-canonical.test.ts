/**
 * Spec 3.9: HEAD CANONICAL/OG tags, gradient ACCENT text, and the
 * PLAYGROUND live-editor construct (both targets, proof-verified).
 */
import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { print } from "../src/printer.js";
import { parse } from "../src/parser.js";
import { createHash } from "../src/browser/shims/crypto.js";
import { gzipSync as browserGzip } from "../src/browser/shims/zlib.js";
import { gunzipSync } from "node:zlib";

const HEAD = `HEAD
    TITLE "Try Kelik — Kelik"
    DESCRIPTION "Edit Kelik live."
    CANONICAL "https://kelik.zee-developers.co.uk/try.html"
    OGIMAGE "https://kelik.zee-developers.co.uk/og.png"
END HEAD`;

const PG_PAGE = `// kelik: 3.8
PAGE "Try"
${HEAD}
BODY
    MAIN
        H1
            TEXT "Describe it. Studio builds it."
            ACCENT "Studio builds it." "linear-gradient(92deg,#2ee6a8,#7c6cff)"
        END
        PLAYGROUND
            COMPILER "kelik-compiler.js"
            PRESET "Hello page"
                CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello, world\\"\\nEND BODY\\nEND PAGE"
            END
            PRESET "Bakery"
                CODE "PAGE \\"Bakery\\"\\nBODY\\n    H1 \\"Fresh bread daily\\"\\nEND BODY\\nEND PAGE"
            END
        END
    END
END BODY
END PAGE`;

describe("spec 3.9 CANONICAL + OG", () => {
  it("emits canonical and social tags in both targets", () => {
    for (const target of ["html", "canvas"] as const) {
      const r = compile(PG_PAGE, { target });
      expect(r.output).not.toBeNull();
      expect(r.output).toContain('<link rel="canonical" href="https://kelik.zee-developers.co.uk/try.html">');
      expect(r.output).toContain('<meta property="og:url" content="https://kelik.zee-developers.co.uk/try.html">');
      expect(r.output).toContain('<meta property="og:image" content="https://kelik.zee-developers.co.uk/og.png">');
      expect(r.output).toContain('<meta name="twitter:card" content="summary_large_image">');
    }
  });

  it("rejects a non-https CANONICAL with KL3042", () => {
    const r = compile(PG_PAGE.replace('CANONICAL "https://kelik.zee-developers.co.uk/try.html"', 'CANONICAL "kelik.zee-developers.co.uk/try.html"'), { target: "html" });
    expect(r.diagnostics.some((d) => d.code === "KL3042" && d.severity === "error")).toBe(true);
  });

  it("emits no canonical tags when CANONICAL is absent", () => {
    const r = compile(PG_PAGE.replace(/\n    CANONICAL.*/, "").replace(/\n    OGIMAGE.*/, ""), { target: "html" });
    expect(r.output).not.toContain('rel="canonical"');
    expect(r.output).not.toContain("og:url");
  });
});

describe("spec 3.9 gradient ACCENT", () => {
  it("renders gradient text in HTML and verifies", () => {
    const r = compile(PG_PAGE, { target: "html" });
    expect(r.output).toContain("background:linear-gradient(92deg,#2ee6a8,#7c6cff);-webkit-background-clip:text");
    const v = verifyDocument(r.output!);
    expect(v.claims.every((c) => c.ok)).toBe(true);
  });

  it("renders on canvas and verifies", () => {
    const r = compile(PG_PAGE, { target: "canvas" });
    expect(r.output).toContain("gradText");
    const v = verifyDocument(r.output!);
    expect(v.claims.every((c) => c.ok)).toBe(true);
  });

  it("rejects a one-stop gradient accent with KL3028", () => {
    const r = compile(PG_PAGE.replace("linear-gradient(92deg,#2ee6a8,#7c6cff)", "linear-gradient(92deg,#2ee6a8)"), { target: "html" });
    expect(r.diagnostics.some((d) => d.code === "KL3028")).toBe(true);
  });
});

describe("spec 3.9 PLAYGROUND", () => {
  it("emits editor, preview, presets and compiler script in HTML; proof holds", () => {
    const r = compile(PG_PAGE, { target: "html" });
    expect(r.output).toContain("data-kelik-playground");
    expect(r.output).toContain('src="kelik-compiler.js"');
    expect(r.output).toContain("Hello page");
    expect(r.output).toContain("Bakery");
    expect(r.output).toContain("k-pg-src");
    const v = verifyDocument(r.output!);
    expect(v.claims.every((c) => c.ok)).toBe(true);
  });

  it("canvas falls back to code samples and verifies", () => {
    const r = compile(PG_PAGE, { target: "canvas" });
    expect(r.output).toContain("Live playground: edit the Kelik source");
    const v = verifyDocument(r.output!);
    expect(v.claims.every((c) => c.ok)).toBe(true);
  });

  it("requires COMPILER (KL3076) and presets (KL3076)", () => {
    const noCompiler = compile(PG_PAGE.replace(/\n            COMPILER.*/, ""), { target: "html" });
    expect(noCompiler.diagnostics.some((d) => d.code === "KL3076")).toBe(true);
    const noPresets = compile(
      `PAGE "X"\nHEAD\n TITLE "X"\nEND HEAD\nBODY\n MAIN\n  PLAYGROUND\n   COMPILER "kelik-compiler.js"\n  END\n END\nEND BODY\nEND PAGE`,
      { target: "html" },
    );
    expect(noPresets.diagnostics.some((d) => d.code === "KL3076")).toBe(true);
  });

  it("round-trips through the printer", () => {
    const { ast } = parse(PG_PAGE);
    expect(ast).not.toBeNull();
    const printed = print(ast!);
    expect(printed).toContain("PLAYGROUND");
    expect(printed).toContain('PRESET "Hello page"');
    const again = compile(printed, { target: "html" });
    expect(again.output).not.toBeNull();
    expect(again.diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
  });

  it("browser shims: SHA-256 matches the known vector; gzip round-trips through Node zlib", () => {
    expect(createHash("sha256").update("abc", "utf8").digest("hex")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const text = "Kelik playground gzip shim — ".repeat(40) + "✓".repeat(50);
    const gz = browserGzip(text);
    expect(gunzipSync(Buffer.from(gz)).toString("utf8")).toBe(text);
    expect(gz.length).toBeLessThan(new TextEncoder().encode(text).length);
  });

  it("pages without PLAYGROUND ship no playground JS/CSS", () => {
    const r = compile(`PAGE "X"\nHEAD\n TITLE "X"\nEND HEAD\nBODY\n MAIN\n  H1 "Hi"\n END\nEND BODY\nEND PAGE`, { target: "html" });
    expect(r.output).not.toContain("k-pg-");
    expect(r.output).not.toContain("data-kelik-playground");
  });
});
