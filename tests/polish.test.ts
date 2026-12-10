/**
 * Spec 3.8 polish pass (live-site feedback, 2026-12-10):
 * - Focus indicators are keyboard-only by default in both
 *   targets: pointer/mouse/touch activation paints no outline
 *   or border; Tab keeps the ring (WCAG 2.4.7). FOCUSRING
 *   "always" opts back into an always-visible ring.
 * - Wrap-mode carousels animate next/previous (450ms ease-out)
 *   instead of jumping instantly; reduced motion stays instant.
 * - The canvas Reader toggle is not a floating button: visually
 *   hidden until keyboard focus or while Reader view is active.
 * - Sticky-header text is filled, not stroke-only (the STICKY
 *   style flag must not leak into the text-stroke channel).
 */

import { describe, expect, it } from "vitest";
import * as vm from "node:vm";

import { compile } from "../src/compiler.js";

function page(body: string, style = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    ...(style ? ["STYLE", style, "END STYLE"] : []),
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function htmlOf(source: string, target: "html" | "canvas"): string {
  const result = compile(source, { target });
  expect(result.html, JSON.stringify(result.diagnostics)).not.toBeNull();
  return result.html as string;
}

const BUTTON_PAGE = page(
  [
    "    MAIN",
    '        H1 "Hi"',
    "        BUTTON",
    '            TEXT "Go"',
    '            ACTION "OPEN_CONTACT"',
    "        END",
    "    END",
  ].join("\n"),
);

const CAROUSEL_PAGE = page(
  [
    "    MAIN",
    '        H1 "Passes"',
    "        CAROUSEL",
    "            SLIDE",
    '                SOURCE "a.jpg"',
    '                ALT "A"',
    '                CAPTION "A — pass"',
    "            END",
    "            SLIDE",
    '                SOURCE "b.jpg"',
    '                ALT "B"',
    '                CAPTION "B — pass"',
    "            END",
    "            SLIDE",
    '                SOURCE "c.jpg"',
    '                ALT "C"',
    '                CAPTION "C — pass"',
    "            END",
    "        END",
    "    END",
  ].join("\n"),
);

const STICKY_PAGE = page(
  [
    "    HEADER",
    '        STICKY "true"',
    '        BACKGROUND "#0b1e3a"',
    '        H2 "WH Driving School"',
    "    END",
    "    MAIN",
    '        H1 "Learn"',
    '        P "Body"',
    "    END",
  ].join("\n"),
);

describe("focus modality (3.8 polish)", () => {
  it("HTML: pointer focus paints no outline, keyboard keeps the ring", () => {
    const html = htmlOf(BUTTON_PAGE, "html");
    expect(html).toContain(":focus:not(:focus-visible){outline:none}");
    expect(html).toContain("-webkit-tap-highlight-color:transparent");
    expect(html).toContain(":focus-visible{outline:3px solid #1B5FD9");
  });

  it("HTML: FOCUSRING always emits :focus instead of :focus-visible", () => {
    const styled = page(
      [
        "    MAIN",
        '        H1 "Hi"',
        "        BUTTON",
        '            TEXT "Go"',
        '            ACTION "OPEN_CONTACT"',
        '            FOCUSCOLOR "#ff0000"',
        '            FOCUSRING "always"',
        "        END",
        "    END",
      ].join("\n"),
    );
    const html = htmlOf(styled, "html");
    expect(html).toContain(":focus{outline:3px solid #ff0000");
  });

  it("HTML: FOCUSCOLOR alone stays keyboard-only", () => {
    const styled = page(
      [
        "    MAIN",
        '        H1 "Hi"',
        "        BUTTON",
        '            TEXT "Go"',
        '            ACTION "OPEN_CONTACT"',
        '            FOCUSCOLOR "#ff0000"',
        "        END",
        "    END",
      ].join("\n"),
    );
    const html = htmlOf(styled, "html");
    expect(html).toContain(":focus-visible{outline:3px solid #ff0000");
    expect(html).not.toContain("button:focus{outline:3px solid #ff0000");
  });

  it("canvas: ring is gated on keyboard modality, pointer clears it", () => {
    const html = htmlOf(BUTTON_PAGE, "canvas");
    expect(html).toContain("FVMOD");
    expect(html).toContain("(FVMOD||(hits[focusIdx]&&hits[focusIdx].n&&hits[focusIdx].n.focA))");
    expect(html).toContain("FVMOD=0");
    expect(html).toContain("if(e.key==='Tab')FVMOD=1");
    expect(html).toContain(":focus:not(:focus-visible){outline:none}");
    expect(html).toContain("-webkit-tap-highlight-color:transparent");
  });

  it("canvas: FOCUSRING always marks the node focA", () => {
    const styled = page(
      [
        "    MAIN",
        '        H1 "Hi"',
        "        BUTTON",
        '            TEXT "Go"',
        '            ACTION "OPEN_CONTACT"',
        '            FOCUSRING "always"',
        "        END",
        "    END",
      ].join("\n"),
    );
    const html = htmlOf(styled, "canvas");
    expect(html).toContain('"focA":1');
  });
});

describe("reader toggle (3.8 polish)", () => {
  it("canvas: toggle is visually hidden until keyboard focus or reader mode", () => {
    const html = htmlOf(BUTTON_PAGE, "canvas");
    const base = html.match(/#kelik-reader\{(position:absolute[^}]*)\}/);
    expect(base).not.toBeNull();
    expect(base?.[1]).toContain("clip:rect(0 0 0 0)");
    expect(base?.[1]).not.toContain("position:fixed");
    expect(html).toContain("#kelik-reader:focus-visible");
    expect(html).toContain("body.kelik-reader #kelik-reader");
    // The accessibility fallback itself remains.
    expect(html).toContain('id="kelik-reader"');
    expect(html).toContain('class="kelik-mirror"');
  });
});

describe("carousel animation (3.8 polish)", () => {
  it("canvas runtime animates wrap carousels with an ease-out transform", () => {
    const html = htmlOf(CAROUSEL_PAGE, "canvas");
    expect(html).toContain("function carAnim(");
    expect(html).toContain("wrap:1");
    expect(html).toContain("easeOC");
    expect(html).toContain("carGo(c.n,1)");
  });

  it("HTML carousel keeps smooth scrolling", () => {
    const html = htmlOf(CAROUSEL_PAGE, "html");
    expect(html).toContain("scroll-behavior:smooth");
  });

  it("structured-caption carousel verifies on the HTML target", async () => {
    const { verifyDocument } = await import("../src/verify.js");
    const structured = page(
      [
        "    MAIN",
        '        H1 "Passes"',
        "        CAROUSEL",
        "            SLIDE",
        '                SOURCE "a.jpg"',
        '                ALT "A"',
        '                NAME "Jobin"',
        '                RESULT "Passed in Leighton Buzzard"',
        '                DATE "1 Dec 2026"',
        '                TAG "Only 2 minors"',
        "            END",
        "        END",
        "    END",
      ].join("\n"),
    );
    const report = verifyDocument(htmlOf(structured, "html"));
    expect(report.claims.filter((c) => !c.ok)).toEqual([]);
    expect(report.ok).toBe(true);
  });
});

describe("sticky header text (3.8 polish)", () => {
  it("runtime reads the stroke channel from tstk, never the sticky flag", () => {
    const html = htmlOf(STICKY_PAGE, "canvas");
    expect(html).toContain("if(st.tstk)STK=st.tstk");
    expect(html).not.toContain("if(st.stk)STK");
  });

  it("sticky brand text is drawn filled (no stroke-only text items)", () => {
    const html = htmlOf(STICKY_PAGE, "canvas");
    const sandbox = runCanvas(html);
    const brand = sandbox.__kelik
      .items()
      .find(
        (it: any) =>
          it.k === "tx" && (it.lines ?? []).some((l: any) => String(l.s ?? "").includes("WH Driving")),
      );
    expect(brand, "brand text item should exist").toBeDefined();
    expect(brand.stk).toBeUndefined();
    expect(brand.color).toBeDefined();
    expect(String(brand.color).toLowerCase()).not.toBe("#0b1e3a");
  });
});

function runCanvas(html: string): any {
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
    mainCanvas,
    overlayCanvas,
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
      documentElement: { clientWidth: 1300, clientHeight: 900 },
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
  return sandbox;
}
