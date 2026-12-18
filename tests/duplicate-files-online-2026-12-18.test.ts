import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
import { routeDecision } from "../src/agent/decision-router.js";

// Zain PC 3.20.76 screenshot, out-of-box prompt never given
// before: "Mere PC mein duplicate files dhoondo, internet par
// dekho konsi delete karna safe hai" — Kelik answered
// "I couldn't find ...", with a failed "Delete a file"
// terminal panel above it (delete+files classified as the
// dangerous delete op although it is an advice ask).
const PROMPT =
  "Mere PC mein duplicate files dhoondo, internet par dekho konsi delete karna safe hai";

let home = "";
function seed(name: string, dir: string, body: string, iso = "2024-01-01T00:00:00Z") {
  const full = path.join(home, dir, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body);
  const d = new Date(iso);
  fs.utimesSync(full, d, d);
  return full;
}
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-duplicates-"));
  // True duplicates: same content in Documents + Downloads (1).
  seed("report.pdf", "Documents", "same-report-bytes");
  seed("report (1).pdf", "Downloads", "same-report-bytes", "2025-06-01T00:00:00Z");
  // Same size, different content: must NOT be called duplicate.
  seed("a.bin", "Downloads", "12345678");
  seed("b.bin", "Desktop", "87654321");
  // Unique file, and a second duplicate group (photos).
  seed("unique.txt", "Documents", "only-one-of-me");
  seed("family.jpg", "Pictures", "photo-bytes-here");
  seed("family-copy.jpg", "Downloads", "photo-bytes-here", "2025-01-01T00:00:00Z");
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const sourced = async () => ({
  ok: true,
  answer:
    "Keep one verified copy, confirm duplicates are identical by hash, and send extra copies to the Recycle Bin so they can be restored.",
  sourceName: "example.com",
  sourceUrl: "https://example.com/delete-duplicates-safely",
});

describe("duplicate files + safe-delete advice (Zain PC 3.20.76)", () => {
  it("exact prompt: hash scan, keep/delete candidates, backend search, nothing deleted", async () => {
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.op ?? "duplicate-files").toBe("duplicate-files");
    expect(r.needsPermission).toBeFalsy();
    expect(r.verification.verified).toBe(true);
    // Two true groups; same-size-different-content excluded.
    expect(r.groups).toHaveLength(2);
    const names = r.groups.flatMap((g: { files: { name: string }[] }) =>
      g.files.map((f) => f.name));
    expect(names).toContain("report.pdf");
    expect(names).toContain("family.jpg");
    expect(names).not.toContain("a.bin");
    expect(names).not.toContain("unique.txt");
    // Keep = home-folder original, extra = Downloads copy.
    const report = r.groups.find((g: { keep: { name: string } }) =>
      g.keep.name === "report.pdf");
    expect(report.extras.map((f: { name: string }) => f.name))
      .toEqual(["report (1).pdf"]);
    expect(r.message).toContain("keep: report.pdf");
    expect(r.message).toContain("delete candidate: report (1).pdf");
    expect(r.message).toContain("nothing deleted");
    expect(r.message).toContain("never delete them without your permission");
    // Backend search ran, generic query only, sourced answer.
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/duplicate files/);
    expect(queries[0]).not.toContain("report");
    expect(r.message).toContain("example.com");
    expect(r.verification.evidence).toMatch(/SHA-256 hashed/);
    // Advice ask deleted nothing.
    expect(fs.existsSync(path.join(home, "Downloads", "report (1).pdf"))).toBe(true);
    expect(fs.existsSync(path.join(home, "Downloads", "family-copy.jpg"))).toBe(true);
  });

  it("search failure = partial, never done, local scan still shown", async () => {
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("report.pdf");
    expect(r.message).toMatch(/online part could not be done/);
  });

  it("explicit delete order: permission first, nothing deleted; approved trashes extras only", async () => {
    const ask = await pcTerminal.runPcTask("duplicate files delete karo", { home });
    expect(ask.ok).toBe(false);
    expect(ask.needsPermission).toBe(true);
    expect(ask.message).toContain("report (1).pdf");
    expect(fs.existsSync(path.join(home, "Downloads", "report (1).pdf"))).toBe(true);

    const trashed: string[] = [];
    const done = await pcTerminal.runPcTask("duplicate files delete karo", {
      home, approved: true,
      trashFile: async (full: string) => {
        trashed.push(path.basename(full));
        fs.rmSync(full);
      },
    });
    expect(done.ok).toBe(true);
    expect(trashed.sort()).toEqual(["family-copy.jpg", "report (1).pdf"]);
    // Kept copies untouched, same-size non-duplicates untouched.
    expect(fs.existsSync(path.join(home, "Documents", "report.pdf"))).toBe(true);
    expect(fs.existsSync(path.join(home, "Pictures", "family.jpg"))).toBe(true);
    expect(fs.existsSync(path.join(home, "Downloads", "a.bin"))).toBe(true);
    expect(done.verification.evidence).toMatch(/re-hashed identical then trashed/);
  });

  it("classification + routing: advice is not delete, order is gated duplicate op", () => {
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("duplicate-files");
    expect(pcTerminal.classifyPcTask("duplicate files delete karo").op)
      .toBe("duplicate-files");
    expect(pcTerminal.duplicateDeleteOrder(PROMPT)).toBe(false);
    expect(pcTerminal.duplicateDeleteOrder("which duplicates are safe to delete"))
      .toBe(false);
    expect(pcTerminal.duplicateDeleteOrder("duplicate files delete karo")).toBe(true);
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
  });

  it("no duplicates: honest none-found, plain ask needs no search", async () => {
    fs.rmSync(path.join(home, "Downloads", "report (1).pdf"));
    fs.rmSync(path.join(home, "Downloads", "family-copy.jpg"));
    let searched = 0;
    const r = await pcTerminal.runPcTask("show duplicate files on my PC", {
      home,
      webSearch: async () => { searched++; return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(searched).toBe(0);
    expect(r.groups).toHaveLength(0);
    expect(r.message).toContain("No duplicate files found");
  });
});
