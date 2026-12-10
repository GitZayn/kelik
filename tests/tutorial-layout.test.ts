import { SPEC_VERSION } from "../src/grammar.js";
import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { analyze } from "../src/semantic.js";
import { print } from "../src/printer.js";
import { buildGrammarJson } from "../src/grammar.js";
import type { ProgramNode } from "../src/ast.js";

const TUTORIAL_SOURCE = `// kelik: 1.1
PAGE "Kelik Tutorial"
HEAD
    TITLE "Kelik Tutorial"
    DESCRIPTION "Learn Kelik"
END HEAD
STYLE
    BACKGROUND "#ffffff"
    COLOR "#1d2a32"
    BUTTON
        BACKGROUND "#04AA6D"
        COLOR "#ffffff"
    END
    LINK
        COLOR "#04AA6D"
    END
    HEADER
        BACKGROUND "#282A35"
        COLOR "#ffffff"
    END
    SECTION
        BACKGROUND "#FFF4A3"
    END
END STYLE
BODY
    HEADER
        H1 "KELIK"
        NAV
            LINK
                TEXT "Tutorials"
                URL "/tutorial"
            END
        END
    END
    SIDEBAR
        H3 "Kelik Tutorial"
        LINK
            TEXT "Kelik HOME"
            URL "/"
            ACTIVE TRUE
        END
        LINK
            TEXT "Kelik Intro"
            URL "/intro"
        END
    END
    MAIN
        H1 "Kelik Tutorial"
        P "Learn Kelik step by step."
        CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello, world\\""
        TABLE
            ROW
                CELL "Feature"
                CELL "Meaning"
            END
            ROW
                CELL "Lightweight"
                CELL "356 bytes"
            END
        END
        SECTION
            P "Note: Kelik is free and open source."
        END
        BUTTON
            TEXT "Next: Kelik Intro"
            VARIANT "dark"
        END
    END
END BODY
END PAGE
`;

function errorsOf(source: string) {
  return compile(source).diagnostics.filter((d) => d.severity === "error");
}

function diagnosticsOf(source: string) {
  const { ast, diagnostics } = parse(source);
  const semantic = ast ? analyze(ast as ProgramNode) : [];
  return [...diagnostics, ...semantic];
}

describe("grammar: v1.1 tutorial-layout additions", () => {
  it("registers SIDEBAR, CODE, ROW, CELL and the new props", () => {
    const grammar = buildGrammarJson();
    expect(grammar.specVersion).toBe(SPEC_VERSION);
    const names = grammar.commands.map((c) => c.name);
    for (const name of ["SIDEBAR", "CODE", "ROW", "CELL"]) {
      expect(names).toContain(name);
    }
    const link = grammar.commands.find((c) => c.name === "LINK");
    expect(link?.props.map((p) => p.name)).toContain("ACTIVE");
    const button = grammar.commands.find((c) => c.name === "BUTTON");
    const variant = button?.props.find((p) => p.name === "VARIANT");
    expect(variant?.values).toEqual(["primary", "dark", "outline", "pill"]);
    expect(grammar.buttonVariants).toEqual(["primary", "dark", "outline", "pill"]);
    expect(grammar.errorCodes.map((e) => e.code)).toContain("KL3020");
  });
});

describe("parser: SIDEBAR / CODE / TABLE structure", () => {
  it("parses the tutorial layout into containers and leaves", () => {
    const { ast, diagnostics } = parse(TUTORIAL_SOURCE);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const body = ast?.page?.body;
    const sidebar = body?.children.find(
      (c) => c.kind === "Container" && c.tag === "SIDEBAR",
    );
    expect(sidebar).toBeDefined();
    const main = body?.children.find((c) => c.kind === "Container" && c.tag === "MAIN");
    expect(main?.kind).toBe("Container");
    if (main?.kind === "Container") {
      const code = main.children.find((c) => c.kind === "Leaf" && c.tag === "CODE");
      expect(code?.kind === "Leaf" ? code.text : "").toContain("\n");
      const table = main.children.find((c) => c.kind === "Container" && c.tag === "TABLE");
      expect(table?.kind).toBe("Container");
      if (table?.kind === "Container") {
        expect(table.children).toHaveLength(2);
        const row = table.children[0];
        expect(row?.kind === "Container" ? row.tag : "").toBe("ROW");
      }
    }
  });

  it("round-trips through the printer", () => {
    const first = parse(TUTORIAL_SOURCE);
    const printed = print(first.ast as ProgramNode);
    expect(printed).toContain("SIDEBAR");
    expect(printed).toContain('CODE "PAGE');
    const second = parse(printed);
    expect(second.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(print(second.ast as ProgramNode)).toBe(printed);
  });
});

describe("semantic: placement and variant rules", () => {
  it("accepts the tutorial layout without errors or KL3020", () => {
    const diagnostics = diagnosticsOf(TUTORIAL_SOURCE);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(diagnostics.filter((d) => d.code === "KL3020")).toEqual([]);
  });

  it("warns KL3020 for CELL outside ROW and ROW outside TABLE", () => {
    const source = `PAGE "T"
BODY
    CELL "Loose"
    ROW
        CELL "A"
    END
END BODY
END PAGE
`;
    const codes = diagnosticsOf(source).map((d) => d.code);
    expect(codes).toContain("KL3020");
  });

  it("warns KL3020 for a non-ROW child of TABLE", () => {
    const source = `PAGE "T"
BODY
    TABLE
        TEXT "legacy cell"
    END
END BODY
END PAGE
`;
    expect(diagnosticsOf(source).map((d) => d.code)).toContain("KL3020");
  });

  it("warns KL3020 for non-H3/LINK children of SIDEBAR", () => {
    const source = `PAGE "T"
BODY
    SIDEBAR
        P "Not a chapter"
    END
END BODY
END PAGE
`;
    expect(diagnosticsOf(source).map((d) => d.code)).toContain("KL3020");
  });

  it("warns KL3020 when SIDEBAR is not a direct child of BODY", () => {
    const source = `PAGE "T"
BODY
    MAIN
        SIDEBAR
            H3 "Chapters"
        END
    END
END BODY
END PAGE
`;
    expect(diagnosticsOf(source).map((d) => d.code)).toContain("KL3020");
  });

  it("rejects an unknown BUTTON VARIANT with KL3010", () => {
    const source = `PAGE "T"
BODY
    BUTTON
        TEXT "Go"
        VARIANT "neon"
    END
END BODY
END PAGE
`;
    const errors = diagnosticsOf(source).filter((d) => d.code === "KL3010");
    expect(errors).toHaveLength(1);
    expect(errors[0]?.severity).toBe("error");
  });

  it("rejects a non-boolean LINK ACTIVE with KL3010", () => {
    const source = `PAGE "T"
BODY
    LINK
        TEXT "Home"
        URL "/"
        ACTIVE "yes"
    END
END BODY
END PAGE
`;
    expect(diagnosticsOf(source).map((d) => d.code)).toContain("KL3010");
  });
});

describe("canvas target: tutorial layout", () => {
  it("emits sidebar, code, table and dark-button scene data", () => {
    const result = compile(TUTORIAL_SOURCE, { target: "canvas" });
    expect(errorsOf(TUTORIAL_SOURCE)).toEqual([]);
    const html = result.html!;
    expect(html).toContain('"k":"sidebar"');
    expect(html).toContain('"t":"code"');
    expect(html).toContain('"t":"table"');
    expect(html).toContain('"rows":[["Feature","Meaning"],["Lightweight","356 bytes"]]');
    expect(html).toContain('"dark":1');
    expect(html).toContain('"act":1');
    // Theme carries the W3Schools palette from STYLE.
    expect(html).toContain('"hdrBg":"#282A35"');
    expect(html).toContain('"secBg":"#FFF4A3"');
    expect(html).toContain('"sbBg":"#E7E9EB"');
    expect(html).toContain('"btnDark":"#282A35"');
    // Runtime knows how to draw the new items.
    expect(html).toContain("laySidebar");
    expect(html).toContain("layTable");
    expect(html).toContain("slink");
  });

  it("keeps sidebar links, code text and table cells in the mirror", () => {
    const html = compile(TUTORIAL_SOURCE, { target: "canvas" }).html!;
    const mirror = html.match(/<div class="kelik-mirror"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
    expect(mirror).toContain('<aside aria-label="Sidebar">');
    expect(mirror).toContain('aria-current="page"');
    expect(mirror).toContain("<pre>");
    expect(mirror).toContain("Hello, world");
    expect(mirror).toContain("<table>");
    expect(mirror).toContain("<th>Feature</th>");
    expect(mirror).toContain("<td>356 bytes</td>");
    expect(mirror).toContain("<header>");
    expect(mirror).toContain("<section>");
  });

  it("escapes CODE content so it cannot break out of the script", () => {
    const source = `PAGE "T"
BODY
    CODE "</script><script>alert(1)</script>"
END BODY
END PAGE
`;
    const html = compile(source, { target: "canvas" }).html!;
    const closers = html.split("</script>").length - 1;
    const openers = (html.match(/<script[\s>]/g) ?? []).length;
    expect(closers).toBe(openers);
    expect(html).toContain("\\u003c/script\\u003e");
    // The mirror carries the escaped text, never raw markup.
    expect(html).toContain("&lt;/script&gt;");
  });

  it("compiles deterministically with the new features", () => {
    const a = compile(TUTORIAL_SOURCE);
    const b = compile(TUTORIAL_SOURCE);
    expect(a.html).toBe(b.html);
    expect(a.bytes).toBe(b.bytes);
  });

  it("renders a legacy TABLE without ROWs as stacked content", () => {
    const source = `PAGE "T"
BODY
    TABLE
        TEXT "legacy cell"
    END
END BODY
END PAGE
`;
    const html = compile(source, { target: "canvas" }).html!;
    expect(html).toContain("legacy cell");
    expect(html).not.toContain('"t":"table"');
  });

  it("emits sidebar/table/code runtime only when the page uses them", () => {
    const plain = compile(`PAGE "T"
BODY
    H1 "Plain"
END BODY
END PAGE
`, { target: "canvas" }).html!;
    expect(plain).not.toContain("laySidebar");
    expect(plain).not.toContain("layTable");
    expect(plain).not.toContain("slink");
    const rich = compile(TUTORIAL_SOURCE, { target: "canvas" }).html!;
    expect(rich).toContain("laySidebar");
    expect(rich).toContain("layTable");
  });
});

describe("html target: tutorial layout parity", () => {
  it("emits aside, pre, table, active link and dark button", () => {
    const result = compile(TUTORIAL_SOURCE, { target: "html" });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const html = result.html!;
    expect(html).toContain("<aside>");
    expect(html).toContain('<a href="/" class="k-link active" aria-current="page">');
    expect(html).toContain("<pre><code>");
    expect(html).toContain("<th>Feature</th>");
    expect(html).toContain("<td>356 bytes</td>");
    expect(html).toContain('<button type="button" class="dark">Next: Kelik Intro</button>');
    // CSS: sidebar layout, table header colour, code accent, dark button.
    expect(html).toContain("aside{width:250px");
    expect(html).toContain("aside a.active{background:#04AA6D");
    expect(html).toContain("th{background:#04AA6D");
    expect(html).toContain("button.dark{background:#282A35");
    expect(html).toContain("@media(max-width:759px)");
    // Header band + section band backgrounds from STYLE.
    expect(html).toContain("background:#282A35");
    expect(html).toContain("background:#FFF4A3");
  });

  it("escapes CODE content in the html target", () => {
    const source = `PAGE "T"
BODY
    CODE "<b>not bold</b> & \\"quoted\\""
END BODY
END PAGE
`;
    const html = compile(source, { target: "html" }).html!;
    expect(html).toContain("<pre><code>&lt;b&gt;not bold&lt;/b&gt; &amp; \"quoted\"</code></pre>");
    expect(html).not.toContain("<b>not bold</b>");
  });

  it("keeps the lightweight budget: no sidebar CSS without a sidebar", () => {
    const source = `PAGE "T"
BODY
    H1 "Plain"
END BODY
END PAGE
`;
    const html = compile(source, { target: "html" }).html!;
    expect(html).not.toContain("aside");
    // No sidebar layout CSS (the smoothness reduced-motion media
    // query is part of every page's baseline and is allowed).
    expect(html).not.toContain(".side");
    expect(html).not.toContain("grid-template-columns:240px");
  });
});
