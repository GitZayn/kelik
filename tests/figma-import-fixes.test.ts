/**
 * Figma import defect regressions (2026-12-12 live test,
 * Pristine/Dynamic Concrete Cutting): hero text stacked below
 * the image, heading/footer colours lost, text logo, missing
 * top contact bar and orange service icons, shuffled card
 * images, stacked stats — plus QA falsely reporting every
 * image broken and flagging full-bleed image sections.
 */

import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { mapFigmaFile } from "../src/figma/map.js";
import { buildProject, decodeBinary, encodeBinary, readProjectFiles } from "../src/engine/project-io.js";
import { qaProject } from "../src/engine/index.js";
import type { FigmaFileResponse, FigmaNode } from "../src/figma/types.js";

function solid(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { type: "SOLID", color: { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 } };
}
const BLUE = solid("#0089d1");
const ORANGE = solid("#ff6600");
const SLATE = solid("#3c4856");
const FOOTER_BLUE = solid("#2a73e8");
const WHITE = solid("#ffffff");
const GREY = solid("#565656");

function text(id: string, name: string, characters: string, size: number, x: number, y: number, fill = GREY, align = "LEFT"): FigmaNode {
  return {
    id, name, type: "TEXT", characters, fills: [fill],
    style: { fontFamily: "Questrial", fontSize: size, fontWeight: 400, lineHeightPx: Math.round(size * 1.3), textAlignHorizontal: align },
    absoluteBoundingBox: { x, y, width: 600, height: size + 10 },
  };
}
function img(id: string, name: string, x: number, y: number, w: number, h: number): FigmaNode {
  return { id, name, type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: id }], absoluteBoundingBox: { x, y, width: w, height: h } };
}
function frame(id: string, name: string, x: number, y: number, w: number, h: number, children: FigmaNode[], fill?: ReturnType<typeof solid>): FigmaNode {
  return { id, name, type: "FRAME", absoluteBoundingBox: { x, y, width: w, height: h }, ...(fill ? { fills: [fill] } : {}), children };
}

function serviceCard(n: number, title: string, x: number): FigmaNode {
  return frame(`s${n}`, `${n}`, x, 1700, 380, 420, [
    img(`s${n}img`, "image 3", x + 23, 1730, 348, 326),
    frame(`s${n}icon`, "icon", x, 1700, 54, 54, [
      { id: `s${n}sq`, name: "Rectangle", type: "RECTANGLE", fills: [ORANGE], absoluteBoundingBox: { x, y: 1700, width: 54, height: 54 } },
      img(`s${n}glyph`, "image 5", x + 7, 1707, 40, 40),
    ], ORANGE),
    text(`s${n}t`, title, title, 25, x + 40, 2080, SLATE, "CENTER"),
  ]);
}

const FIXTURE: FigmaFileResponse = {
  name: "Pristine",
  document: {
    id: "0:0", name: "Document", type: "DOCUMENT",
    children: [{
      id: "0:1", name: "Page 1", type: "CANVAS",
      children: [frame("1:1", "Home", 0, 0, 1920, 4861, [
        // Layer order deliberately shuffled: slate footer first.
        frame("f1", "footer", 0, 4299, 1920, 562, [
          { id: "f1bg", name: "Rectangle", type: "RECTANGLE", fills: [SLATE], absoluteBoundingBox: { x: 0, y: 4299, width: 1920, height: 561 } },
          text("f1t", "Info", "Old slate footer copy that visitors never see.", 18, 160, 4400, WHITE),
        ]),
        frame("h1", "header", 0, 0, 1920, 994, [
          frame("top", "top", 0, 0, 1920, 39, [
            { id: "topbg", name: "Rectangle", type: "RECTANGLE", fills: [BLUE], absoluteBoundingBox: { x: 0, y: 0, width: 1920, height: 39 } },
            text("topt", "calll", "Call 03009289524 · yousuf@concretecuttingpk.com", 16, 160, 11, WHITE),
          ]),
          img("logo", "image 1", 160, 76, 254, 71),
          text("nav", "Nav", "Home", 18, 692, 91, SLATE),
          frame("banner", "banner", 0, 191, 1920, 803, [
            img("heroimg", "banner", 0, 191, 1920, 803),
            text("herot", "Headline", "Cutting Through Concrete, Shaping Your World", 90, 414, 450, WHITE, "CENTER"),
            text("heros", "Sub", "With our expertise in precision concrete cutting.", 30, 450, 680, WHITE, "CENTER"),
          ]),
        ]),
        frame("about", "About", 160, 1079, 1600, 483, [
          text("eyebrow", "Eyebrow", "Global Standards In Concrete Cutting Industry", 20, 160, 1079, ORANGE),
          text("ah", "Heading", "Provide Customer Satisfaction & Make Correction at the Job Site as Per Need!", 45, 160, 1111, BLUE),
          text("ab", "Body", "We are one of the best Diamond Contracting companies in the region.", 18, 160, 1300),
          img("aboutimg", "image 2", 1020, 1079, 740, 483),
        ]),
        frame("services", "Services", 160, 1647, 1601, 694, [
          text("sh", "Heading", "Our goal then and now is to provide quality on-time projects!", 45, 500, 1679, BLUE, "CENTER"),
          serviceCard(1, "Controlled Demolition", 160),
          serviceCard(2, "Concrete Scanning", 570),
          serviceCard(3, "Robotic Demolition", 980),
          serviceCard(4, "Concrete Cutting", 1390),
        ]),
        // Stats overlap pattern (real Pristine geometry): a
        // 718px image band, a white card starting 115px before
        // the band ends, card content + side image on the card.
        frame("stats", "Stats", 0, 3100, 1920, 1079, [
          img("statsband", "image 6", 0, 3100, 1920, 718),
          { id: "statswash", name: "image 7", type: "RECTANGLE", fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 0.65 } }], absoluteBoundingBox: { x: 0, y: 3100, width: 1920, height: 718 } },
          img("play", "play", 938, 3437, 45, 45),
          {
            id: "statscard", name: "Rectangle", type: "RECTANGLE", fills: [WHITE],
            effects: [{ type: "DROP_SHADOW", offset: { x: 0, y: 4 }, radius: 4, color: { r: 0, g: 0, b: 0, a: 0.25 } }],
            absoluteBoundingBox: { x: 237, y: 3703, width: 1430, height: 476 },
          },
          text("sth", "Heading", "Providing a Full Range Of High Services & Solutions in the Region.", 45, 299, 3772, BLUE),
          text("n1", "1,756", "1,756", 40, 298, 3984, ORANGE),
          text("l1", "Projects", "Projects Completed In The Last 10+ Years", 18, 410, 3995),
          text("n2", "100%", "100%", 40, 298, 4046, ORANGE),
          text("l2", "Happy", "Happy Customers Who Trusted Us", 18, 410, 4057),
          img("statsside", "image 8", 1023, 3703, 644, 476),
        ], WHITE),
        // Topmost footer: bright blue, paints over the slate copy.
        frame("f2", "footer", 0, 4299, 1920, 562, [
          { id: "f2bg", name: "Rectangle", type: "RECTANGLE", fills: [FOOTER_BLUE], absoluteBoundingBox: { x: 0, y: 4299, width: 1920, height: 561 } },
          // Pattern/watermark at 24% opacity over the blue band.
          { id: "fpattern", name: "image 10", type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: "fpattern", opacity: 0.24 }], absoluteBoundingBox: { x: 0, y: 4299, width: 1920, height: 561 } },
          frame("fc1", "Info", 160, 4362, 409, 200, [
            img("flogo", "image 11", 160, 4362, 254, 71),
            text("finfo", "Info", "We are committed to providing you with a quicker response time.", 18, 160, 4466, WHITE),
          ]),
          frame("fc2", "Company", 754, 4362, 200, 300, [
            text("fch", "Company", "Company", 25, 754, 4362, WHITE),
            text("fcb", "About", "About Us", 18, 754, 4443, WHITE),
          ]),
          frame("fc3", "Services", 1074, 4362, 260, 300, [
            text("fsh", "Services", "Services", 25, 1074, 4362, WHITE),
            text("fsb", "Controlled", "Controlled Demolition", 18, 1074, 4443, WHITE),
          ]),
          text("copy", "Copyright", "Copyright © 2023 Dynamic Concrete Cutting", 18, 781, 4788, WHITE),
        ]),
      ], WHITE)],
    }],
  },
};

const IMAGE_FILES = new Map<string, string>([
  ["logo", "images/logo.png"], ["heroimg", "images/banner.png"], ["aboutimg", "images/image-2.png"],
  ["s1img", "images/controlled-demolition.png"], ["s2img", "images/concrete-scanning.png"],
  ["s3img", "images/robotic-demolition.png"], ["s4img", "images/concrete-cutting.png"],
  ["s1glyph", "images/icon-1.png"], ["s2glyph", "images/icon-2.png"],
  ["s3glyph", "images/icon-3.png"], ["s4glyph", "images/icon-4.png"],
  ["flogo", "images/logo-footer.png"],
  ["fpattern", "images/footer-pattern.png"],
  ["statsband", "images/stats-band.png"],
  ["statsside", "images/stats-side.png"],
  ["play", "images/play.png"],
]);

describe("figma import defect fixes", () => {
  const result = mapFigmaFile(FIXTURE, { imageFiles: IMAGE_FILES });
  const page = result.files["src/index.kelik"] ?? "";
  const layout = result.files["layouts/main.kelik"] ?? "";

  it("hero text overlays the image (BACKGROUNDIMAGE), never stacked below", () => {
    expect(page).toContain('BACKGROUNDIMAGE "images/banner.png"');
    expect(page).toContain('OVERLAY "dark"');
    expect(page).toContain("BGALT");
    expect(page).not.toContain('SOURCE "images/banner.png"');
    expect(page.indexOf("BACKGROUNDIMAGE")).toBeLessThan(page.indexOf("Cutting Through Concrete"));
  });

  it("heading colour is the design blue (contrast-adjusted + reported)", () => {
    expect(layout).toMatch(/H2\n(?:.*\n)*?\s*COLOR "#0[0-9A-F]{5}"/);
    expect(layout).toMatch(/HEADER\n\s*BACKGROUND "#FFFFFF"/);
    const note = result.todos.find((t) => t.kind === "contrast" && /Heading colour #0089D1/i.test(t.message));
    expect(note?.message).toMatch(/nearest passing shade #[0-9A-F]{6}/);
  });

  it("footer is the topmost bright-blue frame, not the hidden slate copy", () => {
    expect(layout).not.toContain("#3C4856\"\n        COLOR \"#FFFFFF\"\n        PADDING \"48px");
    expect(layout).toMatch(/FOOTER\n\s*BACKGROUND "#2[0-9A-F]{5}"/);
    expect(layout).toContain("We are committed to providing you");
    expect(layout).not.toContain("Old slate footer copy");
    expect(result.todos.some((t) => /footer frames are stacked/.test(t.message))).toBe(true);
  });

  it("logo is an image and the blue top contact bar is present", () => {
    expect(layout).toContain('SOURCE "images/logo.png"');
    expect(layout).toContain("03009289524");
    expect(layout).toMatch(/BACKGROUND "#0[0-9A-F]{5}"\n\s*COLOR "#FFFFFF"\n\s*PADDING "8px 24px"/);
    expect(layout.indexOf("03009289524")).toBeLessThan(layout.indexOf("HEADER", layout.indexOf("BODY")));
  });

  it("orange service icons and correct image-to-card assignment", () => {
    expect(page).toContain('BACKGROUND "#FF6600"');
    expect(page).toContain('SOURCE "images/icon-1.png"');
    const order = ["controlled-demolition", "concrete-scanning", "robotic-demolition", "concrete-cutting"]
      .map((n) => page.indexOf(n));
    expect(order.every((v, i) => v >= 0 && (i === 0 || v > (order[i - 1] as number)))).toBe(true);
    // Each card image sits with its own heading.
    expect(page.indexOf("controlled-demolition")).toBeLessThan(page.indexOf("Controlled Demolition"));
    expect(page.indexOf("concrete-cutting")).toBeLessThan(page.indexOf("Concrete Cutting\""));
  });

  it("stats are inline rows (number + label in COLUMNS)", () => {
    expect(page).toContain('RATIOS "auto,1fr"');
    expect(page).toContain("1,756");
    expect(page).toContain("Projects Completed In The Last 10+ Years");
  });

  it("stats card overlaps the image band by the design amount (115px)", () => {
    // Band 3100..3818, card top 3703 → overlap 115px, pulled up
    // with a negative margin over a BACKGROUNDIMAGE band; the
    // translucent wash rect is represented by OVERLAY, not stacked.
    expect(page).toContain('BACKGROUNDIMAGE "images/stats-band.png"');
    expect(page).toContain('MARGINTOP "-115px"');
    expect(page).toContain('SOURCE "images/stats-side.png"');
    expect(page).toContain('SOURCE "images/play.png"');
    expect(page.indexOf("stats-band")).toBeLessThan(page.indexOf('MARGINTOP "-115px"'));
    expect(result.todos.some((t) => /overlaps the image band above it by 115px/.test(t.message))).toBe(true);
  });

  it("footer pattern/watermark imports as background image under a footer-colour wash", () => {
    // Pattern at 24% over the blue band ≡ image under a wash of
    // the (contrast-adjusted) footer colour at 76% opacity.
    expect(layout).toContain('BACKGROUNDIMAGE "images/footer-pattern.png"');
    expect(layout).toMatch(/OVERLAY "rgba\(\d+,\d+,\d+,0\.76\)"/);
    expect(layout).toContain('BGALT "Decorative pattern over the footer background"');
    expect(result.todos.some((t) => /Footer background pattern imported/.test(t.message))).toBe(true);
  });

  it("hero and footer padding come from design geometry, not fixed values", () => {
    // Banner 191..994, heading top 450, sub bottom 720 →
    // padding 259 top / 274 bottom (was fixed 96/96, collapsing
    // an 803px hero to ~420px).
    expect(page).toContain('PADDING "259px 24px 274px"');
    // Footer 4299..4861, content 4362..4816 → 63 top / 45 bottom.
    expect(layout).toContain('PADDING "63px 0 45px"');
  });

  it("never invents a form the design does not contain", () => {
    for (const content of Object.values(result.files)) {
      expect(content).not.toContain('FORM "Send an enquiry"');
      expect(content).not.toContain("web3forms");
    }
  });

  it("sections follow visual order, not layer-list order", () => {
    const order = ["Provide Customer Satisfaction", "Our goal then and now", "Providing a Full Range"]
      .map((n) => page.indexOf(n));
    expect(order.every((v, i) => v >= 0 && (i === 0 || v > (order[i - 1] as number)))).toBe(true);
  });

  it("the mapped project builds", () => {
    const files = { ...result.files };
    for (const f of IMAGE_FILES.values()) files[f] = "";
    expect(buildProject(files).ok).toBe(true);
  });
});

describe("QA image + spacing false positives", () => {
  it("binary assets round-trip through the file map byte-exact", () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x80, 0xfe, 0x00, 0x7f]);
    expect(decodeBinary(encodeBinary(bytes))).toEqual(bytes);
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-qa-bin-"));
    mkdirSync(path.join(dir, "images"));
    writeFileSync(path.join(dir, "images", "photo.jpg"), bytes);
    const files = readProjectFiles(dir);
    expect(decodeBinary(files["images/photo.jpg"] as string)).toEqual(bytes);
  });

  it("lazy images that exist load clean; full-bleed section is not a spacing fail", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-qa-lazy-"));
    mkdirSync(path.join(dir, "src"));
    mkdirSync(path.join(dir, "images"));
    // Real 1x1 PNG bytes (binary, would corrupt as utf8).
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
      "base64",
    );
    writeFileSync(path.join(dir, "images", "hero.png"), png);
    writeFileSync(path.join(dir, "images", "below.png"), png);
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "qa-lazy", entry: "src/index.kelik", outDir: "dist", target: "html",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }));
    const filler = Array.from({ length: 6 }, (_, i) => `        SECTION\n            PADDING "96px 24px"\n            H2 "Section ${i + 1}"\n            P "Filler copy so the last image starts below the fold and lazy-loads."\n        END`).join("\n");
    writeFileSync(path.join(dir, "src", "index.kelik"), `// kelik: 3.19
PAGE "QA Lazy Images Test"
HEAD
    TITLE "QA Lazy Images Test"
    DESCRIPTION "A QA regression page with lazy images below the fold and a full-bleed band."
    BADGE TRUE
END HEAD
STYLE
    BACKGROUND "#ffffff"
    COLOR "#333333"
    SIZE "17px"
    SPACING "16px"
    WIDTH "1100px"
    FOOTER
        BACKGROUND "#14213d"
        COLOR "#ffffff"
    END
END STYLE
BODY
    HEADER
        LINK
            TEXT "QA Lazy"
            URL "index.html"
        END
        NAV
            ARIA "Main"
            LINK
                TEXT "Home"
                URL "index.html"
            END
        END
    END
    MAIN
        SECTION
            PADDING "64px 24px"
            H1 "Lazy images load clean"
            P "The image below the fold must not be reported broken."
        END
${filler}
        SECTION
            PADDING "0px"
            IMAGE
                SOURCE "images/hero.png"
                ALT "Full-bleed band image"
                WIDTH "100%"
            END
        END
        SECTION
            PADDING "64px 24px"
            H2 "Below the fold"
            IMAGE
                SOURCE "images/below.png"
                ALT "Lazy loaded image below the fold"
                WIDTH "100%"
            END
        END
    END
    FOOTER
        P "Copyright QA Lazy"
    END
END BODY
END PAGE
`);
    const report = await qaProject(dir, { outDir: null });
    const byId = (id: string) => report.checks.filter((c) => c.id === id);
    expect(byId("broken-images").every((c) => c.status === "pass")).toBe(true);
    expect(byId("spacing").every((c) => c.status === "pass")).toBe(true);
    expect(byId("spacing-section").every((c) => c.status === "pass")).toBe(true);
    expect(byId("empty-sections").every((c) => c.status === "pass")).toBe(true);
    expect(byId("images-exist").every((c) => c.status === "pass")).toBe(true);
  }, 60000);
});
