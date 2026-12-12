/**
 * CUSTOM custom-code blocks: sandboxed + unverified escape hatch.
 * Parse/compile PASS with a sandbox="allow-scripts" iframe (never
 * allow-same-origin), KL3173 unverified warning, KL3174 refusal of
 * secret-key patterns / javascript: URLs, proof claim marked
 * unverified, verify re-deriving it, canvas placeholder that never
 * executes, and printer round-trip.
 */

import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";
import { verifyDocument, deriveCustom } from "../src/verify.js";
import { extractProof } from "../src/proof.js";
import { buildProofReport } from "../src/proof-report.js";
import { buildGrammarJson } from "../src/grammar.js";
import { explain } from "../src/explain.js";
import { formatSource } from "../src/fmt.js";

function page(body: string, headExtra = ""): string {
  return [
    'PAGE "Demo"',
    "HEAD",
    '    TITLE "Demo"',
    ...(headExtra ? [headExtra] : []),
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "Demo"',
    body,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const WIDGET = [
  '        CUSTOM "my-widget"',
  '            HEIGHT "320px"',
  '            INPUT "title"',
  '            CODE "<div class=\\"box\\">Hello</div>"',
  "        END CUSTOM",
].join("\n");

describe("CUSTOM: parse + compile", () => {
  it("parses name, props, inputs and code", () => {
    const { ast, diagnostics } = parse(page(WIDGET));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const main = ast?.page?.body?.children[0];
    const custom = main?.kind === "Container" ? main.children[1] : undefined;
    expect(custom?.kind).toBe("Custom");
    if (custom?.kind !== "Custom") throw new Error("expected Custom node");
    expect(custom.name).toBe("my-widget");
    expect(custom.inputs).toEqual(["title"]);
    expect(custom.code).toBe('<div class="box">Hello</div>');
    expect(custom.props.map((p) => [p.name, p.value])).toEqual([["HEIGHT", "320px"]]);
  });

  it("compiles to a sandboxed iframe with escaped srcdoc and PASSes verify", () => {
    const result = compile(page(WIDGET));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).not.toBeNull();
    const html = result.html as string;
    expect(html).toContain('data-kelik-custom="my-widget"');
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).not.toContain("allow-same-origin");
    expect(html).toContain('title="Custom block: my-widget"');
    expect(html).toContain("height:320px");
    // Code is attribute-escaped into srcdoc, never raw markup.
    expect(html).toContain('srcdoc="&lt;div class=&quot;box&quot;&gt;Hello&lt;/div&gt;"');
    expect(html).not.toContain('<div class="box">Hello</div>');

    const report = verifyDocument(html);
    expect(report.ok).toBe(true);
    const claim = report.claims.find((c) => c.name === "custom");
    expect(claim?.ok).toBe(true);
    expect(claim?.detail).toContain("unverified");
    expect(claim?.detail).toContain("my-widget");
  });

  it("warns KL3173 that the block is sandboxed and unverified", () => {
    const result = compile(page(WIDGET));
    const warning = result.diagnostics.find((d) => d.code === "KL3173");
    expect(warning?.severity).toBe("warning");
    expect(warning?.message).toContain("unverified");
    expect(warning?.message).toContain("sandboxed");
    expect(warning?.message).toContain("guarantees cover the rest of the page");
    // A warning does not block compilation.
    expect(result.html).not.toBeNull();
  });

  it("defaults HEIGHT to 320px and TITLE to the block name", () => {
    const body = [
      '        CUSTOM "bare"',
      '            CODE "<p>Hi</p>"',
      "        END CUSTOM",
    ].join("\n");
    const html = compile(page(body)).html as string;
    expect(html).toContain("height:320px");
    expect(html).toContain('title="Custom block: bare"');
  });

  it("honours HEIGHT and TITLE props", () => {
    const body = [
      '        CUSTOM "calc"',
      '            HEIGHT "480px"',
      '            TITLE "Price calculator"',
      '            CODE "<p>Hi</p>"',
      "        END CUSTOM",
    ].join("\n");
    const html = compile(page(body)).html as string;
    expect(html).toContain("height:480px");
    expect(html).toContain('title="Price calculator"');
  });

  it("proof record claims count + names marked unverified", () => {
    const html = compile(page(WIDGET)).html as string;
    const proof = extractProof(html).fromComment;
    expect(proof?.custom).toEqual({ count: 1, names: ["my-widget"], unverified: true });
    expect(proof?.mirrorOk).toBe(true);
  });

  it("proof report shows the unverified marking", () => {
    const html = compile(page(WIDGET)).html as string;
    const report = buildProofReport([{ path: "index.html", html }], { siteName: "Demo" });
    expect(report.ok).toBe(true);
    expect(report.pages[0]?.custom).toEqual({
      count: 1,
      names: ["my-widget"],
      unverified: true,
    });
    expect(report.html).toContain("unverified custom block");
    expect(report.html).toContain("my-widget");
  });

  it("page checks on the rest of the page still pass (budget, a11y, mirror)", () => {
    const body = [
      WIDGET,
      '        P "Lessons from £38 per hour."',
      "        LINK",
      '            TEXT "Book a lesson"',
      '            URL "https://example.com/book"',
      "        END",
    ].join("\n");
    const result = compile(page(body, '    BUDGET "200KB"'));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const report = verifyDocument(result.html as string);
    expect(report.ok).toBe(true);
    for (const name of ["budget", "a11y-alt", "a11y-headings", "mirror-equivalent", "custom"]) {
      expect(report.claims.find((c) => c.name === name)?.ok, name).toBe(true);
    }
  });

  it("marker strings inside the code do not spoof page checks", () => {
    const body = [
      '        CUSTOM "sneaky"',
      '            CODE "<div data-countdown=\\"x\\" data-kelik-custom=\\"fake\\"></div><style>.a{background:url(https://example.com/x.png)}</style>"',
      "        END CUSTOM",
    ].join("\n");
    const result = compile(page(body));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html as string;
    expect(deriveCustom(html, "html").names).toEqual(["sneaky"]);
    expect(verifyDocument(html).ok).toBe(true);
  });
});

describe("CUSTOM: malicious code", () => {
  it("parent-access code is sandboxed, never allow-same-origin", () => {
    const body = [
      '        CUSTOM "evil"',
      '            CODE "<script>parent.document.body.innerHTML=\\"pwned\\";top.location=\\"https://example.com\\"</script>"',
      "        END CUSTOM",
    ].join("\n");
    const result = compile(page(body));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html as string;
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).not.toContain("allow-same-origin");
    expect(html).not.toContain("allow-top-navigation");
    // The script is escaped inside srcdoc, not a page script.
    expect(html).not.toContain("<script>parent.document");
    expect(verifyDocument(html).ok).toBe(true);
  });

  it("secret-key patterns are refused with KL3174 and never echoed", () => {
    const secret = "sk_live_1234567890abcdef";
    const body = [
      '        CUSTOM "pay"',
      `            CODE "<script>fetch('/charge?key=${secret}')</script>"`,
      "        END CUSTOM",
    ].join("\n");
    const result = compile(page(body));
    const error = result.diagnostics.find((d) => d.code === "KL3174");
    expect(error?.severity).toBe("error");
    expect(error?.message).not.toContain(secret);
    expect(result.html).toBeNull();
  });

  it("javascript: URLs are refused with KL3174", () => {
    const body = [
      '        CUSTOM "linky"',
      '            CODE "<a href=\\"javascript:alert(1)\\">click</a>"',
      "        END CUSTOM",
    ].join("\n");
    const result = compile(page(body));
    expect(result.diagnostics.some((d) => d.code === "KL3174" && d.severity === "error")).toBe(true);
    expect(result.html).toBeNull();
  });

  it("verify fails a tampered sandbox", () => {
    const html = compile(page(WIDGET)).html as string;
    const tampered = html.replace('sandbox="allow-scripts"', 'sandbox="allow-scripts allow-same-origin"');
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "custom")?.ok).toBe(false);
  });
});

describe("CUSTOM: malformed blocks (KL3175)", () => {
  const codesOf = (body: string): string[] =>
    compile(page(body)).diagnostics.map((d) => d.code);

  it("missing CODE, duplicate CODE, unknown line, bad HEIGHT, duplicate INPUT", () => {
    expect(codesOf('        CUSTOM "x"\n        END CUSTOM')).toContain("KL3175");
    expect(
      codesOf(
        '        CUSTOM "x"\n            CODE "<p>a</p>"\n            CODE "<p>b</p>"\n        END CUSTOM',
      ),
    ).toContain("KL3175");
    expect(
      codesOf(
        '        CUSTOM "x"\n            FOO "bar"\n            CODE "<p>a</p>"\n        END CUSTOM',
      ),
    ).toContain("KL3175");
    expect(
      codesOf(
        '        CUSTOM "x"\n            HEIGHT "tall"\n            CODE "<p>a</p>"\n        END CUSTOM',
      ),
    ).toContain("KL3175");
    expect(
      codesOf(
        '        CUSTOM "x"\n            INPUT "title"\n            INPUT "title"\n            CODE "<p>a</p>"\n        END CUSTOM',
      ),
    ).toContain("KL3175");
    expect(
      codesOf('        CUSTOM "not a slug!"\n            CODE "<p>a</p>"\n        END CUSTOM'),
    ).toContain("KL3175");
  });
});

describe("CUSTOM: canvas target", () => {
  it("renders a labelled placeholder, never executes, verify PASSes", () => {
    const result = compile(page(WIDGET, '    TARGET "canvas"'));
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html as string;
    expect(html).toContain('data-kelik-custom="my-widget"');
    expect(html).toContain('Custom block "my-widget" (unverified custom code, sandboxed)');
    // The code itself is nowhere in the canvas document.
    expect(html).not.toContain("Hello");
    expect(html).not.toContain("<iframe");
    const proof = extractProof(html).fromComment;
    expect(proof?.custom).toEqual({ count: 1, names: ["my-widget"], unverified: true });
    const report = verifyDocument(html);
    expect(report.ok).toBe(true);
    expect(report.claims.find((c) => c.name === "custom")?.ok).toBe(true);
  });
});

describe("CUSTOM: round-trip, grammar, explain", () => {
  it("printer round-trips a CUSTOM block", () => {
    const { ast } = parse(page(WIDGET));
    expect(ast).not.toBeNull();
    const printed = print(ast as NonNullable<typeof ast>);
    expect(printed).toContain('CUSTOM "my-widget"');
    expect(printed).toContain('INPUT "title"');
    expect(printed).toContain("END CUSTOM");
    const reparsed = parse(printed);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(canonicalize(reparsed.ast as NonNullable<typeof reparsed.ast>)).toEqual(
      canonicalize(ast as NonNullable<typeof ast>),
    );
  });

  it("formatter is stable on a CUSTOM block", () => {
    const once = formatSource(page(WIDGET)).output;
    expect(once).toContain('CUSTOM "my-widget"');
    expect(once).toContain("END CUSTOM");
    expect(formatSource(once).output).toBe(once);
    expect(compile(once).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("grammar.json tables carry CUSTOM and KL3173-KL3175", () => {
    const grammar = buildGrammarJson();
    const custom = grammar.commands.find((c) => c.name === "CUSTOM");
    expect(custom).toBeDefined();
    expect(custom?.props.map((p) => p.name)).toEqual(["HEIGHT", "TITLE", "INPUT", "CODE"]);
    expect(custom?.description).toContain("allow-scripts");
    const codes = grammar.errorCodes.map((e) => e.code);
    expect(codes).toContain("KL3173");
    expect(codes).toContain("KL3174");
    expect(codes).toContain("KL3175");
  });

  it("explain summarises the block as unverified", () => {
    // Explain blocks are the BODY top level, so CUSTOM sits there.
    const source = [
      'PAGE "Demo"',
      "HEAD",
      '    TITLE "Demo"',
      "END HEAD",
      "BODY",
      '    H1 "Demo"',
      '    CUSTOM "my-widget"',
      '        CODE "<p>Hello</p>"',
      "    END CUSTOM",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const report = explain(source);
    const block = report.blocks.find((b) => b.kind === "CUSTOM");
    expect(block?.summary).toContain("unverified");
    expect(block?.summary).toContain("my-widget");
  });

  it("works inside a COMPONENT via USE expansion", () => {
    const source = [
      'PAGE "Demo"',
      "HEAD",
      '    TITLE "Demo"',
      "END HEAD",
      'COMPONENT "WidgetCard"',
      '    PROP "heading" TEXT',
      '    H2 "{{heading}}"',
      '    CUSTOM "inner"',
      '        CODE "<p>inner</p>"',
      "    END CUSTOM",
      "END COMPONENT",
      "BODY",
      "    MAIN",
      '        H1 "Demo"',
      '        USE "WidgetCard"',
      '            heading "Our widget"',
      "        END USE",
      "    END",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const result = compile(source);
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.html).toContain('data-kelik-custom="inner"');
    expect(result.diagnostics.some((d) => d.code === "KL3173")).toBe(true);
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });
});
