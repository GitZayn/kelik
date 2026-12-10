/**
 * Spec 2.0 (Milestone 0): target selection and canvas accessibility.
 *
 * Target selection order: explicit option (CLI --target / project
 * target) > HEAD TARGET > "html" default. Canvas pages carry a
 * keyboard focus order in reading order, landmark-structured mirror,
 * and a Reader view toggle; HTML pages carry none of the canvas
 * chrome.
 */

import { describe, it, expect } from "vitest";
import { compile, pageTarget, resolveTarget } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { applyEdits } from "../src/fixes.js";
import { buildScene, focusOrder } from "../src/codegen/canvas.js";
import { verifyDocument } from "../src/verify.js";

function page(headExtra = "", body = '    H1 "Hi"\n    P "Text."'): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    headExtra,
    "END HEAD",
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

const FOCUS_FIXTURE_BODY = [
  "    HEADER",
  '        H1 "Site"',
  "        NAV",
  "            LINK",
  '                TEXT "Home"',
  '                URL "/"',
  "            END",
  "            LINK",
  '                TEXT "About"',
  '                URL "/about"',
  "            END",
  "        END",
  "    END",
  "    MAIN",
  '        P "Welcome."',
  '        BUTTON "Book now"',
  '        FORM "Contact"',
  "            INPUT",
  '                TYPE "TEXT"',
  '                NAME "Full Name"',
  "            END",
  "            INPUT",
  '                TYPE "EMAIL"',
  '                NAME "Email"',
  "            END",
  "            BUTTON",
  '                TEXT "Send"',
  '                ACTION "SUBMIT_FORM"',
  "            END",
  "        END",
  "    END",
  "    FOOTER",
  "        LINK",
  '            TEXT "Privacy"',
  '            URL "/privacy"',
  "        END",
  "    END",
].join("\n");

describe("target selection (spec 2.0)", () => {
  it("defaults to html: no TARGET and no option produces no <canvas>", () => {
    const result = compile(page());
    expect(result.target).toBe("html");
    expect(result.html).not.toContain("<canvas");
    expect(result.html).toContain("<h1>Hi</h1>");
  });

  it("honours HEAD TARGET \"canvas\"", () => {
    const result = compile(page('    TARGET "canvas"'));
    expect(result.target).toBe("canvas");
    expect(result.html).toContain("<canvas");
  });

  it("honours HEAD TARGET \"html\" explicitly", () => {
    const result = compile(page('    TARGET "html"'));
    expect(result.target).toBe("html");
    expect(result.html).not.toContain("<canvas");
  });

  it("an explicit option (CLI --target) beats HEAD TARGET", () => {
    const canvasPage = compile(page('    TARGET "canvas"'), { target: "html" });
    expect(canvasPage.target).toBe("html");
    expect(canvasPage.html).not.toContain("<canvas");
    const htmlPage = compile(page('    TARGET "html"'), { target: "canvas" });
    expect(htmlPage.target).toBe("canvas");
    expect(htmlPage.html).toContain("<canvas");
  });

  it("TARGET values are case-insensitive", () => {
    expect(compile(page('    TARGET "Canvas"')).target).toBe("canvas");
    expect(compile(page('    TARGET "HTML"')).target).toBe("html");
  });

  it("an invalid TARGET is KL3024 with a machine-applicable fix", () => {
    const source = page('    TARGET "webgl"');
    const result = compile(source);
    expect(result.html).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3024");
    expect(diag?.severity).toBe("error");
    expect(diag?.message).toContain('"html" or "canvas"');
    expect(diag?.fix).toBeDefined();
    const repaired = applyEdits(source, diag!.fix!.edits);
    expect(repaired).toMatch(/TARGET "(html|canvas)"/);
    expect(compile(repaired).html).not.toBeNull();
    expect(compile(repaired).diagnostics.filter((d) => d.code === "KL3024")).toEqual([]);
  });

  it("a boolean TARGET value is KL3010 (wrong value kind)", () => {
    const result = compile(page("    TARGET TRUE"));
    expect(result.html).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3010");
  });

  it("pageTarget/resolveTarget expose the selection order", () => {
    const { ast } = parse(page('    TARGET "canvas"'));
    expect(pageTarget(ast)).toBe("canvas");
    expect(resolveTarget(ast)).toBe("canvas");
    expect(resolveTarget(ast, "html")).toBe("html");
    const { ast: plainAst } = parse(page());
    expect(pageTarget(plainAst)).toBeNull();
    expect(resolveTarget(plainAst)).toBe("html");
  });

  it("a spec-1.x file without TARGET still compiles (to html) with a KL3016 warning", () => {
    const result = compile(`// kelik: 1.2\n${page()}`);
    expect(result.html).not.toBeNull();
    expect(result.target).toBe("html");
    const diag = result.diagnostics.find((d) => d.code === "KL3016");
    expect(diag?.severity).toBe("warning");
    expect(diag?.message).toContain('TARGET "canvas"');
  });
});

describe("canvas keyboard focus order", () => {
  it("focusOrder follows reading order across links, buttons and inputs", () => {
    const { ast } = parse(page('    TARGET "canvas"', FOCUS_FIXTURE_BODY));
    const scene = buildScene(ast!);
    expect(focusOrder(scene)).toEqual([
      { kind: "link", label: "Home" },
      { kind: "link", label: "About" },
      { kind: "button", label: "Book now" },
      { kind: "input", label: "Full Name" },
      { kind: "input", label: "Email" },
      { kind: "button", label: "Send" },
      { kind: "link", label: "Privacy" },
    ]);
  });

  it("scene nodes carry fo indices matching the focus order", () => {
    const { ast } = parse(page('    TARGET "canvas"', FOCUS_FIXTURE_BODY));
    const scene = buildScene(ast!);
    const fos: number[] = [];
    const walk = (nodes: typeof scene): void => {
      for (const n of nodes) {
        if (n.t === "a" || n.t === "btn" || n.t === "in" || n.t === "vid") fos.push(n.fo!);
        if (n.t === "box" || n.t === "form") walk(n.c);
        if (n.t === "plugin") {
          walk(n.ops);
          walk(n.c);
        }
      }
    };
    walk(scene);
    expect(fos).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("the runtime sorts hits by fo, activates on Space, and tabs out to Reader view", () => {
    const { html } = compile(page('    TARGET "canvas"', FOCUS_FIXTURE_BODY));
    expect(html).toContain("hits.sort(function(a,b){return (a.fo!==undefined?a.fo:(a.n.fo||0))");
    expect(html).toContain("e.key===' '");
    expect(html).toContain("document.getElementById('kelik-reader').focus()");
    // Visible focus outline: multi-ring strokeRect around the region.
    expect(html).toContain("strokeRect(h.x-6,h.y-6,h.w+12,h.h+12)");
  });
});

describe("canvas Reader view and mirror landmarks", () => {
  const { html, parts } = compile(page('    TARGET "canvas"', FOCUS_FIXTURE_BODY));
  const mirror = html!.match(/<div class="kelik-mirror" id="kelik-text"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";

  it("canvas output carries the Reader view toggle; html output does not", () => {
    expect(html).toContain('<button id="kelik-reader" type="button" aria-pressed="false">Reader view</button>');
    expect(html).toContain("body.kelik-reader .kelik-mirror");
    expect(parts.reader).toBeGreaterThan(0);
    const htmlTarget = compile(page("", FOCUS_FIXTURE_BODY));
    expect(htmlTarget.html).not.toContain("kelik-reader");
    expect(htmlTarget.html).not.toContain("Reader view");
    expect(htmlTarget.parts.reader).toBeUndefined();
  });

  it("Reader view reuses the single mirror node (no divergent copy)", () => {
    expect(html!.match(/class="kelik-mirror"/g)).toHaveLength(1);
    expect(html).toContain("classList.toggle('kelik-reader'");
    // The toggle only switches a class; it never injects content.
    expect(html).not.toContain("kelik-mirror').innerHTML");
  });

  it("mirror exposes header/nav/main/footer landmarks and heading order", () => {
    expect(mirror).toContain("<header>");
    expect(mirror).toContain("<nav>");
    expect(mirror).toContain("<main>");
    expect(mirror).toContain("<footer>");
    expect(mirror).toContain("<h1>Site</h1>");
    expect(mirror.indexOf("<header>")).toBeLessThan(mirror.indexOf("<main>"));
    expect(mirror.indexOf("<main>")).toBeLessThan(mirror.indexOf("<footer>"));
  });

  it("mirror wraps loose content in <main> when the page has no MAIN", () => {
    const loose = compile(page('    TARGET "canvas"')).html!;
    const looseMirror = loose.match(/<div class="kelik-mirror" id="kelik-text"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    expect(looseMirror).toContain("<main><h1>Hi</h1><p>Text.</p></main>");
  });

  it("mirror form fields are real labelled controls (Reader view can use them)", () => {
    expect(mirror).toContain("<form");
    expect(mirror).toContain('<label for="kelik-f-1">Full Name</label>');
    expect(mirror).toContain('<input id="kelik-f-1" type="text" data-kelik-field="full-name">');
    expect(mirror).toContain('<label for="kelik-f-2">Email</label>');
    expect(mirror).toContain('<input id="kelik-f-2" type="email" data-kelik-field="email">');
    expect(mirror).toContain('<button type="submit">Send</button>');
    expect(mirror).toContain('<button type="button">Book now</button>');
  });

  it("canvas document still verifies against its proof record", () => {
    expect(verifyDocument(html!).ok).toBe(true);
  });

  it("canvas output is deterministic with reader chrome included", () => {
    const again = compile(page('    TARGET "canvas"', FOCUS_FIXTURE_BODY));
    expect(again.html).toBe(html);
  });
});
