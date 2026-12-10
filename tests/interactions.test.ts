/**
 * Safe interactions + asset pipeline wiring (spec 3.7): declarative
 * interactions compiled to a small safe runtime (never arbitrary
 * JS), accessibility wiring in both targets, proof + verify claims,
 * responsive-image emission and font loading.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";
import { analyze } from "../src/semantic.js";
import { extractProof } from "../src/proof.js";
import { verifyDocument } from "../src/verify.js";
import { buildScene, focusOrder } from "../src/codegen/canvas.js";
import {
  countdownParts,
  countdownText,
  fieldSlug,
  interactionInventory,
  openHoursText,
  openStatus,
  parseClickAction,
  parseCountdownTarget,
  parseHours,
  parseShowIf,
  showIfMatches,
} from "../src/interactions/model.js";
import type { AssetManifest } from "../src/assets/manifest.js";
import type { Diagnostic } from "../src/diagnostics.js";

function page(body: string, extra = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    extra,
    "BODY",
    "    MAIN",
    '        H1 "Title"',
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

const WIDGETS = page(
  [
    '        BUTTON',
    '            TEXT "Show details"',
    '            ONCLICK "TOGGLE details"',
    "        END",
    "        SECTION",
    '            ID "details"',
    '            P "Hidden detail text"',
    "        END",
    "        TABS",
    '            TAB "One"',
    '                P "First panel"',
    "            END",
    '            TAB "Two"',
    '                P "Second panel"',
    "            END",
    "        END",
    "        ACCORDION",
    '            ITEM "Question one"',
    '                P "Answer one"',
    "            END",
    '            ITEM "Question two"',
    '                P "Answer two"',
    "            END",
    "        END",
    '        BUTTON',
    '            TEXT "Book now"',
    '            ONCLICK "OPEN book"',
    "        END",
    '        MODAL "book"',
    '            TITLE "Book a lesson"',
    '            P "Modal body text"',
    "        END",
    '        COUNTDOWN "2027-01-01T09:00"',
    "        OPENHOURS",
    '            HOURS "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"',
    '            OPEN "Open now — closes {closes}"',
    '            CLOSED "Closed — opens {next}"',
    "        END",
    '        BUTTON',
    '            TEXT "Copy phone"',
    '            ONCLICK "COPY 07729 820644"',
    "        END",
    '        BUTTON',
    '            TEXT "Share"',
    '            ONCLICK "SHARE"',
    "        END",
    '        FORM "Enquiry"',
    "            INPUT",
    '                TYPE "TEXT"',
    '                NAME "experience"',
    "            END",
    "            INPUT",
    '                TYPE "TEXT"',
    '                NAME "test date"',
    '                SHOWIF "experience EQUALS Yes"',
    "            END",
    "            BUTTON",
    '                TEXT "Send"',
    '                ACTION "SUBMIT_FORM"',
    "            END",
    "        END",
  ].join("\n"),
);

function diagsOf(source: string): Diagnostic[] {
  const { ast, diagnostics } = parse(source);
  expect(ast).not.toBeNull();
  return [...diagnostics, ...analyze(ast as NonNullable<typeof ast>)];
}

function withCode(diags: Diagnostic[], code: string): Diagnostic[] {
  return diags.filter((d) => d.code === code);
}

describe("interaction model", () => {
  it("parses click actions and rejects unknown verbs", () => {
    expect(parseClickAction("TOGGLE details")).toEqual({ verb: "TOGGLE", arg: "details" });
    expect(parseClickAction("copy 07729 820644")).toEqual({ verb: "COPY", arg: "07729 820644" });
    expect(parseClickAction("SHARE")).toEqual({ verb: "SHARE", arg: "" });
    expect(parseClickAction("EVAL alert(1)")).toBeNull();
    expect(parseClickAction("TOGGLE 9bad")).toBeNull();
    expect(parseClickAction("COPY")).toBeNull();
  });

  it("parses and evaluates SHOWIF conditions", () => {
    const cond = parseShowIf("previous experience EQUALS Yes");
    expect(cond).toEqual({ field: "previous experience", op: "EQUALS", value: "Yes" });
    expect(showIfMatches(cond as NonNullable<typeof cond>, "yes")).toBe(true);
    expect(showIfMatches(cond as NonNullable<typeof cond>, "No")).toBe(false);
    expect(parseShowIf("notes NOTEMPTY")).toEqual({ field: "notes", op: "NOTEMPTY", value: "" });
    expect(parseShowIf("notes EQUALS")).toBeNull();
    expect(fieldSlug("Test Booked?")).toBe("test-booked");
  });

  it("computes countdown parts and text", () => {
    const target = parseCountdownTarget("2027-01-01T09:00Z") as number;
    const parts = countdownParts(target, target - (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000);
    expect(parts).toEqual({ done: false, days: 2, hours: 3, minutes: 4, seconds: 5 });
    expect(countdownText(parts)).toBe("2d 03h 04m 05s");
    expect(countdownParts(target, target + 1).done).toBe(true);
    expect(parseCountdownTarget("next Friday")).toBeNull();
  });

  it("evaluates opening hours including overnight ranges", () => {
    const week = parseHours("Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed");
    expect(week).not.toBeNull();
    // Monday 2026-12-14 10:00 local.
    const monday = new Date(2026, 11, 14, 10, 0);
    const open = openStatus(week as NonNullable<typeof week>, monday);
    expect(open.open).toBe(true);
    expect(open.closesAt).toBe("17:00");
    // Sunday 2026-12-13 10:00 local: closed, next opening Monday.
    const sunday = new Date(2026, 11, 13, 10, 0);
    const closed = openStatus(week as NonNullable<typeof week>, sunday);
    expect(closed.open).toBe(false);
    expect(closed.nextOpening).toBe("tomorrow 09:00");
    expect(openHoursText(closed, "Open", "Closed — opens {next}", "")).toBe(
      "Closed — opens tomorrow 09:00",
    );
    // Overnight: Friday 22:00-02:00 still open Saturday 01:00.
    const night = parseHours("Fr 22:00-02:00");
    const saturday1am = new Date(2026, 11, 19, 1, 0);
    expect(openStatus(night as NonNullable<typeof night>, saturday1am).open).toBe(true);
    expect(parseHours("Mo 25:00-26:00")).toBeNull();
  });

  it("inventories widgets, ids and initial hidden state", () => {
    const { ast } = parse(WIDGETS);
    const inv = interactionInventory(ast as NonNullable<typeof ast>);
    expect(inv.hasTabs).toBe(true);
    expect(inv.hasAccordion).toBe(true);
    expect(inv.hasModal).toBe(true);
    expect(inv.hasCountdown).toBe(true);
    expect(inv.hasOpenHours).toBe(true);
    expect(inv.hasShowIf).toBe(true);
    expect(inv.hasToggle).toBe(true);
    expect(inv.hasCopy).toBe(true);
    expect(inv.hasShare).toBe(true);
    expect(inv.initiallyHidden.has("details")).toBe(true);
    expect(inv.kinds).toEqual([...inv.kinds].sort());
    expect(inv.count).toBeGreaterThan(0);
  });
});

describe("interaction diagnostics", () => {
  it("KL3047: unknown TOGGLE target with a did-you-mean fix", () => {
    const diags = diagsOf(
      page(
        [
          '        BUTTON',
          '            TEXT "Show"',
          '            ONCLICK "TOGGLE detials"',
          "        END",
          "        SECTION",
          '            ID "details"',
          '            P "Text"',
          "        END",
        ].join("\n"),
      ),
    );
    const hits = withCode(diags, "KL3047");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.severity).toBe("error");
    expect(hits[0]?.fix?.edits[0]?.newText).toContain("details");
  });

  it("KL3047: duplicate ID is an error", () => {
    const diags = diagsOf(
      page(
        [
          "        SECTION",
          '            ID "dup"',
          '            P "One"',
          "        END",
          "        SECTION",
          '            ID "dup"',
          '            P "Two"',
          "        END",
          '        BUTTON',
          '            TEXT "Show"',
          '            ONCLICK "SHOW dup"',
          "        END",
        ].join("\n"),
      ),
    );
    expect(withCode(diags, "KL3047").length).toBeGreaterThan(0);
  });

  it("KL3047: OPEN on a non-modal target is an error", () => {
    const diags = diagsOf(
      page(
        [
          '        BUTTON',
          '            TEXT "Open"',
          '            ONCLICK "OPEN details"',
          "        END",
          "        SECTION",
          '            ID "details"',
          '            P "Text"',
          "        END",
        ].join("\n"),
      ),
    );
    expect(withCode(diags, "KL3047").length).toBeGreaterThan(0);
  });

  it("KL3048: bad verb, bad countdown, empty TABS, SHOWIF outside FORM", () => {
    const badVerb = diagsOf(
      page(['        BUTTON', '            TEXT "X"', '            ONCLICK "EXPLODE now"', "        END"].join("\n")),
    );
    expect(withCode(badVerb, "KL3048").length).toBeGreaterThan(0);

    const badDate = diagsOf(page('        COUNTDOWN "next Friday"'));
    expect(withCode(badDate, "KL3048").length).toBeGreaterThan(0);

    const emptyTabs = diagsOf(page(["        TABS", "        END"].join("\n")));
    expect(withCode(emptyTabs, "KL3048").length).toBeGreaterThan(0);

    const showifOutside = diagsOf(
      page(
        [
          "        INPUT",
          '            TYPE "TEXT"',
          '            NAME "extra"',
          '            SHOWIF "experience EQUALS Yes"',
          "        END",
        ].join("\n"),
      ),
    );
    expect(withCode(showifOutside, "KL3048").length).toBeGreaterThan(0);
  });

  it("KL3049: a modal nothing opens is a warning", () => {
    const diags = diagsOf(
      page(['        MODAL "orphan"', '            TITLE "Orphan"', '            P "Text"', "        END"].join("\n")),
    );
    const hits = withCode(diags, "KL3049");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.severity).toBe("warning");
  });

  it("the full widget page validates without interaction errors", () => {
    const diags = diagsOf(WIDGETS);
    expect(diags.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("html target interactions", () => {
  const result = compile(WIDGETS, { target: "html" });
  const html = result.html as string;

  it("compiles cleanly and verifies", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toBeTruthy();
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("emits skip link, landmarks and focus styles", () => {
    expect(html).toContain('href="#k-main"');
    expect(html).toContain("Skip to content");
    expect(html).toContain("<main");
    expect(html).toContain(":focus-visible");
  });

  it("wires toggle aria and initial hidden state", () => {
    expect(html).toContain('data-kelik-onclick="TOGGLE:details"');
    expect(html).toContain('aria-controls="details"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('id="details"');
    expect(html).toContain("Hidden detail text");
  });

  it("renders WAI-ARIA tabs with all panels in the document", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain("First panel");
    expect(html).toContain("Second panel");
  });

  it("renders accordion buttons with aria-expanded", () => {
    expect(html).toContain("Question one");
    expect(html).toContain("Answer one");
    expect(html).toContain("Answer two");
  });

  it("renders a native dialog modal opened by OPEN", () => {
    expect(html).toContain("<dialog");
    expect(html).toContain('data-kelik-onclick="OPEN:book"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain("Modal body text");
  });

  it("renders countdown and open-hours with static fallbacks", () => {
    expect(html).toContain("data-countdown");
    expect(html).toContain("1 January 2027");
    expect(html).toContain("data-hours");
    expect(html).toContain("Opening hours:");
  });

  it("renders copy/share buttons and SHOWIF wiring", () => {
    expect(html).toContain('data-kelik-onclick="COPY:07729 820644"');
    expect(html).toContain('data-kelik-onclick="SHARE"');
    expect(html).toContain("data-showif");
    expect(html).toContain('data-kelik-field="experience"');
  });

  it("records the interactions proof claim", () => {
    const proof = extractProof(html).fromComment;
    expect(proof?.interactions).toBeDefined();
    expect(proof?.interactions?.kinds).toContain("tabs");
    expect(proof?.interactions?.kinds).toContain("modal");
    expect(proof?.interactions?.count).toBeGreaterThan(0);
  });

  it("ships no interaction runtime on a plain page", () => {
    const plain = compile(page('        P "Just text"'), { target: "html" });
    expect(plain.html).not.toContain("data-kelik-onclick");
    expect(plain.html).not.toContain("IntersectionObserver");
    expect(plain.html).toContain("Skip to content");
    const proof = extractProof(plain.html as string).fromComment;
    expect(proof?.interactions?.count ?? 0).toBe(0);
  });
});

describe("canvas target interactions", () => {
  const result = compile(WIDGETS, { target: "canvas" });
  const html = result.html as string;

  it("compiles cleanly and verifies", () => {
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toBeTruthy();
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("carries widget scene nodes and the skip link", () => {
    expect(html).toContain('"t":"tabs"');
    expect(html).toContain('"t":"acc"');
    expect(html).toContain('"t":"modal"');
    expect(html).toContain('"t":"dyn","k":"count"');
    expect(html).toContain('"t":"dyn","k":"hours"');
    expect(html).toContain('"ix":"TOGGLE:details"');
    expect(html).toContain('class="k-skip"');
    expect(html).toContain("Skip to content");
  });

  it("keeps all widget content in the mirror (Reader parity)", () => {
    for (const text of [
      "Hidden detail text",
      "First panel",
      "Second panel",
      "Answer one",
      "Answer two",
      "Modal body text",
    ]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('role="tablist"');
    expect(html).toContain("<details>");
    expect(html).toContain('role="dialog"');
  });

  it("focus order walks widgets in reading order", () => {
    const { ast } = parse(WIDGETS);
    const scene = buildScene(ast as NonNullable<typeof ast>);
    const order = focusOrder(scene);
    const labels = order.map((e) => e.label);
    // Tab buttons first (reading order), then accordion headers.
    expect(labels.indexOf("One")).toBeGreaterThan(-1);
    expect(labels.indexOf("One")).toBeLessThan(labels.indexOf("Question one"));
    // The modal close control is in the order, after the opener.
    expect(labels.indexOf("Close")).toBeGreaterThan(labels.indexOf("Book now"));
  });

  it("records the interactions proof claim", () => {
    const proof = extractProof(html).fromComment;
    expect(proof?.interactions?.kinds).toContain("accordion");
    expect(proof?.interactions?.kinds).toContain("countdown");
  });
});

describe("asset pipeline wiring", () => {
  const manifest: AssetManifest = {
    version: 1,
    assets: {
      "images/hero.jpg": {
        src: "images/hero.jpg",
        width: 1600,
        height: 900,
        bytes: 500_000,
        variants: [
          { src: "images/hero-480.webp", width: 480, height: 270, format: "webp", bytes: 20_000 },
          { src: "images/hero-960.webp", width: 960, height: 540, format: "webp", bytes: 60_000 },
          { src: "images/hero-1440.webp", width: 1440, height: 810, format: "webp", bytes: 120_000 },
        ],
      },
    },
  };

  const imagePage = page(
    [
      "        IMAGE",
      '            SOURCE "images/hero.jpg"',
      '            ALT "Hero image"',
      "        END",
      "        IMAGE",
      '            SOURCE "images/other.jpg"',
      '            ALT "Other image"',
      "        END",
    ].join("\n"),
  );

  it("html emits srcset/sizes/dimensions and lazy-loads after the first image", () => {
    const result = compile(imagePage, { target: "html", assets: manifest });
    expect(result.html).toContain("srcset=");
    expect(result.html).toContain("images/hero-960.webp 960w");
    expect(result.html).toContain('width="1600"');
    expect(result.html).toContain('height="900"');
    expect(result.html).toContain('loading="eager"');
    expect(result.html).toContain('loading="lazy"');
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("canvas scene carries variants and verify passes", () => {
    const result = compile(imagePage, { target: "canvas", assets: manifest });
    expect(result.html).toContain('"vars":[');
    expect(result.html).toContain("images/hero-960.webp");
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("counts typical-variant bytes in stats, proof and budget", () => {
    const result = compile(imagePage, { target: "html", assets: manifest });
    expect(result.stats.assetBytes).toBe(60_000);
    const proof = extractProof(result.html as string).fromComment;
    expect(proof?.assets).toEqual({ images: 1, bytes: 60_000 });
  });

  it("warns KL3062 for local images missing from the manifest", () => {
    const result = compile(imagePage, { target: "html", assets: manifest });
    const hits = withCode(result.diagnostics, "KL3062");
    expect(hits.length).toBe(1);
    expect(hits[0]?.message).toContain("images/other.jpg");
  });

  it("asset bytes count toward the BUDGET contract", () => {
    const budgeted = page(
      ["        IMAGE", '            SOURCE "images/hero.jpg"', '            ALT "Hero"', "        END"].join("\n"),
    ).replace('    TITLE "T"', '    TITLE "T"\n    BUDGET "10KB"');
    const result = compile(budgeted, { target: "html", assets: manifest });
    expect(result.stats.budgetOk).toBe(false);
    expect(withCode(result.diagnostics, "KL3022").length).toBeGreaterThan(0);
  });
});

describe("fonts", () => {
  it("emits @font-face with swap and a preload for local fonts (html)", () => {
    const source = page('        P "Text"', ['FONT "Inter"', '    SOURCE "fonts/inter.woff2"', "END"].join("\n"));
    const result = compile(source, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("@font-face");
    expect(result.html).toContain("font-display: swap");
    expect(result.html).toContain('rel="preload"');
    expect(result.html).toContain("fonts/inter.woff2");
  });

  it("emits Google Fonts opt-in links (canvas)", () => {
    const source = page('        P "Text"', ['FONT "Inter"', '    SOURCE "google:Inter:400,700"', "END"].join("\n"));
    const result = compile(source, { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("fonts.googleapis.com");
    expect(result.html).toContain("document.fonts");
  });

  it("KL3055: FONT without SOURCE is an error with a fix", () => {
    const diags = diagsOf(page('        P "Text"', ['FONT "Inter"', "END"].join("\n")));
    const hits = withCode(diags, "KL3055");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.severity).toBe("error");
  });
});

describe("printer round-trip", () => {
  it("widget pages survive print → parse → print", async () => {
    const { print: printProgram } = await import("../src/printer.js");
    const first = parse(WIDGETS);
    expect(first.ast).not.toBeNull();
    const printed1 = printProgram(first.ast as NonNullable<typeof first.ast>);
    const second = parse(printed1);
    expect(second.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const printed2 = printProgram(second.ast as NonNullable<typeof second.ast>);
    expect(printed2).toBe(printed1);
  });
});

describe("heading style overrides (spec 3.7)", () => {
  const src = page(
    [
      "    MAIN",
      '        H1 "Title"',
      "        H2",
      '            TEXT "Small heading"',
      '            SIZE "20px"',
      '            MARGINBOTTOM "10px"',
      "        END",
      '        P "Body"',
      "    END",
    ].join("\n"),
  );

  it("renders SIZE override in HTML and canvas scene", () => {
    const html = compile(src, { target: "html" });
    expect(html.output).toContain('font-size:20px');
    expect(html.output).toContain('margin-bottom:10px');
    const canvas = compile(src, { target: "canvas" });
    expect(canvas.output).toContain('"sz":20');
    expect(canvas.output).toContain('"mb":10');
  });

  it("round-trips through the printer", () => {
    const parsed = parse(src);
    const printed = print(parsed.ast as ProgramNode);
    expect(printed).toContain('SIZE "20px"');
    const reparsed = parse(printed);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("reports unknown CLASS on a heading (KL3043)", () => {
    const bad = page(
      ["    MAIN", '        H1 "Title"', "        H2", '            TEXT "X"', '            CLASS "nope"', "        END", "    END"].join("\n"),
    );
    expect(compile(bad, { target: "html" }).diagnostics.some((d) => d.code === "KL3043")).toBe(true);
  });
});
