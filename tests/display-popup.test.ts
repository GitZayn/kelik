/**
 * Display conditions + popup triggers/rules (spec 13.30):
 * SHOWWHEN/HIDEWHEN targeting decided at compile time where the
 * build knows the facts (page type/path, category, tag, author)
 * and shipped as a visible runtime rule where the visitor
 * decides (user, device, referrer, campaign, date); MODAL popup
 * triggers (load/scroll/element/idle/exit) gated by frequency,
 * device, referrer and schedule, closing after a confirmed form
 * submit. Both targets, proof + verify claims, Builder panel.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import {
  evaluateDisplay,
  frequencyAllows,
  parseDisplayCondition,
  parsePopupDevices,
  parsePopupFrequency,
  parsePopupReferrers,
  parsePopupSchedule,
  parsePopupTriggers,
} from "../src/display/model.js";
import { addBlock, builderBlock } from "../src/builder/kelik-builder.js";
import {
  DISPLAY_PANEL_FIELDS,
  applyDisplayProps,
} from "../src/builder/studio-core.js";

function page(body: string, headExtra = ""): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    headExtra,
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "Title"',
    body,
    "    END MAIN",
    "END BODY",
    "END PAGE",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

const SECTION = (props: string, text: string) =>
  [
    "        SECTION",
    ...props.split("\n").map((p) => `            ${p}`),
    `            H2 "${text}"`,
    "        END SECTION",
  ].join("\n");

const POPUP = page(
  [
    '        DIV',
    '            ID "pricing"',
    '            P "Pricing here"',
    "        END DIV",
    '        MODAL "offer"',
    '            TITLE "Offer"',
    '            TRIGGER "load:5s, scroll:50%, element:pricing, idle:30s, exit"',
    '            FREQUENCY "cap:2/7d"',
    '            DEVICE "mobile|tablet"',
    '            REFERRER "google.com|direct"',
    '            SCHEDULE "2026-12-01..2026-12-31"',
    '            CLOSEAFTERSUBMIT "true"',
    '            FORM',
    '                ACTION "https://example.com/hook"',
    "                INPUT",
    '                    TYPE "EMAIL"',
    '                    NAME "Email"',
    "                END INPUT",
    '                BUTTON',
    '                    TEXT "Join"',
    '                    ACTION "SUBMIT_FORM"',
    "                END BUTTON",
    "            END FORM",
    "        END MODAL",
  ].join("\n"),
);

describe("display condition model", () => {
  it("parses clauses with alternatives and rejects bad rules", () => {
    expect(parseDisplayCondition("page:post, category:news|sport")).toEqual([
      { key: "page", values: ["post"] },
      { key: "category", values: ["news", "sport"] },
    ]);
    expect(parseDisplayCondition("nonsense")).toBeNull();
    expect(parseDisplayCondition("device:watch")).toBeNull();
    expect(parseDisplayCondition("after:not-a-date")).toBeNull();
    expect(parseDisplayCondition("")).toBeNull();
  });

  it("evaluates compile-known and visitor facts, tri-state", () => {
    const cond = parseDisplayCondition("category:news, device:mobile");
    expect(evaluateDisplay(cond, null, { categories: ["news"] })).toBeNull();
    expect(evaluateDisplay(cond, null, { categories: ["sport"] })).toBe(false);
    expect(
      evaluateDisplay(cond, null, { categories: ["news"], device: "mobile" }),
    ).toBe(true);
    expect(
      evaluateDisplay(cond, null, { categories: ["news"], device: "desktop" }),
    ).toBe(false);
    const hide = parseDisplayCondition("user:signed-in, referrer:google.com");
    expect(evaluateDisplay(null, hide, { user: ["signed-in", "member"] })).toBe(false);
    expect(
      evaluateDisplay(null, hide, { user: ["signed-out"], referrer: "https://bing.com/" }),
    ).toBe(true);
    const dated = parseDisplayCondition("date:2026-12-01..2026-12-31");
    expect(
      evaluateDisplay(dated, null, { now: Date.parse("2026-12-31T23:00:00Z") }),
    ).toBe(true);
    expect(
      evaluateDisplay(dated, null, { now: Date.parse("2027-01-01T00:00:00Z") }),
    ).toBe(false);
  });

  it("parses popup triggers, frequency, device, referrer, schedule", () => {
    expect(parsePopupTriggers("load:5s, scroll:50%, element:#pricing, idle:30s, exit")).toEqual([
      { kind: "load", value: 5 },
      { kind: "scroll", value: 50 },
      { kind: "element", value: "pricing" },
      { kind: "idle", value: 30 },
      { kind: "exit" },
    ]);
    expect(parsePopupTriggers("hover:2s")).toBeNull();
    expect(parsePopupFrequency("cap:3/7d")).toEqual({ kind: "cap", cap: 3, days: 7 });
    expect(parsePopupFrequency("sometimes")).toBeNull();
    expect(parsePopupDevices("mobile|tablet")).toEqual(["mobile", "tablet"]);
    expect(parsePopupDevices("watch")).toBeNull();
    expect(parsePopupReferrers("Google.com|direct")).toEqual(["google.com", "direct"]);
    expect(parsePopupSchedule("2026-12-01..")?.fromRaw).toBe("2026-12-01");
    expect(parsePopupSchedule("2026-12-31..2026-12-01")).toBeNull();
  });

  it("frequency gate: once, session, cap with rolling window", () => {
    const now = Date.parse("2026-12-13T12:00:00Z");
    expect(frequencyAllows({ kind: "once" }, [], now)).toBe(true);
    expect(frequencyAllows({ kind: "once" }, [now], now)).toBe(false);
    expect(frequencyAllows({ kind: "session" }, [now], now)).toBe(false);
    expect(
      frequencyAllows({ kind: "cap", cap: 2, days: 7 }, [now, now - 8 * 86400000], now),
    ).toBe(true);
    expect(
      frequencyAllows({ kind: "cap", cap: 2, days: 7 }, [now, now - 86400000], now),
    ).toBe(false);
  });
});

describe("display conditions compile", () => {
  it("prunes decided-hide, strips decided-show, ships visitor remainder", () => {
    const src = page(
      [
        SECTION('SHOWWHEN "category:news, device:mobile"', "News on mobile"),
        SECTION('SHOWWHEN "category:sport"', "Sport only"),
        SECTION('HIDEWHEN "user:signed-in"', "Guest banner"),
      ].join("\n"),
    );
    const result = compile(src, {
      target: "html",
      displayContext: { pageType: "post", path: "blog/x.html", categories: ["news"] },
    });
    expect(result.diagnostics).toEqual([]);
    const html = result.html as string;
    expect(html).toContain("News on mobile");
    expect(html).not.toContain("Sport only");
    expect(html).toContain("Guest banner");
    // Only the visitor clauses remain as runtime rules.
    expect(html).toContain("data-kelik-display=");
    expect(html).toContain("device");
    expect(html).not.toContain("category");
    // SHOWWHEN starts hidden; HIDEWHEN starts visible.
    expect(html).toMatch(/hidden[^>]*data-kelik-display|data-kelik-display[^>]*hidden/);
    expect(result.proof?.interactions.kinds).toContain("display");
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("author falls back to HEAD AUTHOR; page type from known path", () => {
    const src = page(
      [
        SECTION('SHOWWHEN "author:zain-ali"', "By Zain"),
        SECTION('SHOWWHEN "author:someone-else"', "By Other"),
        SECTION('SHOWWHEN "page:home"', "Home only"),
      ].join("\n"),
      '    AUTHOR "Zain Ali"',
    );
    const result = compile(src, { target: "html", sourceName: "index.kelik" });
    const html = result.html as string;
    expect(html).toContain("By Zain");
    expect(html).not.toContain("By Other");
    expect(html).toContain("Home only");
    expect(html).not.toContain("data-kelik-display");
  });

  it("warns KL3179 when category has no compile context", () => {
    const src = page(SECTION('SHOWWHEN "category:news"', "News"));
    const result = compile(src, { target: "html" });
    expect(result.diagnostics.some((d) => d.code === "KL3179" && d.severity === "warning")).toBe(true);
  });

  it("rejects invalid conditions and display props on INPUT", () => {
    const bad = compile(page(SECTION('SHOWWHEN "device:watch"', "X")), { target: "html" });
    expect(bad.diagnostics.some((d) => d.code === "KL3179" && d.severity === "error")).toBe(true);
    const input = compile(
      page(
        [
          '        FORM',
          '            ACTION "https://example.com/hook"',
          '            INPUT "Email"',
          '                NAME "email"',
          '                SHOWWHEN "device:mobile"',
          "            END INPUT",
          "        END FORM",
        ].join("\n"),
      ),
      { target: "html" },
    );
    expect(input.diagnostics.some((d) => d.code === "KL3179")).toBe(true);
  });

  it("TABS and ACCORDION carry display conditions in both targets", () => {
    const tabs = page(
      ["        TABS", '            SHOWWHEN "device:mobile"', '            TAB "One"', '                P "First"', "            END TAB", "        END TABS"].join("\n"),
    );
    const acc = page(
      ["        ACCORDION", '            SHOWWHEN "device:mobile"', '            ITEM "Q"', '                P "A"', "            END ITEM", "        END ACCORDION"].join("\n"),
    );
    for (const src of [tabs, acc]) {
      for (const target of ["html", "canvas"] as const) {
        const result = compile(src, { target });
        expect(result.diagnostics).toEqual([]);
        expect(result.output as string).toMatch(/data-kelik-display=|"dsp":/);
      }
    }
  });
});

describe("popup rules compile", () => {
  it("emits the popup payload and runtime in HTML, no KL3049", () => {
    const result = compile(POPUP, { target: "html" });
    expect(result.diagnostics).toEqual([]);
    const html = result.html as string;
    expect(html).toContain("data-kelik-popup=");
    expect(html).toContain("kelik-popup:");
    expect(html).toContain("kelik:form-success");
    expect(html).toContain("mouseleave");
    expect(html).toContain("IntersectionObserver");
    expect(result.proof?.interactions.kinds).toEqual(
      expect.arrayContaining(["modal", "popup"]),
    );
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("rejects invalid popup rules, unknown trigger element, popup props off MODAL", () => {
    const badTrigger = compile(
      page(['        MODAL "m"', '            TITLE "M"', '            TRIGGER "element:missing"', '            P "x"', "        END MODAL"].join("\n")),
      { target: "html" },
    );
    expect(badTrigger.diagnostics.some((d) => d.code === "KL3180")).toBe(true);
    const offModal = compile(page(SECTION('TRIGGER "load:5s"', "X")), { target: "html" });
    expect(offModal.diagnostics.some((d) => d.code === "KL3180")).toBe(true);
    const badFreq = compile(
      page(['        MODAL "m"', '            TITLE "M"', '            TRIGGER "load"', '            FREQUENCY "sometimes"', '            P "x"', "        END MODAL"].join("\n")),
      { target: "html" },
    );
    expect(badFreq.diagnostics.some((d) => d.code === "KL3180")).toBe(true);
  });

  it("display-gated modal is excluded from the no-JS inline fallback", () => {
    const src = page(
      [
        '        BUTTON',
        '            TEXT "Open"',
        '            ONCLICK "OPEN gated"',
        "        END BUTTON",
        '        MODAL "gated"',
        '            TITLE "Gated"',
        '            SHOWWHEN "user:signed-in"',
        '            P "Members only"',
        "        END MODAL",
      ].join("\n"),
    );
    const result = compile(src, { target: "html" });
    const html = result.html as string;
    expect(html).toContain("data-kelik-display=");
    expect(html).toContain("dialog[data-kelik-modal]:not([data-kelik-display])");
    expect(verifyDocument(html).ok).toBe(true);
  });
});

describe("canvas target parity", () => {
  it("scene carries dsp/pop, mirror keeps the text, proof verifies", () => {
    const src = page(
      [
        SECTION('SHOWWHEN "device:mobile"', "Mobile note"),
        '        MODAL "offer"',
        '            TITLE "Offer"',
        '            TRIGGER "scroll:50%, exit"',
        '            FREQUENCY "once"',
        '            P "Popup body"',
        "        END MODAL",
      ].join("\n"),
    );
    const result = compile(src, { target: "canvas" });
    expect(result.diagnostics).toEqual([]);
    const out = result.output as string;
    expect(out).toContain('"dsp":');
    expect(out).toContain('"pop":');
    expect(out).toContain("Mobile note");
    expect(out).toContain("Popup body");
    expect(result.proof?.mirrorOk).toBe(true);
    expect(result.proof?.interactions.kinds).toEqual(
      expect.arrayContaining(["display", "modal", "popup"]),
    );
    expect(verifyDocument(out).ok).toBe(true);
  });

  it("compile-pruned content is absent from scene and mirror", () => {
    const src = page(SECTION('SHOWWHEN "category:sport"', "Sport only"));
    const result = compile(src, {
      target: "canvas",
      displayContext: { categories: ["news"] },
    });
    expect(result.output as string).not.toContain("Sport only");
  });
});

describe("builder palette and panel", () => {
  it("popup palette block carries trigger + frequency and compiles clean", () => {
    expect(builderBlock("popup").description).toMatch(/automatic triggers/i);
    const { source } = addBlock(page(""), "popup");
    expect(source).toContain('TRIGGER "load:5s"');
    expect(source).toContain('FREQUENCY "once"');
    const result = compile(source, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html as string).toContain("data-kelik-popup=");
  });

  it("applyDisplayProps validates, writes and clears rules", () => {
    const src = page(SECTION('PADDING "24px"', "Hello"));
    const next = applyDisplayProps(src, 1, { SHOWWHEN: "page:post, device:mobile" });
    expect(next).toContain('SHOWWHEN "page:post, device:mobile"');
    const cleared = applyDisplayProps(next, 1, { SHOWWHEN: "" });
    expect(cleared).not.toContain("SHOWWHEN");
    expect(() => applyDisplayProps(src, 1, { SHOWWHEN: "device:watch" })).toThrow();
    expect(() => applyDisplayProps(src, 1, { TRIGGER: "load:5s" })).toThrow(/MODAL/);
    expect(DISPLAY_PANEL_FIELDS.map((f) => f.prop)).toContain("CLOSEAFTERSUBMIT");
  });

  it("applyDisplayProps edits a nested MODAL popup rule", () => {
    const { source } = addBlock(page(""), "popup");
    // Section children: H2, P, BUTTON, MODAL at path 3.
    const next = applyDisplayProps(source, 1, { TRIGGER: "scroll:50%, exit", FREQUENCY: "session" }, "3");
    expect(next).toContain('TRIGGER "scroll:50%, exit"');
    expect(next).toContain('FREQUENCY "session"');
    const result = compile(next, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});
