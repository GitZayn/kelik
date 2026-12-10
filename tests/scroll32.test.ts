/**
 * Spec 3.2: native-scroll canvas runtime.
 *
 * The canvas used to fake scrolling (wheel/touchmove preventDefault +
 * a scrollY variable + full-scene redraw per frame). 3.2 scrolls the
 * real document: a fixed viewport canvas draws only the visible
 * slice (culled), sticky header / CALLBAR live on a separate overlay
 * canvas, touch uses touch-action: pan-y with a pointer direction
 * lock for carousels, the backing store is capped at DPR 3, SVG
 * images are supersampled for WebKit, and fixed-height boxes centre
 * their content instead of growing past their HEIGHT.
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

function canvasHtml(source: string): string {
  const result = compile(source, { target: "canvas" });
  expect(result.html).not.toBeNull();
  return result.html as string;
}

function runtimeJs(html: string): string {
  const match = html.match(/<script>var S=([\s\S]*?)<\/script>/);
  expect(match).not.toBeNull();
  return (match as RegExpMatchArray)[1] as string;
}

function extractFn(js: string, name: string): (...args: number[]) => number {
  const match = js.match(new RegExp(`function ${name}\\([^)]*\\)\\{[^}]+\\}`));
  expect(match, `runtime should define ${name}`).not.toBeNull();
  // Test-only eval of a pure helper extracted from generated output.
  return new Function(`${(match as RegExpMatchArray)[0]};return ${name};`)() as (
    ...args: number[]
  ) => number;
}

const STICKY_PAGE = page(
  [
    "    HEADER",
    '        STICKY "true"',
    '        H1 "Brand"',
    "        NAV",
    "            LINK",
    '                TEXT "Home"',
    '                URL "/"',
    "            END",
    "        END",
    "    END",
    '    H2 "Section"',
    '    P "Body text."',
  ].join("\n"),
);

const CAROUSEL_PAGE = page(
  [
    "    CAROUSEL",
    "        SLIDE",
    '            SOURCE "assets/one.jpg"',
    '            ALT "First slide photo"',
    '            CAPTION "One"',
    "        END",
    "        SLIDE",
    '            SOURCE "assets/two.jpg"',
    '            ALT "Second slide photo"',
    '            CAPTION "Two"',
    "        END",
    "    END",
  ].join("\n"),
);

const TALL_PAGE = page(
  Array.from({ length: 60 }, (_, i) => `    P "Paragraph number ${i} with enough text to take a line."`).join("\n"),
);

const CHIP_PAGE = page(
  [
    "    DIV",
    '        WIDTH "52px"',
    '        HEIGHT "52px"',
    '        BACKGROUND "#123456"',
    '        PADDING "13px"',
    "        IMAGE",
    '            SOURCE "assets/grad.svg"',
    '            ALT "Graduation cap"',
    '            WIDTH "26px"',
    "        END",
    "    END",
    '    P "After the chip."',
  ].join("\n"),
);

interface Sandbox {
  items: Array<Record<string, any>>;
  hits: Array<Record<string, any>>;
  STATS: { draws: number; scrollDraws: number; mainItems: number; overlayItems: number };
  HDRH: number;
  SY: number;
  contentH: number;
  drawMain(): void;
  scrollY: number;
  __kh: string;
  mainCanvas: { width: number; height: number; style: Record<string, string> };
  overlayCanvas: { width: number; height: number; style: Record<string, string> };
}

function runCanvas(html: string, width: number, height = 844, dpr = 2): Sandbox {
  const script = runtimeJs(html);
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
  const reader: any = {
    addEventListener() {},
    setAttribute() {},
    textContent: "",
    focus() {},
  };
  const sandbox: any = {
    console,
    devicePixelRatio: dpr,
    innerHeight: height,
    scrollY: 0,
    __kh: "",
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
      documentElement: { clientWidth: width, clientHeight: height },
      body: {
        classList: { toggle() {}, contains: () => false },
        style: {
          setProperty(name: string, value: string) {
            if (name === "--kh") sandbox.__kh = value;
          },
        },
      },
      createElement() {
        return { style: {}, addEventListener() {}, focus() {}, paused: true, readyState: 0, width: 0, height: 0, getContext: () => makeCtx() };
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
  return sandbox as Sandbox;
}

describe("spec 3.2 native scroll runtime", () => {
  it("dprCap caps the backing-store scale at 3 and floors at 1", () => {
    const dprCap = extractFn(runtimeJs(canvasHtml(page('    P "Hi"'))), "dprCap");
    expect(dprCap(1)).toBe(1);
    expect(dprCap(2)).toBe(2);
    expect(dprCap(2.625)).toBe(2.625);
    expect(dprCap(3)).toBe(3);
    expect(dprCap(4)).toBe(3);
    expect(dprCap(0)).toBe(1);
    expect(dprCap(undefined as unknown as number)).toBe(1);
  });

  it("dirLock captures horizontal drags and releases vertical ones", () => {
    const dirLock = extractFn(runtimeJs(canvasHtml(CAROUSEL_PAGE)), "dirLock");
    expect(dirLock(3, 3)).toBe(0); // below the 8px decision threshold
    expect(dirLock(20, 5)).toBe(1); // predominantly horizontal: capture
    expect(dirLock(-30, 2)).toBe(1);
    expect(dirLock(5, 20)).toBe(-1); // predominantly vertical: release to scroll
    expect(dirLock(0, 9)).toBe(-1);
  });

  it("shell uses native scroll: pan-y, body::after spacer, no touchmove hijack", () => {
    const html = canvasHtml(page('    P "Hi"'));
    expect(html).toContain("#z{touch-action:pan-y}");
    expect(html).toContain("body::after{content:'';display:block;height:var(--kh,0)}");
    expect(html).toContain("overflow-anchor:none");
    expect(html).not.toContain("html,body{margin:0;padding:0;overflow:hidden}");
    const js = runtimeJs(html);
    expect(js).not.toContain("touchmove");
    expect(js).not.toContain("'wheel'");
    expect(js).toContain("addEventListener('scroll',scheduleDraw,{passive:true})");
    expect(js).toContain("setProperty('--kh',contentH+'px')");
  });

  it("overlay canvas is emitted only when a sticky header or callbar exists", () => {
    expect(canvasHtml(STICKY_PAGE)).toContain('<canvas id="zo"');
    expect(canvasHtml(page('    P "Hi"'))).not.toContain('id="zo"');
  });

  it("sizes the backing store by capped DPR and publishes the scroll height", () => {
    const sandbox = runCanvas(canvasHtml(STICKY_PAGE), 390, 844, 2);
    expect(sandbox.mainCanvas.width).toBe(780);
    expect(sandbox.mainCanvas.height).toBe(1688);
    expect(sandbox.mainCanvas.style.width).toBe("390px");
    expect(sandbox.__kh).toBe(`${sandbox.contentH}px`);
    expect(sandbox.HDRH).toBeGreaterThan(0);
    expect(sandbox.STATS.overlayItems).toBeGreaterThan(0);
  });

  it("culls off-viewport items and follows window.scrollY", () => {
    const sandbox = runCanvas(canvasHtml(TALL_PAGE), 390, 844, 2);
    const total = sandbox.items.length;
    expect(total).toBeGreaterThan(40);
    expect(sandbox.STATS.mainItems).toBeLessThan(total);
    sandbox.scrollY = 2000;
    sandbox.drawMain();
    expect(sandbox.SY).toBe(2000);
    expect(sandbox.STATS.mainItems).toBeLessThan(total);
    expect(sandbox.STATS.mainItems).toBeGreaterThan(0);
  });

  it("fixed-height icon chip stays 52px tall with the icon centred", () => {
    const sandbox = runCanvas(canvasHtml(CHIP_PAGE), 390, 844, 2);
    const band = sandbox.items.find((item) => item.k === "band" && item.bg === "#123456");
    expect(band).toBeDefined();
    expect(band?.h).toBe(52);
    const img = sandbox.items.find((item) => item.k === "img");
    expect(img).toBeDefined();
    // 13px padding + 26px icon + 13px padding = 52: icon top sits at +13.
    expect((img?.y ?? 0) - (band?.y ?? 0)).toBe(13);
  });

  it("SVG images are supersampled through a 512px blob rewrite", () => {
    const js = runtimeJs(canvasHtml(CHIP_PAGE));
    expect(js).toContain("createObjectURL");
    expect(js).toContain('width="512"');
    expect(js).toContain("_kw");
  });
});
