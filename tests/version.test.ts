/**
 * Version consistency (audit fix): package.json, the compiler's
 * COMPILER_VERSION, grammar.json, README and SPEC must all agree.
 * This test fails the build the moment a version bump forgets a
 * surface — the exact drift the audit caught (README 3.0.0 vs
 * package 3.3.0).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { COMPILER_VERSION, SPEC_VERSION, buildGrammarJson } from "../src/grammar.js";

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const pkg = JSON.parse(read("../package.json")) as { version: string };

describe("version consistency", () => {
  it("package.json version equals COMPILER_VERSION", () => {
    expect(pkg.version).toBe(COMPILER_VERSION);
  });

  it("package-lock.json version equals package.json version", () => {
    const lock = JSON.parse(read("../package-lock.json")) as {
      version?: string;
      packages?: Record<string, { version?: string }>;
    };
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages?.[""]?.version).toBe(pkg.version);
  });

  it("grammar.json carries the same compiler + spec versions", () => {
    const grammar = buildGrammarJson();
    expect(grammar.compilerVersion).toBe(pkg.version);
    expect(grammar.specVersion).toBe(SPEC_VERSION);
    const onDisk = JSON.parse(read("../grammar.json")) as {
      compilerVersion?: string;
      specVersion?: string;
    };
    expect(onDisk.compilerVersion).toBe(pkg.version);
    expect(onDisk.specVersion).toBe(SPEC_VERSION);
  });

  it("README states the current compiler + spec versions", () => {
    const readme = read("../README.md");
    const compilerMatch = /Compiler (\d+\.\d+\.\d+)/.exec(readme);
    expect(compilerMatch?.[1]).toBe(pkg.version);
    const specMatch = /spec (\d+\.\d+)/.exec(readme);
    expect(specMatch?.[1]).toBe(SPEC_VERSION);
  });

  it("SPEC header and status state the current spec version", () => {
    const spec = read("../docs/SPEC.md");
    const headerMatch = /\*\*Version:\*\* (\d+\.\d+)/.exec(spec);
    expect(headerMatch?.[1]).toBe(SPEC_VERSION);
    expect(spec).toContain(`spec ${SPEC_VERSION}`);
  });

  it("CHANGELOG has an entry for the current version", () => {
    const changelog = read("../CHANGELOG.md");
    expect(changelog).toContain(`## [${pkg.version}]`);
  });

  it("llms.txt and docs/AGENTS.md state the current versions", () => {
    const llms = read("../llms.txt");
    expect(llms).toContain(`specVersion "${SPEC_VERSION}"`);
    expect(llms).toContain(`// kelik: ${SPEC_VERSION}`);
    const agents = read("../docs/AGENTS.md");
    expect(agents).toContain(`// kelik: ${SPEC_VERSION}`);
    expect(agents).toContain(`Kelik ${SPEC_VERSION} —`);
  });

  it("bundled examples declare the current spec", () => {
    for (const name of [
      "plain",
      "contact",
      "showcase-driving-school/index",
      "showcase-driving-school/contact",
      "seo-test/seo-test-html",
      "seo-test/seo-test-canvas",
      "multi-page/src/index",
      "multi-page/layouts/main",
    ]) {
      const source = read(`../examples/${name}.kelik`);
      expect(source, name).toContain(`// kelik: ${SPEC_VERSION}`);
    }
  });
});
