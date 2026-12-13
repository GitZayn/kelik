/**
 * Project templates (spec 3.10): `kelik new` scaffolds that
 * compile and pass `kelik verify` out of the box.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { main } from "../src/cli.js";
import { buildProject, readProjectFiles } from "../src/engine/project-io.js";
import { verifyDocument } from "../src/verify.js";
import { listTemplates, scaffoldTemplate, TemplateError } from "../src/templates.js";

let dir: string;
let originalCwd: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kelik-templates-test-"));
  originalCwd = process.cwd();
  process.chdir(dir);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
  process.chdir(originalCwd);
  rmSync(dir, { recursive: true, force: true });
});

describe("kelik new templates", () => {
  it("lists the four templates", () => {
    expect(listTemplates().map((t) => t.name)).toEqual(["business", "landing", "portfolio", "restaurant"]);
    for (const template of listTemplates()) {
      expect(template.description.length).toBeGreaterThan(10);
    }
  });

  it("rejects unknown templates and non-empty targets", () => {
    expect(() => scaffoldTemplate("nope", join(dir, "x"))).toThrow(TemplateError);
    scaffoldTemplate("landing", join(dir, "site"));
    expect(() => scaffoldTemplate("landing", join(dir, "site"))).toThrow(/not empty/);
    expect(() => scaffoldTemplate("landing", join(dir, "site"), { force: true })).not.toThrow();
  });

  it("substitutes the project name and ships a README", () => {
    const result = scaffoldTemplate("business", join(dir, "acme-plumbing"));
    expect(result.projectName).toBe("Acme Plumbing");
    const project = JSON.parse(readFileSync(join(dir, "acme-plumbing", "kelik.json"), "utf8")) as {
      name: string;
    };
    expect(project.name).toBe("acme-plumbing");
    expect(readFileSync(join(dir, "acme-plumbing", "README.md"), "utf8")).toContain("Acme Plumbing");
    expect(readFileSync(join(dir, "acme-plumbing", "src", "index.kelik"), "utf8")).toContain("Acme Plumbing");
    expect(result.files).toContain("components/pricing.kelik");
  });

  for (const template of ["business", "restaurant", "portfolio", "landing"]) {
    it(`${template} scaffolds, builds and verifies PASS out of the box`, async () => {
      const target = join(dir, `my-${template}`);
      scaffoldTemplate(template, target);
      expect(existsSync(join(target, "README.md"))).toBe(true);

      const buildCode = await main(["build", target]);
      expect(buildCode).toBe(0);

      const dist = join(target, "dist");
      const htmlFiles = (readdirSync(dist, { recursive: true }) as string[])
        .filter((f) => f.endsWith(".html"))
        // Legacy .html redirect pages are not proof documents.
        .filter((f) => !readFileSync(join(dist, f), "utf8").includes('http-equiv="refresh"'));
      expect(htmlFiles.length).toBeGreaterThan(0);
      for (const file of htmlFiles) {
        const report = verifyDocument(readFileSync(join(dist, file), "utf8"));
        expect(report.ok, `${template}/${file} should verify PASS`).toBe(true);
      }
    });
  }

  it("templates carry honest placeholders, never invented prices", async () => {
    const target = join(dir, "honest-business");
    scaffoldTemplate("business", target);
    await main(["build", target]);
    const home = readFileSync(join(target, "dist", "index.html"), "utf8");
    expect(home).toContain("Your price");
    expect(home).toContain("Replace with your first review");
    expect(home).not.toMatch(/[£$€]\s?\d/);
  });

  it("business template passes kelik qa (installed components resolve, no KL3070)", async () => {
    const target = join(dir, "qa-business");
    scaffoldTemplate("business", target);

    // The engine's in-memory build (QA/repair/deploy) must load
    // the shipped Hero/Pricing/Reviews/ContactForm components
    // exactly like `kelik build` does from disk.
    const build = buildProject(readProjectFiles(target));
    expect(build.ok).toBe(true);
    const codes = build.pages.flatMap((p) => p.result.diagnostics.map((d) => d.code));
    expect(codes).not.toContain("KL3070");

    const qaCode = await main(["qa", target, "--no-browser"]);
    expect(qaCode).toBe(0);
  });

  it("a missing installed component file is a KL3070 error in the engine build", () => {
    const target = join(dir, "missing-component");
    scaffoldTemplate("business", target);
    const files = readProjectFiles(target);
    delete files["components/hero.kelik"];
    const build = buildProject(files);
    expect(build.ok).toBe(false);
    const messages = build.pages.flatMap((p) =>
      p.result.diagnostics.filter((d) => d.code === "KL3070").map((d) => d.message),
    );
    expect(messages.some((m) => m.includes('"hero" is missing'))).toBe(true);
  });

  it("kelik new via the CLI scaffolds and reports next steps", async () => {
    const code = await main(["new", "landing", join(dir, "cli-landing")]);
    expect(code).toBe(0);
    expect(existsSync(join(dir, "cli-landing", "main.kelik"))).toBe(true);
    const listCode = await main(["new", "--list"]);
    expect(listCode).toBe(0);
    const badCode = await main(["new", "nope", join(dir, "cli-nope")]);
    expect(badCode).toBe(1);
  });
});
