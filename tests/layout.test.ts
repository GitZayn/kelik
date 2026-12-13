/**
 * Layout parity (spec 3.0): full-bleed bands, COLUMNS, CAROUSEL,
 * sticky headers, hero background images, image radius/cover
 * sizing, component styling props, and the STYLE WIDTH content
 * column. Canvas geometry is asserted by running the emitted
 * runtime in a Node vm with a stub canvas at desktop and mobile
 * widths.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { buildGrammarJson, SPEC_VERSION } from "../src/grammar.js";
import { canonicalize, print } from "../src/printer.js";
import { buildScene, focusOrder, sceneVisibleTokens } from "../src/codegen/canvas.js";
import { verifyDocument } from "../src/verify.js";
import type { BodyNode, ContainerNode } from "../src/ast.js";
import type { Diagnostic } from "../src/diagnostics.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

const LAYOUT_SOURCE = readExample("layout.kelik");

function page(body: string, style = ""): string {
  return [
    "// kelik: 3.0",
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

function codes(diagnostics: Diagnostic[]): string[] {
  return diagnostics.map((d) => d.code);
}

function compileOk(source: string, target: "html" | "canvas"): { html: string; diagnostics: Diagnostic[] } {
  const result = compile(source, { target });
  expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(result.html).not.toBeNull();
  return { html: result.html as string, diagnostics: result.diagnostics };
}

function styleContent(html: string): string {
  return html.match(/<style[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? "";
}

function isContainer(node: BodyNode): node is ContainerNode {
  return node.kind === "Container";
}

function bodyChildren(source: string): BodyNode[] {
  const { ast } = parse(source);
  expect(ast?.page?.body).not.toBeNull();
  return ast?.page?.body?.children ?? [];
}

function flattenScene(nodes: readonly unknown[]): any[] {
  const out: any[] = [];
  const walk = (node: any): void => {
    out.push(node);
    if (Array.isArray(node?.c)) node.c.forEach(walk);
    if (Array.isArray(node?.ops)) node.ops.forEach(walk);
  };
  nodes.forEach(walk);
  return out;
}

function expectOrdered(haystack: string, needles: string[]): void {
  const positions = needles.map((needle) => haystack.indexOf(needle));
  expect(positions.every((pos) => pos >= 0)).toBe(true);
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
}

interface RuntimeItem {
  k: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bg?: string;
  r?: number;
  fit?: number;
  pos?: number;
  alt?: string;
  st?: number;
  lines?: { s: string; x: number; y: number }[];
}

interface RuntimeHit {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: string;
  act?: string | number;
  st?: number;
  n: any;
}

interface RuntimeSandbox {
  items: RuntimeItem[];
  hits: RuntimeHit[];
  S: any[];
  contentH: number;
  scrollY: number;
  hitAt(px: number, py: number): number;
  activate(hit: RuntimeHit): void;
}

function runCanvas(html: string, width: number, height = 900): RuntimeSandbox {
  const match = html.match(/<script>var S=([\s\S]*?)<\/script>/);
  expect(match).not.toBeNull();
  const script = (match as RegExpMatchArray)[1] as string;

  const ctx: any = {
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
      const spacing = Number.parseFloat(String(this.letterSpacing ?? "0")) || 0;
      return { width: String(text).length * (size * 0.52 + spacing) };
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
  };

  const canvas: any = {
    width: 0,
    height: 0,
    style: {},
    getContext: () => ctx,
    addEventListener() {},
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const reader: any = {
    addEventListener() {},
    setAttribute() {},
    textContent: "",
    focus() {},
  };

  const sandbox: any = {
    console,
    devicePixelRatio: 1,
    addEventListener() {},
    document: {
      getElementById(id: string) {
        return id === "z" ? canvas : reader;
      },
      documentElement: { clientWidth: width, clientHeight: height },
      body: { classList: { toggle() {}, contains: () => false } },
      createElement() {
        return { style: {}, addEventListener() {}, focus() {}, paused: true, readyState: 0, width: 0, height: 0, getContext: () => ctx };
      },
    },
    location: { hash: "", assign() {} },
    Image: class {
      naturalWidth = 1200;
      naturalHeight = 800;
    },
    setInterval: () => 0,
    requestAnimationFrame: () => 0,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`var S=${script}`, sandbox);
  return sandbox as RuntimeSandbox;
}

function textLine(sandbox: RuntimeSandbox, needle: string): { s: string; x: number; y: number } {
  for (const item of sandbox.items) {
    if (item.k !== "tx" || !item.lines) continue;
    const line = item.lines.find((l) => l.s.includes(needle));
    if (line) return line;
  }
  throw new Error(`text line not found: ${needle}`);
}

function findSceneCar(nodes: readonly any[]): any {
  for (const node of nodes) {
    if (node?.t === "car") return node;
    if (Array.isArray(node?.c)) {
      const found = findSceneCar(node.c);
      if (found) return found;
    }
  }
  return null;
}

describe("layout grammar and semantic checks", () => {
  it("grammar.json exposes the 3.0 layout commands, props, variants and codes", () => {
    const grammar = buildGrammarJson();
    const names = grammar.commands.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["COLUMNS", "CAROUSEL", "SLIDE"]));

    const styleNames = grammar.styleProps.map((p) => p.name);
    expect(styleNames).toEqual(
      expect.arrayContaining([
        "WIDTH",
        "STICKY",
        "SHADOW",
        "LETTERSPACING",
        "BACKGROUNDIMAGE",
        "OVERLAY",
        "BGALT",
        "MARGINTOP",
        "MARGINBOTTOM",
        "VISIBLE",
      ]),
    );

    const image = grammar.commands.find((c) => c.name === "IMAGE");
    expect(image?.props.map((p) => p.name)).toEqual(expect.arrayContaining(["RADIUS", "POSITION", "HEIGHT"]));
    expect(grammar.buttonVariants).toEqual(["primary", "dark", "outline", "pill"]);
    expect(grammar.errorCodes.map((e) => e.code)).toEqual(expect.arrayContaining(["KL3025", "KL3026", "KL3027"]));
  });

  it("parses container instance props and round-trips the layout example", () => {
    const { ast, diagnostics } = parse(LAYOUT_SOURCE);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ast).not.toBeNull();

    const hero = bodyChildren(LAYOUT_SOURCE).filter(isContainer).find((n) => n.tag === "SECTION");
    expect(hero?.props.map((p) => p.name)).toEqual(expect.arrayContaining(["BACKGROUNDIMAGE", "OVERLAY", "BGALT", "PADDING"]));

    const findContainer = (nodes: BodyNode[], tag: string): ContainerNode | undefined => {
      for (const node of nodes) {
        if (isContainer(node)) {
          if (node.tag === tag) return node;
          const found = findContainer(node.children, tag);
          if (found) return found;
        }
        if (node.kind === "Form") {
          const found = findContainer(node.children, tag);
          if (found) return found;
        }
      }
      return undefined;
    };
    const columns = findContainer(bodyChildren(LAYOUT_SOURCE), "COLUMNS");
    expect(columns).toBeDefined();
    expect(columns?.children.filter(isContainer).map((n) => n.tag)).toEqual(["DIV", "DIV"]);

    const printed = print(ast as NonNullable<typeof ast>);
    expect(printed.startsWith(`// kelik: ${SPEC_VERSION}\n`)).toBe(true);
    expect(printed).toContain("COLUMNS");
    expect(printed).toContain("CAROUSEL");
    expect(printed).toContain('BACKGROUNDIMAGE "layout-hero.jpg"');

    const reparsed = parse(printed);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(canonicalize(reparsed.ast as NonNullable<typeof reparsed.ast>)).toEqual(
      canonicalize(ast as NonNullable<typeof ast>),
    );
  });

  it("COLUMNS accepts 2-6 container children and warns KL3025 otherwise", () => {
    const column = (label: string) => `        DIV\n            H3 "${label}"\n            P "Text ${label}"\n        END`;
    const valid = page(`    H1 "T"\n    COLUMNS\n${column("One")}\n${column("Two")}\n${column("Three")}\n    END`);
    expect(codes(compile(valid, { target: "html" }).diagnostics)).not.toContain("KL3025");

    const one = page(`    H1 "T"\n    COLUMNS\n${column("Only")}\n    END`);
    const oneResult = compile(one, { target: "html" });
    expect(codes(oneResult.diagnostics)).toContain("KL3025");
    expect(oneResult.html).not.toBeNull();

    // Spec 3.9: five- and six-column rows are valid (how-it-works
    // step rows); seven still warns.
    const five = page(
      `    H1 "T"\n    COLUMNS\n${["A", "B", "C", "D", "E"].map(column).join("\n")}\n    END`,
    );
    expect(codes(compile(five, { target: "html" }).diagnostics)).not.toContain("KL3025");
    const seven = page(
      `    H1 "T"\n    COLUMNS\n${["A", "B", "C", "D", "E", "F", "G"].map(column).join("\n")}\n    END`,
    );
    expect(codes(compile(seven, { target: "html" }).diagnostics)).toContain("KL3025");

    const loose = page(`    H1 "T"\n    COLUMNS\n        P "Loose text"\n${column("One")}\n${column("Two")}\n    END`);
    const looseResult = compile(loose, { target: "html" });
    expect(codes(looseResult.diagnostics)).toContain("KL3025");
    expect(looseResult.html).toContain("Loose text");
  });

  it("CAROUSEL and SLIDE placement problems warn KL3025 but still render", () => {
    const slide = (name: string) =>
      `        SLIDE\n            SOURCE "${name}.jpg"\n            ALT "${name} photo"\n            CAPTION "${name} — Caption"\n        END`;
    const valid = page(`    H1 "T"\n    CAROUSEL\n${slide("one")}\n${slide("two")}\n    END`);
    expect(codes(compile(valid, { target: "html" }).diagnostics)).not.toContain("KL3025");

    const mixed = page(`    H1 "T"\n    CAROUSEL\n        P "Not a slide"\n${slide("one")}\n    END`);
    expect(codes(compile(mixed, { target: "html" }).diagnostics)).toContain("KL3025");

    const empty = page(`    H1 "T"\n    CAROUSEL\n    END`);
    expect(codes(compile(empty, { target: "html" }).diagnostics)).toContain("KL3025");

    const stray = page(`    H1 "T"\n${slide("stray")}`);
    const strayResult = compile(stray, { target: "html" });
    expect(codes(strayResult.diagnostics)).toContain("KL3025");
    expect(strayResult.html).toContain("stray photo");
  });

  it("IMAGE RADIUS and STYLE WIDTH validate sizes with KL3026", () => {
    const image = (radius: string) =>
      page(`    H1 "T"\n    IMAGE\n        SOURCE "x.jpg"\n        ALT "X"\n        RADIUS "${radius}"\n    END`);
    expect(compile(image("12px"), { target: "html" }).html).toContain("border-radius:12px");
    for (const bad of ["wide", "-5px", "12pt"]) {
      const result = compile(image(bad), { target: "html" });
      expect(result.html).toBeNull();
      const diag = result.diagnostics.find((d) => d.code === "KL3026");
      expect(diag?.severity).toBe("error");
    }

    const widthPage = (width: string) => page('    H1 "T"\n    P "Body"', `    WIDTH "${width}"`);
    // WIDTH is the content column; .wrap max-width adds the 2x20px padding (border-box).
    expect(compile(widthPage("1100px"), { target: "html" }).html).toContain("max-width:1140px");
    for (const bad of ["300px", "2000px", "wide"]) {
      const result = compile(widthPage(bad), { target: "html" });
      expect(result.html).toBeNull();
      expect(result.diagnostics.find((d) => d.code === "KL3026")?.severity).toBe("error");
    }
  });

  it("hero backgrounds need BGALT, STICKY is header-only, and SHADOW presets are checked", () => {
    const heroNoAlt = page(
      '    H1 "T"\n    SECTION\n        BACKGROUNDIMAGE "hero.jpg"\n        H2 "Hero"\n    END',
    );
    expect(codes(compile(heroNoAlt, { target: "html" }).diagnostics)).toContain("KL3027");

    const heroAlt = page(
      '    H1 "T"\n    SECTION\n        BACKGROUNDIMAGE "hero.jpg"\n        BGALT "A learner car"\n        H2 "Hero"\n    END',
    );
    expect(codes(compile(heroAlt, { target: "html" }).diagnostics)).not.toContain("KL3027");

    const stickySection = page('    H1 "T"\n    SECTION\n        STICKY "true"\n        H2 "Nope"\n    END');
    expect(codes(compile(stickySection, { target: "html" }).diagnostics)).toContain("KL3025");

    const badShadow = page('    H1 "T"\n    DIV\n        SHADOW "huge"\n        P "Card"\n    END');
    expect(codes(compile(badShadow, { target: "html" }).diagnostics)).toContain("KL3010");
  });
});

describe("layout HTML target", () => {
  const { html } = compileOk(LAYOUT_SOURCE, "html");
  const css = styleContent(html);

  it("uses a 1100px content column inside full-bleed bands", () => {
    expect(css).toContain(".wrap{max-width:1140px"); // 1100px content + padding
    expect(html).toContain('<header class="band"><div class="wrap">');
    expect(html).toContain('<section class="band k-bgsec"');
    expect(html).toContain('<footer class="band"');
    expect(css).toContain("section.band{border-radius:0;margin:0");
  });

  it("defaults the content column to 860px", () => {
    const plain = compileOk(page('    H1 "T"\n    P "Body"'), "html").html;
    expect(styleContent(plain)).toContain(".wrap{max-width:900px"); // 860px content + padding
  });

  it("renders COLUMNS as a stacking CSS grid", () => {
    expect(css).toContain(".cols{display:grid}");
    expect(html).toContain("grid-template-columns:repeat(3,1fr)");
    expect(html).toContain("grid-template-columns:repeat(2,1fr)");
    expect(css).toContain("@media(max-width:760px){.cols{grid-template-columns:1fr!important}.cols-2m{grid-template-columns:1fr 1fr!important}");
  });

  it("renders the hero background image, overlay and accessible description", () => {
    expect(html).toContain('<img class="k-bg" src="layout-hero.jpg" alt="A learner car on a test route at dusk">');
    expect(html).toContain('<span class="k-ov" style="background:rgba(1,10,30,0.62)"></span>');
    expect(css).toContain(".k-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}");
  });

  it("renders a sticky header and pill calls to action", () => {
    expect(css).toContain("header{position:sticky;top:0;z-index:50");
    expect(html).toContain('class="pill"');
    expect(html).toContain("width:100%");
    expect(css).toContain("button.pill{border-radius:999px}");
    expect(html).toContain(">Book now</button>");
  });

  it("renders the carousel with scroll-snap, controls and auto-advance JS", () => {
    expect(html).toContain('class="car ');
    expect(html).toContain("data-car");
    expect(html).toContain("--pv:3");
    expect(html).toContain('class="car-track"');
    expect(html).toContain('aria-label="Previous slides"');
    expect(html).toContain('aria-label="Next slides"');
    expect(html).toContain('<span aria-hidden="true">‹</span>');
    expect(html).toContain('data-i="3"');
    expect(css).toContain("scroll-snap-type:x mandatory");
    expect(css).toContain("@media(max-width:760px){.car figure,.car .car-slide{flex-basis:100%}}");
    expect(html).toContain("setInterval");
    expect(html).toContain("ArrowRight");
    expect(html).toContain("5000");
  });

  it("renders image radius and cover sizing", () => {
    expect(html).toContain('style="height:300px;border-radius:24px;object-fit:cover;display:block;object-position:50% 0%;width:100%"');
    expect(html).toContain('style="height:320px;object-fit:cover;width:100%"');
    expect(css).toContain("img{max-width:100%;height:auto}");
  });

  it("positions negative-margin overlaps above the overlapped content", () => {
    const overlap = compileOk(
      page(
        [
          "    SECTION",
          '        IMAGE',
          '            SOURCE "hero.jpg"',
          '            ALT "Hero"',
          '            HEIGHT "300px"',
          "        END",
          "        DIV",
          '            MARGINTOP "-80px"',
          '            BACKGROUND "#010a1e"',
          '            P "Card over the photo"',
          "        END",
          "    END",
        ].join("\n"),
      ),
      "html",
    ).html;
    expect(overlap).toContain("margin-top:-80px;");
    expect(overlap).toContain("position:relative");
  });

  it("keeps column and slide reading order in the document", () => {
    expectOrdered(html, ["Full-bleed bands", "Cards and shadows", "Rounded images"]);
    expectOrdered(html, [
      "Jobin holding his pass certificate",
      "Alfie celebrating a first-time pass",
      "Fabrizio celebrating a perfect pass",
      "Libby celebrating her pass",
    ]);
  });
});

describe("layout canvas scene", () => {
  it("builds columns, carousel, hero background and cover image scene nodes", () => {
    const { ast } = parse(LAYOUT_SOURCE);
    const scene = buildScene(ast as NonNullable<typeof ast>);
    const flat = flattenScene(scene as unknown[]);

    expect(flat.some((n) => n.t === "box" && n.k === "columns")).toBe(true);

    const car = flat.find((n) => n.t === "car");
    expect(car?.slides.map((s: any) => s.alt)).toEqual([
      "Jobin holding his pass certificate",
      "Alfie celebrating a first-time pass",
      "Fabrizio celebrating a perfect pass",
      "Libby celebrating her pass",
    ]);
    expect(car?.h).toBe(320);
    expect(car?.pv).toBe(3);

    const hero = flat.find((n) => n.t === "box" && n.st?.img === "layout-hero.jpg");
    expect(hero?.st?.bgalt).toBe("A learner car on a test route at dusk");
    expect(hero?.st?.ov).toBe("rgba(1,10,30,0.62)");

    const image = flat.find((n) => n.t === "img" && n.alt === "The demo learner car");
    expect(image).toMatchObject({ r: 24, fit: 1, pos: 0, h: 300 });
  });

  it("keeps mirror tokens in column and slide order", () => {
    const { ast } = parse(LAYOUT_SOURCE);
    const tokens = sceneVisibleTokens(buildScene(ast as NonNullable<typeof ast>));
    const joined = tokens.join("\n");
    expectOrdered(joined, ["Full-bleed bands", "Cards and shadows", "Rounded images"]);
    expectOrdered(joined, [
      "Jobin holding his pass certificate",
      "Jobin — Passed in Leighton Buzzard · Only 2 minors",
      "Alfie celebrating a first-time pass",
      "Libby celebrating her pass",
    ]);
  });

  it("focus order reads each column fully, then carousel controls", () => {
    const source = page(
      [
        '    H1 "T"',
        "    COLUMNS",
        "        DIV",
        "            LINK",
        '                TEXT "A1"',
        '                URL "/a1"',
        "            END",
        "            BUTTON",
        '                TEXT "B1"',
        "            END",
        "        END",
        "        DIV",
        "            LINK",
        '                TEXT "A2"',
        '                URL "/a2"',
        "            END",
        "            BUTTON",
        '                TEXT "B2"',
        "            END",
        "        END",
        "    END",
        "    CAROUSEL",
        "        SLIDE",
        '            SOURCE "one.jpg"',
        '            ALT "One"',
        "        END",
        "        SLIDE",
        '            SOURCE "two.jpg"',
        '            ALT "Two"',
        "        END",
        "    END",
      ].join("\n"),
    );
    const { ast } = parse(source);
    const labels = focusOrder(buildScene(ast as NonNullable<typeof ast>)).map((entry) => entry.label);
    expect(labels).toEqual(["A1", "B1", "A2", "B2", "Previous slide", "Slide 1", "Slide 2", "Next slide"]);
  });

  it("edit spans cover text inside columns and carousel captions", () => {
    const result = compile(LAYOUT_SOURCE, { edit: true });
    expect(result.html).not.toBeNull();
    const texts = result.editSpans.map((span) => span.text);
    expect(texts).toEqual(expect.arrayContaining(["Full-bleed bands", "Cards and shadows", "Rounded images"]));
    expect(result.editSpans.filter((span) => span.kind === "SLIDE").map((span) => span.text)).toEqual([
      "Jobin — Passed in Leighton Buzzard · Only 2 minors",
      "Alfie — First-time pass in Luton",
      "Fabrizio — Perfect pass · 0 minors",
      "Libby — Passed with only 2 minors",
    ]);
  });
});

describe("layout canvas runtime geometry", () => {
  const { html } = compileOk(LAYOUT_SOURCE, "canvas");

  it("desktop: bands bleed edge-to-edge while content stays in the 1100px column", () => {
    const sandbox = runCanvas(html, 1300);

    const header = sandbox.items.find((item) => item.k === "band" && item.bg === "#010a1e" && item.y === 0);
    expect(header).toMatchObject({ x: 0, w: 1300, st: 1 });

    const hero = sandbox.items.find((item) => item.k === "bgimg");
    expect(hero).toMatchObject({ x: 0, w: 1300 });
    expect(textLine(sandbox, "BANDS THAT BLEED").x).toBe(100);

    const cards = sandbox.items.filter(
      (item) => item.k === "band" && String(item.bg).includes("linear-gradient(170deg"),
    );
    expect(cards).toHaveLength(3);
    expect(cards[0]?.y).toBe(cards[1]?.y);
    expect(cards[1]?.y).toBe(cards[2]?.y);
    expect(cards[0]?.x).toBeLessThan(cards[1]?.x ?? 0);
    expect(cards[1]?.x).toBeLessThan(cards[2]?.x ?? 0);
    expect(Math.abs((cards[0]?.w ?? 0) - (cards[1]?.w ?? 0))).toBeLessThan(1);
    expect(Math.abs((cards[1]?.w ?? 0) - (cards[2]?.w ?? 0))).toBeLessThan(1);

    // Spec 3.2 pre-draws one neighbour slide each side for drag-follow;
    // count only the cards inside the carousel clip window.
    const clipD = sandbox.items.find((item) => item.k === "clip");
    expect(clipD).toBeDefined();
    expect(
      sandbox.items.filter(
        (item) => item.k === "ccard" && item.x >= (clipD?.x ?? 0) - 1 && item.x < (clipD?.x ?? 0) + (clipD?.w ?? 0),
      ),
    ).toHaveLength(3);
    const image = sandbox.items.find((item) => item.k === "img" && item.alt === "The demo learner car");
    expect(image).toMatchObject({ x: 100, w: 1100, h: 300, r: 24, fit: 1, pos: 0 });
  });

  it("mobile: columns stack and the carousel shows one slide", () => {
    const sandbox = runCanvas(html, 420);

    const hero = sandbox.items.find((item) => item.k === "bgimg");
    expect(hero).toMatchObject({ x: 0, w: 420 });
    expect(textLine(sandbox, "BANDS THAT BLEED").x).toBe(24);

    const cards = sandbox.items.filter(
      (item) => item.k === "band" && String(item.bg).includes("linear-gradient(170deg"),
    );
    expect(cards).toHaveLength(3);
    expect(cards.map((card) => card.x)).toEqual([24, 24, 24]);
    expect(cards[0]?.y).toBeLessThan(cards[1]?.y ?? 0);
    expect(cards[1]?.y).toBeLessThan(cards[2]?.y ?? 0);

    const clipM = sandbox.items.find((item) => item.k === "clip");
    expect(clipM).toBeDefined();
    expect(
      sandbox.items.filter(
        (item) => item.k === "ccard" && item.x >= (clipM?.x ?? 0) - 1 && item.x < (clipM?.x ?? 0) + (clipM?.w ?? 0),
      ),
    ).toHaveLength(1);
    const image = sandbox.items.find((item) => item.k === "img" && item.alt === "The demo learner car");
    expect(image).toMatchObject({ x: 24, w: 372, h: 300, r: 24, fit: 1, pos: 0 });
  });

  it("carousel hits advance slides and sticky hits stay pinned after scroll", () => {
    const sandbox = runCanvas(html, 1300);
    const car = findSceneCar(sandbox.S);
    expect(car?.idx ?? 0).toBe(0);

    const next = sandbox.hits.find((hit) => hit.kind === "car" && hit.act === "next");
    expect(next).toBeDefined();
    sandbox.activate(next as RuntimeHit);
    expect(car?.idx).toBe(1);

    const dot = sandbox.hits.find((hit) => hit.kind === "car" && hit.act === 3);
    expect(dot).toBeDefined();
    sandbox.activate(dot as RuntimeHit);
    expect(car?.idx).toBe(3);

    const sticky = sandbox.hits.find((hit) => hit.st === 1);
    expect(sticky).toBeDefined();
    sandbox.scrollY = 500;
    const hitIndex = sandbox.hitAt((sticky as RuntimeHit).x + 2, (sticky as RuntimeHit).y + 2);
    expect(sandbox.hits[hitIndex]?.st).toBe(1);
  });

  it("STYLE WIDTH changes the canvas content column", () => {
    const body = '    H1 "Width heading"\n    P "Body"';
    const wide = runCanvas(compileOk(page(body, '    WIDTH "1100px"'), "canvas").html, 1300);
    const standard = runCanvas(compileOk(page(body), "canvas").html, 1300);
    expect(textLine(wide, "Width heading").x).toBe(100);
    expect(textLine(standard, "Width heading").x).toBe(220);
  });

  it("a SECTION nested in a DIV stays inset instead of bleeding", () => {
    const source = page(
      '    H1 "T"\n    DIV\n        SECTION\n            BACKGROUND "#123456"\n            H2 "Nested"\n            P "Inset card"\n        END\n    END',
    );
    const sandbox = runCanvas(compileOk(source, "canvas").html, 1300);
    const band = sandbox.items.find((item) => item.k === "band" && item.bg === "#123456");
    expect(band).toMatchObject({ x: 220, w: 860 });
  });
});

describe("layout proof and determinism", () => {
  it("proof verification passes on the layout example for both targets", () => {
    for (const target of ["canvas", "html"] as const) {
      const { html } = compileOk(LAYOUT_SOURCE, target);
      const report = verifyDocument(html);
      expect(report.claims.filter((claim) => !claim.ok)).toEqual([]);
      expect(report.ok).toBe(true);
    }
  });

  it("layout output is deterministic", () => {
    for (const target of ["canvas", "html"] as const) {
      const first = compileOk(LAYOUT_SOURCE, target).html;
      const second = compileOk(LAYOUT_SOURCE, target).html;
      expect(second).toBe(first);
    }
  });
});
