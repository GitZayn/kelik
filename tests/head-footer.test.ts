/**
 * Head & Footer extras (spec 3.20.4): LINK/META/FOOTERLINK/
 * FOOTERTEXT in HEAD — validated, proof-claimed, layout-merged,
 * and managed from Studio (editor + hosted share the pure model).
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  applyHeadFooterToSource,
  headFooterFromSource,
  validateHeadFooterData,
} from "../src/studio/head-footer-pure.js";

function page(headExtra: string): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    headExtra,
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "Hello"',
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const EXTRAS = [
  '    LINK "alternate" "https://example.com/feed.xml" "application/rss+xml"',
  '    META "name:robots" "index,follow"',
  '    META "property:og:locale" "en_GB"',
  '    META "google-site-verification" "abc123"',
  '    FOOTERLINK "Privacy" "https://example.com/privacy"',
  '    FOOTERLINK "About" "/about.html"',
  '    FOOTERTEXT "Copyright 2026 Example"',
].join("\n");

describe("LINK/META/FOOTERLINK/FOOTERTEXT", () => {
  it("emits head tags and footer block on both targets, verify PASS", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(page(EXTRAS), { target });
      expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(result.html).toContain('<link rel="alternate" href="https://example.com/feed.xml" type="application/rss+xml">');
      expect(result.html).toContain('<meta name="robots" content="index,follow">');
      expect(result.html).toContain('<meta property="og:locale" content="en_GB">');
      expect(result.html).toContain('<meta name="google-site-verification" content="abc123">');
      expect(result.html).toContain('<a href="https://example.com/privacy" rel="noopener">Privacy</a>');
      expect(result.html).toContain("<p>Copyright 2026 Example</p>");
      expect(verifyDocument(result.html).ok).toBe(true);
    }
  });

  it("refuses duplicate canonical, stylesheet rel, meta refresh, javascript footer", () => {
    const bad = page(
      [
        '    CANONICAL "https://example.com/"',
        '    LINK "canonical" "https://example.com/other"',
        '    LINK "stylesheet" "https://evil.example.com/x.css"',
        '    LINK "alternate" "http://example.com/feed.xml"',
        '    META "refresh" "0;url=https://evil.example.com"',
        '    META "name:robots" "index"',
        '    META "name:robots" "noindex"',
        '    FOOTERLINK "X" "javascript:alert(1)"',
        '    FOOTERTEXT "<script>alert(1)</script>"',
      ].join("\n"),
    );
    const result = compile(bad);
    const codes = result.diagnostics.filter((d) => d.code === "KL3176");
    expect(codes.length).toBeGreaterThanOrEqual(6);
    expect(result.html ?? "").not.toContain("evil.example.com/x.css");
  });

  it("printer round-trips through Studio source rewrite", () => {
    const data = headFooterFromSource(page(EXTRAS));
    expect(data.links).toEqual([{ rel: "alternate", href: "https://example.com/feed.xml", type: "application/rss+xml" }]);
    expect(data.meta).toHaveLength(3);
    expect(data.footerLinks).toHaveLength(2);
    expect(data.footerText).toEqual(["Copyright 2026 Example"]);
    const rewritten = applyHeadFooterToSource(page(""), data);
    const result = compile(rewritten);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('rel="alternate"');
    // Rewriting again replaces, never duplicates.
    const twice = applyHeadFooterToSource(rewritten, data);
    expect(twice.match(/LINK "alternate"/g)).toHaveLength(1);
  });

  it("creates HEAD when missing and validates Studio input", () => {
    const noHead = ['PAGE "T"', "BODY", "    MAIN", '        H1 "Hi"', "    END", "END BODY", "END PAGE"].join("\n");
    const out = applyHeadFooterToSource(noHead, {
      links: [],
      meta: [{ kind: "name", key: "robots", content: "index" }],
      footerLinks: [],
      footerText: [],
    });
    expect(out).toContain('META "name:robots" "index"');
    expect(
      validateHeadFooterData({
        links: [{ rel: "stylesheet", href: "https://example.com/x.css", type: "" }],
        meta: [],
        footerLinks: [],
        footerText: [],
      }).join(" "),
    ).toContain("not allowed");
  });
});
