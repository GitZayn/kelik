import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.KELIK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-assistant-"));
// @ts-expect-error plain CJS desktop module
import assistant from "../desktop/assistant-features.cjs";

describe("assistant features", () => {
  it("parses roz subah schedule", () => {
    const s = assistant.parseSchedule("roz subah 9 baje khabar batao");
    expect(s).toMatchObject({ repeat: "daily", hour: 9, minute: 0 });
    expect(s.task).toContain("khabar");
  });
  it("relative reminder: '2 minute baad' is now+2min, never 02:00 (Zain screenshot)", async () => {
    const now = new Date("2026-12-17T19:51:00").getTime();
    const s = assistant.parseSchedule("2 minute baad yaad dilao ke paani peena hai", now);
    expect(s.repeat).toBe("once");
    expect(s.dueAt).toBe(now + 2 * 60 * 1000);
    expect(s.hour).toBe(19);
    expect(s.minute).toBe(53);
    expect(s.task).toBe("paani peena hai");
    expect(assistant.nextRun(s, new Date(now))).toBe(now + 2 * 60 * 1000);
    // English + word numbers + hours stay relative too.
    expect(assistant.parseSchedule("remind me in 10 minutes to drink water", now).dueAt).toBe(now + 10 * 60 * 1000);
    expect(assistant.parseSchedule("remind me in 10 minutes to drink water", now).task).toBe("drink water");
    expect(assistant.parseSchedule("do minute baad yaad dilao chai peeni hai", now).dueAt).toBe(now + 2 * 60 * 1000);
    expect(assistant.parseSchedule("2 ghante baad yaad dilao dawa leni hai", now).dueAt).toBe(now + 2 * 60 * 60 * 1000);
    expect(assistant.parseSchedule("aadha ghanta baad yaad dilao walk karni hai", now).dueAt).toBe(now + 30 * 60 * 1000);
    // Clock asks still parse as clock time.
    const clock = assistant.parseSchedule("roz subah 9 baje khabar batao", now);
    expect(clock).toMatchObject({ repeat: "daily", hour: 9, minute: 0 });
    expect(clock.dueAt).toBeUndefined();
    // Reply says "2 minute baad", not "once 02:00".
    const r = await assistant.handleCommand("2 minute baad yaad dilao ke paani peena hai");
    expect(r.reply).toContain("2 minute baad");
    expect(r.reply).toContain("paani peena hai");
    expect(r.reply).not.toContain("02:00");
    const saved = assistant.load().schedules.filter((x: any) => x.task === "paani peena hai");
    expect(saved.length).toBeGreaterThan(0);
    expect(Math.abs(saved[saved.length - 1].nextAt - (Date.now() + 2 * 60 * 1000))).toBeLessThan(60 * 1000);
  });
  it("schedule command saves + lists + due notifies", async () => {
    const r = await assistant.handleCommand("roz subah 9 baje khabar batao");
    expect(r.reply).toContain("Ho gaya");
    const list = await assistant.handleCommand("mere schedule batao");
    expect(list.reply).toContain("khabar");
    const due = assistant.dueSchedules(Date.now() + 3 * 86400e3);
    expect(due.length).toBeGreaterThan(0);
    const n = await assistant.handleCommand("notifications batao");
    expect(n.reply).toContain("khabar");
  });
  it("creates checked pdf/document/spreadsheet", async () => {
    for (const cmd of ["pdf banao: price list", "document banao: meeting notes", "spreadsheet banao: kharcha, 500"]) {
      const r = await assistant.handleCommand(cmd);
      expect(r.file).toBeTruthy();
      expect(fs.existsSync(r.file)).toBe(true);
      expect(assistant.verifyFile(r.file).ok).toBe(true);
    }
  });
  it("excel file comes in chat as download, no path to copy twice (Zain screenshot)", async () => {
    const r = await assistant.handleCommand("Ek Excel file banao, naam aur number ke sath");
    expect(r.file).toBeTruthy();
    expect(fs.existsSync(r.file)).toBe(true);
    // Reply carries only the file name — never the absolute
    // path the user had to paste into Explorer (it duplicated).
    expect(r.reply).toContain(path.basename(r.file));
    expect(r.reply).not.toContain(path.dirname(r.file));
    expect(r.reply).not.toMatch(/[A-Za-z]:\\/);
    expect(r.reply).toContain("chat se download");
    // Download payload is the real xlsx bytes.
    expect(r.download.name).toBe(path.basename(r.file));
    expect(r.download.mime).toContain("spreadsheetml");
    const bytes = Buffer.from(r.download.dataUrl.split(",")[1], "base64");
    expect(bytes.length).toBe(fs.statSync(r.file).size);
    expect(bytes.subarray(0, 2).toString()).toBe("PK"); // zip/xlsx
    // UI + server carry the download into the chat bubble.
    const ui = fs.readFileSync(path.join(__dirname, "..", "src/agent/voice-interface.ts"), "utf8");
    expect(ui).toContain("fileDl");
    expect(ui).toContain("Download file");
    expect(ui).toContain("data.fileDownload");
    const server = fs.readFileSync(path.join(__dirname, "..", "desktop/server.cjs"), "utf8");
    expect(server).toContain("fileDownload: r.download");
  });
  it("email honest without connection, draft with approval note", async () => {
    const inbox = await assistant.handleCommand("meri email batao");
    expect(inbox.reply).toMatch(/connected nahi|not connected/i);
    const draft = await assistant.handleCommand("email likho: client ko price bhejo");
    expect(fs.existsSync(draft.file)).toBe(true);
    expect(draft.reply).toMatch(/ijazat|approval/i);
  });
  it("calendar honest + ics event", async () => {
    const cal = await assistant.handleCommand("calendar batao");
    expect(cal.reply).toMatch(/connected nahi|not connected/i);
    const ev = await assistant.handleCommand("meeting add karo: client call");
    expect(ev.file.endsWith(".ics")).toBe(true);
  });
  it("background job runs parallel + status", async () => {
    const r = await assistant.handleCommand("background mein pdf banao: report");
    expect(r.reply).toContain("job");
    await new Promise((res) => setTimeout(res, 300));
    const st = await assistant.handleCommand("background kaam kya hai");
    expect(st.reply).toContain("done");
  });
  it("unrelated chat returns null", async () => {
    expect(await assistant.handleCommand("kaise ho")).toBeNull();
  });
});
