import { SPEC_VERSION } from "../src/grammar.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.js";
import { loadProject } from "../src/project.js";

const VALID_SOURCE = [
  'PAGE "Hello"',
  "HEAD",
  '    TITLE "Hello Page"',
  "END HEAD",
  "BODY",
  '    H1 "Hello"',
  '    P "Compiled by the Kelik CLI."',
  "END BODY",
  "END PAGE",
  "",
].join("\n");

// Syntactically valid, but IMAGE without SOURCE fails semantic analysis.
const SEMANTIC_ERROR_SOURCE = [
  'PAGE "Broken"',
  "HEAD",
  '    TITLE "Broken"',
  "END HEAD",
  "BODY",
  "    IMAGE",
  '        ALT "Missing its source"',
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

let dir: string;
let originalCwd: string;
let stdoutText: string;
let stderrText: string;

function htmlFilesIn(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return (readdirSync(directory, { recursive: true }) as string[]).filter((f) => f.endsWith(".html") && !readFileSync(join(directory, f), "utf8").includes('http-equiv="refresh"'));
}

function readOnlyOutput(directory: string): string {
  const outputs = htmlFilesIn(directory);
  expect(outputs.length).toBeGreaterThanOrEqual(1);
  return readFileSync(join(directory, outputs[0]), "utf8");
}

function consoleOutput(): string {
  return stdoutText + stderrText;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kelik-cli-test-"));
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
  // Belt and braces: also silence console.* in case output routes change.
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    stdoutText += `${args.map(String).join(" ")}\n`;
  });
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    stderrText += `${args.map(String).join(" ")}\n`;
  });
});

afterEach(() => {
  process.chdir(originalCwd);
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe("cli: compile (html default target)", () => {
  it("compiles to an HTML document by default and returns 0", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["compile", "hello.kelik"]);

    expect(code).toBe(0);
    const html = readOnlyOutput(dir);
    expect(html).not.toContain("<canvas");
    expect(html).toContain("<h1>Hello</h1>");
    expect(html).toContain("<title>Hello Page</title>");
    expect(consoleOutput()).toContain("html target");
  });

  it("honours HEAD TARGET \"canvas\" without a flag", async () => {
    writeFileSync(
      join(dir, "hello.kelik"),
      VALID_SOURCE.replace('    TITLE "Hello Page"', '    TITLE "Hello Page"\n    TARGET "canvas"'),
    );

    const code = await main(["compile", "hello.kelik"]);

    expect(code).toBe(0);
    expect(readOnlyOutput(dir)).toContain("<canvas");
  });

  it("returns 1 and writes nothing when semantic analysis fails", async () => {
    writeFileSync(join(dir, "broken.kelik"), SEMANTIC_ERROR_SOURCE);

    const code = await main(["compile", "broken.kelik"]);

    expect(code).toBe(1);
    expect(htmlFilesIn(dir)).toEqual([]);
    expect(consoleOutput()).toContain("KL3002");
  });

  it("returns 1 for a missing input file", async () => {
    const code = await main(["compile", "does-not-exist.kelik"]);
    expect(code).toBe(1);
    expect(htmlFilesIn(dir)).toEqual([]);
  });
});

describe("cli: compile --target", () => {
  it("--target html produces real HTML elements", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["compile", "hello.kelik", "--target", "html"]);

    expect(code).toBe(0);
    const html = readOnlyOutput(dir);
    expect(html).toContain("<h1>Hello</h1>");
    expect(html).toContain("<title>Hello Page</title>");
    expect(html).not.toContain("<canvas");
  });

  it("--target canvas produces the canvas document", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["compile", "hello.kelik", "--target", "canvas"]);

    expect(code).toBe(0);
    expect(readOnlyOutput(dir)).toContain("<canvas");
  });

  it("--target bogus is a usage error (exit 2) and writes nothing", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["compile", "hello.kelik", "--target", "bogus"]);

    expect(code).toBe(2);
    expect(htmlFilesIn(dir)).toEqual([]);
  });
});

describe("cli: check", () => {
  it("returns 0 for a valid file without writing output", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["check", "hello.kelik"]);

    expect(code).toBe(0);
    expect(htmlFilesIn(dir)).toEqual([]);
  });

  it("returns 1 for a file with a semantic error", async () => {
    writeFileSync(join(dir, "broken.kelik"), SEMANTIC_ERROR_SOURCE);

    const code = await main(["check", "broken.kelik"]);

    expect(code).toBe(1);
    expect(consoleOutput()).toContain("KL3002");
  });
});

describe("cli: meta commands", () => {
  it("--version returns 0 and prints the version", async () => {
    const code = await main(["--version"]);
    expect(code).toBe(0);
    expect(consoleOutput()).toMatch(/kelik|1\.0\.0/i);
  });

  it("--help returns 0 and mentions --target", async () => {
    const code = await main(["--help"]);
    expect(code).toBe(0);
    expect(consoleOutput()).toContain("--target");
  });

  it("no arguments prints help and returns 0", async () => {
    const code = await main([]);
    expect(code).toBe(0);
    expect(consoleOutput().length).toBeGreaterThan(0);
  });

  it("unknown command returns 2", async () => {
    const code = await main(["frobnicate"]);
    expect(code).toBe(2);
  });
});

describe("cli: build with kelik.json", () => {
  it("builds the project entry into outDir (html by default)", async () => {
    writeFileSync(join(dir, "index.kelik"), VALID_SOURCE);
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify(
        { name: "hello-site", entry: "index.kelik", outDir: "dist" },
        null,
        2,
      ),
    );

    const code = await main(["build"]);

    expect(code).toBe(0);
    const html = readOnlyOutput(join(dir, "dist"));
    expect(html).not.toContain("<canvas");
    expect(html).toContain("<h1>Hello</h1>");
    expect(html).toContain("<title>Hello Page</title>");
  });

  it('build respects "target": "html" in kelik.json', async () => {
    writeFileSync(join(dir, "index.kelik"), VALID_SOURCE);
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify(
        {
          name: "hello-site",
          entry: "index.kelik",
          outDir: "dist",
          target: "html",
        },
        null,
        2,
      ),
    );

    const code = await main(["build"]);

    expect(code).toBe(0);
    const html = readOnlyOutput(join(dir, "dist"));
    expect(html).toContain("<h1>Hello</h1>");
    expect(html).not.toContain("<canvas");
  });
});

/** Parse the first JSON value (array or object) found in CLI output. */
function parseJsonOutput(text: string): unknown {
  const start = Math.min(
    ...["[", "{"].map((c) => {
      const i = text.indexOf(c);
      return i === -1 ? Number.POSITIVE_INFINITY : i;
    }),
  );
  expect(Number.isFinite(start)).toBe(true);
  return JSON.parse(text.slice(start));
}

describe("cli: agent-first commands", () => {
  it("check --json emits a parseable JSON diagnostics array", async () => {
    writeFileSync(join(dir, "broken.kelik"), SEMANTIC_ERROR_SOURCE);

    const code = await main(["check", "broken.kelik", "--json"]);

    expect(code).toBe(1);
    const parsed = parseJsonOutput(stdoutText) as Record<string, unknown>[];
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThanOrEqual(1);
    const entry = parsed.find((d) => d.code === "KL3002") ?? parsed[0];
    expect(entry.code).toBe("KL3002");
    expect(entry.severity).toBe("error");
    const line = entry.line ?? (entry.span as { line?: unknown })?.line;
    const column =
      entry.column ?? (entry.span as { column?: unknown })?.column;
    expect(typeof line).toBe("number");
    expect(typeof column).toBe("number");
  });

  it("check --json on a valid file emits an empty JSON array and returns 0", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["check", "hello.kelik", "--json"]);

    expect(code).toBe(0);
    const diags = parseJsonOutput(stdoutText) as { code: string }[];
    expect(diags.filter((d) => !["KL3050","KL3051","KL3052","KL3053"].includes(d.code))).toEqual([]);
  });

  it("compile --json emits JSON including stats and writes output", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["compile", "hello.kelik", "--json"]);

    expect(code).toBe(0);
    const parsed = parseJsonOutput(stdoutText) as Record<string, unknown>;
    const stats = parsed.stats as { bytes?: unknown } | undefined;
    expect(typeof (stats?.bytes ?? parsed.bytes)).toBe("number");
    expect(parsed.target).toBe("html");
    expect(readOnlyOutput(dir)).toContain("<h1>Hello</h1>");
  });

  it("ast prints the AST as JSON with kind Program and specVersion", async () => {
    writeFileSync(join(dir, "hello.kelik"), VALID_SOURCE);

    const code = await main(["ast", "hello.kelik"]);

    expect(code).toBe(0);
    const parsed = parseJsonOutput(stdoutText) as Record<string, unknown>;
    expect(parsed.kind).toBe("Program");
    expect(parsed.specVersion).toBe(SPEC_VERSION);
  });

  it("grammar prints machine-readable grammar JSON", async () => {
    const code = await main(["grammar"]);

    expect(code).toBe(0);
    const parsed = parseJsonOutput(stdoutText) as {
      specVersion?: unknown;
      commands?: unknown[];
    };
    expect(parsed.specVersion).toBe(SPEC_VERSION);
    expect(Array.isArray(parsed.commands)).toBe(true);
    const names = (parsed.commands ?? []).map((c) =>
      typeof c === "string"
        ? c
        : ((c as { name?: string; command?: string }).name ??
          (c as { command?: string }).command),
    );
    expect(names).toContain("H1");
    expect(names).toContain("FORM");
  });

  it("migrate accepts a file declaring kelik 1.0 and reports the default-target change", async () => {
    writeFileSync(
      join(dir, "hello.kelik"),
      `// kelik: 1.0\n${VALID_SOURCE}`,
    );

    const code = await main(["migrate", "hello.kelik"]);

    expect(code).toBe(0);
    expect(consoleOutput()).toContain("1.0");
    expect(consoleOutput()).toContain("Default target changed in spec 2.0");
    expect(consoleOutput()).toContain('TARGET "canvas"');
  });

  it("migrate rejects an unsupported kelik 0.9 file", async () => {
    writeFileSync(
      join(dir, "old.kelik"),
      `// kelik: 0.9\n${VALID_SOURCE}`,
    );

    const code = await main(["migrate", "old.kelik"]);

    expect(code).toBe(1);
  });
});

describe("project: loadProject", () => {
  it("loads name, entry and outDir from kelik.json", () => {
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({
        name: "hello-site",
        entry: "index.kelik",
        outDir: "dist",
      }),
    );

    const { project, diagnostics } = loadProject(dir);

    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(project.name).toBe("hello-site");
    expect(project.entry).toBe("index.kelik");
    expect(project.outDir).toBe("dist");
  });

  it('loads the optional "target" field', () => {
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({
        name: "hello-site",
        entry: "index.kelik",
        outDir: "dist",
        target: "html",
      }),
    );

    const { project, diagnostics } = loadProject(dir);

    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(project.target).toBe("html");
  });
});

describe("kelik a11y (spec 3.7)", () => {
  const CLEAN = [
    'PAGE "Clean"',
    "HEAD",
    '    TITLE "Clean"',
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "Clean page"',
    '        P "Readable text."',
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");

  const NO_ALT = [
    'PAGE "NoAlt"',
    "HEAD",
    '    TITLE "NoAlt"',
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "Page"',
    "        IMAGE",
    '            SOURCE "images/hero.jpg"',
    "        END",
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");

  it("exits 0 on a clean page", async () => {
    writeFileSync(join(dir, "clean.kelik"), CLEAN);
    const code = await main(["a11y", "clean.kelik"]);
    expect(code).toBe(0);
    expect(consoleOutput()).toContain("no issues found");
  });

  it("exits 1 and names KL3014 when an image lacks ALT", async () => {
    writeFileSync(join(dir, "noalt.kelik"), NO_ALT);
    const code = await main(["a11y", "noalt.kelik"]);
    expect(code).toBe(1);
    expect(consoleOutput()).toContain("KL3014");
  });

  it("--json emits the report shape", async () => {
    writeFileSync(join(dir, "noalt.kelik"), NO_ALT);
    const code = await main(["a11y", "noalt.kelik", "--json"]);
    expect(code).toBe(1);
    const report = JSON.parse(stdoutText) as {
      ok: boolean;
      errors: number;
      warnings: number;
      issues: { code: string }[];
    };
    expect(report.ok).toBe(false);
    expect(report.errors).toBeGreaterThan(0);
    expect(report.issues.some((i) => i.code === "KL3014")).toBe(true);
  });
});

describe("kelik assets + compile --assets (spec 3.7)", () => {
  it("generates variants + manifest, then compile emits srcset", async () => {
    let sharp: typeof import("sharp").default | null = null;
    try {
      sharp = (await import("sharp")).default;
    } catch {
      sharp = null;
    }
    if (sharp === null) return; // optional dependency absent: pipeline test covers the error path

    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "images"), { recursive: true });
    await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 30, g: 80, b: 150 } } })
      .jpeg()
      .toFile(join(dir, "images", "hero.jpg"));

    writeFileSync(
      join(dir, "page.kelik"),
      [
        'PAGE "Assets"',
        "HEAD",
        '    TITLE "Assets"',
        "END HEAD",
        "BODY",
        "    MAIN",
        '        H1 "Assets page"',
        "        IMAGE",
        '            SOURCE "images/hero.jpg"',
        '            ALT "Hero image"',
        "        END",
        "    END",
        "END BODY",
        "END PAGE",
        "",
      ].join("\n"),
    );

    const assetsCode = await main(["assets", "page.kelik"]);
    expect(assetsCode).toBe(0);
    expect(existsSync(join(dir, "kelik-assets.json"))).toBe(true);
    const manifest = JSON.parse(readFileSync(join(dir, "kelik-assets.json"), "utf8")) as {
      assets: Record<string, { variants: unknown[] }>;
    };
    expect(manifest.assets["images/hero.jpg"]?.variants.length).toBe(6);

    const compileCode = await main(["compile", "page.kelik"]);
    expect(compileCode).toBe(0);
    const html = readOnlyOutput(dir);
    expect(html).toContain("srcset=");
    expect(html).toContain("images/hero-960.webp 960w");
  });

  async function sharpOrNull(): Promise<typeof import("sharp").default | null> {
    try {
      return (await import("sharp")).default;
    } catch {
      return null;
    }
  }

  async function writePngWebp(sharp: NonNullable<Awaited<ReturnType<typeof sharpOrNull>>>): Promise<void> {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "images"), { recursive: true });
    await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 40, g: 90, b: 160 } } })
      .png()
      .toFile(join(dir, "images", "hero.png"));
    await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 160, g: 90, b: 40 } } })
      .webp()
      .toFile(join(dir, "images", "photo.webp"));
  }

  it("processes png+webp files passed directly (not 0 images)", async () => {
    const sharp = await sharpOrNull();
    if (sharp === null) return;
    await writePngWebp(sharp);

    const code = await main(["assets", "images/hero.png", "images/photo.webp", "--json"]);
    expect(code).toBe(0);
    const report = JSON.parse(stdoutText) as { processed: string[]; skipped: unknown[] };
    expect(report.processed).toEqual(["images/hero.png", "images/photo.webp"]);
    expect(report.skipped).toEqual([]);
    const manifest = JSON.parse(readFileSync(join(dir, "kelik-assets.json"), "utf8")) as {
      assets: Record<string, { variants: { src: string }[] }>;
    };
    expect(manifest.assets["images/hero.png"]?.variants.length).toBe(6);
    expect(manifest.assets["images/photo.webp"]?.variants.length).toBe(4);
    for (const entry of Object.values(manifest.assets)) {
      for (const variant of entry.variants) expect(existsSync(join(dir, variant.src))).toBe(true);
    }
  });

  it("processes an image directory with no Kelik project, without re-processing variants", async () => {
    const sharp = await sharpOrNull();
    if (sharp === null) return;
    await writePngWebp(sharp);

    expect(await main(["assets", dir, "--json"])).toBe(0);
    let report = JSON.parse(stdoutText) as { processed: string[] };
    expect(report.processed).toEqual(["images/hero.png", "images/photo.webp"]);

    stdoutText = "";
    expect(await main(["assets", dir, "--json"])).toBe(0);
    report = JSON.parse(stdoutText) as { processed: string[] };
    expect(report.processed).toEqual(["images/hero.png", "images/photo.webp"]);
    expect(existsSync(join(dir, "images", "hero-480-480.webp"))).toBe(false);
  });

  it("finds images passed via USE props and installed component defaults", async () => {
    const sharp = await sharpOrNull();
    if (sharp === null) return;
    await writePngWebp(sharp);
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "components"), { recursive: true });
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({
        name: "assets-use",
        pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
        components: {
          hero: { component: "Hero", file: "components/hero.kelik", registry: "builtin", version: "1.0.0" },
        },
      }),
    );
    writeFileSync(
      join(dir, "components", "hero.kelik"),
      [
        'COMPONENT "Hero"',
        '    PROP "photo" TEXT "images/photo.webp"',
        "    SECTION",
        "        IMAGE",
        '            SOURCE "{{photo}}"',
        '            ALT "Hero"',
        "        END",
        "    END",
        "END COMPONENT",
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "src", "index.kelik"),
      [
        'PAGE "Home"',
        "BODY",
        '    USE "Hero"',
        '        photo "images/hero.png"',
        "    END USE",
        "END BODY",
        "END PAGE",
        "",
      ].join("\n"),
    );

    expect(await main(["assets", dir, "--json"])).toBe(0);
    const report = JSON.parse(stdoutText) as { processed: string[]; skipped: { src: string }[] };
    expect(report.processed).toEqual(["images/hero.png", "images/photo.webp"]);
    expect(report.skipped.map((s) => s.src)).not.toContain("{{photo}}");
  });

  it("errors on a missing direct image target instead of reporting 0 processed", async () => {
    expect(await main(["assets", "images/nope.png"])).toBe(1);
    expect(stderrText).toContain("cannot read");
  });
});
