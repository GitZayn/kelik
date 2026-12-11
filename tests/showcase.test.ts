/**
 * Showcase + SEO-test assets (Milestone 0, FIX 6): the driving-school
 * site compiles clean on the default html target and verifies; the
 * SEO pair's canvas mirror text equals the HTML page's body text.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { extractTokens } from "../src/proof.js";

function readShowcase(name: string): string {
  return readFileSync(
    new URL(`../examples/showcase-driving-school/${name}`, import.meta.url),
    "utf8",
  );
}

function readSeo(name: string): string {
  return readFileSync(new URL(`../examples/seo-test/${name}`, import.meta.url), "utf8");
}

/** Normalised visible text: tags stripped, whitespace collapsed. */
function normalisedText(html: string): string {
  return extractTokens(html).join(" ").replace(/\s+/g, " ").trim().toLowerCase();
}

describe("showcase driving-school site", () => {
  // Spec 3.10: compile with the project's authoritative page set
  // so local links between the four pages are verified (KL3094),
  // not merely unverifiable (KL3095).
  const showcasePages = ["index", "prices", "passes", "contact"].map((page) => ({
    file: `${page}.kelik`,
    path: `${page}.html`,
    label: page,
  }));
  const showcaseExpand = (page: string) => ({
    resolveInclude: () => null,
    resolveLayout: () => null,
    tokens: {},
    projectStyles: null,
    pages: showcasePages,
    pagePath: `${page}.html`,
  });
  for (const page of ["index", "prices", "passes", "contact"]) {
    it(`${page}.kelik compiles clean on the default html target and verifies`, () => {
      const result = compile(readShowcase(`${page}.kelik`), {
        sourceName: `${page}.kelik`,
        expand: showcaseExpand(page),
      });
      // KL3053: informational. KL3023: near-budget warning — the
      // spacing-system CSS (spec 3.9 audit) grew output ~3%; the
      // hard budget still passes (budgetOk asserted below).
      expect(result.diagnostics.filter((d) => d.code !== "KL3053" && d.code !== "KL3023")).toEqual([]);
      expect(result.target).toBe("html");
      expect(result.html).not.toContain("<canvas");
      expect(result.stats.budgetOk).toBe(true);
      expect(verifyDocument(result.html!).ok).toBe(true);
    });
  }

  it("prices page carries the price table; contact carries the form", () => {
    expect(compile(readShowcase("prices.kelik")).html).toContain("<td>£350</td>");
    const contact = compile(readShowcase("contact.kelik")).html!;
    expect(contact).toContain("<form");
    expect(contact).toContain('type="tel"');
    expect(contact).toContain("Send enquiry");
  });

  it("canvas target breaches the declared 12KB budget (KL3022 names contributors)", () => {
    const result = compile(readShowcase("index.kelik"), { target: "canvas" });
    expect(result.html).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3022");
    expect(diag?.message).toContain("runtime");
    expect(diag?.message).toContain("reader");
  });
});

describe("seo-test pair", () => {
  const htmlResult = compile(readSeo("seo-test-html.kelik"));
  const canvasResult = compile(readSeo("seo-test-canvas.kelik"));

  it("both compile clean to their declared targets and verify", () => {
    expect(htmlResult.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(canvasResult.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(htmlResult.target).toBe("html");
    expect(canvasResult.target).toBe("canvas");
    expect(verifyDocument(htmlResult.html!).ok).toBe(true);
    expect(verifyDocument(canvasResult.html!).ok).toBe(true);
  });

  it("canvas mirror text equals html body text (normalised)", () => {
    const mirror = canvasResult.html!.match(
      /<div class="kelik-mirror" id="kelik-text"[^>]*>([\s\S]*?)<\/div>/,
    )?.[1] ?? "";
    const body = htmlResult.html!.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? "";
    expect(mirror).not.toBe("");
    // The "Skip to content" link is accessibility chrome on both
    // targets (HTML body and canvas mirror alike). Content text
    // must match exactly; chrome is stripped before comparing.
    const stripSkip = (s: string) => s.replace(/<a[^>]*>Skip to content<\/a>/, "");
    expect(normalisedText(stripSkip(mirror))).toBe(normalisedText(stripSkip(body)));
  });

  it("the measurement phrase appears in an H2 and a paragraph on both", () => {
    for (const doc of [htmlResult.html!, canvasResult.html!]) {
      expect(doc).toContain("<h2>Kelik mirror indexability measurement</h2>");
      expect(doc).toContain("The phrase Kelik mirror indexability measurement appears");
    }
  });

  it("sources differ only in the TARGET line (plus header comments)", () => {
    const strip = (s: string) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("//") && !line.includes("TARGET"))
        .join("\n");
    expect(strip(readSeo("seo-test-html.kelik"))).toBe(strip(readSeo("seo-test-canvas.kelik")));
  });
});
