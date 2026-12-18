import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  WorkMemoryStore, parseReminder, parseWorkCommand, runWorkCommand,
  summarizeFileText, summarizePdf, extractPdfText,
} from "../src/agent/work-memory.js";
import { isEverydayCommand, parseVoiceIntent } from "../src/agent/voice-interface.js";

const NOW = new Date("2026-12-15T18:00:00").getTime();
const store = () => new WorkMemoryStore(join(mkdtempSync(join(tmpdir(), "kelik-work-")), "work.json"));

describe("reminders English + Roman Urdu", () => {
  it("kal 10 baje yaad dilana", () => {
    const r = parseReminder("kal 10 baje yaad dilana, Ali ko call karni hai", NOW)!;
    expect(r.text).toContain("Ali ko call karni hai");
    const d = new Date(r.dueAt);
    expect(d.getDate()).toBe(16); expect(d.getHours()).toBe(10);
  });
  it("remind me tomorrow at 10 to call Ali", () => {
    const r = parseReminder("remind me tomorrow at 10 to call Ali", NOW)!;
    expect(r.text).toBe("call Ali");
    expect(new Date(r.dueAt).getHours()).toBe(10);
  });
  it("relative minutes both languages", () => {
    expect(parseReminder("in 30 minutes remind me to drink water", NOW)!.dueAt).toBe(NOW + 30 * 60000);
    expect(parseReminder("10 minute baad yaad dilana chai peeni hai", NOW)!.dueAt).toBe(NOW + 10 * 60000);
  });
  it("shaam 7 baje = 19:00, roz = daily", () => {
    const r = parseReminder("roz subah 9 baje yaad dilana exercise karni hai", NOW)!;
    expect(r.repeat).toBe("daily"); expect(new Date(r.dueAt).getHours()).toBe(9);
    expect(new Date(parseReminder("aaj shaam 7 baje yaad dila dena meeting hai", NOW)!.dueAt).getHours()).toBe(19);
  });
  it("no time -> needs-time, not a guess", () => {
    expect(parseWorkCommand("yaad dilana mujhe", NOW)?.type).toBe("reminder-needs-time");
    expect(parseWorkCommand("open chrome", NOW)).toBeNull();
  });
  it("store: add/list/cancel/due fires once, daily rolls", () => {
    const s = store();
    const reply = runWorkCommand(s, parseWorkCommand("kal 10 baje yaad dilana Ali ko call karni hai", NOW)!, NOW);
    expect(reply).toContain("I'll remind you");
    expect(s.listReminders()).toHaveLength(1);
    expect(runWorkCommand(s, parseWorkCommand("mere reminders batao", NOW)!, NOW)).toContain("Ali");
    expect(s.dueReminders(NOW)).toHaveLength(0);
    const dueAt = s.listReminders()[0].dueAt;
    expect(s.dueReminders(dueAt + 1000)).toHaveLength(1);
    expect(s.listReminders()).toHaveLength(0); // fired one-off removed
    runWorkCommand(s, parseWorkCommand("roz subah 9 baje yaad dilana exercise", NOW)!, NOW);
    const dailyDue = s.listReminders()[0].dueAt;
    expect(s.dueReminders(dailyDue + 1000)).toHaveLength(1);
    expect(s.listReminders()[0].dueAt).toBeGreaterThan(dailyDue); // rolled to next day
    expect(runWorkCommand(s, parseWorkCommand("reminder exercise hata do", NOW)!, NOW)).toContain("Reminder cancelled");
    expect(s.listReminders()).toHaveLength(0);
  });
  it("persists on disk (PC-only file) and reloads", () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-work-")), "work.json");
    const a = new WorkMemoryStore(file);
    a.addReminder({ text: "call Ali", dueAt: NOW + 3600000 }, NOW);
    expect(new WorkMemoryStore(file).listReminders()[0].text).toBe("call Ali");
  });
});

describe("project context resume", () => {
  it("set then kahan chora tha", () => {
    const s = store();
    const set = runWorkCommand(s, parseWorkCommand(
      "project Apex par kaam kar raha hun, homepage ho gaya, agla step prices page hai", NOW)!, NOW);
    expect(set).toContain("Apex");
    const resume = runWorkCommand(s, parseWorkCommand("kahan chora tha", NOW)!, NOW);
    expect(resume).toContain("homepage ho gaya");
    expect(resume).toContain("prices page");
  });
  it("english set + resume, empty is honest", () => {
    const s = store();
    expect(runWorkCommand(s, parseWorkCommand("where did we leave off", NOW)!, NOW))
      .toContain("No project noted yet");
    runWorkCommand(s, parseWorkCommand(
      "I'm working on project Apex, homepage is done, next step is the prices page", NOW)!, NOW);
    expect(runWorkCommand(s, parseWorkCommand("where did we leave off", NOW)!, NOW))
      .toContain("prices page");
  });
});

describe("file summaries (local)", () => {
  it("csv numbers", () => {
    const out = summarizeFileText("sales.csv", "item,price\nbook,100\npen,50\nbag,150\n");
    expect(out).toContain("3 rows"); expect(out).toContain("price: total 300");
  });
  it("json structure", () => {
    expect(summarizeFileText("a.json", JSON.stringify([{ name: "x", age: 3 }])))
      .toContain("1 items");
    expect(summarizeFileText("bad.json", "{nope")).toContain("did not parse correctly");
  });
  it("log errors", () => {
    const out = summarizeFileText("app.log", "INFO start\nERROR disk full\nWARN slow\nERROR timeout\n");
    expect(out).toContain("2 error lines"); expect(out).toContain("timeout");
  });
  it("md headings + key points", () => {
    const out = summarizeFileText("notes.md",
      "# Plan\n\nThe website launch is planned for January with prices ready.\n\n## Prices\n\nStarter price is two hundred fifty pounds for small businesses.\n");
    expect(out).toContain("Plan"); expect(out).toContain("Prices");
  });
  it("pdf text extracted, scanned pdf honest", () => {
    const content = "BT /F1 24 Tf (Kelik launch plan January) Tj (Prices are ready now) Tj ET";
    const pdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj<</Length 999>>stream\n"),
      deflateSync(Buffer.from(content)),
      Buffer.from("\nendstream endobj\n%%EOF"),
    ]);
    expect(extractPdfText(pdf)).toContain("Kelik launch plan");
    expect(summarizePdf("plan.pdf", pdf)).toContain("PDF");
    expect(summarizePdf("scan.pdf", Buffer.from("%PDF-1.4 no streams"))).toContain("no text came out");
  });
});

describe("voice routing", () => {
  it("work commands are everyday/local, never brain", () => {
    expect(isEverydayCommand("kal 10 baje yaad dilana Ali ko call karni hai")).toBe(true);
    expect(isEverydayCommand("kahan chora tha")).toBe(true);
    expect(parseVoiceIntent("kal 10 baje yaad dilana Ali ko call karni hai").kind).toBe("greeting");
  });
});
