import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";

// Zain PC 3.20.73 screenshot: "Mere PC ki sab se purani 5 files
// dhoondo, internet par dekho unko safe tareeqe se archive kese
// karte hain, phir mujhe batao konsi rakhun konsi nahi" returned
// the 49 NEWEST files, no internet search, no keep advice.
const PROMPT =
  "Mere PC ki sab se purani 5 files dhoondo, internet par dekho unko safe tareeqe se archive kese karte hain, phir mujhe batao konsi rakhun konsi nahi";

let home = "";
function seed(name: string, dir: string, iso: string, body = "x") {
  const full = path.join(home, dir, name);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body);
  const d = new Date(iso);
  fs.utimesSync(full, d, d);
}
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-oldest-"));
  seed("newest-installer.exe", "Downloads", "2026-12-18T00:00:00Z");
  seed("photo-family.jpg", "Pictures", "2019-05-01T00:00:00Z");
  seed("old-setup.exe", "Downloads", "2020-01-02T00:00:00Z");
  seed("notes.pdf", "Documents", "2021-03-04T00:00:00Z");
  seed("backup.zip", "Desktop", "2022-06-07T00:00:00Z");
  seed("random.bin", "Downloads/sub", "2023-08-09T00:00:00Z");
  seed("recent.txt", "Documents", "2026-12-17T00:00:00Z");
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

const sourced = async () => ({
  ok: true,
  answer:
    "Keep at least two backup copies on different media, verify the archive opens before deleting originals, and keep one copy off-site (3-2-1 rule).",
  sourceName: "example.com",
  sourceUrl: "https://example.com/archive-safely",
});

describe("oldest files + archive advice (Zain PC 3.20.73)", () => {
  it("exact prompt: oldest 5 ascending, backend search, advice per file, verified", async () => {
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.op).toBe("oldest-files");
    expect(r.verification.verified).toBe(true);
    // Oldest first, exactly 5, newest excluded.
    expect(r.files.map((f: { name: string }) => f.name)).toEqual([
      "photo-family.jpg", "old-setup.exe", "notes.pdf", "backup.zip", "random.bin",
    ]);
    expect(r.message).not.toContain("newest-installer.exe");
    expect(r.message).not.toContain("Sab se nayi");
    expect(r.message).toContain("Sab se purani 5 files, kul 7 mein se");
    // Dates + per-file keep/archive advice.
    expect(r.message).toContain("2019-05-01");
    expect(r.message).toMatch(/rakho \+ backup karo/);
    expect(r.message).toMatch(/delete candidate/);
    expect(r.message).toMatch(/verified archive copy/);
    expect(r.message).toContain("kuch move ya delete nahi kiya");
    // Backend search ran, generic query only (no file names),
    // sourced answer in the reply.
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/archive old files/);
    expect(queries[0]).not.toContain("photo-family");
    expect(r.message).toContain("example.com");
    expect(r.verification.evidence).toMatch(/mtime ascending verified/);
  });

  it("search failure = partial, never done, local half still shown", async () => {
    const r = await pcTerminal.runPcTask(PROMPT, {
      home,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("photo-family.jpg");
    expect(r.message).toMatch(/online wala hissa nahi ho saka/);
  });

  it("plain oldest list needs no search and honours the count", async () => {
    let searched = 0;
    const r = await pcTerminal.runPcTask("show my oldest 3 files", {
      home,
      webSearch: async () => { searched++; return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(searched).toBe(0);
    expect(r.files).toHaveLength(3);
    expect(r.message).toContain("Oldest 3 of 7 files");
  });

  it("explicit delete order stays dangerous-gated, advice ask does not", () => {
    expect(pcTerminal.classifyPcTask("delete my oldest 5 files").op).toBe("delete-file");
    expect(pcTerminal.classifyPcTask("sab se purani files delete karo").op).toBe("delete-file");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("oldest-files");
    expect(pcTerminal.isOldestFilesRequest("sab se nayi files dikhao")).toBe(false);
  });
});
