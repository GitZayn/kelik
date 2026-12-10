import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/compiler.js";
import {
  voiceToKelik,
  splitTranscript,
  resolveColour,
  normalizeUrl,
  VOICE_COLOURS,
} from "../src/voice.js";
import { main, commandVoice } from "../src/cli.js";

function errorsOf(source: string) {
  return compile(source).diagnostics.filter((d) => d.severity === "error");
}

const BAKERY = [
  "create a page called My Bakery",
  "set the description to Fresh bread baked daily",
  "add a heading Welcome to My Bakery",
  "add a paragraph We bake sourdough every morning",
  "add a list with items Sourdough, Croissants and Cakes",
  "add a dark button Order Now",
  "make the heading kelik green",
  "set the background to cream",
  "add a contact form",
  "set a budget of 20 KB",
].join("\n");

describe("voice: page, headings, text", () => {
  it("creates the page with title and description", () => {
    const result = voiceToKelik(BAKERY);
    expect(result.ok).toBe(true);
    expect(result.partial).toBe(false);
    expect(result.title).toBe("My Bakery");
    expect(result.source).toContain('PAGE "My Bakery"');
    expect(result.source).toContain('TITLE "My Bakery"');
    expect(result.source).toContain('DESCRIPTION "Fresh bread baked daily"');
    expect(result.commands).toBe(10);
  });

  it("defaults the page title with a note when no page command is given", () => {
    const result = voiceToKelik("add a heading Hello");
    expect(result.source).toContain('TITLE "My Page"');
    expect(result.diagnostics.some((d) => d.code === "KV1003")).toBe(true);
    expect(result.ok).toBe(true); // a note is a warning, not a failure
  });

  it("uses H1 for the first heading, H2 after, big=H1, small=H3", () => {
    const result = voiceToKelik(
      [
        "create a page called Levels",
        "add a heading First",
        "add a heading Second",
        "add a small heading Third",
        "add a big heading Fourth",
        "add an h2 Fifth",
      ].join("\n"),
    );
    expect(result.source).toContain('H1 "First"');
    expect(result.source).toContain('H2 "Second"');
    expect(result.source).toContain('H3 "Third"');
    expect(result.source).toContain('H1 "Fourth"');
    expect(result.source).toContain('H2 "Fifth"');
  });

  it("is case-insensitive and punctuation-tolerant, sentence-separated", () => {
    const result = voiceToKelik(
      "Create a page called One Line. ADD A HEADING Hello there! Add a paragraph Some text.",
    );
    expect(result.ok).toBe(true);
    expect(result.title).toBe("One Line");
    expect(result.source).toContain('H1 "Hello there"');
    expect(result.source).toContain('P "Some text"');
  });

  it("escapes quotes in spoken text so the source still checks", () => {
    const result = voiceToKelik('create a page called Q\nadd a paragraph He said "fresh" today');
    expect(errorsOf(result.source)).toEqual([]);
    expect(result.source).toContain('\\"fresh\\"');
  });
});

describe("voice: lists, buttons, links, images", () => {
  it("groups consecutive list items into one LIST and splits on breaks", () => {
    const result = voiceToKelik(
      [
        "create a page called G",
        "add a list item One",
        "add a list item Two",
        "add a paragraph Break",
        "add a list item Three",
      ].join("\n"),
    );
    expect(result.source.match(/LIST/g)).toHaveLength(2);
    expect(result.source).toContain('ITEM "One"');
    expect(result.source).toContain('ITEM "Three"');
  });

  it("adds a whole list from \"items a, b and c\"", () => {
    const result = voiceToKelik(BAKERY);
    expect(result.source).toContain('ITEM "Sourdough"');
    expect(result.source).toContain('ITEM "Croissants"');
    expect(result.source).toContain('ITEM "Cakes"');
  });

  it("emits a dark button as a VARIANT block and a plain button inline", () => {
    const result = voiceToKelik(BAKERY);
    expect(result.source).toContain('VARIANT "dark"');
    const plain = voiceToKelik("create a page called B\nadd a button Go");
    expect(plain.source).toContain('BUTTON "Go"');
  });

  it("accepts both link word orders and spoken URLs", () => {
    const result = voiceToKelik(
      [
        "create a page called L",
        "add a link to example dot com slash menu called Menu",
        "add a link Visit us to example.com",
      ].join("\n"),
    );
    expect(result.ok).toBe(true);
    expect(result.source).toContain('URL "https://example.com/menu"');
    expect(result.source).toContain('TEXT "Visit us"');
    expect(result.source).toContain('URL "https://example.com"');
  });

  it("rejects unsafe link schemes instead of emitting them", () => {
    const result = voiceToKelik("create a page called L\nadd a link to javascript:alert(1) called Click");
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]?.reason).toContain("not a usable link address");
    expect(result.source).not.toContain("javascript:");
  });

  it("requires alt text for images and says what is needed", () => {
    const result = voiceToKelik("create a page called I\nadd an image /shop.jpg");
    expect(result.partial).toBe(true);
    expect(result.skipped[0]?.reason).toContain("alt text");
    expect(result.skipped[0]?.reason).toContain("described as");
    const ok = voiceToKelik("create a page called I\nadd an image /shop.jpg described as Our shop front");
    expect(ok.ok).toBe(true);
    expect(ok.source).toContain('ALT "Our shop front"');
  });
});

describe("voice: forms, sections, tables", () => {
  it("builds the contact form shape (name/email/message + submit)", () => {
    const result = voiceToKelik(BAKERY);
    expect(result.source).toContain('FORM "Contact Form"');
    expect(result.source).toContain('NAME "Full Name"');
    expect(result.source).toContain('TYPE "EMAIL"');
    expect(result.source).toContain('NAME "Message"');
    expect(result.source).toContain('ACTION "SUBMIT_FORM"');
    expect(errorsOf(result.source)).toEqual([]);
  });

  it("infers field types and honours \"required\"", () => {
    const result = voiceToKelik(
      [
        "create a page called Join",
        "add a form field Phone Number",
        "add an email field",
        "add a required form field City",
        "add a submit button Join Now",
      ].join("\n"),
    );
    expect(result.ok).toBe(true);
    expect(result.source).toContain('TYPE "TEL"');
    expect(result.source).toContain('NAME "Phone Number"');
    expect(result.source).toContain('NAME "Email"');
    expect(result.source).toContain('NAME "City"');
    expect(result.source).toContain('TEXT "Join Now"');
    expect(errorsOf(result.source)).toEqual([]);
  });

  it("keeps INPUT NAMEs unique across two contact forms", () => {
    const result = voiceToKelik("create a page called D\nadd a contact form\nadd a contact form");
    expect(errorsOf(result.source)).toEqual([]);
    expect(result.source).toContain('NAME "Email 2"');
  });

  it("puts following content inside a section until it ends", () => {
    const result = voiceToKelik(
      [
        "create a page called S",
        "add a heading Top",
        "add a section called Menu",
        "add a paragraph Inside",
        "end the section",
        "add a paragraph Outside",
      ].join("\n"),
    );
    const sectionStart = result.source.indexOf("SECTION");
    const inside = result.source.indexOf('P "Inside"');
    const outside = result.source.indexOf('P "Outside"');
    expect(sectionStart).toBeGreaterThan(-1);
    expect(inside).toBeGreaterThan(sectionStart);
    expect(outside).toBeGreaterThan(inside);
    expect(result.source).toContain('H2 "Menu"');
  });

  it("builds a table from columns and rows", () => {
    const result = voiceToKelik(
      [
        "create a page called Menu",
        "add a table with columns Item and Price",
        "add a row Sourdough, 4 pounds",
        "add a row Cake, 6 pounds",
      ].join("\n"),
    );
    expect(result.ok).toBe(true);
    expect(result.source).toContain("TABLE");
    expect(result.source.match(/ROW/g)).toHaveLength(3);
    expect(result.source).toContain('CELL "Sourdough"');
    expect(errorsOf(result.source)).toEqual([]);
  });

  it("skips a row with no table, with a helpful reason", () => {
    const result = voiceToKelik("create a page called T\nadd a row A, B");
    expect(result.skipped[0]?.reason).toContain("needs a table first");
  });
});

describe("voice: style, target, budget", () => {
  it("maps colour names to documented hex values", () => {
    expect(resolveColour("green")).toBe("#008000");
    expect(resolveColour("kelik green")).toBe("#04AA6D");
    expect(resolveColour("navy")).toBe("#000080");
    expect(resolveColour("gold")).toBe("#FFD700");
    expect(resolveColour("#04AA6D")).toBe("#04AA6D");
    expect(resolveColour("hash 04aa6d")).toBe("#04AA6D");
    expect(resolveColour("sparkly")).toBeNull();
    expect(VOICE_COLOURS["cream"]).toBe("#FFFDD0");
  });

  it("colours headings, buttons (with readable text) and background", () => {
    const result = voiceToKelik(
      [
        "create a page called C",
        "make the heading green",
        "make buttons gold",
        "set the background to navy",
        "make the text white",
      ].join("\n"),
    );
    expect(result.ok).toBe(true);
    expect(result.source).toContain('COLOR "#008000"'); // headings
    expect(result.source).toContain('BACKGROUND "#FFD700"'); // buttons
    expect(result.source).toContain('COLOR "#172B4D"'); // dark text on gold
    expect(result.source).toContain('BACKGROUND "#000080"'); // page
    expect(result.source).toContain('COLOR "#FFFFFF"'); // page text
  });

  it("sets TARGET canvas and BUDGET from spoken amounts", () => {
    const result = voiceToKelik(
      "create a page called C\nuse the canvas\nset a budget of twenty KB",
    );
    expect(result.source).toContain('TARGET "canvas"');
    expect(result.source).toContain('BUDGET "20KB"');
    const html = voiceToKelik("create a page called C\nmake it html");
    expect(html.source).toContain('TARGET "html"');
  });

  it("reports an unknown colour with the known names", () => {
    const result = voiceToKelik("create a page called C\nmake the heading sparkly");
    expect(result.skipped[0]?.reason).toContain('unknown colour "sparkly"');
  });
});

describe("voice: unknown commands and partial success", () => {
  it("names the line and suggests the closest understood command", () => {
    const result = voiceToKelik(
      "create a page called X\nadd a heding Welcome\nadd a paragraph Text",
    );
    expect(result.partial).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]?.line).toBe(2);
    expect(result.skipped[0]?.text).toContain("heding");
    expect(result.skipped[0]?.suggestion).toContain("heading");
    const diagnostic = result.diagnostics.find((d) => d.code === "KV1001");
    expect(diagnostic?.message).toContain("line 2");
    expect(diagnostic?.message).toContain("Closest understood command");
    expect(diagnostic?.message).toContain("kelik voice --help");
    // Partial success still generates a checkable page.
    expect(result.source).toContain('P "Text"');
    expect(errorsOf(result.source)).toEqual([]);
  });

  it("every fixture's generated source passes check with no errors", () => {
    const fixtures = [
      BAKERY,
      "add a heading Only",
      "keli page Zarvik Page\nkeli heading Aro\nadd a paragraph Text",
      "create a page called T\nadd a table with columns A and B\nadd a row 1, 2",
      "create a page called F\nadd a contact form\nadd a form field Age",
      "gibberish line one\nmore gibberish here",
      "",
    ];
    for (const fixture of fixtures) {
      const result = voiceToKelik(fixture);
      expect(errorsOf(result.source), fixture).toEqual([]);
    }
  });

  it("is deterministic: same transcript, byte-identical source", () => {
    expect(voiceToKelik(BAKERY).source).toBe(voiceToKelik(BAKERY).source);
  });

  it("splitTranscript keeps URLs and decimals intact", () => {
    const commands = splitTranscript("Add a link to example.com/menu called Menu. Set a budget of 1.5 MB");
    expect(commands).toHaveLength(2);
    expect(commands[0]?.text).toContain("example.com/menu");
    expect(commands[1]?.text).toContain("1.5 MB");
  });

  it("normalizeUrl enforces the Kelik URL allowlist", () => {
    expect(normalizeUrl("example dot com")).toBe("https://example.com");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("/images/shop.jpg")).toBe("/images/shop.jpg");
    expect(normalizeUrl("mailto:hi@example.com")).toBe("mailto:hi@example.com");
  });
});

describe("voice: Zarvik aliases (guide v1.0 words only)", () => {
  it("keli creates, zena names, lumi links, vidi images, dek budgets", () => {
    const result = voiceToKelik(
      [
        "keli page zena Test Page",
        "keli heading Aro",
        "lumi example dot com called Visit",
        "vidi /shop.jpg described as Shop front",
        "set a budget of dek KB",
      ].join("\n"),
    );
    expect(result.ok).toBe(true);
    expect(result.title).toBe("Test Page");
    expect(result.source).toContain('H1 "Aro"');
    expect(result.source).toContain('URL "https://example.com"');
    expect(result.source).toContain('SOURCE "/shop.jpg"');
    expect(result.source).toContain('BUDGET "10KB"');
    expect(errorsOf(result.source)).toEqual([]);
  });

  it("miri introduces a spoken command and bera names a page", () => {
    const result = voiceToKelik("keli bera Book Page\nmiri add a heading Hello");
    expect(result.ok).toBe(true);
    expect(result.title).toBe("Book Page");
    expect(result.source).toContain('H1 "Hello"');
  });
});

describe("voice: API shape", () => {
  it("returns { source, diagnostics, skipped } with line/reason entries", () => {
    const result = voiceToKelik("create a page called A\nnonsense here");
    expect(typeof result.source).toBe("string");
    expect(Array.isArray(result.diagnostics)).toBe(true);
    expect(result.skipped[0]).toMatchObject({ line: 2 });
    expect(typeof result.skipped[0]?.reason).toBe("string");
    expect(result.ok).toBe(false);
    expect(result.partial).toBe(true);
    expect(result.commands).toBe(1);
  });

  it("honours defaultTitle and check options", () => {
    const result = voiceToKelik("add a heading Hi", { defaultTitle: "Custom", check: false });
    expect(result.title).toBe("Custom");
    expect(result.diagnostics.every((d) => d.code.startsWith("KV"))).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

let dir: string;
let originalCwd: string;
let stdoutText: string;
let stderrText: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kelik-voice-test-"));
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

describe("cli: voice", () => {
  it("writes <title-slug>.kelik and exits 0 on a clean transcript", async () => {
    writeFileSync(join(dir, "demo.txt"), BAKERY);
    const code = await main(["voice", "--transcript", "demo.txt"]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "my-bakery.kelik"))).toBe(true);
    const source = readFileSync(join(dir, "my-bakery.kelik"), "utf8");
    expect(errorsOf(source)).toEqual([]);
    expect(stderrText).toContain("checks clean");
  });

  it("exits 1 on partial success but still writes the source", async () => {
    writeFileSync(join(dir, "demo.txt"), "create a page called P\nmake it sparkle\nadd a heading Hi");
    const code = await main(["voice", "--transcript", "demo.txt"]);
    expect(code).toBe(1);
    expect(existsSync(join(dir, "p.kelik"))).toBe(true);
    expect(stderrText).toContain("Skipped line 2");
    expect(stderrText).toContain("partial success");
  });

  it("reads the transcript from stdin with --transcript -", async () => {
    const code = await commandVoice(["--transcript", "-", "--stdout"], () =>
      "create a page called Stdin Page\nadd a heading From Stdin",
    );
    expect(code).toBe(0);
    expect(stdoutText).toContain('PAGE "Stdin Page"');
    expect(stdoutText).toContain('H1 "From Stdin"');
  });

  it("--json prints the Studio report shape", async () => {
    writeFileSync(join(dir, "demo.txt"), "create a page called J\nunknown thing");
    const code = await main(["voice", "--transcript", "demo.txt", "--json"]);
    expect(code).toBe(1);
    const report = JSON.parse(stdoutText) as {
      ok: boolean;
      partial: boolean;
      source: string;
      skipped: { line: number; reason: string }[];
      check: { ok: boolean };
      diagnostics: { code: string }[];
    };
    expect(report.ok).toBe(false);
    expect(report.partial).toBe(true);
    expect(report.source).toContain('PAGE "J"');
    expect(report.skipped[0]?.line).toBe(2);
    expect(report.check.ok).toBe(true);
    expect(report.diagnostics.some((d) => d.code === "KV1001")).toBe(true);
  });

  it("--help lists the understood commands and exits 0", async () => {
    const code = await main(["voice", "--help"]);
    expect(code).toBe(0);
    expect(stdoutText).toContain("create a page called");
    expect(stdoutText).toContain("keli page");
  });

  it("usage errors exit 2", async () => {
    expect(await main(["voice", "--nope"])).toBe(2);
    expect(await main(["voice", "--transcript"])).toBe(2);
  });

  it("a missing transcript file exits 1", async () => {
    expect(await main(["voice", "--transcript", "nope.txt"])).toBe(1);
  });
});
