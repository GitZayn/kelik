/**
 * Footer text discipline (spec 3.10.1, 2026-12-11): footer links
 * must be readable on the footer band, the Kelik credit appears
 * once (the proof badge), the badge figure matches the proof byte
 * count, and the badge extends the footer band with no seam.
 * Contrast checks evaluate against the actual band background
 * (FOOTER/HEADER element rules included), never only the page
 * background.
 */

import { describe, expect, it } from "vitest";

import { compile, verifyDocument } from "../src/index.js";
import { contrastPairsHtml, formatSize } from "../src/proof.js";
import { generateSite, qaProjectFiles, type Brief } from "../src/engine/index.js";

const FOOTER_PAGE = `// kelik: 3.10
PAGE "T"
HEAD
    TITLE "Test page title here"
    DESCRIPTION "A test page for footer contrast checks."
    BADGE TRUE
END HEAD
STYLE
    BACKGROUND "#FFFFFF"
    COLOR "#14213D"
    LINK
        COLOR "#0B4F6C"
    END
    HEADER
        BACKGROUND "#14213D"
        COLOR "#FFFFFF"
    END
    FOOTER
        BACKGROUND "#14213D"
        COLOR "#FFFFFF"
        PADDING "48px 0 32px"
    END
END STYLE
BODY
    HEADER
        LINK
            TEXT "Brand"
            URL "index.html"
            SIZE "20px"
            WEIGHT "800"
            COLOR "#FFFFFF"
        END
    END
    MAIN
        H1 "Hello"
        P "Body text here."
    END
    FOOTER
        H2 "Contact"
        P "Call us"
        LINK
            TEXT "Send an enquiry"
            URL "contact.html"
        END
    END
END BODY
END PAGE
`;

function cssOf(html: string): string {
  return /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
}

describe("footer band contrast (spec 3.10.1)", () => {
  it("footer links inherit the band colour and pass contrast", () => {
    const result = compile(FOOTER_PAGE);
    expect(result.html).not.toBeNull();
    const html = result.html as string;
    // No contrast diagnostic: the teal LINK colour is measured on
    // the page background, the footer links on the ink band.
    expect(result.diagnostics.filter((d) => d.code === "KL3051")).toEqual([]);
    expect(cssOf(html)).toContain("footer a{color:inherit");
    const footerPair = result.proof?.a11y.contrast.find((p) => p[0] === "footer");
    expect(footerPair).toBeDefined();
    expect(footerPair?.[4]).toBe(true);
    expect(footerPair?.[3]).toBeGreaterThanOrEqual(4.5);
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("header brand white on ink is not 'fixed' to grey", () => {
    const result = compile(FOOTER_PAGE);
    // Regression: the brand LINK (white, 20px/800) was measured
    // against the page background and repaired to #959595.
    const brandDiag = result.diagnostics.filter(
      (d) => d.code === "KL3051" && d.message.includes("Brand"),
    );
    expect(brandDiag).toEqual([]);
    expect(result.html).toContain('color:#FFFFFF');
  });

  it("a band without its own COLOR still warns for the LINK colour on it", () => {
    const source = FOOTER_PAGE.replace(
      '    FOOTER\n        BACKGROUND "#14213D"\n        COLOR "#FFFFFF"',
      '    FOOTER\n        BACKGROUND "#14213D"',
    );
    const result = compile(source);
    const linkDiag = result.diagnostics.filter(
      (d) => d.code === "KL3051" && d.message.includes("LINK"),
    );
    expect(linkDiag.length).toBeGreaterThan(0);
    expect(linkDiag[0]?.message).toContain("#14213D");
  });

  it("proof footer pair is gated on the footer a colour declaration (old-doc compat)", () => {
    const result = compile(FOOTER_PAGE);
    const html = result.html as string;
    const css = cssOf(html);
    const withPair = contrastPairsHtml(css, html).map((p) => p[0]);
    expect(withPair).toContain("footer");
    const legacyCss = css.replace("footer a{color:inherit;", "footer a{");
    const withoutPair = contrastPairsHtml(legacyCss, html).map((p) => p[0]);
    expect(withoutPair).not.toContain("footer");
  });
});

describe("proof badge band + bytes (spec 3.10.1)", () => {
  it("badge extends the footer band with no seam", () => {
    const result = compile(FOOTER_PAGE);
    const css = cssOf(result.html as string);
    const badge = /\.kelik-badge\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(badge).toContain("background:#14213D");
    expect(badge).toContain("color:#FFFFFF");
  });

  it("badge figure always equals formatSize(proof.bytes)", () => {
    const result = compile(FOOTER_PAGE);
    const html = result.html as string;
    const figure = /Built with Kelik · ([^·]+) · verified/.exec(html)?.[1]?.trim();
    expect(figure).toBe(formatSize(result.proof?.bytes as number));
    // And verify rejects a tampered figure.
    const tampered = html.replace(`Built with Kelik · ${figure} · verified`, "Built with Kelik · 99.9 KB · verified");
    const verdict = verifyDocument(tampered);
    expect(verdict.ok).toBe(false);
    expect(verdict.claims.some((c) => c.name === "badge" && !c.ok)).toBe(true);
  });

  it("canvas target carries the footer pair and a band-painted badge", () => {
    const result = compile(FOOTER_PAGE, { target: "canvas" });
    expect(result.html).not.toBeNull();
    const footerPair = result.proof?.a11y.contrast.find((p) => p[0] === "footer");
    expect(footerPair?.[4]).toBe(true);
    expect(result.html).toContain('"k":"footer","st":{"bg":"#14213D"');
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });
});

const BRIEF: Brief = {
  name: "Aire Valley Plumbing",
  type: "trades",
  tagline: "Fast, reliable plumbers across Leeds",
  location: { city: "Leeds", areas: ["Headingley", "Roundhay"] },
  contact: { phone: "0113 496 0123", email: "hello@airevalleyplumbing.co.uk" },
  services: [
    { name: "Emergency callouts", description: "Burst pipes and no-heat emergencies, day or night." },
    { name: "Boiler repair", description: "Fault finding and annual servicing." },
  ],
  hoursText: "Mon–Sat 7am–8pm",
  reviews: [{ author: "Sarah M.", text: "Within the hour, fixed the same night.", rating: 5 }],
};

const FOOTER_QA_IDS = ["footer-contrast", "credit-single", "badge-bytes", "badge-seam"];

describe("engine footer QA (spec 3.10.1)", () => {
  it("generated layout carries no duplicate credit line", () => {
    const generated = generateSite(BRIEF);
    expect(generated.ok).toBe(true);
    const layout = generated.files["layouts/main.kelik"] ?? "";
    expect(layout).not.toContain("Website built with Kelik.");
  });

  it("generated sites pass every footer check", async () => {
    const generated = generateSite(BRIEF);
    expect(generated.ok).toBe(true);
    const report = await qaProjectFiles(generated.files, { browser: false });
    for (const id of FOOTER_QA_IDS) {
      const checks = report.checks.filter((c) => c.id === id);
      expect(checks.length, `missing ${id}`).toBeGreaterThan(0);
      for (const check of checks) {
        expect(check.status, `${id} ${check.page}: ${check.detail}`).toBe("pass");
      }
    }
  });

  it("fails credit-single when footer text duplicates the badge", async () => {
    const generated = generateSite(BRIEF);
    const files = { ...generated.files };
    files["layouts/main.kelik"] = (files["layouts/main.kelik"] ?? "").replace(
      'P "Copyright',
      'P "Website built with Kelik."\n        P "Copyright',
    );
    const report = await qaProjectFiles(files, { browser: false });
    const check = report.checks.find((c) => c.id === "credit-single");
    expect(check?.status).toBe("fail");
  });

  it("fails footer-contrast when the band text colour is unreadable", async () => {
    const generated = generateSite(BRIEF);
    const files = { ...generated.files };
    // Make the footer band text the same colour as its background.
    files["layouts/main.kelik"] = (files["layouts/main.kelik"] ?? "").replace(
      /(FOOTER[\s\S]*?BACKGROUND ")(#[0-9A-Fa-f]{6})("[\s\S]*?COLOR ")#[0-9A-Fa-f]{6}(")/,
      (_m, a, bg, b, c) => `${a}${bg}${b}${bg}${c}`,
    );
    const report = await qaProjectFiles(files, { browser: false });
    const check = report.checks.find((c) => c.id === "footer-contrast");
    expect(check?.status).toBe("fail");
  });
});
