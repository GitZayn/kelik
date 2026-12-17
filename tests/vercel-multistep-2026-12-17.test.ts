/**
 * Zain PC screenshot 2026-12-17 (3.20.70): "search vercel and
 * open vercel" read Google results, "open vercel in browser"
 * stopped at "Already on Vercel", "click on vercel" failed,
 * "open vercel and find kelik project and open" stopped at
 * "Already on Vercel" — the kelik project never opened.
 * Fix: multi-step continues on the current tab, find-and-open
 * clicks the named project by visible text and verifies.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseVoiceIntent, parseCombinedSiteAction }
  from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { executePlan, combinedActionPlan } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");

describe("vercel multi-step routing", () => {
  it("search vercel and open vercel opens the site, not results", () => {
    const p = parseVoiceIntent("search vercel and open vercel");
    expect(p.kind).toBe("open-website");
    expect(p.target).toBe("https://vercel.com");
  });
  it("open vercel and find kelik project and open clicks kelik", () => {
    const p = parseVoiceIntent("open vercel and find kelik project and open");
    expect(p.kind).toBe("mouse");
    expect(p.target).toBe("click kelik");
    expect(parseCombinedSiteAction(
      "open vercel and find kelik project and open"))
      .toEqual({ kind: "mouse", target: "click kelik" });
    expect(combinedActionPlan({ kind: "open-website",
      request: "open vercel and find kelik project and open",
      target: "https://vercel.com" })?.target).toBe("click kelik");
  });
  it("roman urdu find project", () => {
    const p = parseVoiceIntent("vercel kholo aur kelik project dhundo aur kholo");
    expect(p.kind).toBe("mouse");
    expect(p.target).toBe("click kelik");
  });
  it("pure open vercel stays open-website", () => {
    expect(parseVoiceIntent("open vercel in browser").kind)
      .toBe("open-website");
  });
});

describe("executor: already on vercel, continue to project", () => {
  it("opens vercel first, clicks kelik project, verifies", async () => {
    const opened: string[] = []; const clicks: string[] = [];
    const r = await executePlan(
      { kind: "mouse",
        request: "open vercel and find kelik project and open",
        target: "click kelik", scope: "pc.mouse" },
      { stepSettleMs: 0,
        openExternal: async (url: string) => { opened.push(url); },
        browserPage: {
          ensureOpen: async () => ({}),
          snapshot: async () => ({ url: "https://vercel.com/gitzayns-projects",
            title: "Overview", text: "kelik kelik-studio snapfixy" }),
          clickText: async (label: string) => {
            clicks.push(label);
            return { clicked: true, verified: true, found: true };
          },
        } });
    expect(opened[0]).toContain("vercel.com");
    expect(clicks).toEqual(["kelik"]);
    expect(r.ok).toBe(true);
    expect(r.message).not.toMatch(/already on/i);
  });
});

describe("chrome route: already-on tab continues, project opens", () => {
  function fakeBridge() {
    const commands: any[] = [];
    let url = "https://vercel.com/gitzayns-projects";
    const sendCommand = async (wire: any) => {
      commands.push(wire);
      if (wire.type === "read-page")
        return { ok: true, page: { url, title: "Overview",
          text: "Projects kelik kelik.zee-developers.co.uk kelik-studio" } };
      if (wire.type === "open-url")
        return { ok: true, page: { url, title: "Overview" } };
      if (wire.type === "click" && wire.label === "kelik") {
        url = "https://vercel.com/gitzayns-projects/kelik";
        return { ok: true, clicked: true, verified: true, stateChanged: true };
      }
      if (wire.type === "scroll") return { ok: true, scrollYBefore: 0, scrollYAfter: 600 };
      return { ok: false, error: "not found" };
    };
    const bridge = createExtensionBridge({ sendCommand });
    return { bridge, commands };
  }
  it("find kelik project: clicks it on current tab, verified open", async () => {
    const { bridge, commands } = fakeBridge();
    const r = await bridge.routePlan(
      { kind: "mouse",
        request: "open vercel and find kelik project and open",
        target: "click kelik" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Opened kelik/);
    expect(commands.some((c: any) => c.type === "click" && c.label === "kelik"))
      .toBe(true);
  });
  it("open-only plan carrying find-project reroutes, no already-on stop", async () => {
    const { bridge } = fakeBridge();
    const r = await bridge.routePlan(
      { kind: "open-website",
        request: "open vercel and find kelik project and open",
        target: "https://vercel.com" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).not.toMatch(/already on/i);
  });
  it("click on vercel while on vercel asks next step, no generic fail", async () => {
    const { bridge } = fakeBridge();
    const r = await bridge.routePlan(
      { kind: "mouse", request: "click on vercel",
        target: "click on vercel" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/already on vercel/i);
    expect(r.message).toMatch(/project/i);
  });
  it("search vercel and open vercel opens site in chrome", async () => {
    const { bridge, commands } = fakeBridge();
    const r = await bridge.routePlan(
      { kind: "search-web", request: "search vercel and open vercel",
        target: "vercel" }, {}, {});
    expect(r.ok).toBe(true);
    // Already on vercel.com: tab reused, no Google search run.
    expect(r.message).toMatch(/Opened vercel/);
    expect(commands.some((c: any) => c.type === "type")).toBe(false);
  });
});

describe("zain pc screenshot exact phrases", () => {
  it("Vercel kholo aur kelik project kholo = mouse click kelik", () => {
    const p = parseVoiceIntent("Vercel kholo aur kelik project kholo");
    expect(p.kind).toBe("mouse"); expect(p.target).toBe("click kelik");
  });
  it("kelik py click karo keeps kelik as the card, not wake word", () => {
    const p = parseVoiceIntent("kelik py click karo");
    expect(p.kind).toBe("mouse");
    expect(p.request.toLowerCase()).toBe("kelik py click karo");
    expect(String(p.target).toLowerCase()).toContain("kelik");
  });
  it("open-website plan with second kholo reroutes in bridge+executor", async () => {
    const commands: any[] = []; let url = "https://vercel.com/gitzayns-projects";
    const bridge = createExtensionBridge({ sendCommand: async (wire: any) => {
      commands.push(wire);
      if (wire.type === "read-page") return { ok: true, page: { url, title: "Overview", text: "kelik kelik-studio" } };
      if (wire.type === "open-url") return { ok: true, page: { url, title: "Overview" } };
      if (wire.type === "click" && wire.label === "kelik") { url = "https://vercel.com/gitzayns-projects/kelik"; return { ok: true, clicked: true, verified: true, stateChanged: true }; }
      if (wire.type === "scroll") return { ok: true, scrollYBefore: 0, scrollYAfter: 600 };
      return { ok: false, error: "not found" };
    }});
    const r = await bridge.routePlan({ kind: "open-website",
      request: "Vercel kholo aur kelik project kholo", target: "https://vercel.com" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).not.toMatch(/already on/i);
    expect(commands.some((c: any) => c.type === "click" && c.label === "kelik")).toBe(true);
    expect(combinedActionPlan({ kind: "open-website",
      request: "Vercel kholo aur kelik project kholo",
      target: "https://vercel.com" })?.target).toBe("click kelik");
  });
});

describe("zain pc 3.20.72: deployment status tail", () => {
  const PROMPT = "Open Vercel, open the kelik project, and tell me the latest deployment status";
  it("comma multi-step parses to click kelik, not open-only", () => {
    const p = parseVoiceIntent(PROMPT);
    expect(p.kind).toBe("mouse"); expect(p.target).toBe("click kelik");
    expect(parseCombinedSiteAction(PROMPT)).toEqual({ kind: "mouse", target: "click kelik" });
    expect(combinedActionPlan({ kind: "open-website", request: PROMPT,
      target: "https://vercel.com" })?.target).toBe("click kelik");
  });
  it("executor: opens project, reads status, verified answer", async () => {
    let onProject = false;
    const r = await executePlan(
      { kind: "mouse", request: PROMPT, target: "click kelik", scope: "pc.mouse" },
      { stepSettleMs: 0, openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({}),
          snapshot: async () => onProject
            ? { url: "https://vercel.com/team/kelik", title: "kelik",
                text: "kelik Production Deployment Ready kelik.vercel.app" }
            : { url: "https://vercel.com/team", title: "Overview", text: "kelik kelik-studio" },
          clickText: async (label: string) => {
            if (label === "kelik") onProject = true;
            return { clicked: true, verified: true, found: true };
          },
        } });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Latest deployment status: Ready/);
    expect(r.verification.verified).toBe(true);
  });
  it("executor: no status on page = honest not-done", async () => {
    const r = await executePlan(
      { kind: "mouse", request: PROMPT, target: "click kelik", scope: "pc.mouse" },
      { stepSettleMs: 0, openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({}),
          snapshot: async () => ({ url: "https://vercel.com/team/kelik",
            title: "kelik", text: "kelik Overview Settings" }),
          clickText: async () => ({ clicked: true, verified: true, found: true }),
        } });
    expect(r.ok).toBe(false);
    expect(r.verification.verified).toBe(false);
  });
  it("bridge: chrome route reads status from project page", async () => {
    let url = "https://vercel.com/team";
    const bridge = createExtensionBridge({ sendCommand: async (wire: any) => {
      if (wire.type === "read-page") return { ok: true, page: { url,
        title: url.endsWith("/kelik") ? "kelik" : "Overview",
        text: url.endsWith("/kelik")
          ? "kelik Production Deployment Building" : "kelik kelik-studio" } };
      if (wire.type === "open-url") return { ok: true, page: { url, title: "Overview" } };
      if (wire.type === "click" && wire.label === "kelik") {
        url = "https://vercel.com/team/kelik";
        return { ok: true, clicked: true, verified: true, stateChanged: true };
      }
      if (wire.type === "scroll") return { ok: true, scrollYBefore: 0, scrollYAfter: 600 };
      return { ok: false, error: "not found" };
    }});
    const r = await bridge.routePlan(
      { kind: "mouse", request: PROMPT, target: "click kelik" }, {}, {});
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Latest deployment status: Building/);
    expect(r.verification.verified).toBe(true);
  });
});
