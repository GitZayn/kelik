import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { generateSite } from "../src/engine/generate.js";
import { validateBrief } from "../src/engine/brief.js";
import { buildScene, sceneVisibleTokens, focusOrder } from "../src/codegen/canvas.js";
import { parse } from "../src/parser.js";

function page(body: string, headExtra = ""): string {
  return [
    'PAGE "FitLab"',
    "HEAD",
    '    TITLE "FitLab"',
    ...(headExtra ? [headExtra] : []),
    "END HEAD",
    "BODY",
    "    MAIN",
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const GYM = page(
  [
    "        SECTION",
    '            VIDEOBG "hero.mp4"',
    '            VIDEOPOSTER "hero.jpg"',
    '            VIDEOBYTES "2400000"',
    '            VIDEOBGALT "Members training at dawn"',
    '            H1 "Train with intent"',
    '            P "Small-group coaching in the city centre."',
    "        END",
    "        SECTION",
    '            COUNTER "9.7"',
    '                SUFFIX "/10"',
    '                LABEL "Member rating"',
    "            END",
    '            COUNTER "1200"',
    '                SUFFIX "+"',
    '                LABEL "Members"',
    "            END",
    "        END",
    "        SECTION",
    "            CAROUSEL PEEK",
    "                SLIDE",
    '                    SOURCE "a.jpg"',
    '                    ALT "Strength area"',
    '                    CAPTION "Strength"',
    "                END",
    "                SLIDE",
    '                    SOURCE "b.jpg"',
    '                    ALT "Cardio area"',
    '                    CAPTION "Cardio"',
    "                END",
    "            END",
    "        END",
    "        SECTION",
    '            TABS AUTO "4000"',
    '                TAB "Strength"',
    '                    P "Barbell coaching."',
    "                END",
    '                TAB "Cardio"',
    '                    P "Engine building."',
    "                END",
    "            END",
    "        END",
    "        SECTION",
    "            STEPS",
    '                STEP "Book a tour"',
    '                    P "See the gym."',
    "                END",
    '                STEP "Start training"',
    '                    P "First week planned."',
    "                END",
    "            END",
    "            MOSAIC",
    "                IMAGE",
    '                    SOURCE "a.jpg"',
    '                    ALT "Strength area"',
    '                    CAPTION "Strength"',
    "                END",
    "                IMAGE",
    '                    SOURCE "b.jpg"',
    '                    ALT "Cardio area"',
    '                    CAPTION "Cardio"',
    "                END",
    "            END",
    "        END",
    "        SECTION",
    "            DIV HOVERREVEAL",
    '                H3 "Personal training"',
    "                DIV CARDOVERLAY",
    '                    P "One-to-one coaching."',
    '                    BUTTON',
    '                        TEXT "Details"',
    '                        ONCLICK "OPEN pt"',
    "                    END",
    "                END",
    "            END",
    '            MODAL "pt"',
    '                TITLE "Personal training"',
    '                P "One-to-one coaching, planned weekly."',
    "            END",
    "        END",
    "        SECTION STICKY",
    "            DIV",
    '                H2 "Locations"',
    '                P "Two studios."',
    "            END",
    "            DIV",
    '                P "City centre studio."',
    '                P "Riverside studio."',
    "            END",
    "        END",
    "        SECTION",
    '            VIDEO "tour.mp4" LIGHTBOX',
    '                POSTER "tour.jpg"',
    '                TITLE "Gym tour"',
    "            END",
    '            FORM "Start now"',
    '                ACTION "https://example.com/hook"',
    "                STEPS TRUE",
    '                STEP "Your goals"',
    "                    INPUT",
    '                        TYPE "PILLS"',
    '                        NAME "Goals"',
    '                        OPTIONS "Strength|Fitness|Weight loss"',
    "                        REQUIRED TRUE",
    "                    END",
    "                END",
    '                STEP "Your details"',
    "                    INPUT",
    '                        TYPE "TEXT"',
    '                        NAME "Full Name"',
    "                        REQUIRED TRUE",
    "                    END",
    "                    BUTTON",
    '                        TEXT "Send"',
    '                        ACTION "SUBMIT_FORM"',
    "                    END",
    "                END",
    "            END",
    "        END",
    "        CONSENT",
    '            PRIVACYURL "https://example.com/privacy"',
    "        END",
    '        BACKTOTOP "Back to top"',
  ].join("\n"),
  '    ANALYTICS "G-TEST123"',
);

describe("fitlab pack compiles + verifies on both targets", () => {
  it("compiles the gym page and verify passes (html + canvas)", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(GYM, { target });
      const errors = result.diagnostics.filter((d) => d.severity === "error");
      expect(errors, `${target}: ${JSON.stringify(errors)}`).toEqual([]);
      expect(result.html, target).not.toBeNull();
      const report = verifyDocument(result.html as string);
      const failing = report.claims.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
      expect(report.ok, `${target}: ${failing.join(" | ")}`).toBe(true);
    }
  });

  it("records every fitlab kind in the proof interactions claim", () => {
    const result = compile(GYM, { target: "html" });
    const kinds = result.proof?.interactions?.kinds ?? [];
    for (const kind of ["counter", "wizard", "consent", "backtotop", "steps", "mosaic", "hover", "videobg", "lightbox", "autotabs", "peek", "sticky", "modal"]) {
      expect(kinds, kind).toContain(kind);
    }
  });
});

describe("fitlab HTML behaviour", () => {
  const html = compile(GYM, { target: "html" }).html as string;

  it("counter shows the final formatted value in HTML", () => {
    expect(html).toContain("9.7/10");
    expect(html).toContain("1,200+");
    expect(html).toContain('data-kelik-counter');
  });

  it("wizard renders steps, progress, pills and nav buttons", () => {
    expect(html).toContain('data-kelik-wizard="1"');
    expect(html).toContain("Step 1 of 2");
    expect(html).toContain("<legend>Your goals</legend>");
    expect(html).toContain('class="k-pills"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("Previous");
    expect(html).toContain("Next");
  });

  it("video hero has poster, muted loop and reduced-motion fallback", () => {
    expect(html).toContain("k-vbg-poster");
    expect(html).toContain('src="hero.mp4"');
    expect(html).toContain("autoplay muted loop playsinline");
    expect(html).toContain("prefers-reduced-motion");
  });

  it("lightbox renders a dialog player with poster + play control", () => {
    expect(html).toContain("data-kelik-lightbox");
    expect(html).toContain("Play video: Gym tour");
  });

  it("peek carousel is finite with disabled-arrow handling", () => {
    expect(html).toContain('data-kelik-peek="1"');
    expect(html).toContain('data-wrap="0"');
    expect(html).toContain("car-peek");
  });

  it("auto tabs carry the interval + progress line", () => {
    expect(html).toContain('data-auto="4000"');
    expect(html).toContain("k-tab-progress");
  });

  it("sticky split wraps first column sticky, rest flowing", () => {
    expect(html).toContain('data-kelik-split="1"');
    expect(html).toContain("k-split-sticky");
    expect(html).toContain("k-split-flow");
  });

  it("hover card overlay is present and touch-visible in CSS", () => {
    expect(html).toContain('data-kelik-hover="1"');
    expect(html).toContain("k-hover-overlay");
    expect(html).toContain("hover:none");
  });

  it("consent gates analytics behind kelikLoadAnalytics", () => {
    expect(html).toContain("data-kelik-consent");
    expect(html).toContain("kelikLoadAnalytics");
    expect(html).toContain("Privacy policy");
    expect(html).toContain("G-TEST123");
  });

  it("back-to-top links to #top and body carries the anchor", () => {
    expect(html).toContain('href="#top"');
    expect(html).toContain('id="top"');
  });

  it("mega menu renders Menu/Close controls and columns", () => {
    const mega = compile(
      page(
        [
          "        HEADER",
          "            NAV MEGA",
          "                DIV",
          '                    H3 "Pages"',
          "                    LINK",
          '                        TEXT "Home"',
          '                        URL "index.html"',
          "                    END",
          "                END",
          "                DIV FEATURED",
          '                    H3 "Featured"',
          '                    P "Start here."',
          "                END",
          "            END",
          "        END",
          '        H1 "Mega"',
        ].join("\n"),
      ),
      { target: "html" },
    );
    expect(mega.html).not.toBeNull();
    expect(mega.html).toContain("data-kelik-mega");
    expect(mega.html).toContain("Close menu");
    expect(mega.html).toContain("k-mega-featured");
    expect(verifyDocument(mega.html as string).ok).toBe(true);
  });
});

describe("fitlab diagnostics (KL3109–KL3120)", () => {
  const cases: [string, string][] = [
    ["KL3109", '        COUNTER "abc"'],
    ["KL3110", '        SECTION\n            VIDEOBYTES "12"\n            H1 "Hi"\n        END'],
    ["KL3112", '        TABS AUTO "500"\n            TAB "A"\n                P "x"\n            END\n        END'],
    ["KL3113", '        FORM "F"\n            STEPS TRUE\n            STEP "Only"\n                INPUT\n                    TYPE "TEXT"\n                    NAME "N"\n                END\n                BUTTON\n                    TEXT "Send"\n                    ACTION "SUBMIT_FORM"\n                END\n            END\n        END'],
    ["KL3114", '        DIV MEGA\n            P "x"\n        END'],
    ["KL3115", '        SECTION STICKY\n            P "only child"\n        END'],
    ["KL3116", '        CONSENT\n        END\n        CONSENT\n        END'],
    ["KL3117", "        STEPS\n        END"],
    ["KL3118", '        DIV HOVERREVEAL\n            P "no overlay"\n        END'],
    ["KL3119", '        DIV PEEK\n            P "x"\n        END'],
    ["KL3120", '        SECTION\n            EFFECT REVEAL WORDS\n        END'],
  ];
  for (const [code, body] of cases) {
    it(`reports ${code}`, () => {
      const result = compile(page(body), { target: "html" });
      expect(result.diagnostics.some((d) => d.code === code), JSON.stringify(result.diagnostics)).toBe(true);
    });
  }

  it("warns over the 6 MB video budget (KL3111)", () => {
    const result = compile(
      page('        SECTION\n            VIDEOBG "big.mp4"\n            VIDEOBYTES "9000000"\n            H1 "Hi"\n        END'),
      { target: "html" },
    );
    expect(result.diagnostics.some((d) => d.code === "KL3111" && d.severity === "warning")).toBe(true);
  });
});

describe("fitlab canvas mirror + focus order", () => {
  it("scene tokens cover counters, steps, mosaic, consent and wizard", () => {
    const parsed = parse(GYM);
    expect(parsed.ast).not.toBeNull();
    const scene = buildScene(parsed.ast as never);
    const tokens = sceneVisibleTokens(scene);
    for (const token of ["9.7/10", "1,200+", "Member rating", "Book a tour", "Strength", "Step 1 of 2", "Your goals", "Back to top", "Play video: Gym tour"]) {
      expect(tokens, token).toContain(token);
    }
    const focus = focusOrder(scene).map((f) => f.label);
    for (const label of ["Strength", "Accept", "Refuse", "Back to top", "Previous", "Next"]) {
      expect(focus, label).toContain(label);
    }
  });
});

describe("fitlab engine brief", () => {
  const brief = {
    name: "Forge Fitness",
    type: "generic-business",
    location: { city: "Leeds", areas: ["Leeds", "York", "Harrogate"] },
    contact: { phone: "0113 496 0000", email: "hi@forge.example" },
    services: [
      { name: "Strength coaching", price: "£40 per session", description: "Barbell coaching in small groups." },
      { name: "Cardio club", price: "£25 per month", description: "Engine-building classes." },
    ],
    photos: [
      { src: "assets/gym1.jpg", alt: "Strength area" },
      { src: "assets/gym2.jpg", alt: "Cardio area" },
    ],
    analytics: "G-FORGE123",
    features: {
      videoHero: { src: "assets/hero.mp4", poster: "assets/hero.jpg", bytes: 2400000 },
      counters: [{ value: "9.7", suffix: "/10", label: "Member rating" }],
      peekCarousel: true,
      modals: true,
      autoTabs: true,
      wizard: true,
      stickyLocations: true,
      consent: true,
      backToTop: true,
      steps: true,
      mosaic: true,
      hoverCards: true,
      megaMenu: true,
      videoLightbox: true,
    },
  };

  it("validates features (KB1020)", () => {
    expect(validateBrief(brief, ["generic-business"]).ok).toBe(true);
    const bad = validateBrief(
      { ...brief, features: { counters: [{ value: "lots" }] } },
      ["generic-business"],
    );
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.some((d) => d.code === "KB1020")).toBe(true);
  });

  it("generates the full pack across pages", () => {
    const generated = generateSite(brief);
    expect(generated.ok).toBe(true);
    const home = generated.files["index.kelik"] as string;
    const services = generated.files["services.kelik"] as string;
    const contact = generated.files["contact.kelik"] as string;
    const layout = generated.files["layouts/main.kelik"] as string;
    expect(home).toContain("VIDEOBG");
    expect(home).toContain('COUNTER "9.7"');
    expect(home).toContain("CAROUSEL");
    expect(home).toContain("PEEK TRUE");
    expect(home).toContain("MODAL");
    expect(home).toContain("STEPS");
    expect(home).toContain("SECTION STICKY");
    expect(home).toContain("LIGHTBOX TRUE");
    expect(services).toContain('AUTO "5000"');
    expect(services).toContain("MOSAIC");
    expect(contact).toContain("STEPS TRUE");
    expect(contact).toContain('TYPE "PILLS"');
    expect(layout).toContain("MEGA TRUE");
    expect(layout).toContain("CONSENT");
    expect(layout).toContain("BACKTOTOP");
  });
});
