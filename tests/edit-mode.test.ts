/**
 * Click-to-Edit (spec 2.1, Milestone 2): edit-mode emission, the
 * source-span map, simulated round-trip edits, escaping, the
 * non-edit golden guarantee, EDIT TRUE / --edit target selection,
 * proof validity, and budget accounting for the edit runtime.
 */

import { COMPILER_VERSION, SPEC_VERSION } from "../src/grammar.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { main } from "../src/cli.js";
import { verifyDocument } from "../src/verify.js";
import { extractProof, normaliseDocument, sha256 } from "../src/proof.js";
import { buildScene, focusOrder } from "../src/codegen/canvas.js";
import {
  applySpanEdit,
  escapeKelikString,
  shiftSpansAfterEdit,
  unescapeKelikLiteral,
  EDIT_JS_HELPERS,
  type EditSpan,
} from "../src/edit.js";

const FIXTURE = `// kelik: 2.1
PAGE "Edit Fixture"
HEAD
    TITLE "Edit Fixture"
END HEAD
BODY
    SIDEBAR
        H3 "Chapters"
        LINK
            TEXT "Intro chapter"
            URL "/intro"
            ACTIVE TRUE
        END
    END
    MAIN
        H1 "Main heading"
        H2 "Sub heading"
        P "A paragraph with \\"quotes\\" inside."
        TEXT "Inline text"
        LIST
            ITEM "First item"
            ITEM "Second item"
        END
        CODE "PAGE \\"Hi\\"\\nBODY"
        TABLE
            ROW
                CELL "Name"
                CELL "Value"
            END
            ROW
                CELL "Weight"
                CELL "356 bytes"
            END
        END
        LINK
            TEXT "Read more"
            URL "/more"
        END
        BUTTON "Inline button"
        BUTTON
            TEXT "Block button"
            VARIANT "dark"
        END
    END
END BODY
END PAGE
`;

/** Extract the embedded ED data (source + span map) from an edit page. */
function extractEditData(html: string): { file: string; src: string; spans: EditSpan[] } {
  const start = html.indexOf("var ED=");
  expect(start).toBeGreaterThanOrEqual(0);
  // Scan the balanced JSON value after "var ED=".
  let i = start + "var ED=".length;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let j = i; j < html.length; j += 1) {
    const ch = html[j] as string;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth += 1;
    else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) return JSON.parse(html.slice(i, j + 1));
    }
  }
  throw new Error("ED data not found");
}

describe("edit-mode emission", () => {
  it("compile --edit (options.edit) emits a canvas edit page with toolbar, source and span map", () => {
    const result = compile(FIXTURE, { edit: true, sourceName: "fixture.kelik" });
    expect(result.html).not.toBeNull();
    expect(result.edit).toBe(true);
    expect(result.target).toBe("canvas");
    const html = result.html as string;
    expect(html).toContain('id="kelik-editbar"');
    expect(html).toContain("Save .kelik");
    expect(html).toContain("Copy source");
    expect(html).toContain("Reset");
    expect(html).toContain("Text-only editing");
    expect(html).toContain("edit=([0-9]+)"); // #edit=<boxid> hook
    expect(html).toContain(EDIT_JS_HELPERS); // shared span-replacement helpers
    const ed = extractEditData(html);
    expect(ed.file).toBe("fixture.kelik");
    expect(ed.src).toBe(FIXTURE);
    expect(ed.spans).toEqual(result.editSpans);
    expect(result.parts["edit-runtime"]).toBeGreaterThan(0);
  });

  it("normal compiles carry no edit runtime, toolbar or span map", () => {
    for (const target of ["html", "canvas"] as const) {
      const result = compile(FIXTURE, { target });
      expect(result.edit).toBe(false);
      expect(result.editSpans).toEqual([]);
      expect(result.parts["edit-runtime"]).toBeUndefined();
      expect(result.html).not.toContain("kelik-editbar");
      expect(result.html).not.toContain("var ED=");
      expect(result.html).not.toContain("kApply");
    }
  });

  it("HEAD EDIT TRUE enables edit mode without the flag", () => {
    const source = FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    EDIT TRUE');
    const result = compile(source);
    expect(result.edit).toBe(true);
    expect(result.target).toBe("canvas");
    expect(result.html).toContain('id="kelik-editbar"');
    expect(result.editSpans.length).toBeGreaterThan(0);
  });

  it("EDIT with a string value is KL3010 (boolean expected)", () => {
    const source = FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    EDIT "yes"');
    const result = compile(source);
    expect(result.html).toBeNull();
    expect(result.diagnostics.some((d) => d.code === "KL3010")).toBe(true);
  });

  it("--edit with TARGET \"html\" selects canvas and reports the override note", () => {
    const source = FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    TARGET "html"');
    const result = compile(source, { edit: true });
    expect(result.target).toBe("canvas");
    expect(result.edit).toBe(true);
    expect(result.editNote).toContain('TARGET "html"');
    expect(result.editNote).toContain("canvas");
    expect(result.html).toContain("<canvas");
  });

  it("options.edit=false overrides HEAD EDIT TRUE", () => {
    const source = FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    EDIT TRUE');
    const result = compile(source, { edit: false });
    expect(result.edit).toBe(false);
    expect(result.html).not.toContain("kelik-editbar");
  });
});

describe("span mapping", () => {
  it("every span points at the string literal holding the element text", () => {
    const result = compile(FIXTURE, { edit: true });
    const spans = result.editSpans;
    const byKind = (kind: string) => spans.filter((s) => s.kind === kind);
    expect(byKind("H1").map((s) => s.text)).toEqual(["Main heading"]);
    expect(byKind("H2").map((s) => s.text)).toEqual(["Sub heading"]);
    expect(byKind("H3").map((s) => s.text)).toEqual(["Chapters"]);
    expect(byKind("P").map((s) => s.text)).toEqual(['A paragraph with "quotes" inside.']);
    expect(byKind("TEXT").map((s) => s.text)).toEqual(["Inline text"]);
    expect(byKind("ITEM").map((s) => s.text)).toEqual(["First item", "Second item"]);
    expect(byKind("CODE").map((s) => s.text)).toEqual(['PAGE "Hi"\nBODY']);
    expect(byKind("CELL").map((s) => s.text)).toEqual(["Name", "Value", "Weight", "356 bytes"]);
    // LINK text: the sidebar link and the main link, in document order.
    expect(byKind("LINK").map((s) => s.text)).toEqual(["Intro chapter", "Read more"]);
    expect(byKind("BUTTON").map((s) => s.text)).toEqual(["Inline button", "Block button"]);

    for (const span of spans) {
      const literal = FIXTURE.slice(span.start, span.end);
      expect(literal.startsWith('"') && literal.endsWith('"')).toBe(true);
      expect(unescapeKelikLiteral(literal)).toBe(span.text);
      // Line/column agree with the offsets.
      const lines = FIXTURE.split("\n");
      expect(lines[span.line - 1]?.slice(span.column - 1, span.endColumn - 1)).toBe(literal);
      expect(span.endLine).toBe(span.line);
    }
    // Ids are sequential in document order.
    expect(spans.map((s) => s.id)).toEqual(spans.map((_, i) => i));
    const starts = spans.map((s) => s.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it("a LINK without TEXT (defaults to its URL) is not editable", () => {
    const source = `PAGE "X"
HEAD
    TITLE "X"
END HEAD
BODY
    LINK
        URL "/plain"
    END
    BUTTON
        VARIANT "dark"
    END
END BODY
END PAGE
`;
    const result = compile(source, { edit: true });
    expect(result.editSpans).toEqual([]);
    expect(result.html).toContain('id="kelik-editbar"');
  });
});

describe("simulated edit round-trip", () => {
  it("applying a span edit produces source that checks clean and recompiles with the new text", () => {
    const result = compile(FIXTURE, { edit: true });
    const h1 = result.editSpans.find((s) => s.kind === "H1") as EditSpan;
    const edited = applySpanEdit(FIXTURE, h1, "A brand new heading");
    expect(edited.source).toContain('H1 "A brand new heading"');

    const recompiled = compile(edited.source, { edit: true });
    expect(recompiled.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(recompiled.html).toContain("A brand new heading");
    // The new span map points at the new literal.
    const newH1 = recompiled.editSpans.find((s) => s.kind === "H1") as EditSpan;
    expect(newH1.text).toBe("A brand new heading");
    expect(unescapeKelikLiteral(edited.source.slice(newH1.start, newH1.end))).toBe(
      "A brand new heading",
    );
  });

  it("two sequential edits shift later spans correctly", () => {
    const result = compile(FIXTURE, { edit: true });
    const spans = result.editSpans;
    const h1 = spans.find((s) => s.kind === "H1") as EditSpan;
    const cell = spans.filter((s) => s.kind === "CELL")[3] as EditSpan;

    const first = applySpanEdit(FIXTURE, h1, "Longer heading text here");
    const shifted = shiftSpansAfterEdit(spans, h1.id, "Longer heading text here", first);
    const shiftedCell = shifted.find((s) => s.id === cell.id) as EditSpan;
    expect(first.source.slice(shiftedCell.start, shiftedCell.end)).toBe('"356 bytes"');

    const second = applySpanEdit(first.source, shiftedCell, "512 bytes");
    const recompiled = compile(second.source);
    expect(recompiled.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(recompiled.html).toContain("512 bytes");
    expect(recompiled.html).toContain("Longer heading text here");
  });

  it("escaping round-trips quotes, backslashes, newlines and unicode", () => {
    const tricky = 'He said "hi" \\ then\nnew line — café ☕';
    expect(escapeKelikString(tricky)).toBe('He said \\"hi\\" \\\\ then\\nnew line — café ☕');
    expect(unescapeKelikLiteral(`"${escapeKelikString(tricky)}"`)).toBe(tricky);

    const result = compile(FIXTURE, { edit: true });
    const p = result.editSpans.find((s) => s.kind === "P") as EditSpan;
    const edited = applySpanEdit(FIXTURE, p, tricky);
    const reparsed = parse(edited.source);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const recompiled = compile(edited.source, { edit: true });
    const newP = recompiled.editSpans.find((s) => s.kind === "P") as EditSpan;
    expect(newP.text).toBe(tricky);
    expect(recompiled.html).toContain("café");
  });

  it("the emitted runtime helpers behave like the TS span logic", () => {
    // Evaluate the exact JS shipped in edit pages.
    const factory = new Function(
      `${EDIT_JS_HELPERS}; return { kEsc, kApply };`,
    ) as () => {
      kEsc: (s: string) => string;
      kApply: (src: string, sp: { start: number; end: number }, txt: string) => [string, number, number];
    };
    const { kEsc, kApply } = factory();
    const samples = ['plain', 'with "quotes"', "back\\slash", "two\nlines", "crlf\r\nline"];
    for (const sample of samples) {
      expect(kEsc(sample)).toBe(escapeKelikString(sample));
    }
    const result = compile(FIXTURE, { edit: true });
    const span = result.editSpans[0] as EditSpan;
    const viaJs = kApply(FIXTURE, span, 'Edited "now"');
    const viaTs = applySpanEdit(FIXTURE, span, 'Edited "now"');
    expect(viaJs[0]).toBe(viaTs.source);
    expect(viaJs[1]).toBe(viaTs.delta);
    expect(viaJs[2]).toBe(viaTs.newEnd);
  });
});

describe("non-edit output is unchanged (golden)", () => {
  // Golden hashes captured from the spec-3.1 compiler (3.1.0) for
  // these exact fixtures. They were recaptured at 3.1 because 3.1
  // changes rendered output (mobile hamburger nav + Chapters
  // sidebar toggle markup/runtime, CODE wrapping, spacing rhythm,
  // 48px tap targets, Reader button bottom-right). The comparison
  // normalises only the proof record's volatile fields
  // (bytes/gzip/build, zeroed by normaliseDocument), its version
  // fields (kelik/spec — a version bump necessarily changes them),
  // and the proof-internal `pad` convergence field. Everything
  // else — scene, runtime, mirror, CSS, shell — must hash
  // identically to 3.0 output.
  const HTML_FIXTURE = `// kelik: 2.0
PAGE "Golden"
HEAD
    TITLE "Golden Page"
    DESCRIPTION "Golden fixture"
END HEAD
BODY
    H1 "Golden heading"
    P "A golden paragraph with \\"quotes\\" and a \\\\ slash."
    LIST
        ITEM "First"
        ITEM "Second"
    END
    BUTTON "Press me"
END BODY
END PAGE
`;
  const CANVAS_FIXTURE = `// kelik: 2.0
PAGE "Golden Canvas"
HEAD
    TITLE "Golden Canvas"
    TARGET "canvas"
    BADGE TRUE
END HEAD
STYLE
    BACKGROUND "#F5F8FC"
    COLOR "#172B4D"
    HEADER
        BACKGROUND "#172B4D"
        COLOR "#FFFFFF"
    END
END STYLE
BODY
    HEADER
        H1 "Golden"
        NAV
            LINK
                TEXT "Home"
                URL "/"
            END
        END
    END
    SIDEBAR
        H3 "Chapters"
        LINK
            TEXT "Intro"
            URL "/intro"
            ACTIVE TRUE
        END
    END
    MAIN
        H1 "Canvas heading"
        P "Canvas paragraph."
        CODE "PAGE \\"Hi\\"\\nBODY"
        TABLE
            ROW
                CELL "Name"
                CELL "Value"
            END
            ROW
                CELL "Weight"
                CELL "356 bytes"
            END
        END
        BUTTON
            TEXT "Block button"
            VARIANT "dark"
        END
    END
    FOOTER
        P "Footer text"
    END
END BODY
END PAGE
`;

  function normalisedHash(doc: string): string {
    const swapped = doc
      .replaceAll(`"kelik":"${COMPILER_VERSION}"`, '"kelik":"2.0.0"')
      .replaceAll(`"spec":"${SPEC_VERSION}"`, '"spec":"2.0"');
    const proof = extractProof(swapped).fromComment;
    if (!proof) throw new Error("no proof");
    delete proof.pad;
    return sha256(normaliseDocument(swapped, proof));
  }

  it("html output matches the 3.7 golden hash", () => {
    // Recaptured in the 3.8 polish pass: pointer-focus outline
    // reset + tap-highlight removal in the a11y baseline CSS.
    // Recaptured again for the 3.8 builder pass: block-link
    // 44px tap-target minimum height.
    // Recaptured for 3.10 (Track A): the proof record gained the
    // measured a11y.tapTargets claim (+48 bytes across both
    // proof copies; output outside the proof is byte-identical).
    const result = compile(HTML_FIXTURE);
    expect(normalisedHash(result.html as string)).toBe(
      "f9dcd2759872b80e4f91f2e8ff34ae4b6b6dee81cdc1e4234babe77d0a9647ef",
    );
  });

  it("canvas output matches the 3.7 golden hash", () => {
    // Recaptured for spec 3.7 (interactions runtime, a11y proof
    // fields + skip link, tap-target CSS). Recaptured again in
    // the 3.7 WH a11y pass: canvas heading layout now honours
    // per-heading style overrides (SIZE/WEIGHT/COLOR/ALIGN/
    // margins/FONT from block-form heading props) and the header
    // brand rule covers H2 brands, changing normalised bytes.
    // Recaptured again in
    // the 3.7 Supabase milestone: canvas scene/mirror gained
    // data-panel call/pay handling and the mirror switch gained
    // an explicit default, changing normalised output bytes. Earlier: spec 3.2
    // (native scroll + overlay canvas + pointer
    // direction-lock + SVG supersampling + fixed-height box centring).
    // Previously recaptured during the WH parity pass: the canvas runtime now resets
    // cx.letterSpacing before measuring/drawing links, pills, buttons and
    // nav (a letterspaced heading/tagline previously leaked its spacing
    // into nav text), nav links no longer draw an underline (matching the
    // HTML target's `nav a { text-decoration: none }`), a leading header
    // IMAGE (logo) no longer pushes the heading below it (the heading now
    // sits beside the logo and the band height still covers the image),
    // form inputs take the page background/foreground colours (dark pages
    // no longer get white fields), clip their text to the field box, and
    // widen to 560px, and carousel slides crop from the centre instead
    // of the top. Recaptured in the 3.8 polish pass: focus-visible
    // modality (no ring on pointer focus), wrap-carousel eased
    // animation, Reader toggle visually hidden until keyboard
    // focus, sticky/text-stroke field collision fix, performance
    // guard. Recaptured again for spec 3.8 version fields.
    // Recaptured in the 3.9 device-matrix pass: fixed-header brand
    // fitting (brand/tagline measured at rendered size, shrunk to
    // one line, SZ override cleared for the brand render).
    // Recaptured for CODE style overrides: canvas code layout
    // reads per-node sz/szS (class/instance SIZE) instead of only
    // the theme code size, changing the runtime bytes.
    // Recaptured for 3.10 (Track A): the proof record gained the
    // measured a11y.tapTargets claim and the a11y.checks summary
    // (this fixture truthfully records headings:false and
    // tap-targets:false); output outside the proof is
    // byte-identical apart from the badge size text (63.0 →
    // 63.2 KB).
    // Recaptured for 3.10.1: the badge link now points at
    // kelik.zee-developers.co.uk (was kelik-theta.vercel.app)
    // and the proof records compilerVersion 3.10.1; scene and
    // mirror otherwise unchanged.
    // Recaptured for 3.12.0: the 3.11 canvas runtime
    // (Effects/FitLab) landed after the previous capture, so
    // plain canvas output changed; versions are normalised out
    // by normalisedHash, and Live-Data adds no bytes to a page
    // without BIND (runtime, config and proof.live absent).
    // Fixture content and mirror unchanged.
    // Recaptured for the MAK parity pack: canvas runtime gained
    // fullbleed sections, overlay carousel controls, traffic list
    // markers, header-nav nowrap shrink, row/col percentage widths
    // and the unified 760px breakpoint.
    // Recaptured for 3.20.23: since the MAK parity capture the
    // canvas runtime gained the container/col utility-class system
    // (withUtilityClasses), custom-font handling, global custom CSS
    // emission, reviews/carousel work and per-element
    // italic/nowrap/ellipsis state — unconditional runtime bytes on
    // every canvas page. Fixture content and mirror unchanged;
    // kelik verify passes on the recaptured output, and no utility
    // CSS, @font-face or favicon bytes are emitted for this fixture
    // (only classes/fonts the page uses are emitted).
    const result = compile(CANVAS_FIXTURE);
    expect(normalisedHash(result.html as string)).toBe(
      "2127ea635b1b584415bdbdab5415729aa075675bfed105e96f3c48115b2e8351",
    );
  });
});

describe("proof and budget interaction", () => {
  it("kelik verify passes on the unedited edit page", () => {
    const result = compile(FIXTURE, { edit: true });
    const report = verifyDocument(result.html as string);
    expect(report.claims.filter((c) => !c.ok)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("BUDGET applies to edit output and names the edit runtime as a contributor", () => {
    const plain = compile(FIXTURE, { target: "canvas" });
    const edited = compile(FIXTURE, { edit: true });
    // A budget the plain canvas page meets but the edit page exceeds.
    const budget = Math.floor((plain.bytes + edited.bytes) / 2);
    const source = FIXTURE.replace(
      '    TITLE "Edit Fixture"',
      `    TITLE "Edit Fixture"\n    BUDGET "${budget}B"`,
    );
    expect(compile(source, { target: "canvas" }).html).not.toBeNull();
    const over = compile(source, { edit: true });
    expect(over.html).toBeNull();
    const diag = over.diagnostics.find((d) => d.code === "KL3022");
    expect(diag).toBeDefined();
    expect(diag?.message).toContain("edit-runtime");
    expect(over.parts["edit-runtime"]).toBeGreaterThan(0);
  });

  it("edit mode preserves the Milestone 0 focus order of interactive elements", () => {
    const { ast } = parse(FIXTURE);
    if (!ast) throw new Error("parse failed");
    const plainScene = buildScene(ast);
    const edited = compile(FIXTURE, { edit: true });
    expect(edited.ast).not.toBeNull();
    // Interactive focus order (links/buttons/inputs/videos in
    // reading order) is identical with and without edit mode; the
    // edit runtime interleaves text regions into Tab traversal
    // without reordering the interactive sequence.
    expect(focusOrder(plainScene)).toEqual([
      { kind: "link", label: "Intro chapter" },
      { kind: "link", label: "Read more" },
      { kind: "button", label: "Inline button" },
      { kind: "button", label: "Block button" },
    ]);
    const html = edited.html as string;
    expect(html).toContain("buildFoc"); // combined Tab traversal
    expect(html).toContain("openEditor(regById(fe.e))"); // Enter opens the editor
  });
});

describe("CLI --edit", () => {
  let dir: string;
  let originalCwd: string;
  let stdoutText: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-edit-test-"));
    originalCwd = process.cwd();
    process.chdir(dir);
    stdoutText = "";
    stderrText = "";
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: unknown) => {
      stdoutText += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: unknown) => {
      stderrText += String(chunk);
      return true;
    });
  });

  afterEach(() => {
    process.chdir(originalCwd);
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("compile --edit writes page.edit.html and prints the TARGET override note", async () => {
    writeFileSync(
      join(dir, "page.kelik"),
      FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    TARGET "html"'),
    );
    const code = await main(["compile", "page.kelik", "--edit"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "page.edit.html"))).toBe(true);
    expect(existsSync(join(dir, "page.html"))).toBe(false);
    expect(stdoutText + stderrText).toContain('TARGET "html"');
    expect(stdoutText).toContain("edit mode");
    const html = readFileSync(join(dir, "page.edit.html"), "utf8");
    expect(html).toContain('id="kelik-editbar"');
    expect(extractEditData(html).file).toBe("page.kelik");
  });

  it("compile --edit -o honours the explicit output name; --json reports edit fields", async () => {
    writeFileSync(join(dir, "page.kelik"), FIXTURE);
    const code = await main(["compile", "page.kelik", "--edit", "-o", "custom.html", "--json"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "custom.html"))).toBe(true);
    const parsed = JSON.parse(stdoutText) as {
      ok: boolean;
      edit: boolean;
      editNote: string | null;
      output: string;
      parts: Record<string, number>;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.edit).toBe(true);
    expect(parsed.output).toBe("custom.html");
    expect(parsed.parts["edit-runtime"]).toBeGreaterThan(0);
  });

  it("HEAD EDIT TRUE compiles to page.edit.html without the flag", async () => {
    writeFileSync(
      join(dir, "page.kelik"),
      FIXTURE.replace('    TITLE "Edit Fixture"', '    TITLE "Edit Fixture"\n    EDIT TRUE'),
    );
    const code = await main(["compile", "page.kelik"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "page.edit.html"))).toBe(true);
  });
});
