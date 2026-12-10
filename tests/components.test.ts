/**
 * COMPONENT / USE (spec 3.8): reusable parameterised templates
 * with props + a single SLOT, expanded at compile time.
 */

import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";

function page(pageLevel: string, body: string): string {
  return `PAGE "T"\nHEAD\n    TITLE "T"\n    DESCRIPTION "D"\n    LANGUAGE "English"\nEND HEAD\n${pageLevel}\nBODY\n    MAIN\n${body}\n    END MAIN\nEND BODY\nEND PAGE\n`;
}

const CARD = `COMPONENT "PriceCard"
    PROP "title" TEXT REQUIRED
    PROP "price" TEXT "Ask for a quote"
    DIV
        H2 "{{title}}"
        P "{{price}}"
        SLOT "content"
    END DIV
END COMPONENT`;

function errors(source: string): string[] {
  return compile(source).diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
}

describe("COMPONENT / USE", () => {
  it("substitutes props, defaults and slot children", () => {
    const source = page(
      CARD,
      `    USE "PriceCard"
        title "Manual lessons"
        price "£38/hr"
        P "First lesson half price."
    END USE
    USE "PriceCard"
        title "Automatic lessons"
    END USE`,
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("Manual lessons");
    expect(result.html).toContain("£38/hr");
    expect(result.html).toContain("First lesson half price.");
    expect(result.html).toContain("Automatic lessons");
    expect(result.html).toContain("Ask for a quote");
  });

  it("renders identically on the canvas target (mirror carries the text)", () => {
    const source = page(CARD, `    USE "PriceCard"\n        title "Manual lessons"\n    END USE`);
    const result = compile(source, { target: "canvas" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain("Manual lessons");
  });

  it("supports nested components", () => {
    const source = page(
      `COMPONENT "Badge"
    PROP "label" TEXT REQUIRED
    P "{{label}}"
END COMPONENT
COMPONENT "Panel"
    PROP "heading" TEXT REQUIRED
    DIV
        H2 "{{heading}}"
        USE "Badge"
            label "New"
        END USE
    END DIV
END COMPONENT`,
      `    USE "Panel"\n        heading "Welcome"\n    END USE`,
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("Welcome");
    expect(result.html).toContain("New");
  });

  it("unknown component is KL3070 with a did-you-mean fix", () => {
    const source = page(CARD, `    USE "PriceCards"\n        title "X"\n    END USE`);
    const diag = compile(source).diagnostics.find((d) => d.code === "KL3070");
    expect(diag).toBeTruthy();
    expect(diag?.message).toContain("PriceCard");
  });

  it("missing REQUIRED prop and unknown prop are KL3071", () => {
    const missing = page(CARD, `    USE "PriceCard"\n        price "£10"\n    END USE`);
    expect(errors(missing)).toContain("KL3071");
    const unknown = page(CARD, `    USE "PriceCard"\n        title "X"\n        colour "red"\n    END USE`);
    expect(errors(unknown)).toContain("KL3071");
  });

  it("slot children without a SLOT and cycles are KL3072", () => {
    const noSlot = page(
      `COMPONENT "Plain"\n    PROP "title" TEXT REQUIRED\n    H2 "{{title}}"\nEND COMPONENT`,
      `    USE "Plain"\n        title "X"\n        P "orphan"\n    END USE`,
    );
    expect(errors(noSlot)).toContain("KL3072");
    const cycle = page(
      `COMPONENT "Loop"\n    USE "Loop"\nEND COMPONENT`,
      `    USE "Loop"`,
    );
    expect(errors(cycle)).toContain("KL3072");
  });

  it("round-trips through the printer", () => {
    const source = page(
      CARD,
      `    USE "PriceCard"\n        title "Manual lessons"\n        P "Slot text."\n    END USE`,
    );
    const parsed = parse(source);
    expect(parsed.ast).toBeTruthy();
    const reparsed = parse(print(parsed.ast as never));
    expect(canonicalize(reparsed.ast as never)).toEqual(canonicalize(parsed.ast as never));
  });
});
