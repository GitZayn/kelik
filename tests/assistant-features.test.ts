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
