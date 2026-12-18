import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import skillsMod from "../desktop/skills.cjs";
// @ts-expect-error plain CJS desktop module
import executeMod from "../desktop/execute.cjs";

// Zain PC 3.20.73 screenshot: "Mere Downloads mein sab se bari
// 5 files batao, internet par dekho bari files ko safe tareeqe
// se kese sambhalte hain" — local list ok, online half never
// ran, skill saved on the partial task.
const PROMPT =
  "Mere Downloads mein sab se bari 5 files batao, internet par dekho bari files ko safe tareeqe se kese sambhalte hain";

let home = "";
function seed(name: string, bytes: number) {
  const full = path.join(home, "Downloads", name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, Buffer.alloc(bytes, 120));
}
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-largest-"));
  seed("small.txt", 100);
  seed("video.zip", 5000);
  seed("setup.exe", 3000);
  seed("photo.jpg", 2000);
  seed("notes.pdf", 1000);
  seed("tiny.bin", 10);
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const sourced = async () => ({
  ok: true,
  answer:
    "Back up large files to another drive, verify the copy opens, then remove old installers you no longer need to free space safely.",
  sourceName: "example.com",
  sourceUrl: "https://example.com/large-files",
});

describe("largest files + internet (Zain PC 3.20.73)", () => {
  it("exact prompt: largest 5 descending, backend search, sourced advice, verified", async () => {
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.partial).toBeFalsy();
    expect(r.op).toBe("largest-files");
    expect(r.verification.verified).toBe(true);
    expect(r.files.map((f: { name: string }) => f.name)).toEqual([
      "video.zip", "setup.exe", "photo.jpg", "notes.pdf", "small.txt",
    ]);
    expect(r.message).toContain("sab se bari 5 files");
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/large files/);
    // File names never leave the PC in the search query.
    expect(queries[0]).not.toContain("video.zip");
    expect(queries[0]).not.toContain("setup.exe");
    expect(r.message).toContain("example.com");
    expect(r.message).toMatch(/Online dekh kar/);
    expect(r.verification.evidence).toMatch(/size descending verified/);
  });

  it("search failure = partial, never done, local half still shown", async () => {
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("video.zip");
    expect(r.message).toMatch(/online wala hissa nahi ho saka/);
  });

  it("no backend search wired = partial, not done", async () => {
    const r = await pcTerminal.runPcTask(PROMPT, { home });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
  });

  it("plain largest list without internet ask does not search", async () => {
    let searched = 0;
    const r = await pcTerminal.runPcTask(
      "Downloads mein sab se bari 5 files konsi hain",
      { home, webSearch: async () => { searched++; return sourced(); } });
    expect(r.ok).toBe(true);
    expect(searched).toBe(0);
    expect(r.message).not.toContain("example.com");
  });

  it("partial execution never becomes a skill", () => {
    const skills = skillsMod.createSkills({ store: skillsMod.memoryStore() });
    const sv = skills.saveFromVerifiedTask({
      request: PROMPT,
      plan: { kind: "pc-terminal", request: PROMPT },
      execution: { ok: true, partial: true, verified: false, message: "list only" },
    });
    expect(sv.saved).toBe(false);
    expect(sv.reason).toBe("partial");
    expect(skills.list()).toHaveLength(0);
  });

  it("executor propagates partial so the skill gate sees it", async () => {
    const r = await executeMod.executePlan(
      { kind: "pc-terminal", request: PROMPT, target: PROMPT },
      { home, webSearch: async () => ({ ok: false, answer: "could not find" }) });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
  });

  it("wantsOnlinePart covers the exact prompt and manage phrasing", () => {
    expect(pcTerminal.wantsOnlinePart(PROMPT)).toBe(true);
    expect(pcTerminal.wantsOnlinePart(
      "sab se bari files batao aur unko safe tareeqe se sambhalna bhi batao")).toBe(true);
    expect(pcTerminal.wantsOnlinePart(
      "Downloads mein sab se bari 5 files konsi hain")).toBe(false);
  });
});
