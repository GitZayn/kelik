import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import skills from "../desktop/skills.cjs";
import { routeDecision } from "../src/agent/decision-router";
import { parseVoiceIntent } from "../src/agent/voice-interface";

// Batch 3.20.80: "Check how much space my Downloads folder
// is using, check online what is safe to clean" failed as
// multiple terminal tasks — no op owned it. Now ONE
// read-only recursive scan of the exact Downloads folder
// (total, count, categories, largest, oldest, safe-clean
// candidates with reasons) + hidden backend search with a
// generic query only. It never deletes; search failure is
// partial, never done, and the skill gate refuses partial.
const PROMPT =
  "Check how much space my Downloads folder is using, check online what is safe to clean";
const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);
const DAY = 86400000;

let home = "";
const FILES: [string, number, number][] = [
  // rel path, bytes, age in days
  ["setup-old.exe", 3000, 200],        // installers, old -> candidate
  ["fresh.msi", 1000, 1],              // installers, recent -> not candidate
  ["backup.zip", 2000, 10],            // archives -> check-first candidate
  ["movie.mp4", 5000, 30],             // videos, largest
  ["photo.jpg", 400, 300],             // images, oldest
  ["photo (1).jpg", 400, 299],         // images, duplicate hint
  ["report.pdf", 600, 5],              // documents
  ["app.apk", 700, 5],                 // apps
  ["mystery.xyz", 100, 5],             // other
  ["partial.crdownload", 800, 3],      // other, partial candidate
  ["sub/nested.txt", 200, 400],        // documents, recursive + oldest
  ["sub/clip.webm", 900, 20],          // videos, recursive
];
const TOTAL = FILES.reduce((s, [, n]) => s + n, 0);

beforeAll(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-downloads-space-"));
  for (const [rel, bytes, ageDays] of FILES) {
    const full = path.join(home, "Downloads", rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.alloc(bytes, 7));
    const when = new Date(NOW - ageDays * DAY);
    fs.utimesSync(full, when, when);
  }
});
afterAll(() => { fs.rmSync(home, { recursive: true, force: true }); });

const sourced = async () => ({
  ok: true,
  answer:
    "Old installers and abandoned partial downloads are usually safe to remove; verify archives were extracted and keep one copy of duplicates before deleting.",
  sourceName: "example.com",
  sourceUrl: "https://example.com/downloads-cleanup",
});

describe("Downloads folder space + online safe-clean (batch 3.20.80)", () => {
  it("exact prompt: one read-only scan, categories, largest/oldest, candidates, online sourced, verified", async () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    expect(parseVoiceIntent(PROMPT).kind).toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("downloads-space");
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      home, now: NOW,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.op).toBe("downloads-space");
    expect(r.partial).toBeFalsy();
    expect(r.verification.verified).toBe(true);
    // Exact path, recursive total + count.
    expect(r.downloads.path).toBe(path.join(home, "Downloads"));
    expect(r.downloads.totalBytes).toBe(TOTAL);
    expect(r.downloads.fileCount).toBe(FILES.length);
    expect(r.downloads.folderCount).toBe(2);
    expect(r.message).toContain(path.join(home, "Downloads"));
    // Categories with exact sizes/counts.
    expect(r.downloads.categories.installers).toMatchObject({ count: 2, bytes: 4000 });
    expect(r.downloads.categories.archives).toMatchObject({ count: 1, bytes: 2000 });
    expect(r.downloads.categories.videos).toMatchObject({ count: 2, bytes: 5900 });
    expect(r.downloads.categories.images).toMatchObject({ count: 2, bytes: 800 });
    expect(r.downloads.categories.documents).toMatchObject({ count: 2, bytes: 800 });
    expect(r.downloads.categories.apps).toMatchObject({ count: 1, bytes: 700 });
    expect(r.downloads.categories.other).toMatchObject({ count: 2, bytes: 900 });
    for (const label of ["Installers", "Archives", "Videos", "Images", "Documents", "Apps", "Other"])
      expect(r.message).toContain(`- ${label}:`);
    // Largest + oldest (recursive items included).
    expect(r.downloads.largest[0].rel).toBe("movie.mp4");
    expect(r.downloads.oldest[0].rel).toBe(path.join("sub", "nested.txt"));
    expect(r.message).toContain("Largest items:");
    expect(r.message).toContain("Oldest items:");
    // Safe-clean candidates with reasons; recent installer,
    // document and video are not candidates.
    const cand = Object.fromEntries(
      r.downloads.candidates.map((c: { rel: string }) => [c.rel, c]));
    expect(cand["setup-old.exe"].reasons.join(" ")).toMatch(/old installer/);
    expect(cand["partial.crdownload"].reasons.join(" ")).toMatch(/partial download/);
    expect(cand["backup.zip"].checkFirst).toBe(true);
    expect(cand["backup.zip"].reasons.join(" ")).toMatch(/cannot tell.*extracted/);
    expect(cand["photo (1).jpg"].checkFirst).toBe(true);
    expect(cand["photo (1).jpg"].reasons.join(" ")).toMatch(/possible duplicate.*hint only/);
    expect(cand["fresh.msi"]).toBeUndefined();
    expect(cand["report.pdf"]).toBeUndefined();
    expect(cand["movie.mp4"]).toBeUndefined();
    expect(r.message).toMatch(/check-first/);
    // Permission note, English only, nothing deleted.
    expect(r.message).toContain("Nothing was deleted");
    expect(r.message).toMatch(/explicit permission first/);
    expect(r.message).not.toMatch(/\b(kuch|nahi|karo|batao)\b/i);
    for (const [rel] of FILES)
      expect(fs.existsSync(path.join(home, "Downloads", rel))).toBe(true);
    // Online half: generic query only — no file names, no
    // home path leave the PC; sourced answer in the reply.
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/safe to delete from the Windows Downloads folder/);
    for (const leak of ["setup-old", "photo", "movie.mp4", "backup.zip", home])
      expect(queries[0]).not.toContain(leak);
    expect(r.message).toContain("example.com");
  });

  it("search failure = partial, never done, skill gate refuses partial", async () => {
    const r = await pcTerminal.runPcTask(PROMPT, {
      home, now: NOW,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("movie.mp4");
    expect(r.message).toMatch(/online part could not be done/);
    const gate = skills.createSkills({ store: skills.memoryStore() });
    const refused = gate.saveFromVerifiedTask({
      request: PROMPT, plan: { kind: "pc-terminal" },
      execution: { ok: true, partial: r.partial, verified: r.verification.verified,
        message: r.message },
    });
    expect(refused.saved).toBe(false);
    expect(refused.reason).toBe("partial");
    for (const [rel] of FILES)
      expect(fs.existsSync(path.join(home, "Downloads", rel))).toBe(true);
  });

  it("plain space check does not search; missing folder honest; never deletes on a delete order", async () => {
    let searched = false;
    const plain = await pcTerminal.runPcTask(
      "how much space is my downloads folder using",
      { home, now: NOW, webSearch: async () => { searched = true; return sourced(); } });
    expect(plain.ok).toBe(true);
    expect(plain.op).toBe("downloads-space");
    expect(searched).toBe(false);
    const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-no-downloads-"));
    try {
      const missing = await pcTerminal.runPcTask(PROMPT,
        { home: emptyHome, now: NOW, webSearch: sourced });
      expect(missing.ok).toBe(false);
      expect(missing.message).toContain(path.join(emptyHome, "Downloads"));
      expect(missing.message).toMatch(/won't guess/);
    } finally { fs.rmSync(emptyHome, { recursive: true, force: true }); }
    // Explicit delete order stays dangerous/gated, and an
    // unapproved run deletes nothing.
    const order = pcTerminal.classifyPcTask("delete files in my downloads folder");
    expect(order.op).toBe("delete-file");
    expect(order.dangerous).toBe(true);
    const held = await pcTerminal.runPcTask(
      "delete files in my downloads folder", { home, now: NOW });
    expect(held.needsPermission).toBe(true);
    for (const [rel] of FILES)
      expect(fs.existsSync(path.join(home, "Downloads", rel))).toBe(true);
  });

  it("routing: paraphrases land here; Chrome downloads and generic files keep their routes", () => {
    for (const p of [
      "clean my downloads, what is safe to remove",
      "mere downloads folder mein kitni jagah use ho rahi hai, internet par dekho kya clean karna safe hai",
      "how big is my downloads folder",
    ]) {
      expect(pcTerminal.classifyPcTask(p).op).toBe("downloads-space");
      expect(routeDecision(p).surface).toBe("pc-terminal");
      expect(parseVoiceIntent(p).kind).toBe("pc-terminal");
    }
    // Chrome's downloads list is not the folder on disk.
    expect(routeDecision("check what is on downloading in chrome").surface).toBe("chrome");
    expect(parseVoiceIntent("check what is on downloading in chrome").kind)
      .toBe("chrome-downloads");
    expect(pcTerminal.isDownloadsSpaceRequest("check what is on downloading in chrome"))
      .toBe(false);
    // Generic file asks keep their ops.
    expect(pcTerminal.classifyPcTask("show the largest files in downloads").op)
      .toBe("largest-files");
    expect(pcTerminal.isDownloadsSpaceRequest("how to download a file")).toBe(false);
  });
});
