import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parse } from "../src/parser.js";
import type {
  BodyNode,
  ContainerNode,
  FormNode,
  LeafNode,
  PropBlockNode,
} from "../src/ast.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

function codes(diagnostics: { code: string }[]): string[] {
  return diagnostics.map((d) => d.code);
}

function propValue(
  props: { name: string; value: string | boolean }[],
  name: string,
): string | boolean | undefined {
  return props.find((p) => p.name === name)?.value;
}

function walk(nodes: BodyNode[], visit: (node: BodyNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.kind === "Container" || node.kind === "Form") {
      walk(node.children, visit);
    }
  }
}

function pageWithBody(body: string): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "BODY",
    body,
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

describe("parser: zee-developers example structure", () => {
  const { ast, diagnostics } = parse(readExample("zee-developers.kelik"));

  it("parses without errors", () => {
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ast).not.toBeNull();
  });

  it("reads the page name", () => {
    expect(ast?.kind).toBe("Program");
    expect(ast?.page?.kind).toBe("Page");
    expect(ast?.page?.name).toBe("Zee Developers");
  });

  it("reads head properties", () => {
    const head = ast?.page?.head;
    expect(head?.kind).toBe("Head");
    expect(propValue(head?.props ?? [], "TITLE")).toBe(
      "Zee Developers | Web Design",
    );
    expect(propValue(head?.props ?? [], "DESCRIPTION")).toBe(
      "Professional website development services",
    );
    expect(propValue(head?.props ?? [], "LANGUAGE")).toBe("English");
  });

  it("reads style globals and the BUTTON rule", () => {
    const style = ast?.page?.style;
    expect(style?.kind).toBe("Style");
    expect(propValue(style?.props ?? [], "BACKGROUND")).toBe("#F5F8FC");
    expect(propValue(style?.props ?? [], "FONT")).toBe("Arial");

    const buttonRule = style?.rules.find((r) => r.selector === "BUTTON");
    expect(buttonRule).toBeDefined();
    expect(propValue(buttonRule?.props ?? [], "BACKGROUND")).toBe("#1677FF");
    expect(propValue(buttonRule?.props ?? [], "RADIUS")).toBe("8px");
  });

  it("reads body children kinds and tags in order", () => {
    const body = ast?.page?.body;
    expect(body?.kind).toBe("Body");
    const children = body?.children ?? [];
    expect(children.map((c) => c.kind)).toEqual([
      "Container",
      "Container",
      "Container",
    ]);
    expect(children.map((c) => (c as ContainerNode).tag)).toEqual([
      "HEADER",
      "MAIN",
      "FOOTER",
    ]);
  });

  it("finds headings, image, button and list items deep in the tree", () => {
    const leaves: LeafNode[] = [];
    const blocks: PropBlockNode[] = [];
    walk(ast?.page?.body?.children ?? [], (node) => {
      if (node.kind === "Leaf") leaves.push(node);
      if (
        node.kind === "Image" ||
        node.kind === "Link" ||
        node.kind === "Button" ||
        node.kind === "Input"
      ) {
        blocks.push(node);
      }
    });

    const h1Texts = leaves.filter((l) => l.tag === "H1").map((l) => l.text);
    expect(h1Texts).toContain("We Build Modern Websites");

    const items = leaves.filter((l) => l.tag === "ITEM").map((l) => l.text);
    expect(items).toEqual([
      "Website Development",
      "Website Design",
      "SEO Services",
    ]);

    const image = blocks.find((b) => b.kind === "Image");
    expect(propValue(image?.props ?? [], "SOURCE")).toBe(
      "/images/website.jpg",
    );
    expect(propValue(image?.props ?? [], "ALT")).toBe("Website Development");

    const button = blocks.find((b) => b.kind === "Button");
    expect(button?.text).toBeNull();
    expect(propValue(button?.props ?? [], "TEXT")).toBe("Get Started");
    expect(propValue(button?.props ?? [], "ACTION")).toBe("OPEN_CONTACT");

    const links = blocks.filter((b) => b.kind === "Link");
    expect(links).toHaveLength(3);
    expect(propValue(links[0].props, "URL")).toBe("/");
  });
});

describe("parser: inline vs block BUTTON", () => {
  it('parses inline BUTTON "text" as a Button node with text set', () => {
    const { ast, diagnostics } = parse(
      pageWithBody('    BUTTON "Learn More"'),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const button = ast?.page?.body?.children[0] as PropBlockNode;
    expect(button.kind).toBe("Button");
    expect(button.text).toBe("Learn More");
    expect(button.props).toEqual([]);
  });

  it("parses block BUTTON with TEXT/ACTION props and null text", () => {
    const source = pageWithBody(
      [
        "    BUTTON",
        '        TEXT "Get Started"',
        '        ACTION "OPEN_CONTACT"',
        "    END",
      ].join("\n"),
    );
    const { ast, diagnostics } = parse(source);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const button = ast?.page?.body?.children[0] as PropBlockNode;
    expect(button.kind).toBe("Button");
    expect(button.text).toBeNull();
    expect(propValue(button.props, "TEXT")).toBe("Get Started");
    expect(propValue(button.props, "ACTION")).toBe("OPEN_CONTACT");
  });
});

describe("parser: FORM with inputs", () => {
  it("parses the contact example form with two INPUTs", () => {
    const { ast, diagnostics } = parse(readExample("contact.kelik"));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);

    const form = ast?.page?.body?.children.find(
      (c): c is FormNode => c.kind === "Form",
    );
    expect(form).toBeDefined();
    expect(form?.title).toBe("Contact Form");

    const inputs = (form?.children ?? []).filter(
      (c): c is PropBlockNode => c.kind === "Input",
    );
    expect(inputs).toHaveLength(2);
    expect(propValue(inputs[0].props, "NAME")).toBe("Full Name");
    expect(propValue(inputs[0].props, "TYPE")).toBe("TEXT");
    expect(propValue(inputs[0].props, "REQUIRED")).toBe(true);
    expect(propValue(inputs[1].props, "NAME")).toBe("Email");
    expect(propValue(inputs[1].props, "TYPE")).toBe("EMAIL");

    const button = (form?.children ?? []).find(
      (c): c is PropBlockNode => c.kind === "Button",
    );
    expect(propValue(button?.props ?? [], "ACTION")).toBe("SUBMIT_FORM");
  });
});

describe("parser: errors", () => {
  it("reports KL2002 for an unclosed BODY", () => {
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      "BODY",
      '    H1 "Hello"',
      // END BODY and END PAGE missing: EOF inside BODY
    ].join("\n");
    const { diagnostics } = parse(source);
    expect(codes(diagnostics)).toContain("KL2002");
    expect(
      diagnostics.find((d) => d.code === "KL2002")?.severity,
    ).toBe("error");
  });

  it("reports KL2003 for a stray END", () => {
    const source = `${pageWithBody('    H1 "Hello"')}END\n`;
    const { diagnostics } = parse(source);
    expect(codes(diagnostics)).toContain("KL2003");
  });

  it("reports KL2003 for a lone END with nothing open", () => {
    const { diagnostics } = parse("END\n");
    expect(codes(diagnostics)).toContain("KL2003");
  });

  it("reports KL2004 when H1 has no string", () => {
    const { diagnostics } = parse(pageWithBody("    H1"));
    expect(codes(diagnostics)).toContain("KL2004");
    const diag = diagnostics.find((d) => d.code === "KL2004");
    expect(diag?.severity).toBe("error");
    expect(diag?.span.line).toBe(6); // the H1 line
  });

  it("reports KL2005 when END BODY tries to close HEAD", () => {
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END BODY",
      "BODY",
      '    H1 "Hello"',
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const { diagnostics } = parse(source);
    expect(codes(diagnostics)).toContain("KL2005");
    expect(
      diagnostics.find((d) => d.code === "KL2005")?.severity,
    ).toBe("error");
  });

  it("recovers and reports two separate errors in one file", () => {
    // CELL has no block form (unlike P since spec 3.4), so two bare
    // CELL lines each report KL2004.
    const source = pageWithBody(["    CELL", "    CELL"].join("\n"));
    const { diagnostics } = parse(source);
    const missing = diagnostics.filter((d) => d.code === "KL2004");
    expect(missing.length).toBeGreaterThanOrEqual(2);
    // The two errors point at different lines: the parser kept going.
    const lines = missing.map((d) => d.span.line);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("recovers across different error kinds", () => {
    // Spec 3.1: a bare H1/H2 opens the heading block form; the
    // block reports its missing TEXT (KL2004) and recovers.
    const source = pageWithBody(["    H1", "    H2"].join("\n"));
    const { ast, diagnostics } = parse(source);
    expect(codes(diagnostics).filter((c) => c === "KL2004")).toHaveLength(1);
    // A (partial) AST is still returned so later phases can run.
    expect(ast).not.toBeNull();
  });
});

describe("parser: BUTTON hybrid form", () => {
  it('parses BUTTON "text" followed by ACTION props and END', () => {
    const source = pageWithBody(
      '    BUTTON "Get Started"\n        ACTION "OPEN_CONTACT"\n    END',
    );
    const { ast, diagnostics } = parse(source);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const button = ast?.page?.body?.children[0];
    expect(button?.kind).toBe("Button");
    if (button?.kind === "Button") {
      expect(button.text).toBe("Get Started");
      expect(button.props.map((p) => p.name)).toContain("ACTION");
    }
  });
});
