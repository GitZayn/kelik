/**
 * 3.20 engine features:
 *  - Speed budget: total page weight (document + local referenced
 *    files) and request count fail the build (KL3022/KL3023/KL3085,
 *    codes stable), diagnostics name the largest contributors.
 *  - Proof report page: shareable per-site "passes N of M
 *    guarantees" page from verify claims only.
 *  - kelik build copies fonts/ into dist (Savaira leftover).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/compiler.js";
import { main } from "../src/cli.js";
import { verifyDocument } from "../src/verify.js";
import { buildProofReport } from "../src/proof-report.js";
import { extractSubresourceUrls, measurePageWeight } from "../src/budget.js";

const HEAVY_PAGE = [
  'PAGE "Heavy"',
  "HEAD",
  '    TITLE "Heavy"',
  '    BUDGET "20KB"',
  "END HEAD",
  'FONT "Savaira"',
  '    SOURCE "fonts/savaira.woff2"',
  '    WEIGHT "400"',
  "END",
  "BODY",
  '    H1 "Heavy"',
  "    IMAGE",
  '        SOURCE "images/hero.jpg"',
  '        ALT "Hero"',
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

const SIZES = { "images/hero.jpg": 4_200_000, "fonts/savaira.woff2": 180_000 };

describe("speed budget: total page weight", () => {
  it("fails KL3022 when local files push page weight over BUDGET, naming contributors", () => {
    const result = compile(HEAVY_PAGE, { target: "html", assetSizes: SIZES });
    expect(result.html).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3022");
    expect(diag?.severity).toBe("error");
    expect(diag?.message).toContain("page weight");
    expect(diag?.message).toContain("images/hero.jpg");
    expect(diag?.message).toContain("4,200,000 bytes");
    expect(diag?.message).toContain("fonts/savaira.woff2");
    expect(result.stats.localAssetBytes).toBe(4_380_000);
    expect(result.stats.totalBytes).toBe(result.bytes + 4_380_000);
    expect(result.stats.budgetOk).toBe(false);
    expect(result.proof?.budget).toEqual([20000, false]);
    expect(result.proof?.weight?.local).toBe(4_380_000);
    expect(result.weight?.contributors[0]?.url).toBe("images/hero.jpg");
  });

  it("without measured local files the document-only budget still applies (pure compile)", () => {
    const result = compile(HEAVY_PAGE, { target: "html" });
    expect(result.html).not.toBeNull();
    expect(result.proof?.weight).toBeUndefined();
  });

  it("within budget: proof weight claim verifies, total requests counted", () => {
    const page = HEAVY_PAGE.replace('BUDGET "20KB"', 'BUDGET "5MB"');
    const result = compile(page, { target: "html", assetSizes: SIZES });
    expect(result.html).not.toBeNull();
    expect(result.proof?.weight?.local).toBe(4_380_000);
    expect(result.proof?.weight?.total).toBe(result.bytes + 4_380_000);
    // hero image + font preload/@font-face (deduped) = 2 requests.
    expect(result.proof?.weight?.requests).toBe(2);
    expect(result.stats.totalRequests).toBe(2);
    const report = verifyDocument(result.html as string);
    expect(report.ok, JSON.stringify(report.claims.filter((c) => !c.ok))).toBe(true);
    expect(report.claims.find((c) => c.name === "page-weight")?.ok).toBe(true);
    expect(report.claims.find((c) => c.name === "budget")?.detail).toContain("asset bytes");
  });

  it("fails KL3022 when a referenced local file cannot be measured", () => {
    const result = compile(HEAVY_PAGE, {
      target: "html",
      assetSizes: { "images/hero.jpg": 1000 },
    });
    expect(result.html).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3022");
    expect(diag?.message).toContain("cannot be verified");
    expect(diag?.message).toContain("fonts/savaira.woff2");
  });

  it("RELAXED still downgrades a local-weight exceedance to KL3086 with the reason in proof", () => {
    const page = HEAVY_PAGE.replace('BUDGET "20KB"', 'BUDGET "20KB" RELAXED "hero campaign"');
    const result = compile(page, { target: "html", assetSizes: SIZES });
    expect(result.html).not.toBeNull();
    expect(result.diagnostics.some((d) => d.code === "KL3086")).toBe(true);
    expect(result.proof?.budget).toEqual([20000, false]);
    expect(verifyDocument(result.html as string).ok).toBe(true);
  });

  it("request budget KL3085 names the external contributors", () => {
    const page = [
      'PAGE "Ext"',
      "HEAD",
      '    TITLE "Ext"',
      '    REQUESTS "1"',
      "END HEAD",
      "BODY",
      '    H1 "Ext"',
      "    IMAGE",
      '        SOURCE "https://cdn.example.com/a.jpg"',
      '        ALT "A"',
      "    END",
      "    IMAGE",
      '        SOURCE "https://cdn.example.com/b.jpg"',
      '        ALT "B"',
      "    END",
      "END BODY",
      "END PAGE",
    ].join("\n");
    const result = compile(page, { target: "html" });
    expect(result.html).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3085");
    expect(diag?.message).toContain("https://cdn.example.com/a.jpg");
    expect(diag?.message).toContain("https://cdn.example.com/b.jpg");
  });

  it("extractSubresourceUrls excludes anchors, preconnect and data URIs", () => {
    const doc =
      '<link rel="preconnect" href="https://fonts.googleapis.com">' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X">' +
      '<a href="/about.html">About</a><img src="images/a.jpg">' +
      '<img src="data:image/png;base64,xx"><style>@font-face{src:url("fonts/x.woff2")}</style>';
    expect(extractSubresourceUrls(doc).sort()).toEqual([
      "fonts/x.woff2",
      "https://fonts.googleapis.com/css2?family=X",
      "images/a.jpg",
    ]);
    const weight = measurePageWeight(doc, 1000, { assetSizes: { "images/a.jpg": 500, "fonts/x.woff2": 300 } });
    expect(weight.totalBytes).toBe(1800);
    expect(weight.totalRequests).toBe(3);
    expect(weight.externalRequests).toBe(1);
  });
});

describe("proof report page", () => {
  it("reports passes N of M guarantees from verify claims only", () => {
    const a = compile(HEAVY_PAGE.replace('BUDGET "20KB"', 'BUDGET "5MB"'), {
      target: "html",
      assetSizes: SIZES,
    });
    const b = compile(HEAVY_PAGE.replace('BUDGET "20KB"', 'BUDGET "5MB"'), { target: "canvas" });
    const report = buildProofReport(
      [
        { path: "index.html", html: a.html as string },
        { path: "canvas.html", html: b.html as string },
      ],
      { siteName: "Heavy Site" },
    );
    expect(report.ok).toBe(true);
    expect(report.passed).toBe(report.total);
    expect(report.html).toContain(`Heavy Site passes ${report.passed} of ${report.total} guarantees`);
    expect(report.html).toContain("page-weight");
    expect(report.html).toContain("Total page weight");
    // Self-contained: no external requests, no JavaScript.
    expect(report.html).not.toContain("<script");
    expect(extractSubresourceUrls(report.html)).toEqual([]);
    // Deterministic.
    expect(buildProofReport([{ path: "index.html", html: a.html as string }]).html).toBe(
      buildProofReport([{ path: "index.html", html: a.html as string }]).html,
    );
  });

  it("a tampered page shows failures honestly, never a clean pass", () => {
    const good = compile(HEAVY_PAGE.replace('BUDGET "20KB"', 'BUDGET "5MB"'), { target: "html" });
    const tampered = (good.html as string).replace("Heavy", "Heavier");
    const report = buildProofReport([{ path: "index.html", html: tampered }], { siteName: "Site" });
    expect(report.ok).toBe(false);
    expect(report.passed).toBeLessThan(report.total);
    expect(report.html).toContain("failing");
    expect(report.html).toContain("FAIL");
  });
});

describe("cli: build copies fonts/, enforces weight, emits proof report", () => {
  let dir: string;
  let originalCwd: string;
  let stdoutText: string;
  let stderrText: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kelik-speed-"));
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
    vi.restoreAllMocks();
    process.chdir(originalCwd);
    rmSync(dir, { recursive: true, force: true });
  });

  function writeProject(budget: string): void {
    writeFileSync(join(dir, "index.kelik"), HEAVY_PAGE.replace('BUDGET "20KB"', `BUDGET "${budget}"`));
    writeFileSync(
      join(dir, "kelik.json"),
      JSON.stringify({ name: "heavy-site", entry: "index.kelik", outDir: "dist" }),
    );
    mkdirSync(join(dir, "fonts", "nested"), { recursive: true });
    mkdirSync(join(dir, "images"), { recursive: true });
    writeFileSync(join(dir, "fonts", "savaira.woff2"), Buffer.alloc(180_000, 1));
    writeFileSync(join(dir, "fonts", "nested", "extra.woff2"), Buffer.alloc(10, 2));
    writeFileSync(join(dir, "images", "hero.jpg"), Buffer.alloc(4_200_000, 3));
  }

  it("build copies fonts/ (incl. nested) to dist and writes proof-report.html", async () => {
    writeProject("5MB");
    expect(await main(["build", "--proof-report"])).toBe(0);
    expect(existsSync(join(dir, "dist", "fonts", "savaira.woff2"))).toBe(true);
    expect(readFileSync(join(dir, "dist", "fonts", "savaira.woff2")).length).toBe(180_000);
    expect(existsSync(join(dir, "dist", "fonts", "nested", "extra.woff2"))).toBe(true);
    expect(existsSync(join(dir, "dist", "images", "hero.jpg"))).toBe(true);
    const reportHtml = readFileSync(join(dir, "dist", "proof-report.html"), "utf8");
    expect(reportHtml).toMatch(/heavy-site passes \d+ of \d+ guarantees/);
    expect(stdoutText).toContain("Proof report");
    // The built page itself verifies, weight claim included.
    expect(await main(["verify", join(dir, "dist", "index.html")])).toBe(0);
  });

  it("build fails over the speed budget and names the hero image", async () => {
    writeProject("20KB");
    expect(await main(["build"])).toBe(1);
    expect(stderrText).toContain("KL3022");
    expect(stderrText).toContain("images/hero.jpg");
    expect(existsSync(join(dir, "dist", "index.html"))).toBe(false);
  });

  it("verify <dir> --report writes a shareable report and exits 0", async () => {
    writeProject("5MB");
    expect(await main(["build"])).toBe(0);
    stdoutText = "";
    expect(await main(["verify", join(dir, "dist"), "--report"])).toBe(0);
    expect(stdoutText).toMatch(/passes \d+ of \d+ guarantees/);
    expect(existsSync(join(dir, "dist", "proof-report.html"))).toBe(true);
    // Re-running verify on the dir ignores the report page itself.
    expect(await main(["verify", join(dir, "dist")])).toBe(0);
  });
});
