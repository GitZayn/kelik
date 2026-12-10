/**
 * CODE style overrides: a block-form CODE may carry CLASS / SIZE /
 * PADDING lines so a code window can shrink on small screens (the
 * Kelik site's mobile compiler card). HTML emits the class + media
 * variant, canvas carries sz/szS, the printer round-trips, and an
 * unknown class is KL3043.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/index.js";
import { parse } from "../src/parser.js";
import { print } from "../src/printer.js";

const SRC = `PAGE "CodeClass"
HEAD
    TITLE "CodeClass"
END HEAD
STYLES
    CLASS "cc-code"
        SIZE "12.5px"
        PADDING "14px 12px"
        MOBILE
            SIZE "11px"
        END
    END
END STYLES
BODY
    MAIN
        CODE
            TITLE "page.kelik"
            CLASS "cc-code"
            TEXT "PAGE \\"Hi\\""
        END
        CODE
            SIZE "10px"
            TEXT "P \\"x\\""
        END
    END
END BODY
END PAGE
`;

describe("CODE style overrides", () => {
  it("HTML carries the class on the code window and the mobile size in the media query", () => {
    const { html, diagnostics } = compile(SRC);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(html).toContain('class="codewin cc-code"');
    expect(html).toContain(".cc-code{font-size:12.5px;padding:14px 12px}");
    expect(html).toContain("@media(max-width:760px){.cc-code{font-size:11px}}");
  });

  it("instance SIZE renders as inline style on the pre", () => {
    const { html } = compile(SRC);
    expect(html).toContain('style="font-size:10px"');
  });

  it("canvas scene carries sz/szS for the code node", () => {
    const { html } = compile(SRC.replace('TARGET "html"', ""), { target: "canvas" });
    expect(html).toContain('"sz":12.5');
    expect(html).toContain('"szS":11');
  });

  it("printer round-trips CLASS inside the CODE block", () => {
    const printed = print(parse(SRC).ast as NonNullable<ReturnType<typeof parse>["ast"]>);
    expect(printed).toContain('CLASS "cc-code"');
    const again = compile(printed);
    expect(again.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(again.html).toContain('class="codewin cc-code"');
  });

  it("unknown class on CODE is KL3043", () => {
    const { diagnostics } = compile(SRC.replace('"cc-code"', '"nope"'));
    expect(diagnostics.some((d) => d.code === "KL3043")).toBe(true);
  });
});
