import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
// @ts-ignore CJS desktop module
import discovery from "../desktop/discovery-engine.cjs";
beforeAll(() => {
  process.env.KELIK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-research-"));
  discovery.importText("sleep.txt", "Sleep and memory study. Longer sleep linked with better memory recall and concentration. Sleep improved memory in students.");
  discovery.importText("nutrition.txt", "Nutrition notes. Protein supported muscle recovery. Breakfast and concentration linked. Sleep and concentration linked in class.");
  let csv = "sleep_hours,memory_score\n";
  for (let i = 0; i < 20; i++) csv += `${4 + i * 0.25},${40 + i * 3}\n`;
  discovery.importFile("measurements.csv", csv);
});
describe("Mini Discovery Engine in Kelik", () => {
  it("duplicate detection", () => {
    expect(discovery.importText("sleep.txt", "Sleep and memory study. Longer sleep linked with better memory recall and concentration. Sleep improved memory in students.").duplicate).toBe(true);
  });
  it("search carries sources", () => {
    const r = discovery.search("sleep memory");
    expect(r.length).toBeGreaterThan(0); expect(r[0].filename).toBeTruthy();
  });
  it("patterns include correlation with evidence docs", () => {
    const p = discovery.patterns();
    expect(p.some((x: any) => x.kind === "correlation")).toBe(true);
    for (const x of p) expect(x.evidence.documents.length).toBeGreaterThan(0);
  });
  it("hypotheses untested, sources real", () => {
    const h = discovery.hypotheses(); expect(h.length).toBeGreaterThan(0);
    for (const x of h) { expect(x.title.toLowerCase()).toContain("untested"); expect(x.sources.length).toBeGreaterThan(0); }
  });
  it("experiment correlation", () => {
    const e = discovery.experiment("correlation", { a: "sleep_hours", b: "memory_score" });
    expect(e.result.pearson_r).toBeGreaterThan(0.9);
  });
  it("chat commands EN + Roman Urdu", () => {
    expect(discovery.handleResearchCommand("open research").action).toBe("open");
    expect(discovery.handleResearchCommand("research kholo").reply).toMatch(/Opening Research/);
    expect(discovery.handleResearchCommand("research pattern dikhao").action).toBe("patterns");
    expect(discovery.handleResearchCommand("hello kese ho")).toBeNull();
  });
  it("report honest", () => {
    const r = discovery.report();
    expect(r.confidence_and_limitations).toMatch(/not causation/);
  });
});
