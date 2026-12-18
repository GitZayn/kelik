import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-expect-error plain CJS desktop module
import pc from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import map from "../desktop/windows-capabilities.cjs";
// @ts-expect-error plain CJS desktop module
import execMod from "../desktop/execute.cjs";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import { routeDecision } from "../src/agent/decision-router.js";

// P2 item 9 (value order): file create/rename/copy/move +
// ZIP as gated ops (never mapped from search text, no
// overwrite without separate approval, home containment,
// verified results), Defender status + Windows Update
// status read-only. Sandbox fs proof only — not Windows
// proof; Defender/Update scripts are mock-verified here.
let home = "";
const write = (rel: string, data: string) => {
  const full = path.join(home, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  return full;
};
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-fileops-"));
  for (const d of ["Downloads", "Documents", "Desktop", "Pictures"])
    fs.mkdirSync(path.join(home, d), { recursive: true });
});
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });
const approved = () => ({ home, approved: true });

describe("file ops classification + gating", () => {
  it("orders classify dangerous/gated; advice and non-file verbs do not", () => {
    for (const [q, op] of [
      ["create folder Projects on Desktop", "file-create"],
      ["Desktop par My Projects folder banao", "file-create"],
      ["copy Downloads/report.pdf to Documents", "file-copy"],
      ["Downloads/report.pdf ko Documents mein copy karo", "file-copy"],
      ["move Downloads/a.txt to Documents", "file-move"],
      ["rename Downloads/old.txt to new.txt", "file-rename"],
      ["zip Downloads/Projects", "file-zip-create"],
      ["extract Downloads/a.zip to Documents", "file-zip-extract"],
    ] as const) {
      const c = pc.classifyPcTask(q);
      expect(c.op, q).toBe(op);
      expect(c.dangerous, q).toBe(true);
    }
    expect(pc.classifyPcTask("how to create a folder").op).toBe("unknown");
    expect(pc.classifyPcTask("zip file kese banate hain").op).toBe("unknown");
    expect(pc.classifyPcTask("copy this text").op).toBe("unknown");
    expect(pc.classifyPcTask("move mouse to the button").op).toBe("unknown");
    expect(pc.classifyPcTask("zip code batao").op).toBe("unknown");
    expect(pc.classifyPcTask("folder mat banao").op).toBe("refuse");
  });
  it("never mapped from search text; read-only status may map", () => {
    expect(pc.learnedHintOp("Use Compress-Archive to zip the folder", "zip my folder")).toBeNull();
    expect(pc.learnedHintOp("Copy-Item a.txt Documents", "copy my file")).toBeNull();
    expect(pc.learnedHintOp("Move-Item / Rename-Item / New-Item", "organise files")).toBeNull();
    expect(pc.learnedHintOp("Expand-Archive a.zip", "unzip it")).toBeNull();
    expect(pc.learnedHintOp("Start-MpScan -ScanType QuickScan", "virus check")).toBeNull();
    expect(pc.learnedHintOp("Get-MpComputerStatus shows Defender status", "protection check"))
      .toBe("defender-status");
    expect(pc.learnedHintOp("Microsoft.Update.Session pending windows updates", "updates check"))
      .toBe("windows-update-status");
  });
  it("unapproved write is held and changes nothing; incomplete order asks", async () => {
    const held = await pc.runPcTask("create folder Projects on Desktop", { home });
    expect(held.needsPermission).toBe(true);
    expect(fs.existsSync(path.join(home, "Desktop", "Projects"))).toBe(false);
    const ask = await pc.runPcTask("folder banao", approved());
    expect(ask.ok).toBe(false);
    expect(ask.askUser).toBe(true);
    expect(ask.needsPermission).toBeFalsy();
  });
});

describe("file ops execution (approved, verified)", () => {
  it("create folder + file, existing destination never overwritten", async () => {
    const r = await pc.runPcTask("create folder Projects on Desktop", approved());
    expect(r.ok).toBe(true);
    expect(fs.statSync(path.join(home, "Desktop", "Projects")).isDirectory()).toBe(true);
    const f = await pc.runPcTask("create file notes.txt in Documents", approved());
    expect(f.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "notes.txt"), "utf8")).toBe("");
    write("Documents/notes.txt", "keep me");
    const again = await pc.runPcTask("create file notes.txt in Documents",
      { ...approved(), overwriteApproved: true });
    expect(again.ok).toBe(false);
    expect(fs.readFileSync(path.join(home, "Documents", "notes.txt"), "utf8")).toBe("keep me");
  });
  it("copy file + folder verified identical, original untouched", async () => {
    write("Downloads/report.pdf", "pdf-bytes");
    const r = await pc.runPcTask("copy Downloads/report.pdf to Documents", approved());
    expect(r.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "report.pdf"), "utf8")).toBe("pdf-bytes");
    expect(fs.existsSync(path.join(home, "Downloads", "report.pdf"))).toBe(true);
    write("Downloads/Proj/a.txt", "a");
    write("Downloads/Proj/sub/b.txt", "bb");
    fs.mkdirSync(path.join(home, "Downloads", "Proj", "empty"), { recursive: true });
    const c = await pc.runPcTask("copy Downloads/Proj to Documents", approved());
    expect(c.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "Proj", "sub", "b.txt"), "utf8")).toBe("bb");
    expect(fs.statSync(path.join(home, "Documents", "Proj", "empty")).isDirectory()).toBe(true);
  });
  it("move + rename verify destination exists and source gone", async () => {
    write("Downloads/a.txt", "hello");
    const m = await pc.runPcTask("move Downloads/a.txt to Documents", approved());
    expect(m.ok).toBe(true);
    expect(fs.existsSync(path.join(home, "Downloads", "a.txt"))).toBe(false);
    expect(fs.readFileSync(path.join(home, "Documents", "a.txt"), "utf8")).toBe("hello");
    const rn = await pc.runPcTask("rename Documents/a.txt to b.txt", approved());
    expect(rn.ok).toBe(true);
    expect(fs.existsSync(path.join(home, "Documents", "a.txt"))).toBe(false);
    expect(fs.readFileSync(path.join(home, "Documents", "b.txt"), "utf8")).toBe("hello");
  });
  it("collision: ordinary approval never overwrites; separate overwrite approval does (file only)", async () => {
    write("Downloads/a.txt", "new");
    write("Documents/a.txt", "old");
    const held = await pc.runPcTask("copy Downloads/a.txt to Documents", approved());
    expect(held.ok).toBe(false);
    expect(held.needsOverwriteApproval).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "a.txt"), "utf8")).toBe("old");
    const over = await pc.runPcTask("copy Downloads/a.txt to Documents",
      { ...approved(), overwriteApproved: true });
    expect(over.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "a.txt"), "utf8")).toBe("new");
    // Folder destination is never overwritten, even approved.
    write("Downloads/Proj/x.txt", "x");
    write("Documents/Proj/y.txt", "y");
    const folderOver = await pc.runPcTask("copy Downloads/Proj to Documents",
      { ...approved(), overwriteApproved: true });
    expect(folderOver.ok).toBe(false);
    expect(fs.readFileSync(path.join(home, "Documents", "Proj", "y.txt"), "utf8")).toBe("y");
    expect(fs.existsSync(path.join(home, "Documents", "Proj", "x.txt"))).toBe(false);
  });
  it("containment: escape, protected folders and symlink source refused", async () => {
    write("Downloads/a.txt", "hi");
    const escape = await pc.runPcTask("copy Downloads/a.txt to ../outside.txt", approved());
    expect(escape.ok).toBe(false);
    expect(fs.existsSync(path.join(path.dirname(home), "outside.txt"))).toBe(false);
    const appdata = await pc.runPcTask("copy Downloads/a.txt to AppData/evil.txt", approved());
    expect(appdata.ok).toBe(false);
    const outside = await pc.runPcTask("copy /etc/hostname to Documents", approved());
    expect(outside.ok).toBe(false);
    const target = write("Downloads/real.txt", "real");
    fs.symlinkSync(target, path.join(home, "Downloads", "link.txt"));
    const link = await pc.runPcTask("copy Downloads/link.txt to Documents", approved());
    expect(link.ok).toBe(false);
    expect(fs.existsSync(path.join(home, "Documents", "link.txt"))).toBe(false);
    // Symlinked destination parent pointing outside home.
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-outside-"));
    try {
      fs.symlinkSync(outsideDir, path.join(home, "Documents", "escape"), "dir");
      const viaLink = await pc.runPcTask("copy Downloads/a.txt to Documents/escape/a.txt", approved());
      expect(viaLink.ok).toBe(false);
      expect(fs.existsSync(path.join(outsideDir, "a.txt"))).toBe(false);
    } finally { fs.rmSync(outsideDir, { recursive: true, force: true }); }
  });
  it("bare source name: unique match works, ambiguity asks", async () => {
    write("Downloads/only.txt", "one");
    const r = await pc.runPcTask("copy only.txt to Documents", approved());
    expect(r.ok).toBe(true);
    write("Downloads/dup.txt", "d1");
    write("Desktop/dup.txt", "d2");
    const amb = await pc.runPcTask("copy dup.txt to Pictures", approved());
    expect(amb.ok).toBe(false);
    expect(amb.message).toMatch(/Downloads and Desktop/);
  });
  it("structured host fileOp still gated + contained", async () => {
    write("Downloads/s.txt", "s");
    const held = await pc.runPcTask("do the file thing",
      { home, fileOp: { action: "copy", source: "Downloads/s.txt", destination: "Documents" } });
    expect(held.needsPermission).toBe(true);
    const done = await pc.runPcTask("do the file thing",
      { ...approved(), fileOp: { action: "copy", source: "Downloads/s.txt", destination: "Documents" } });
    expect(done.ok).toBe(true);
    expect(fs.existsSync(path.join(home, "Documents", "s.txt"))).toBe(true);
  });
});

describe("ZIP create/extract", () => {
  it("roundtrip folder -> zip -> extract, verified, originals untouched", async () => {
    write("Downloads/Proj/a.txt", "alpha ".repeat(200));
    write("Downloads/Proj/sub/b.bin", "\x00\x01\x02binary");
    const z = await pc.runPcTask("zip Downloads/Proj", approved());
    expect(z.ok).toBe(true);
    const zipPath = path.join(home, "Downloads", "Proj.zip");
    expect(fs.existsSync(zipPath)).toBe(true);
    const entries = pc.readZipBuffer(fs.readFileSync(zipPath));
    expect(entries.map((e: any) => e.name)).toContain("Proj/a.txt");
    const x = await pc.runPcTask("extract Downloads/Proj.zip to Documents", approved());
    expect(x.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "Proj", "a.txt"), "utf8"))
      .toBe("alpha ".repeat(200));
    expect(fs.existsSync(zipPath)).toBe(true);
    // Re-extract over existing files: no partial, no overwrite.
    const again = await pc.runPcTask("extract Downloads/Proj.zip to Documents", approved());
    expect(again.ok).toBe(false);
    expect(again.needsOverwriteApproval).toBe(true);
    const over = await pc.runPcTask("extract Downloads/Proj.zip to Documents",
      { ...approved(), overwriteApproved: true });
    expect(over.ok).toBe(true);
  });
  it("zip-slip, symlink entry and damaged archive extract nothing", async () => {
    const evil = pc.buildZipBuffer([
      { name: "../evil.txt", data: Buffer.from("evil") },
      { name: "ok.txt", data: Buffer.from("ok") },
    ]);
    fs.writeFileSync(path.join(home, "Downloads", "evil.zip"), evil);
    const r = await pc.runPcTask("extract Downloads/evil.zip to Documents", approved());
    expect(r.ok).toBe(false);
    expect(fs.existsSync(path.join(home, "evil.txt"))).toBe(false);
    expect(fs.existsSync(path.join(home, "Documents", "ok.txt"))).toBe(false);
    expect(() => pc.readZipBuffer(Buffer.from("not a zip at all........"))).toThrow(/not a ZIP/);
    const good = pc.buildZipBuffer([{ name: "a.txt", data: Buffer.from("hello world") }]);
    const damaged = Buffer.from(good);
    damaged[40] ^= 0xff; // corrupt entry data -> CRC/inflate must fail
    expect(() => pc.readZipBuffer(damaged)).toThrow();
  });
  it("zip destination collision held; crc32 known vector", async () => {
    write("Downloads/one.txt", "1");
    write("Downloads/one.txt.zip", "existing");
    const r = await pc.runPcTask("zip Downloads/one.txt", approved());
    expect(r.ok).toBe(false);
    expect(r.needsOverwriteApproval).toBe(true);
    expect(fs.readFileSync(path.join(home, "Downloads", "one.txt.zip"), "utf8")).toBe("existing");
    expect(pc.crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

describe("Defender + Windows Update status (read-only, mock-verified)", () => {
  const fakeExec = (stdoutFor: (script: string) => string, seen: string[]) =>
    (file: string, args: string[], _opts: any, cb: any) => {
      const script = args[args.length - 1];
      seen.push(`${file} ${script}`);
      cb(null, stdoutFor(script), "");
      return { stdout: { on: () => {} }, stderr: { on: () => {} } };
    };
  it("classify: status read-only, scan/install gated, settings page untouched", () => {
    expect(pc.classifyPcTask("defender status batao").op).toBe("defender-status");
    expect(pc.classifyPcTask("antivirus on hai kya").op).toBe("defender-status");
    expect(pc.classifyPcTask("virus scan karo")).toMatchObject({ op: "defender-scan", dangerous: true });
    expect(pc.classifyPcTask("windows update status check karo").op).toBe("windows-update-status");
    expect(pc.classifyPcTask("update hai kya").op).toBe("windows-update-status");
    expect(pc.classifyPcTask("update install karo")).toMatchObject({ op: "windows-update-install", dangerous: true });
    expect(pc.classifyPcTask("update settings kholo").op).toBe("settings-page");
  });
  it("defender status parses fields, runs no scan/change", async () => {
    const seen: string[] = [];
    const r = await pc.runPcTask("defender status batao", {
      platform: "win32", home,
      execFile: fakeExec(() => [
        "ANTIVIRUS=True", "REALTIME=True", "SERVICE=True",
        "SIGNATURE_UPDATED=18/12/2026 10:00:00", "SIGNATURE_VERSION=1.421.0.0",
        "QUICK_SCAN_END=17/12/2026 09:00:00", "FULL_SCAN_END=",
      ].join("\n"), seen),
    });
    expect(r.ok).toBe(true);
    expect(r.defender).toMatchObject({ antivirus: true, realtime: true });
    expect(r.message).toMatch(/Real-time protection: on/);
    expect(seen.join(" ")).toMatch(/Get-MpComputerStatus/);
    expect(seen.join(" ")).not.toMatch(/Start-MpScan|Set-MpPreference/);
    const off = pc.parseDefenderStatus("ANTIVIRUS=False\nREALTIME=False\n");
    expect(pc.defenderStatusMessage(off)).toMatch(/not fully on/);
    expect(pc.parseDefenderStatus("garbage")).toBeNull();
  });
  it("defender scan held unapproved; approved runs quick scan + re-reads", async () => {
    const seen: string[] = [];
    const execFile = fakeExec((script) => script.includes("Start-MpScan")
      ? "SCAN done"
      : "ANTIVIRUS=True\nREALTIME=True\nQUICK_SCAN_END=18/12/2026 18:00:00\n", seen);
    const held = await pc.runPcTask("virus scan karo", { platform: "win32", home, execFile });
    expect(held.needsPermission).toBe(true);
    expect(seen).toHaveLength(0);
    const done = await pc.runPcTask("virus scan karo",
      { platform: "win32", home, execFile, approved: true });
    expect(done.ok).toBe(true);
    expect(seen.join(" ")).toMatch(/Start-MpScan -ScanType QuickScan/);
  });
  it("windows update status parses pending, installs nothing; non-Windows honest", async () => {
    const seen: string[] = [];
    const r = await pc.runPcTask("windows update status check karo", {
      platform: "win32", home,
      execFile: fakeExec(() => "PENDING=2\nTITLE=Security Update KB1\nTITLE=Driver Update\nREBOOT_REQUIRED=False\n", seen),
    });
    expect(r.ok).toBe(true);
    expect(r.windowsUpdate).toMatchObject({ pending: 2, rebootRequired: false });
    expect(r.message).toMatch(/2 update\(s\) pending/);
    expect(seen.join(" ")).toMatch(/Microsoft\.Update\.Session/);
    expect(seen.join(" ")).not.toMatch(/Install\(|Download\(/);
    expect(pc.parseWindowsUpdateStatus("PENDING=0\nREBOOT_REQUIRED=True\n"))
      .toMatchObject({ pending: 0, rebootRequired: true });
    expect(pc.parseWindowsUpdateStatus("nope")).toBeNull();
    const linux = await pc.runPcTask("defender status batao", { platform: "linux", home });
    expect(linux.ok).toBe(false);
    expect(linux.message).toMatch(/Windows-only/);
    const linuxUpdate = await pc.runPcTask("windows update status check karo", { platform: "linux", home });
    expect(linuxUpdate.ok).toBe(false);
  });
});

describe("windows capability map counts (honest)", () => {
  it("exact counts after P2 item 9", () => {
    expect(map.capabilitySummary()).toEqual({
      total: 61, implemented: 34, gated: 8, planned: 13, refused: 6,
    });
    const byOp = Object.fromEntries(map.CAPABILITIES.map((c: any) => [c.operation, c.status]));
    expect(byOp["Create/rename/copy/move folders/files"]).toBe("gated");
    expect(byOp["ZIP compress/extract"]).toBe("gated");
    expect(byOp["Defender status"]).toBe("implemented");
    expect(byOp["Defender quick scan"]).toBe("gated");
    expect(byOp["Update status/check"]).toBe("implemented");
    expect(byOp["Install updates"]).toBe("gated");
  });
});

describe("routing hook (batch 3.20.81): voice + decision-router -> pc-terminal", () => {
  it("create folder/file, defender/antivirus/scan, windows update status", () => {
    for (const q of [
      "create folder Projects on Desktop",
      "Desktop par My Projects folder banao",
      "create file notes.txt in Documents",
      "defender status batao",
      "antivirus on hai kya",
      "virus scan karo",
      "windows update status check karo",
      "update hai kya",
    ]) {
      expect(parseVoiceIntent(q).kind, q).toBe("pc-terminal");
      expect(routeDecision(q).surface, q).toBe("pc-terminal");
    }
  });
  it("how-to / negated / settings page are not hijacked", () => {
    expect(parseVoiceIntent("how to create a folder").kind).not.toBe("pc-terminal");
    expect(routeDecision("how to create a folder").surface).toBe("chat");
    expect(parseVoiceIntent("folder mat banao").kind).not.toBe("pc-terminal");
    expect(routeDecision("folder mat banao").surface).toBe("chat");
    expect(parseVoiceIntent("update settings kholo").kind).not.toBe("pc-terminal");
  });
  it("execute.cjs passes host overwriteApproved (plan flag ignored)", async () => {
    write("Downloads/a.txt", "new");
    write("Documents/a.txt", "old");
    const plan = { kind: "pc-terminal", request: "copy Downloads/a.txt to Documents",
      target: "copy Downloads/a.txt to Documents", overwriteApproved: true };
    const held = await execMod.executePlan(plan,
      { platform: "linux", home, approved: true });
    expect(held.ok).toBe(false);
    expect(held.needsOverwriteApproval).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "a.txt"), "utf8")).toBe("old");
    const over = await execMod.executePlan(plan,
      { platform: "linux", home, approved: true, overwriteApproved: true });
    expect(over.ok).toBe(true);
    expect(fs.readFileSync(path.join(home, "Documents", "a.txt"), "utf8")).toBe("new");
  });
});
