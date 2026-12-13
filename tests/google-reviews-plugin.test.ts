/**
 * Google Reviews plugin: the declarative `google-reviews`
 * extension (examples/extensions/google-reviews), the Builder
 * palette block, the named `google` inline-SVG icon, and BIND
 * rows becoming carousel slides (one review card per data row).
 * No fake Google data anywhere: placeholders say "replace me".
 */
import { describe, expect, it } from "vitest";
import path from "node:path";
import { compile } from "../src/compiler.js";
import { BLOCK_PALETTE, addBlock, builderBlock } from "../src/builder/kelik-builder.js";
import { blankPageSource } from "../src/builder/studio-core.js";
import { testExtension } from "../src/plugins-sdk/gauntlet.js";

const page = (body: string, data = "") => `// kelik: 3.20
PAGE "T"
  HEAD
    TITLE "T"
    DESCRIPTION "Reviews test page."
  END HEAD
${data}
  BODY
    MAIN
      H1 "Home"
${body}
    END MAIN
  END BODY
END PAGE
`;

const REVIEWS_DATA = `  DATA "google-reviews" LOCAL
    FIELD "reviewer" TEXT REQUIRED
    FIELD "initials" TEXT
    FIELD "stars" TEXT
    FIELD "body" TEXT REQUIRED
    FIELD "source" TEXT
    RECORD
      "reviewer" "Aisha Khan"
      "initials" "AK"
      "stars" "★★★★★"
      "body" "Patient instructor, passed first time."
      "source" "Google review"
    END RECORD
    RECORD
      "reviewer" "Bilal Ahmed"
      "initials" "BA"
      "stars" "★★★★★"
      "body" "Clear explanations every lesson."
      "source" "Google review"
    END RECORD
  END DATA`;

describe("google icon", () => {
  it("renders the four-colour Google G as inline SVG, no external request", () => {
    const r = compile(
      page(`      LINK
        TEXT "Google reviews"
        ICON "google"
        ICONSIZE "34px"
        ICONONLY TRUE
        URL "https://www.google.com/maps"
      END`),
    );
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.output).toContain('viewBox="0 0 48 48"');
    expect(r.output).toContain("#FFC107");
    expect(r.output).toContain("#1976D2");
    expect(r.output).toContain('aria-label="Google reviews"');
    // The G is inline SVG: no <img> and no external icon file.
    expect(r.output).not.toContain("<img");
  });
});

describe("BIND inside CAROUSEL", () => {
  it("turns each data row into a carousel slide with arrows and dots", () => {
    const r = compile(
      page(
        `      CAROUSEL
        VISIBLE "3"
        BIND "google-reviews"
          TEMPLATE
            DIV
              P "{reviewer} ({initials}) {stars}"
              P "{body}"
              P "{source}"
            END
          END TEMPLATE
          EMPTY "Reviews coming soon."
        END BIND
      END`,
        REVIEWS_DATA,
      ),
    );
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.diagnostics.filter((d) => d.code === "KL3025")).toEqual([]);
    expect(r.output?.match(/class="car-slide"/g)?.length).toBe(2);
    expect(r.output?.match(/car-dot/g)?.length).toBeGreaterThanOrEqual(2);
    expect(r.output).toContain("car-prev");
    expect(r.output).toContain("car-next");
    expect(r.output).toContain("Aisha Khan (AK)");
    expect(r.output).toContain("Bilal Ahmed (BA)");
  });

  it("shows the EMPTY note as one slide when the table is empty", () => {
    const empty = REVIEWS_DATA.replace(/    RECORD[\s\S]*?END RECORD\n/g, "");
    const r = compile(
      page(
        `      CAROUSEL
        BIND "google-reviews"
          TEMPLATE
            DIV
              P "{body}"
            END
          END TEMPLATE
          EMPTY "Reviews coming soon."
        END BIND
      END`,
        empty,
      ),
    );
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.output).toContain("Reviews coming soon.");
    expect(r.output?.match(/class="car-slide"/g)?.length).toBe(1);
  });

  it("warns that a LIVE bind in a carousel is snapshot-only", () => {
    const r = compile(
      page(
        `      CAROUSEL
        BIND "google-reviews" LIVE
          TEMPLATE
            DIV
              P "{body}"
            END
          END TEMPLATE
          EMPTY "Reviews coming soon."
        END BIND
      END`,
        REVIEWS_DATA,
      ),
    );
    const warn = r.diagnostics.find((d) => d.code === "KL3025");
    expect(warn?.message).toContain("snapshot only");
  });

  it("escapes hostile review text in slides", () => {
    const hostile = REVIEWS_DATA.replace(
      "Patient instructor, passed first time.",
      "<script>alert(1)</script>",
    );
    const r = compile(
      page(
        `      CAROUSEL
        BIND "google-reviews"
          TEMPLATE
            DIV
              P "{body}"
            END
          END TEMPLATE
          EMPTY "Reviews coming soon."
        END BIND
      END`,
        hostile,
      ),
    );
    expect(r.output).not.toContain("<script>alert(1)</script>");
    expect(r.output).toContain("&lt;script&gt;");
  });
});

describe("Builder palette google-reviews block", () => {
  it("is in the palette and compiles when inserted", () => {
    expect(BLOCK_PALETTE.some((b) => b.id === "google-reviews")).toBe(true);
    const def = builderBlock("google-reviews");
    expect(def.source).toContain('ICON "google"');
    expect(def.source).toContain("EXCELLENT");
    expect(def.source).toContain("CAROUSEL");
    // Honest placeholders, never invented reviews or counts.
    expect(def.source).toContain("Replace with a real review");
    expect(def.source).not.toMatch(/Based on \d+ reviews/);
    const { source: inserted } = addBlock(blankPageSource("Home"), "google-reviews");
    const r = compile(inserted);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.output).toContain("car-slide");
    expect(r.output).toContain('viewBox="0 0 48 48"');
  });
});

describe("google-reviews extension package", () => {
  it("passes the full gauntlet", () => {
    const report = testExtension(
      path.join(process.cwd(), "examples/extensions/google-reviews"),
    );
    expect(report.diagnostics).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.metrics.externalRequests).toBe(0);
    expect(report.testPageOutput).toContain("EXCELLENT");
    expect(report.testPageOutput).toContain("Based on 128 reviews");
    expect(report.testPageOutput).toContain("car-slide");
  });
});

describe("form label proof tokens (MAK install gate)", () => {
  it("visible hash uses the LABEL, not the raw NAME key", async () => {
    const { verifyDocument } = await import("../src/verify.js");
    const r = compile(
      page(`      FORM "Enquiry"
        ACTION "web3forms"
        INPUT
          TYPE "SELECT"
          NAME "transmission"
          LABEL "Manual or Automatic? *"
          PLACEHOLDER "Manual or Automatic? *"
          OPTIONS "Manual|Automatic"
          REQUIRED TRUE
        END
        BUTTON
          TEXT "Send"
          ACTION "SUBMIT_FORM"
        END
      END`),
    );
    expect(r.output).toBeTruthy();
    const v = verifyDocument(r.output as string);
    expect(v.claims.filter((c) => !c.ok)).toEqual([]);
    expect(v.ok).toBe(true);
  });
});
