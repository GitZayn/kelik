import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pc = require("../desktop/pc-terminal.cjs");
const map = require("../desktop/windows-capabilities.cjs");
import { routeDecision } from "../src/agent/decision-router";

describe("Windows capability map", () => {
  it("honest coverage counts", () => {
    const s = map.capabilitySummary();
    expect(s.total).toBeGreaterThanOrEqual(55);
    expect(s.implemented).toBeGreaterThanOrEqual(28);
    expect(s.planned).toBeGreaterThan(0);
    for (const c of map.CAPABILITIES) {
      expect(c.intentExamples.length).toBeGreaterThan(3);
      expect(c.method.length).toBeGreaterThan(3);
      expect(c.verification.length).toBeGreaterThan(3);
      expect(["implemented","gated","refused","planned"]).toContain(c.status);
    }
  });
  it("intent based safe actions classify", () => {
    expect(pc.classifyPcTask("brightness kam karo")).toMatchObject({op:"brightness",action:"down"});
    expect(pc.classifyPcTask("roshni 60% karo")).toMatchObject({op:"brightness",action:"set",percent:60});
    expect(pc.classifyPcTask("screenshot lo").op).toBe("screenshot");
    expect(pc.classifyPcTask("wifi settings kholo")).toMatchObject({op:"settings-page",uri:"ms-settings:network-wifi"});
    expect(pc.classifyPcTask("installed apps dikhao").op).toBe("installed-apps");
    expect(pc.classifyPcTask("pc slow kyun hai kon kha raha hai").op).toBe("top-processes");
    expect(routeDecision("brightness kam karo").surface).toBe("pc-terminal");
    expect(routeDecision("screenshot lo").surface).toBe("pc-terminal");
  });
  it("dangerous gated, critical refused", async () => {
    expect(pc.classifyPcTask("pc restart karo").dangerous).toBe(true);
    expect(pc.classifyPcTask("wifi band karo").dangerous).toBe(true);
    const held = await pc.runPcTask("pc restart karo", {platform:"win32"});
    expect(held.needsPermission).toBe(true);
    expect(pc.classifyPcTask("wifi password batao").op).toBe("refuse");
    expect(pc.classifyPcTask("drive format karo").op).toBe("refuse");
    expect(pc.classifyPcTask("registry badlo").op).toBe("refuse");
  });
  it("read-only date/version run and verify", async () => {
    const v = await pc.runPcTask("windows version kya hai", {platform:"linux"});
    expect(v.ok).toBe(true); expect(v.verification.verified).toBe(true);
    const d = await pc.runPcTask("time kya hai", {platform:"linux"});
    expect(d.ok).toBe(true);
  });
});
