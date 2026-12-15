/**
 * MAK parity gaps: SECTION FULLBLEED "true", CAROUSEL
 * CONTROLS "overlay", LIST MARKER "traffic", and the header
 * social-NAV nowrap fix. Both targets must agree: HTML/CSS
 * carries the layout, the canvas scene + runtime draw it.
 */
import { describe, it, expect } from "vitest";
import * as vm from "node:vm";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";

function page(body: string, style = ""): string {
  return [
    'PAGE "MAK"',
    "HEAD",
    '    TITLE "MAK"',
    "END HEAD",
    ...(style ? ["STYLE", style, "END STYLE"] : []),
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const NAV_LINKS = ["Home", "Lessons", "Prices", "Areas", "Reviews", "Contact"]
  .map(
    (label) =>
      [
        "            LINK",
        `                TEXT "${label}"`,
        `                URL "/${label.toLowerCase()}"`,
        "            END",
      ].join("\n"),
  )
  .join("\n");

const SOCIAL_LINKS = ["facebook", "instagram", "whatsapp", "tiktok"]
  .map(
    (name) =>
      [
        "            LINK",
        `                TEXT "${name}"`,
        `                ICON "${name}"`,
        "                ICONONLY TRUE",
        `                URL "https://${name}.com/"`,
        "            END",
      ].join("\n"),
  )
  .join("\n");

const MAK = page(
  [
    "    HEADER",
    '        BACKGROUND "#0a1633"',
    '        COLOR "#ffffff"',
    '        H1 "MAK Driving"',
    "        NAV",
    NAV_LINKS,
    SOCIAL_LINKS,
    "        END",
    "    END",
    "    MAIN",
    "        SECTION",
    '            H2 "Why choose us"',
    "            LIST",
    '                MARKER "traffic"',
    '                ITEM "Patient, friendly instructors"',
    '                ITEM "High first-time pass rate"',
    '                ITEM "Lessons seven days a week"',
    '                ITEM "Free theory support"',
    "            END",
    "        END",
    // Nested inside MAIN's flow but wrapped in a DIV column:
    // FULLBLEED must still break out to the viewport width.
    "        DIV",
    "            SECTION",
    '                FULLBLEED "true"',
    '                BACKGROUND "#0a1633"',
    '                COLOR "#ffffff"',
    '                PADDING "64px 0"',
    '                H2 "Recent passes"',
    "                CAROUSEL",
    '                    CONTROLS "overlay"',
    "                    SLIDE",
    '                        SOURCE "pass1.jpg"',
    '                        ALT "First pass"',
    '                        CAPTION "Aisha — Passed"',
    "                    END",
    "                    SLIDE",
    '                        SOURCE "pass2.jpg"',
    '                        ALT "Second pass"',
    '                        CAPTION "Bilal — Passed"',
    "                    END",
    "                END",
    "            END",
    "        END",
    // PADDING "0" opens the inner content edge-to-edge too.
    "        SECTION",
    '            FULLBLEED "true"',
    '            PADDING "0"',
    '            H2 "Edge to edge"',
    "        END",
    "    END",
    "",
  ].join("\n"),
  ['    WIDTH "1140px"', '    GUTTER "20px"'].join("\n"),
);

function errorsOf(source: string): string[] {
  return compile(source).diagnostics
    .filter((d) => d.severity === "error")
    .map((d) => d.code);
}

describe("MAK parity gaps compile + verify on both targets", () => {
  it("compiles and verify passes (html + canvas)", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(MAK, { target });
      const errors = result.diagnostics.filter((d) => d.severity === "error");
      expect(errors, `${target}: ${JSON.stringify(errors)}`).toEqual([]);
      expect(result.html, target).not.toBeNull();
      const report = verifyDocument(result.html as string);
      const failing = report.claims.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
      expect(report.ok, `${target}: ${failing.join(" | ")}`).toBe(true);
    }
  });

  it("bare SECTION FULLBLEED parses like FULLBLEED \"true\"", () => {
    const src = page(
      ["    SECTION FULLBLEED", '        H2 "Hi"', "    END"].join("\n"),
    );
    expect(errorsOf(src)).toEqual([]);
    expect(compile(src).html).toContain("k-fullbleed");
  });
});

describe("SECTION FULLBLEED (html)", () => {
  const html = compile(MAK, { target: "html" }).html as string;

  it("spans the viewport width, ignoring the 1180 container", () => {
    expect(html).toContain("k-fullbleed");
    expect(html).toContain('data-kelik-fullbleed="1"');
    expect(html).toMatch(
      /section\.k-fullbleed\{[^}]*width:100vw[^}]*margin-left:calc\(50% - 50vw\)[^}]*margin-right:calc\(50% - 50vw\)/,
    );
    // 1140 + 2*20 gutter = the 1180 container it breaks out of.
    expect(html).toContain(".wrap{max-width:1180px");
    // 100vw includes the scrollbar: clip horizontal overflow.
    expect(html).toContain("overflow-x:clip");
  });

  it("keeps inner content constrained, unless PADDING is 0", () => {
    // PADDING "64px 0" section: plain .wrap inner.
    expect(html).toMatch(/k-fullbleed[^>]*><div class="wrap"><h2>Recent passes<\/h2>/);
    // PADDING "0" section: inner opened edge-to-edge.
    expect(html).toMatch(/k-fullbleed[^>]*><div class="wrap k-fullbleed-open"><h2>Edge to edge<\/h2>/);
    expect(html).toMatch(
      /section\.k-fullbleed>\.wrap\.k-fullbleed-open\{[^}]*max-width:none[^}]*padding-left:0[^}]*padding-right:0/,
    );
  });
});

describe("CAROUSEL CONTROLS (html)", () => {
  const html = compile(MAK, { target: "html" }).html as string;

  it("overlay puts arrows + dots absolutely over the slides", () => {
    expect(html).toContain("car-overlay");
    expect(html).toContain('data-kelik-controls="overlay"');
    expect(html).toMatch(/\.car-overlay\{[^}]*position:relative/);
    expect(html).toMatch(
      /\.car-overlay \.car-ctl\{[^}]*position:absolute[^}]*inset:0[^}]*pointer-events:none/,
    );
    expect(html).toMatch(/\.car-overlay \.car-dots\{[^}]*align-self:flex-end/);
    expect(html).toMatch(/\.car-overlay \.car-track\{[^}]*padding-bottom:0/);
  });

  it("default (and explicit below) keeps controls under the slides", () => {
    for (const controls of ["", '                    CONTROLS "below"\n']) {
      const src = page(
        [
          "    CAROUSEL",
          ...(controls ? [controls.trimEnd()] : []),
          "        SLIDE",
          '            SOURCE "a.jpg"',
          '            ALT "A"',
          "        END",
          "    END",
        ].join("\n"),
      );
      const out = compile(src).html as string;
      expect(out).not.toContain("car-overlay");
      expect(out).toContain('class="car-ctl"');
    }
  });
});

describe("LIST MARKER traffic (html)", () => {
  const html = compile(MAK, { target: "html" }).html as string;

  it("draws dot markers cycling red/amber/green", () => {
    expect(html).toMatch(/li::before\{[^}]*border-radius:50%[^}]*background:#e8262f/);
    expect(html).toMatch(/li:nth-child\(3n\+2\)::before\{background:#f5a623\}/);
    expect(html).toMatch(/li:nth-child\(3n\)::before\{background:#1faa55\}/);
    expect(html).toContain("Patient, friendly instructors");
  });
});

describe("header social NAV nowrap (html)", () => {
  const html = compile(MAK, { target: "html" }).html as string;

  it("header row stays one line; nav wraps instead of truncating", () => {
    expect(html).toMatch(/header \.wrap\{[^}]*display:flex[^}]*flex-wrap:nowrap/);
    expect(html).toMatch(/header \.wrap>\*\{min-width:0\}/);
    // Nav links wrap to a second line rather than clipping long
    // labels ("Manua…") on many-page sites.
    expect(html).toMatch(
      /header nav\{[^}]*display:flex[^}]*flex-wrap:wrap[^}]*overflow-x:visible/,
    );
    expect(html).toMatch(/header nav a\{[^}]*flex:none[^}]*white-space:nowrap/);
    // Social links grouped in a header DIV get the same treatment.
    expect(html).toContain("header .wrap>div:has(>nav a .k-soc)");
    // Social nav never clips its first icon (Facebook).
    expect(html).toContain("header nav:has(a .k-soc){overflow-x:visible;justify-content:flex-end}");
    // Fullbleed-open beats a site-wide .wrap max-width override.
    expect(html).toContain("section.k-fullbleed>.wrap.k-fullbleed-open{max-width:none !important");
    // Mobile still wraps into the burger panel.
    expect(html).toContain("@media(max-width:760px){.k-mnav-b{");
    expect(html).toContain("header .wrap{flex-wrap:wrap;gap:6px 8px}");
  });
});

describe("semantic placement + enum checks", () => {
  it("FULLBLEED off SECTION is KL3181", () => {
    const src = page(["    DIV", '        FULLBLEED "true"', '        P "x"', "    END"].join("\n"));
    expect(errorsOf(src)).toContain("KL3181");
  });

  it("CONTROLS off CAROUSEL is KL3182", () => {
    const src = page(["    DIV", '        CONTROLS "overlay"', '        P "x"', "    END"].join("\n"));
    expect(errorsOf(src)).toContain("KL3182");
  });

  it("invalid values are KL3010 enum errors", () => {
    const badControls = page(
      [
        "    CAROUSEL",
        '        CONTROLS "side"',
        "        SLIDE",
        '            SOURCE "a.jpg"',
        '            ALT "A"',
        "        END",
        "    END",
      ].join("\n"),
    );
    expect(errorsOf(badControls)).toContain("KL3010");
    const badMarker = page(
      ["    LIST", '        MARKER "star"', '        ITEM "x"', "    END"].join("\n"),
    );
    expect(errorsOf(badMarker)).toContain("KL3010");
    const badFullbleed = page(
      ["    SECTION", '        FULLBLEED "yes"', '        H2 "x"', "    END"].join("\n"),
    );
    expect(errorsOf(badFullbleed)).toContain("KL3010");
  });
});

/** Minimal canvas-runtime harness (same shape as scroll32.test.ts). */
function runCanvas(html: string, width: number): { items: Array<Record<string, any>> } {
  const match = html.match(/<script>var S=([\s\S]*?)<\/script>/);
  expect(match).not.toBeNull();
  const script = (match as RegExpMatchArray)[1] as string;
  const makeCtx = (): any => ({
    font: "16px sans-serif",
    letterSpacing: "0px",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    textBaseline: "top",
    measureText(text: string) {
      const size = Number((String(this.font).match(/([0-9.]+)px/) ?? [])[1] ?? 16);
      return { width: String(text).length * size * 0.52 };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    clearRect() {},
    fillRect() {},
    fillText() {},
    strokeText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    arc() {},
    closePath() {},
    rect() {},
    clip() {},
    save() {},
    restore() {},
    fill() {},
    stroke() {},
    strokeRect() {},
    drawImage() {},
    setLineDash() {},
  });
  const makeCanvas = (): any => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => makeCtx(),
    addEventListener() {},
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  const mainCanvas = makeCanvas();
  const overlayCanvas = makeCanvas();
  const reader: any = { addEventListener() {}, setAttribute() {}, textContent: "", focus() {} };
  const sandbox: any = {
    console,
    devicePixelRatio: 2,
    innerHeight: 900,
    scrollY: 0,
    addEventListener() {},
    scrollTo(_x: number, y: number) {
      sandbox.scrollY = y;
    },
    document: {
      getElementById(id: string) {
        if (id === "z") return mainCanvas;
        if (id === "zo") return overlayCanvas;
        return reader;
      },
      documentElement: { clientWidth: width, clientHeight: 900 },
      body: {
        classList: { toggle() {}, contains: () => false },
        style: { setProperty() {} },
      },
      createElement() {
        return {
          style: {},
          addEventListener() {},
          focus() {},
          paused: true,
          readyState: 0,
          width: 0,
          height: 0,
          getContext: () => makeCtx(),
        };
      },
    },
    location: { hash: "", assign() {} },
    Image: class {
      naturalWidth = 24;
      naturalHeight = 24;
    },
    setInterval: () => 0,
    requestAnimationFrame: () => 0,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`var S=${script}`, sandbox);
  return sandbox as { items: Array<Record<string, any>> };
}

describe("canvas mirror honesty", () => {
  const html = compile(MAK, { target: "canvas" }).html as string;

  it("scene carries fb / ctl / traffic marker", () => {
    expect(html).toContain('"fb":1');
    expect(html).toContain('"ctl":"overlay"');
    expect(html).toContain('"marker":"traffic"');
    // Mirror keeps the same visible text.
    expect(html).toContain("Why choose us");
    expect(html).toContain("Recent passes");
  });

  it("runtime draws full-bleed band, traffic dots, overlay controls, one-line nav", () => {
    const { items } = runCanvas(html, 1280);

    // Full-bleed section band spans the whole viewport width.
    const bands = items.filter((it) => it.k === "band" || it.k === "bgimg");
    expect(bands.some((b) => b.x === 0 && b.w === 1280)).toBe(true);

    // Traffic dots cycle red -> amber -> green -> red.
    const dots = items.filter((it) => it.k === "tdot");
    expect(dots.map((d) => d.c)).toEqual(["#e8262f", "#f5a623", "#1faa55", "#e8262f"]);

    // Overlay arrows/dots sit on the slide card, not below it.
    const card = items.find((it) => it.k === "ccard");
    expect(card).toBeDefined();
    const btns = items.filter((it) => it.k === "cbtn");
    expect(btns.length).toBeGreaterThanOrEqual(2);
    for (const btn of btns.slice(0, 2)) {
      expect(btn.y).toBeGreaterThanOrEqual(card!.y);
      expect(btn.y + btn.h).toBeLessThanOrEqual(card!.y + card!.h);
    }
    const cdots = items.filter((it) => it.k === "cdot");
    expect(cdots.length).toBeGreaterThan(0);
    for (const dot of cdots) {
      expect(dot.y + dot.h).toBeLessThanOrEqual(card!.y + card!.h);
    }

    // Header nav links share one row (no 2x2 wrap).
    const navLinks = items.filter((it) => it.k === "a" && it.nav === 1);
    expect(navLinks.length).toBeGreaterThanOrEqual(6);
    const rows = new Set(navLinks.map((it) => Math.round(it.y)));
    expect(rows.size).toBe(1);
  });
});
