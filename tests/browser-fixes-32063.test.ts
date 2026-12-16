/**
 * Browser fixes (3.20.63, no bump): failed site-open acts on
 * nothing, click verify hash/toggle, Spotify/Facebook play
 * never YouTube, Gmail sent evidence, cookie bottom bar,
 * nested scroll, form select/shadow/iframe, close YouTube
 * tab only (never whole Chrome).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const { buildSnapshotScript, buildClickByIdScript, buildScrollScript } =
  require("../desktop/click-finder.cjs");
const { buildFillFormScript } = require("../desktop/form-filler.cjs");

const el = (id: string, name: string, role = "button", extra: any = {}) => ({
  id, tag: role === "link" ? "a" : role.includes("box") ? "input" : "button",
  role, name, text: name, state: {}, inViewport: true, ...extra,
});

/** Stateful fake for Spotify/Facebook play + failed-open. */
function fakeSite(site: "spotify" | "facebook", opts: { openFails?: boolean } = {}) {
  const opened: string[] = [];
  const commands: any[] = [];
  let stage = "old"; // old site: youtube watch page
  let typed = "";
  const pageFor = () => {
    if (stage === "old")
      return { url: "https://www.youtube.com/watch", title: "Old Video - YouTube",
        text: "Old Video Pause Subscribe", fingerprint: "old", blockers: {},
        elements: [el("e1", "Pause"), el("e2", "Subscribe")] };
    if (stage === "home")
      return site === "spotify"
        ? { url: "https://open.spotify.com/", title: "Spotify",
            text: "Spotify Search", fingerprint: "home", blockers: {},
            elements: [el("e1", "Search")] }
        : { url: "https://www.facebook.com/", title: "Facebook",
            text: "Facebook Search Facebook", fingerprint: "home", blockers: {},
            elements: [el("e1", "Search Facebook", "searchbox", { value: typed })] };
    if (stage === "search")
      return { url: "https://open.spotify.com/search", title: "Search - Spotify",
        text: "What do you want to play?", fingerprint: "search", blockers: {},
        elements: [el("e1", "What do you want to play?", "searchbox", { value: typed })] };
    if (stage === "results")
      return site === "spotify"
        ? { url: "https://open.spotify.com/search", title: "Search - Spotify",
            text: `Pasoori Ali Sethi ${typed}`, fingerprint: "results", blockers: {},
            elements: [el("e1", "What do you want to play?", "searchbox", { value: typed }),
              el("e2", "Play Pasoori by Ali Sethi")] }
        : { url: "https://www.facebook.com/search", title: "Search - Facebook",
            text: `Pasoori video ${typed}`, fingerprint: "results", blockers: {},
            elements: [el("e1", "Search Facebook", "searchbox", { value: typed }),
              el("e2", "Pasoori - Ali Sethi (Official Video)", "link")] };
    return { url: site === "spotify" ? "https://open.spotify.com/" : "https://www.facebook.com/watch",
      title: site === "spotify" ? "Pasoori - Spotify" : "Pasoori - Facebook",
      text: "Pasoori Ali Sethi Pause", fingerprint: "playing", blockers: {},
      video: { paused: false, currentTime: 3 },
      elements: [el("e1", "Pause")] };
  };
  const adapter = {
    settleMs: 0,
    open: async (url: string) => {
      opened.push(url); commands.push({ type: "open", url });
      if (opts.openFails) return { ok: true }; // lies: tab stays on old site
      stage = "home"; return { ok: true };
    },
    snapshot: async () => pageFor(),
    clickElement: async (id: string) => {
      commands.push({ type: "click", id });
      const target = pageFor().elements.find((e: any) => e.id === id);
      if (stage === "home" && target?.name === "Search") stage = "search";
      else if (stage === "results") stage = "playing";
      return { clicked: true, verified: true, cursorMoved: true };
    },
    clickLabel: async () => ({ clicked: false, verified: false }),
    typeElement: async (id: string, text: string, o: any = {}) => {
      commands.push({ type: "type", id, text, submit: o.submit });
      if (text) typed = text;
      if (site === "spotify" && stage === "search" && text) stage = "results";
      if (site === "facebook" && o.submit === "enter") stage = "results";
      return { typed: true, verified: true, cursorMoved: true, charByChar: true };
    },
    scroll: async () => ({ ok: true, verified: true }),
    narrate: () => {},
  };
  return { adapter, opened, commands };
}

describe("spotify/facebook play never becomes youtube", () => {
  it("spotify: opens Spotify, searches there, verifies playing", async () => {
    const f = fakeSite("spotify");
    const r = await step.playSongStepByStep(f.adapter, "pasoori",
      { request: "play pasoori on spotify" });
    expect(r.ok).toBe(true);
    expect(r.site).toBe("spotify");
    expect(f.opened).toEqual(["https://open.spotify.com/"]);
    expect(f.opened.join(" ")).not.toContain("youtube");
    expect(r.message).toContain("Spotify");
  });
  it("facebook: opens Facebook, searches there, verifies playing", async () => {
    const f = fakeSite("facebook");
    const r = await step.playSongStepByStep(f.adapter, "pasoori",
      { request: "play pasoori on facebook" });
    expect(r.ok).toBe(true);
    expect(r.site).toBe("facebook");
    expect(f.opened).toEqual(["https://www.facebook.com/"]);
    expect(r.message).toContain("Facebook");
  });
  it("voice routes facebook/spotify play to play-song, clean target", () => {
    for (const cmd of ["play pasoori on spotify", "play pasoori on facebook",
      "facebook par pasoori chalao", "spotify par pasoori chalao"]) {
      const p = parseVoiceIntent(cmd);
      expect(p.kind, cmd).toBe("play-song");
      expect(p.target?.toLowerCase(), cmd).toContain("pasoori");
      expect(p.target?.toLowerCase(), cmd).not.toMatch(/spotify|facebook/);
    }
    expect(step.playSiteFromRequest("play pasoori on spotify").key).toBe("spotify");
    expect(step.playSiteFromRequest("facebook par pasoori chalao").key).toBe("facebook");
    expect(step.playSteps("pasoori", "spotify")[0].url).toBe("https://open.spotify.com/");
  });
});

describe("failed site-open: no action on the old site", () => {
  it("open lies ok but tab stays on YouTube: no click/type there", async () => {
    const f = fakeSite("spotify", { openFails: true });
    const r = await step.playSongStepByStep(f.adapter, "pasoori",
      { request: "play pasoori on spotify" });
    expect(r.ok).toBe(false);
    expect(f.commands.filter((c) => c.type === "click" || c.type === "type")).toEqual([]);
    expect(r.message).toMatch(/didn't open|still on/);
  });
  it("executor mouse: open youtube fails -> subscribe not clicked on old page", async () => {
    const fake = makeFakeStepPage();
    let clicks = 0;
    const r = await executePlan(
      { kind: "mouse", request: "open youtube and click subscribe", target: "click subscribe" },
      { platform: "linux", stepSettleMs: 0,
        openExternal: async () => false,
        browserPage: { ...fake.browserPage,
          snapshot: async () => fake.page,
          clickText: async () => { clicks += 1; return { clicked: true, verified: true }; } } });
    expect(r.ok).toBe(false);
    expect(clicks).toBe(0);
    expect(r.message).toContain("didn't open");
  });
  it("bridge mouse: open fails -> no click command sent", async () => {
    const sent: any[] = [];
    const bridge = createExtensionBridge({ sendCommand: async (cmd: any) => {
      sent.push(cmd);
      if (cmd.type === "read-page")
        return { ok: true, page: { url: "https://example.com/", title: "Old", text: "Old", fingerprint: "x", elements: [] } };
      if (cmd.type === "open-url") return { ok: false, error: "nope" };
      return { ok: true };
    } });
    try {
      const r = await bridge.routePlan(
        { kind: "mouse", request: "open youtube and click subscribe", target: "click subscribe" },
        {}, { stepSettleMs: 0 });
      expect(r.ok).toBe(false);
      expect(sent.filter((c) => c.type === "click")).toEqual([]);
    } finally { bridge.server.close(); }
  });
});

describe("click verify: hash-only and toggle changes count", () => {
  const base = { url: "https://example.com/page", title: "Page", text: "Menu",
    fingerprint: "same", elements: [el("e1", "Menu", "button", { state: { expanded: false } })] };
  it("hash change verifies", () => {
    expect(step.screenChanged(base, { ...base, url: "https://example.com/page#section" })).toBe(true);
  });
  it("aria-expanded toggle verifies with identical text/fingerprint", () => {
    const after = { ...base, elements: [el("e1", "Menu", "button", { state: { expanded: true } })] };
    expect(step.screenChanged(base, after)).toBe(true);
    const pressed = { ...base, elements: [el("e1", "Mute", "button", { state: { pressed: true } })] };
    expect(step.screenChanged(base, pressed)).toBe(true);
    expect(step.screenChanged(base, base)).toBe(false);
  });
});

describe("gmail sent evidence", () => {
  const draft = { to: "ali@example.com", subject: "Hello", body: "Hi" };
  const snap = (text: string, elements: any[] = [el("e1", "Compose")], url = "https://mail.google.com/mail/u/0/#inbox") =>
    ({ url, title: "Inbox", text, fingerprint: text, elements });
  it("bare Sent folder / Undo is not proof", () => {
    const ev = step.gmailSentEvidence(snap("Inbox Sent Undo Compose"), draft, "");
    expect(ev.toast).toBe(false);
  });
  it("strong toast + compose closed is proof; stale toast is not", () => {
    expect(step.gmailSentEvidence(snap("Message sent Undo Inbox"), draft, "New Message"))
      .toMatchObject({ toast: true, composeClosed: true });
    expect(step.gmailSentEvidence(snap("Message sent Undo Inbox"), draft, "Message sent earlier").toast)
      .toBe(false);
  });
  it("compose still open / error banner are negative evidence", () => {
    const open = step.gmailSentEvidence(
      snap("Message sent", [el("e1", "Send"), el("e2", "To recipients", "textbox")]), draft, "");
    expect(open.composeClosed).toBe(false);
    expect(step.gmailSentEvidence(snap("Couldn't send. Error sending"), draft, "").error).toBe(true);
  });
  it("sent list match by subject verifies when toast faded", () => {
    const ev = step.gmailSentEvidence(
      snap("Sent Hello ali", [el("e1", "Compose")], "https://mail.google.com/mail/u/0/#sent"), draft, "");
    expect(ev.inSentList).toBe(true);
  });
});

describe("cookie bottom bar", () => {
  it("non-blocking bottom bar with Reject is dismissed first", () => {
    const snap = { url: "https://example.com/", title: "Shop",
      text: "We use cookies Reject all Accept all", fingerprint: "c",
      blockers: { cookie: { blocking: false, choices: ["Reject all", "Accept all"] } },
      elements: [el("e1", "Reject all"), el("e2", "Accept all"), el("e3", "Search", "searchbox")] };
    const d = step.unexpectedScreenDecision(snap, {});
    expect(d.type).toBe("click");
    expect(d.label).toBe("Reject all");
  });
  it("accept-only non-blocking bar is left alone, never accepted", () => {
    const snap = { url: "https://example.com/", title: "Shop",
      text: "We use cookies Accept all", fingerprint: "c",
      blockers: { cookie: { blocking: false, choices: ["Accept all"] } },
      elements: [el("e1", "Accept all")] };
    expect(step.unexpectedScreenDecision(snap, {})).toBeNull();
  });
});

describe("close youtube tab only, never whole chrome", () => {
  it("executor closes the tab via browserPage, spawns no taskkill", async () => {
    const spawned: any[] = [];
    let closedHost = "";
    const r = await executePlan(
      { kind: "close-app", request: "close youtube tab", target: "youtube tab" },
      { platform: "win32",
        execFile: (file: string, args: any, _o: any, cb: any) => {
          spawned.push([file, args]); cb(null, "", "");
        },
        browserPage: { closeTab: async (host: string) => { closedHost = host; return { closed: true }; } } });
    expect(r.ok).toBe(true);
    expect(closedHost).toBe("youtube.com");
    expect(spawned).toEqual([]);
    expect(r.message).toContain("YouTube tab only");
  });
  it("executor without a tab closer refuses to kill Chrome", async () => {
    const spawned: any[] = [];
    const r = await executePlan(
      { kind: "close-app", request: "close youtube", target: "youtube" },
      { platform: "win32",
        execFile: (file: string, args: any, _o: any, cb: any) => {
          spawned.push([file, args]); cb(null, "", "");
        } });
    expect(r.ok).toBe(false);
    expect(spawned).toEqual([]);
    expect(r.message).toContain("won't close all of Chrome");
  });
  it("bridge routes close youtube to close-tab command only", async () => {
    const sent: any[] = [];
    const bridge = createExtensionBridge({ sendCommand: async (cmd: any) => {
      sent.push(cmd);
      return { ok: true, closed: true, message: "Closed the youtube.com tab only" };
    } });
    try {
      const r = await bridge.routePlan(
        { kind: "close-app", request: "close youtube tab", target: "youtube tab" }, {}, {});
      expect(r.ok).toBe(true);
      expect(sent).toEqual([expect.objectContaining({ type: "close-tab", host: "youtube.com" })]);
    } finally { bridge.server.close(); }
    const bg = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
    expect(bg).toContain('command.type === "close-tab"');
    expect(bg).toContain("chrome.tabs.remove(pick.id)");
    expect(bg).not.toMatch(/windows\.remove|tabs\.remove\(.*map/);
  });
});

describe("page-side: nested scroll, cookie bar, select/shadow/iframe form", () => {
  const FIXTURE = `<!doctype html><html><head><title>App</title>
    <style>body{margin:0;height:100vh;overflow:hidden}
    #main{height:300px;overflow-y:auto}
    .spacer{height:1600px}
    #cookiebar{position:fixed;left:0;right:0;bottom:0;height:64px;background:#eee}
    </style></head><body>
    <div id="main"><div class="spacer">Feed</div></div>
    <form>
      <label>Country <select id="country" name="country">
        <option value="">Select country</option>
        <option value="pk">Pakistan</option>
        <option value="gb">United Kingdom</option>
      </select></label>
      <label>Email <input type="email" name="email"></label>
    </form>
    <my-form></my-form>
    <iframe srcdoc="<label>City <input name='city'></label>"></iframe>
    <div id="cookiebar">We use cookies <button>Reject all</button><button>Accept all</button></div>
    <button id="toggle" aria-pressed="false"
      onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed')==='true'?'false':'true')">Mute</button>
    <a href="#section">Jump</a><div id="section">Section</div>
    <script>
      const r = document.querySelector('my-form').attachShadow({mode:'open'});
      r.innerHTML = "<label>Phone <input type='tel' name='phone'></label>";
    </script></body></html>`;

  async function withPage(fn: (page: any) => Promise<void>) {
    let chromium: any;
    try { ({ chromium } = require("playwright-core")); } catch { return false; }
    let browser: any;
    try { browser = await chromium.launch({ headless: true }); } catch { return false; }
    try {
      const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
      await page.setContent(FIXTURE);
      await fn(page);
      return true;
    } finally { await browser.close(); }
  }

  it("bottom cookie bar is blocking; select options in snapshot", async () => {
    const ran = await withPage(async (page) => {
      const s = await page.evaluate(buildSnapshotScript({}));
      expect(s.blockers.cookie.blocking).toBe(true);
      expect(s.blockers.cookie.choices).toContain("Reject all");
      const country = s.elements.find((e: any) => e.tag === "select");
      expect(country.options).toContain("Pakistan");
    });
    if (!ran) return;
  }, 30000);

  it("nested scroll moves the inner container, verified", async () => {
    const ran = await withPage(async (page) => {
      const r = await page.evaluate(buildScrollScript("down"));
      expect(r.verified).toBe(true);
      expect(r.nested).toBe(true);
      expect(r.scrollYAfter).toBeGreaterThan(r.scrollYBefore + 20);
    });
    if (!ran) return;
  }, 30000);

  it("form fill: select + shadow phone + iframe city + email", async () => {
    const ran = await withPage(async (page) => {
      const r = await page.evaluate(buildFillFormScript({
        email: "zain@example.com", phone: "03001234567",
        city: "Lahore", country: "Pakistan",
      }));
      expect(r.fieldsFound).toBeGreaterThanOrEqual(4);
      expect(r.filled).toEqual(expect.arrayContaining(
        ["country", "email", "phone number", "city"]));
      const countryValue = await page.evaluate(
        () => (document.getElementById("country") as any).value);
      expect(countryValue).toBe("pk");
    });
    if (!ran) return;
  }, 30000);

  it("toggle + hash clicks verify in the page", async () => {
    const ran = await withPage(async (page) => {
      const s = await page.evaluate(buildSnapshotScript({}));
      const mute = s.elements.find((e: any) => e.name === "Mute");
      const clicked = await page.evaluate(buildClickByIdScript(mute.id));
      expect(clicked).toMatchObject({ clicked: true, verified: true });
      const s2 = await page.evaluate(buildSnapshotScript({}));
      const jump = s2.elements.find((e: any) => e.name === "Jump");
      const jumped = await page.evaluate(buildClickByIdScript(jump.id));
      expect(jumped).toMatchObject({ clicked: true, verified: true });
      expect(await page.evaluate(() => location.hash)).toBe("#section");
    });
    if (!ran) return;
  }, 30000);
});
