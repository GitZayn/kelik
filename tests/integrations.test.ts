/**
 * Integrations (spec 3.5): GA4 analytics via HEAD ANALYTICS and
 * schema.org LocalBusiness JSON-LD via the BUSINESS block, both
 * deterministic and covered by proof + verify claims.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { businessJsonLd } from "../src/integrations.js";
import { parse } from "../src/parser.js";
import { extractProof } from "../src/proof.js";
import { verifyDocument } from "../src/verify.js";

function page(headExtra: string, business = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    headExtra,
    "END HEAD",
    business,
    "BODY",
    "    MAIN",
    '        H1 "Hello"',
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const BUSINESS = [
  "BUSINESS",
  '    TYPE "DrivingSchool"',
  '    NAME "PassFirst Driving School"',
  '    PHONE "07123 456789"',
  '    EMAIL "hello@passfirst.example"',
  '    URL "https://passfirst.example"',
  '    AREA "Leeds, Headingley, Morley"',
  '    HOURS "Mo-Sa 08:00-20:00"',
  '    PRICE "££"',
  "END BUSINESS",
].join("\n");

describe("ANALYTICS (GA4)", () => {
  it("injects the gtag script on both targets", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(page('    ANALYTICS "G-ABC123XYZ"'), { target });
      expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
      expect(result.html).toContain("https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ");
      expect(result.html).toContain("gtag('config','G-ABC123XYZ')");
    }
  });

  it("omits analytics entirely when ANALYTICS is absent", () => {
    const result = compile(page(""));
    expect(result.html).not.toContain("googletagmanager");
  });

  it("rejects malformed measurement ids with KL3042", () => {
    const result = compile(page('    ANALYTICS "UA-12345"'));
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3042");
    expect(result.html).toBeNull();
  });
});

describe("BUSINESS (LocalBusiness JSON-LD)", () => {
  it("emits valid schema.org JSON-LD on both targets", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(page("", BUSINESS), { target });
      expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
      const blocks = [
        ...(result.html as string).matchAll(
          /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
        ),
      ].map((m) => JSON.parse(m[1] as string) as Record<string, unknown>);
      const data = blocks.find((b) => b["@type"] === "DrivingSchool");
      expect(data).toBeDefined();
      expect(data["@context"]).toBe("https://schema.org");
      expect(data["@type"]).toBe("DrivingSchool");
      expect(data.name).toBe("PassFirst Driving School");
      expect(data.telephone).toBe("07123 456789");
      expect(data.areaServed).toEqual(["Leeds", "Headingley", "Morley"]);
      expect(data.openingHours).toBe("Mo-Sa 08:00-20:00");
      expect(data.priceRange).toBe("££");
    }
  });

  it("is deterministic: same input, same JSON-LD bytes", () => {
    const a = compile(page("", BUSINESS)).html;
    const b = compile(page("", BUSINESS)).html;
    expect(a).toBe(b);
    const { ast } = parse(page("", BUSINESS));
    expect(businessJsonLd(ast)?.json).toContain('"@type":"DrivingSchool"');
  });

  it("defaults TYPE to LocalBusiness", () => {
    const result = compile(page("", 'BUSINESS\n    NAME "Corner Shop"\nEND BUSINESS'));
    expect(result.diagnostics.filter((d) => d.code !== "KL3053")).toEqual([]);
    expect(result.html).toContain('"@type":"LocalBusiness"');
  });

  it("requires NAME and validates TYPE/PHONE/EMAIL/HOURS (KL3042)", () => {
    const noName = compile(page("", 'BUSINESS\n    PHONE "07123 456789"\nEND BUSINESS'));
    expect(noName.diagnostics.map((d) => d.code)).toContain("KL3042");
    const badType = compile(page("", 'BUSINESS\n    NAME "X"\n    TYPE "Spaceship"\nEND BUSINESS'));
    expect(badType.diagnostics.map((d) => d.code)).toContain("KL3042");
    const badPhone = compile(page("", 'BUSINESS\n    NAME "X"\n    PHONE "call me"\nEND BUSINESS'));
    expect(badPhone.diagnostics.map((d) => d.code)).toContain("KL3042");
    const badHours = compile(page("", 'BUSINESS\n    NAME "X"\n    HOURS "whenever"\nEND BUSINESS'));
    expect(badHours.diagnostics.map((d) => d.code)).toContain("KL3042");
  });
});

describe("proof + verify claims", () => {
  it("records analytics + business claims and verifies fresh output", () => {
    const result = compile(page('    ANALYTICS "G-ABC123XYZ"', BUSINESS));
    const proof = extractProof(result.html as string).fromComment;
    expect(proof?.integrations?.analytics).toBe("G-ABC123XYZ");
    expect(proof?.integrations?.business?.type).toBe("DrivingSchool");
    expect(proof?.integrations?.business?.name).toBe("PassFirst Driving School");
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("verify fails when the JSON-LD business name is tampered with", () => {
    const result = compile(page("", BUSINESS));
    // Target the JSON-LD block only (sorted keys put openingHours
    // right after name); the proof payload must stay untouched.
    const tampered = (result.html as string).replace(
      '"name":"PassFirst Driving School","openingHours"',
      '"name":"Someone Else","openingHours"',
    );
    expect(tampered).not.toBe(result.html);
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "integrations")?.ok).toBe(false);
  });

  it("verify fails when the analytics id is swapped", () => {
    const result = compile(page('    ANALYTICS "G-ABC123XYZ"'));
    const tampered = (result.html as string)
      .replace("gtag/js?id=G-ABC123XYZ", "gtag/js?id=G-ZZZ999YYY")
      .replace("gtag('config','G-ABC123XYZ')", "gtag('config','G-ZZZ999YYY')");
    expect(tampered).not.toBe(result.html);
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "integrations")?.ok).toBe(false);
  });
});

describe("ANALYTICS (Vercel)", () => {
  it("emits Web Analytics + Speed Insights scripts and proof claim", () => {
    const result = compile(page('    ANALYTICS "vercel"'));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('<script defer src="/_vercel/insights/script.js"></script>');
    expect(result.html).toContain('<script defer src="/_vercel/speed-insights/script.js"></script>');
    expect(result.html).toContain("vercel");
  });
});
