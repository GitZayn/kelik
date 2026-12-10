import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { runBench } from "../src/bench.js";
import type { BenchEntry } from "../src/bench.js";

function readExample(name: string): string {
  return readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");
}

const ENTRIES: BenchEntry[] = [
  { name: "plain", source: readExample("plain.kelik") },
  { name: "contact", source: readExample("contact.kelik") },
  { name: "zee-developers", source: readExample("zee-developers.kelik") },
];

describe("runBench", () => {
  it("reports page weight for the three examples with no errors", () => {
    const results = runBench(ENTRIES);
    expect(results.map((r) => r.name)).toEqual(["plain", "contact", "zee-developers"]);
    for (const result of results) {
      expect(result.bytes).toBeGreaterThan(0);
      expect(result.gzipBytes).toBeGreaterThan(0);
      expect(result.gzipBytes).toBeLessThan(result.bytes);
      expect(result.requests).toBeGreaterThanOrEqual(1);
      expect(result.errors).toBe(0);
      expect(result.compileMs).toBeGreaterThanOrEqual(0);
      expect(result.target).toBe("html"); // spec-2.0 default
    }
  });

  it("counts image requests on the zee-developers example", () => {
    const [zeeHtml] = runBench([ENTRIES[2]!], { target: "html" });
    // 1 document + 1 referenced image.
    expect(zeeHtml!.requests).toBe(2);
    const [zeeCanvas] = runBench([ENTRIES[2]!], { target: "canvas" });
    expect(zeeCanvas!.requests).toBeGreaterThanOrEqual(2);
  });

  it("supports the html target", () => {
    const results = runBench(ENTRIES, { target: "html" });
    for (const result of results) {
      expect(result.target).toBe("html");
      expect(result.bytes).toBeGreaterThan(0);
      expect(result.errors).toBe(0);
    }
  });

  it("is deterministic: two runs agree on every field except compileMs", () => {
    const first = runBench(ENTRIES);
    const second = runBench(ENTRIES);
    const strip = (rows: typeof first) =>
      rows.map(({ compileMs: _ignored, ...rest }) => rest);
    expect(strip(second)).toEqual(strip(first));
  });

  it("reports a broken entry as bytes 0 with errors, without throwing", () => {
    const [result] = runBench([{ name: "broken", source: "PAGE" }]);
    expect(result!.bytes).toBe(0);
    expect(result!.errors).toBeGreaterThan(0);
  });
});
