/**
 * Remaining-parity language batch: transform/placement/reveal
 * style props, the QUERY compile-time loop, and the Studio font
 * library model.
 */
import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import { buildGrammarJson } from "../src/grammar.js";
import { formatSource } from "../src/fmt.js";
import { verifyDocument } from "../src/verify.js";
import {
  FONT_LIBRARY,
  applyFontToSource,
  findFont,
  searchFonts,
  selfHostedFontEntry,
  validateFontLibraryEntry,
} from "../src/studio/font-library.js";

const page = (body: string, extra = "") => `PAGE "T"
HEAD
    TITLE "T"
END HEAD
${extra}BODY
${body}
END BODY
END PAGE
`;

const errors = (src: string, options = {}) =>
  compile(src, options).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string, options = {}) => errors(src, options).map((d) => d.code);

describe("transform / placement / cursor / transition props", () => {
  it("emits real CSS from container instance props", () => {
    const src = page(`    DIV
        TRANSITION "all 300ms ease"
        SCALE "1.05"
        ROTATE "-2deg"
        TRANSLATEX "12px"
        TRANSLATEY "-50%"
        CURSOR "grab"
        PLACEMENT "absolute"
        OFFSETOP "16px"
        OFFSETLEFT "10%"
        OFFSETRIGHT "auto"
        OFFSETBOTTOM "0"
        P "Card"
    END DIV`);
    const { html, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toContain("transition:all 300ms ease");
    expect(html).toContain("transform:translate(12px,-50%) scale(1.05) rotate(-2deg)");
    expect(html).toContain("cursor:grab");
    expect(html).toContain("position:absolute");
    expect(html).toContain("top:16px");
    expect(html).toContain("left:10%");
    expect(html).toContain("right:auto");
    expect(html).toContain("bottom:0");
  });

  it("composes with LIFT and works in class hover variants + STYLE rules", () => {
    const src = page(
      `    DIV
        CLASS "card"
        P "Card"
    END DIV`,
      `STYLES
    CLASS "card"
        TRANSITION "transform 200ms ease-out"
        HOVER
            SCALE "1.03"
            LIFT "2px"
        END
    END
END STYLES
STYLE
    DIV
        CURSOR "pointer"
    END
END STYLE
`,
    );
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain(".card{transition:transform 200ms ease-out}");
    expect(html).toContain(".card:hover{transform:scale(1.03) translateY(-2px)}");
    expect(html).toContain("div{cursor:pointer}");
  });

  it("accepts the props directly on BUTTON/IMAGE blocks; POSITION stays object-position", () => {
    const src = page(`    BUTTON
        TEXT "Go"
        TRANSITION "all 150ms linear"
        SCALE "0.98"
        CURSOR "not-allowed"
    END
    IMAGE
        SOURCE "/x.jpg"
        ALT "x"
        HEIGHT "200px"
        POSITION "50% 62%"
        PLACEMENT "relative"
        ROTATE "1deg"
    END`);
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain("transition:all 150ms linear");
    expect(html).toContain("transform:scale(0.98)");
    expect(html).toContain("cursor:not-allowed");
    expect(html).toContain("object-position:50% 62%");
    expect(html).toContain("position:relative");
    expect(html).toContain("transform:rotate(1deg)");
  });

  it("validates values with coded errors and fixes", () => {
    const bad = (prop: string) => page(`    DIV\n        ${prop}\n        P "x"\n    END DIV`);
    expect(codes(bad('TRANSITION "all ease"'))).toContain("KL3010"); // no duration
    expect(codes(bad('TRANSITION "all -5ms ease"'))).toContain("KL3010");
    expect(codes(bad('TRANSITION "all 300ms wobble"'))).toContain("KL3010");
    expect(codes(bad('TRANSITION "all 300ms cubic-bezier(2,0,0,1)"'))).toContain("KL3010");
    expect(codes(bad('SCALE "0"'))).toContain("KL3010");
    expect(codes(bad('SCALE "105%"'))).toContain("KL3010");
    expect(codes(bad('ROTATE "-2"'))).toContain("KL3010");
    expect(codes(bad('ROTATE "400deg"'))).toContain("KL3010");
    expect(codes(bad('TRANSLATEX "12em"'))).toContain("KL3026");
    expect(codes(bad('CURSOR "move"'))).toContain("KL3010");
    expect(codes(bad('PLACEMENT "floating"'))).toContain("KL3010");
    expect(codes(bad('OFFSETOP "16em"'))).toContain("KL3026");
    expect(errors(bad('TRANSITION "opacity .3s ease-in-out 100ms, transform 200ms steps(4, end)"'))).toEqual([]);
  });

  it("refuses url()/javascript: transition values and never emits them", () => {
    const src = page(`    DIV
        TRANSITION "all 300ms ease; background:url(javascript:alert(1))"
        P "x"
    END DIV`);
    const result = compile(src);
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3019");
  });

  it("collapses author transitions under prefers-reduced-motion", () => {
    const { html } = compile(page(`    DIV
        TRANSITION "all 300ms ease"
        P "x"
    END DIV`));
    expect(html).toContain(
      "@media(prefers-reduced-motion:reduce){*{transition-duration:.01ms!important;transition-delay:0s!important}}",
    );
  });

  it("grammar tables carry the new props, QUERY and KL3177", () => {
    const grammar = buildGrammarJson();
    const styleNames = grammar.styleProps.map((p) => p.name);
    for (const name of ["TRANSITION", "SCALE", "ROTATE", "TRANSLATEX", "TRANSLATEY", "CURSOR",
      "PLACEMENT", "OFFSETOP", "OFFSETLEFT", "OFFSETRIGHT", "OFFSETBOTTOM",
      "REVEALDURATION", "REVEALDELAY"]) {
      expect(styleNames).toContain(name);
    }
    expect(grammar.commands.map((c) => c.name)).toContain("QUERY");
    expect(grammar.errorCodes.map((e) => e.code)).toContain("KL3177");
    expect(grammar.queryPostFields).toContain("title");
    expect(grammar.queryProductFields).toContain("price");
  });
});

describe("REVEALDURATION / REVEALDELAY", () => {
  it("applies timing to the reveal transition, reduced-motion safe", () => {
    const src = page(`    DIV
        REVEAL "slide"
        REVEALDURATION "900"
        REVEALDELAY "150ms"
        P "Hello"
    END DIV`);
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain('data-reveal="slide"');
    expect(html).toContain("--k-reveal-duration:900ms");
    expect(html).toContain("--k-reveal-delay:150ms");
    expect(html).toContain(
      ".k-js [data-reveal]{transition-duration:var(--k-reveal-duration,.6s);transition-delay:var(--k-reveal-delay,0s)}",
    );
    expect(html).toContain("@media(prefers-reduced-motion:reduce){.k-js [data-reveal]{transition:none}}");
  });

  it("validates millisecond ranges (KL3048)", () => {
    const bad = (prop: string) => page(`    DIV\n        REVEAL "fade"\n        ${prop}\n        P "x"\n    END DIV`);
    expect(codes(bad('REVEALDURATION "soon"'))).toContain("KL3048");
    expect(codes(bad('REVEALDURATION "20000"'))).toContain("KL3048");
    expect(codes(bad('REVEALDELAY "-5"'))).toContain("KL3048");
    expect(errors(bad('REVEALDURATION "0"'))).toEqual([]);
  });
});

const POSTS_DATA = `DATA "posts" LOCAL
    FIELD "slug" TEXT REQUIRED
    FIELD "title" TEXT REQUIRED
    FIELD "excerpt" TEXT
    FIELD "date" TEXT
    FIELD "url" TEXT
    RECORD
        "slug" "old"
        "title" "Old post"
        "excerpt" "First"
        "date" "2026-01-01"
        "url" "blog/old.html"
    END
    RECORD
        "slug" "new"
        "title" "New post"
        "excerpt" "Latest"
        "date" "2026-12-01"
        "url" "blog/new.html"
    END
    RECORD
        "slug" "mid"
        "title" "Mid post"
        "excerpt" "Middle"
        "date" "2026-06-01"
        "url" "blog/mid.html"
    END
END DATA
`;

describe("QUERY loop", () => {
  it("renders LOCAL RECORD rows sorted newest-first with LIMIT (header props)", () => {
    const src = page(
      `    QUERY "posts" LIMIT "2" SORT "date" ORDER "desc"
        TEMPLATE
            H3 "{title}"
            P "{excerpt}"
        END TEMPLATE
    END QUERY`,
      POSTS_DATA,
    );
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain('data-kelik-query="posts"');
    expect(html).toContain('data-kelik-bind="query-posts"');
    expect(html!.indexOf("New post")).toBeLessThan(html!.indexOf("Mid post"));
    expect(html).not.toContain("Old post");
    // Compile-time loop: no live refresh machinery.
    expect(html).not.toContain("data-kelik-live");
    expect(verifyDocument(html!).ok).toBe(true);
  });

  it("accepts prop lines, SORT title asc, and defaults date to desc", () => {
    const src = page(
      `    QUERY "posts"
        SORT "title"
        ORDER "asc"
        TEMPLATE
            P "{title}"
        END TEMPLATE
    END QUERY`,
      POSTS_DATA,
    );
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html!.indexOf("Mid post")).toBeLessThan(html!.indexOf("New post"));
    expect(html!.indexOf("New post")).toBeLessThan(html!.indexOf("Old post"));
  });

  it("queries any DATA table by name", () => {
    const src = page(
      `    QUERY "prices" SORT "price" ORDER "asc" LIMIT "1"
        TEMPLATE
            P "{name}: {price}"
        END TEMPLATE
    END QUERY`,
      `DATA "prices" LOCAL
    FIELD "name" TEXT REQUIRED
    FIELD "price" MONEY
    RECORD
        "name" "Pro"
        "price" "49"
    END
    RECORD
        "name" "Basic"
        "price" "9"
    END
END DATA
`,
    );
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain("Basic: 9");
    expect(html).not.toContain("Pro: 49");
  });

  it("posts/products need no DATA declaration; rows come from liveSnapshots", () => {
    const src = page(`    QUERY "posts" LIMIT "1" SORT "date"
        TEMPLATE
            H3 "{title}"
            P "{excerpt}"
        END TEMPLATE
    END QUERY`);
    const { html } = compile(src, {
      liveSnapshots: {
        posts: [
          { slug: "a", title: "Alpha", excerpt: "one", date: "2026-01-01" },
          { slug: "b", title: "Beta", excerpt: "two", date: "2026-02-01" },
        ],
      },
    });
    expect(errors(src)).toEqual([]);
    expect(html).toContain("Beta");
    expect(html).not.toContain("Alpha");
  });

  it("products fall back to SHOP products, sorted by price", () => {
    const src = page(`    SHOP "shop"
        CURRENCY "GBP"
        COD TRUE
        PRODUCT "mug"
            NAME "Mug"
            PRICE "12.00"
        END PRODUCT
        PRODUCT "tee"
            NAME "Tee"
            PRICE "20.00"
        END PRODUCT
    END SHOP
    QUERY "products" SORT "price" ORDER "asc"
        TEMPLATE
            P "{name} {price}"
        END TEMPLATE
    END QUERY`);
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html!.indexOf("Mug 12.00")).toBeLessThan(html!.indexOf("Tee 20.00"));
  });

  it("renders the honest empty state with no rows, EMPTY overrides it", () => {
    const src = page(`    QUERY "posts"
        TEMPLATE
            H3 "{title}"
        END TEMPLATE
    END QUERY`);
    const { html } = compile(src);
    expect(errors(src)).toEqual([]);
    expect(html).toContain("No posts yet — check back soon.");
    const custom = page(`    QUERY "products" EMPTY "Shop opening soon."
        TEMPLATE
            P "{name}"
        END TEMPLATE
    END QUERY`);
    expect(compile(custom).html).toContain("Shop opening soon.");
  });

  it("validates LIMIT/SORT/ORDER, sort fields, placeholders and LIVE (KL3177/KL3122)", () => {
    const q = (head: string, tpl = 'P "{title}"') => page(`    QUERY "posts" ${head}
        TEMPLATE
            ${tpl}
        END TEMPLATE
    END QUERY`, POSTS_DATA);
    expect(codes(q('LIMIT "0"'))).toContain("KL3177");
    expect(codes(q('LIMIT "101"'))).toContain("KL3177");
    expect(codes(q('SORT "random"'))).toContain("KL3177");
    expect(codes(q('ORDER "up"'))).toContain("KL3177");
    expect(codes(q('SORT "price"'))).toContain("KL3177"); // posts carry no price
    expect(codes(q("", 'P "{nope}"'))).toContain("KL3122");
    const live = page(`    QUERY "posts"
        LIVE TRUE
        TEMPLATE
            P "{title}"
        END TEMPLATE
    END QUERY`, POSTS_DATA);
    expect(codes(live)).toContain("KL3177");
    const unknown = page(`    QUERY "widgets"
        TEMPLATE
            P "{title}"
        END TEMPLATE
    END QUERY`);
    expect(codes(unknown)).toContain("KL3121");
  });

  it("is deterministic and formats idempotently", () => {
    const src = page(
      `    QUERY "posts" LIMIT "2" SORT "date"
        TEMPLATE
            H3 "{title}"
        END TEMPLATE
    END QUERY`,
      POSTS_DATA,
    );
    expect(compile(src).html).toBe(compile(src).html);
    const once = formatSource(src).output;
    expect(once).toContain('QUERY "posts" LIMIT "2" SORT "date"');
    expect(once).toContain("END QUERY");
    expect(formatSource(once).output).toBe(once);
  });

  it("canvas target carries the same sorted snapshot", () => {
    const src = page(
      `    H1 "Posts"
    QUERY "posts" LIMIT "1" SORT "date" ORDER "desc"
        TEMPLATE
            H2 "{title}"
        END TEMPLATE
    END QUERY`,
      POSTS_DATA,
    );
    const { html } = compile(src, { target: "canvas" });
    expect(verifyDocument(html!).ok).toBe(true);
    expect(html).toContain("New post");
    expect(html).not.toContain("Old post");
  });
});

describe("font library model", () => {
  it("catalog covers system, google and self-hosted with valid entries", () => {
    const kinds = new Set(FONT_LIBRARY.map((f) => f.source.kind));
    expect(kinds).toEqual(new Set(["system", "google", "self-hosted"]));
    for (const font of FONT_LIBRARY) {
      expect(validateFontLibraryEntry(font), font.family).toEqual([]);
      expect(font.weights.length).toBeGreaterThan(0);
      expect(font.stack).toContain(font.family.replace(/'/g, ""));
    }
  });

  it("searches and filters by text, category, source and weight", () => {
    expect(searchFonts("playfair").map((f) => f.family)).toEqual(["Playfair Display"]);
    expect(searchFonts("", { category: "mono" }).every((f) => f.category === "mono")).toBe(true);
    expect(searchFonts("", { source: "system" }).every((f) => f.source.kind === "system")).toBe(true);
    expect(searchFonts("inter", { source: "self-hosted" })).toHaveLength(1);
    expect(searchFonts("", { weight: 900 }).map((f) => f.family)).toContain("Lato");
    expect(findFont("Inter", "google")?.source.kind).toBe("google");
    expect(findFont("Nope")).toBeUndefined();
  });

  it("validates entries and builds self-hosted entries", () => {
    expect(validateFontLibraryEntry({
      family: "Bad;Family", category: "sans", weights: [450],
      source: { kind: "self-hosted", path: "https://evil.example/x.woff2" }, stack: "x",
    }).length).toBeGreaterThan(2);
    const custom = selfHostedFontEntry("Brand Sans", "fonts/brand.woff2", [400, 700]);
    expect(custom.source).toEqual({ kind: "self-hosted", path: "fonts/brand.woff2" });
    expect(() => selfHostedFontEntry("Brand", "../secret.woff2")).toThrow();
  });

  const SRC = page(`    H1 "Hello"
    P "World"`, `STYLE
    FONT "Arial, sans-serif"
END STYLE
`);

  it("applies a Google font: FONT block + STYLE FONT, compiles, idempotent", () => {
    const { source, notes } = applyFontToSource(SRC, "Inter", findFont("Inter", "google"));
    expect(source).toContain('FONT "Inter"');
    expect(source).toContain('SOURCE "google:Inter:400,500,600,700,800"');
    expect(source).toContain('FONT "Inter, Arial, sans-serif"');
    expect(notes.join(" ")).toContain("Google Fonts");
    expect(errors(source)).toEqual([]);
    expect(compile(source).html).toContain("fonts.googleapis.com");
    const again = applyFontToSource(source, "Inter", findFont("Inter", "google"));
    expect(again.source).toBe(source);
  });

  it("applies a system font with no FONT block and removes a stale one", () => {
    const google = applyFontToSource(SRC, "Inter", findFont("Inter", "google")).source;
    const { source } = applyFontToSource(google, "Georgia");
    expect(source).toContain('FONT "Georgia, \'Times New Roman\', serif"');
    expect(source).not.toContain('FONT "Inter"');
    expect(source).not.toContain("google:Inter");
    expect(errors(source)).toEqual([]);
  });

  it("applies self-hosted and heading targets; creates STYLE when missing", () => {
    const bare = page(`    H1 "Hello"`);
    const { source, notes } = applyFontToSource(
      bare, "Inter", findFont("Inter", "self-hosted"), { target: "both" },
    );
    expect(source).toContain('SOURCE "fonts/inter.woff2"');
    expect(source).toContain('FONT "Inter, Arial, sans-serif"');
    expect(source).toContain("H1");
    expect(notes.join(" ")).toContain("fonts/inter.woff2");
    expect(errors(source)).toEqual([]);
    expect(compile(source).html).toContain("fonts/inter.woff2");
  });

  it("rejects unknown families, mismatched entries and unoffered weights", () => {
    expect(() => applyFontToSource(SRC, "Comic Papyrus")).toThrow(/not in the font library/);
    expect(() => applyFontToSource(SRC, "Lora", findFont("Inter", "google"))).toThrow(/not "Lora"/);
    expect(() => applyFontToSource(SRC, "Bebas Neue", undefined, { weights: [700] })).toThrow(/does not offer/);
  });
});
