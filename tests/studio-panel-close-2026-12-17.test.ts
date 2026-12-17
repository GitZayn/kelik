import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { studioCreateHtml } from "../src/agent/studio-create-page.js";

const main = readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
const execute = readFileSync(new URL("../desktop/execute.cjs", import.meta.url), "utf8");

describe("Studio panel close + chat website build (Zain 2026-12-17)", () => {
  const html = studioCreateHtml("test", "");
  it("close works in panel and full-window", () => {
    expect(html).toContain("panel=1");
    expect(html).toContain('browserPanel({action:"close"})');
    expect(html).toContain('location.href="/"');
    expect(html).toContain('e.key==="Escape"');
  });
  it("no Studio tab on desktop; Browser tab opens Kelik Browser", () => {
    const voice = readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
    expect(voice).not.toContain("tabStudio");
    expect(voice).toContain('id="tabBrowser"');
    expect(voice).toContain(">Browser</button>");
    expect(voice).toContain('tabBrowser:function(){closeSide();ask("open browser")}');
    expect(main).toContain("studio-create?panel=1");
  });
  it("website build in chat never forces Studio", () => {
    const start = execute.indexOf('case "create-website"');
    const end = execute.indexOf('case "publish"', start);
    expect(execute.slice(start, end)).not.toContain("openStudioCreate");
  });
});
