/**
 * Apex visual QA fixes: (1) reveal-on-scroll sections must never
 * stay blank (full-page screenshot / print / tall section / dead
 * observer), (2) the mobile sticky call bar must reserve its real
 * height (incl. safe area) and keep anchor targets / focused form
 * fields clear via scroll-padding.
 *
 * The reveal tests execute the actual shipped runtime script
 * (extracted from the compiled page) against a stub DOM, so they
 * pin behaviour, not just substrings.
 */

import { describe, expect, it } from "vitest";
import vm from "node:vm";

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

const REVEAL_PAGE = page(
  [
    "    SECTION",
    "        EFFECT REVEAL",
    '        H2 "First"',
    '        P "One"',
    "    END",
    "    SECTION",
    "        EFFECT REVEAL",
    '        H2 "Second"',
    '        P "Two"',
    "    END",
  ].join("\n"),
);

const CALLBAR_PAGE = page(
  [
    '    H2 "Enquire"',
    '    FORM "Enquire"',
    "        INPUT",
    '            TYPE "TEXT"',
    '            NAME "Full Name"',
    "        END",
    "    END",
    "    CALLBAR",
    "        LINK",
    '            TEXT "Call"',
    '            URL "tel:+441234567890"',
    "        END",
    "        LINK",
    '            TEXT "Enquire"',
    '            URL "contact.html"',
    "        END",
    "    END",
  ].join("\n"),
);

interface StubEl {
  classes: Set<string>;
  classList: {
    add: (c: string) => void;
    contains: (c: string) => boolean;
  };
  top: number;
  getBoundingClientRect: () => { top: number };
  closest: (sel: string) => StubEl | null;
}

function stubEl(top: number): StubEl {
  const el: StubEl = {
    classes: new Set<string>(),
    classList: {
      add: (c) => el.classes.add(c),
      contains: (c) => el.classes.has(c),
    },
    top,
    getBoundingClientRect: () => ({ top: el.top }),
    closest: (sel) => (sel === "[data-reveal]" ? el : null),
  };
  return el;
}

interface Harness {
  els: StubEl[];
  ioOptions: { threshold?: number; rootMargin?: string } | null;
  ioCallback: ((entries: { isIntersecting: boolean; target: StubEl }[]) => void) | null;
  timers: { fn: () => void; ms: number }[];
  windowListeners: Map<string, (() => void)[]>;
  documentListeners: Map<string, ((e: unknown) => void)[]>;
  setDocHeight: (h: number) => void;
  fireWindow: (type: string) => void;
  runTimers: (upToMs: number) => void;
}

function runRevealRuntime(
  html: string,
  opts: { tops: number[]; innerHeight?: number; docHeight?: number; reduced?: boolean; hasIO?: boolean },
): Harness {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const runtime = scripts.find((s) => s.includes("kRevealEls"));
  if (!runtime) throw new Error("reveal runtime not found in compiled page");

  const els = opts.tops.map(stubEl);
  const harness: Harness = {
    els,
    ioOptions: null,
    ioCallback: null,
    timers: [],
    windowListeners: new Map(),
    documentListeners: new Map(),
    setDocHeight: () => {},
    fireWindow: (type) => {
      for (const fn of harness.windowListeners.get(type) ?? []) fn();
    },
    runTimers: (upToMs) => {
      for (const t of harness.timers.filter((t) => t.ms <= upToMs)) t.fn();
    },
  };
  let docHeight = opts.docHeight ?? 4000;
  harness.setDocHeight = (h) => {
    docHeight = h;
  };

  const documentStub = {
    documentElement: {
      classList: { add: () => {} },
      clientHeight: opts.innerHeight ?? 844,
      get scrollHeight() {
        return docHeight;
      },
    },
    querySelectorAll: (sel: string) => (sel === "[data-reveal]" ? els : []),
    querySelector: () => null,
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = harness.documentListeners.get(type) ?? [];
      list.push(fn);
      harness.documentListeners.set(type, list);
    },
  };
  const windowStub: Record<string, unknown> = {
    innerHeight: opts.innerHeight ?? 844,
    matchMedia: () => ({ matches: opts.reduced ?? false }),
    addEventListener: (type: string, fn: () => void) => {
      const list = harness.windowListeners.get(type) ?? [];
      list.push(fn);
      harness.windowListeners.set(type, list);
    },
  };
  class IOStub {
    constructor(
      cb: (entries: { isIntersecting: boolean; target: StubEl }[]) => void,
      options: { threshold?: number; rootMargin?: string },
    ) {
      harness.ioCallback = cb;
      harness.ioOptions = options;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  if (opts.hasIO !== false) windowStub.IntersectionObserver = IOStub;

  const sandbox: Record<string, unknown> = {
    document: documentStub,
    window: windowStub,
    setTimeout: (fn: () => void, ms: number) => {
      harness.timers.push({ fn, ms });
      return harness.timers.length;
    },
    console,
  };
  if (opts.hasIO !== false) sandbox.IntersectionObserver = IOStub;
  vm.runInNewContext(runtime, sandbox);
  return harness;
}

describe("reveal never leaves content blank", () => {
  const html = compile(REVEAL_PAGE, { target: "html" }).html!;

  it("uses threshold 0 + rootMargin so tall sections can trigger", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000] });
    // 0.12 could never fire for a section taller than ~8x viewport.
    expect(h.ioOptions?.threshold).toBe(0);
    expect(h.ioOptions?.rootMargin).toContain("12%");
    // Normal path still animates: intersecting adds k-in, not k-instant.
    h.ioCallback?.([{ isIntersecting: true, target: h.els[0] }]);
    expect(h.els[0].classes.has("k-in")).toBe(true);
    expect(h.els[0].classes.has("k-instant")).toBe(false);
    expect(h.els[1].classes.has("k-in")).toBe(false);
  });

  it("absolute fallback timeout reveals everything the observer missed", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000] });
    expect(h.timers.map((t) => t.ms)).toContain(3500);
    h.runTimers(3500);
    expect(h.els.every((el) => el.classes.has("k-in"))).toBe(true);
  });

  it("1s stuck check reveals in/above-viewport elements, leaves below-fold to animate", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000], innerHeight: 844 });
    h.runTimers(1000);
    expect(h.els[0].classes.has("k-in")).toBe(true);
    expect(h.els[1].classes.has("k-in")).toBe(false);
  });

  it("full-height resize (full-page screenshot) reveals instantly and synchronously", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000], innerHeight: 844, docHeight: 4000 });
    // Ordinary resize while the page still scrolls: no forced reveal.
    h.fireWindow("resize");
    expect(h.els[1].classes.has("k-in")).toBe(false);
    // Screenshot tool expands the viewport to the whole document.
    h.setDocHeight(844);
    h.fireWindow("resize");
    expect(h.els.every((el) => el.classes.has("k-in") && el.classes.has("k-instant"))).toBe(true);
  });

  it("beforeprint reveals everything instantly", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000] });
    h.fireWindow("beforeprint");
    expect(h.els.every((el) => el.classes.has("k-in") && el.classes.has("k-instant"))).toBe(true);
  });

  it("keyboard focus inside a hidden section reveals it instantly", () => {
    const h = runRevealRuntime(html, { tops: [100, 3000] });
    const focusin = h.documentListeners.get("focusin")?.[0];
    expect(focusin).toBeTruthy();
    focusin?.({ target: h.els[1] });
    expect(h.els[1].classes.has("k-in")).toBe(true);
    expect(h.els[1].classes.has("k-instant")).toBe(true);
  });

  it("reduced motion and no-IntersectionObserver reveal instantly", () => {
    for (const opts of [{ reduced: true }, { hasIO: false }]) {
      const h = runRevealRuntime(html, { tops: [100, 3000], ...opts });
      expect(h.els.every((el) => el.classes.has("k-in") && el.classes.has("k-instant"))).toBe(true);
    }
  });

  it("print CSS forces reveal + word-reveal content visible", () => {
    expect(html).toContain(
      "@media print{.k-js [data-reveal]{opacity:1!important;transform:none!important;transition:none!important}}",
    );
    expect(html).toContain(".k-js [data-reveal].k-instant{transition:none!important}");

    const words = compile(
      page(
        [
          "    SECTION",
          '        EFFECT REVEAL WORDS STAGGER "80"',
          '        H1 "Welcome to the studio"',
          "    END",
        ].join("\n"),
      ),
      { target: "html" },
    ).html!;
    expect(words).toContain(
      "@media print{.k-js [data-reveal=words] .k-word{opacity:1!important;transform:none!important;transition:none!important}}",
    );
    expect(words).toContain(".k-js [data-reveal=words].k-instant .k-word{transition:none!important}");
  });
});

describe("call bar reserve + scroll-padding (390px)", () => {
  const html = compile(CALLBAR_PAGE, { target: "html" }).html!;

  it("reserves the bar's real height incl. safe area, plus clearance", () => {
    // 20px pads + 52px action + safe-area inset = the fixed bar height.
    expect(html).toContain(
      ":root{--k-callbar-h:calc(20px + 52px + env(safe-area-inset-bottom,0px))}",
    );
    expect(html).toContain("padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px))");
    // Page-end reserve: bar + 24px (flat 96px fallback first).
    expect(html).toContain(
      "body{padding-bottom:96px;padding-bottom:calc(var(--k-callbar-h) + 24px)}",
    );
  });

  it("scroll-padding keeps anchor targets and focused fields clear of the bar", () => {
    expect(html).toContain(
      "html{scroll-padding-bottom:88px;scroll-padding-bottom:calc(var(--k-callbar-h) + 16px)}",
    );
  });

  it("a custom SIZE taller than 52px grows the reserve with the bar", () => {
    expect(html).not.toContain("max(52px");
    const withSize = compile(
      page(
        [
          '    P "Body"',
          "    CALLBAR",
          "        LINK",
          '            TEXT "Call"',
          '            URL "tel:+441234567890"',
          "        END",
          "    END",
        ].join("\n"),
        '    CALLBAR\n        SIZE "40px"\n    END',
      ),
      { target: "html" },
    ).html!;
    // 40px text at 1.6 line-height = 64px action, reserve must follow.
    expect(withSize).toContain("--k-callbar-h:calc(20px + max(52px,(40px)*1.6)");
    expect(withSize).toContain("font-size:40px");
  });

  it("print drops the fixed bar and its reserve", () => {
    expect(html).toContain(
      "@media print{.callbar{display:none!important}body{padding-bottom:0!important}}",
    );
  });

  it("pages without a call bar ship none of the reserve CSS", () => {
    const plain = compile(page('    P "Body"'), { target: "html" }).html!;
    expect(plain).not.toContain("--k-callbar-h");
    expect(plain).not.toContain("scroll-padding-bottom");
  });
});
