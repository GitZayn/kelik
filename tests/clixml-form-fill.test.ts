/**
 * Fix A (Zain PC, 2026-12-15): "Command finished" dialog showed
 * PowerShell CLIXML garbage for `start chrome`; form fill must
 * glide a visible cursor field to field, type email/non-password
 * fields, leave password/OTP/card to the user, and Roman Urdu
 * "Chrome mein jao aur form bhar do" / "mere chrome pe form fill
 * karo" must do the form-fill action — a Chrome mention alone
 * must never degrade to just opening Chrome.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { parseVoiceIntent, isEverydayCommand } from "../src/agent/voice-interface.js";
import { naturalReply, stripCommandLog } from "../src/agent/reply-style.js";

const require = createRequire(import.meta.url);
const { executePlan, cleanCommandOutput, appLaunchFromCommand } =
  require("../desktop/execute.cjs");
const { isOrdinaryCommand, classifyAction: guardClassify } =
  require("../desktop/guardrails.cjs");
const { buildFillFormScript } = require("../desktop/form-filler.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");

const CLIXML_PROGRESS =
  '#< CLIXML\r\n<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04">' +
  '<Obj S="progress" RefId="0"><TN RefId="0"><T>System.Management.Automation.PSCustomObject</T></TN>' +
  '<MS><I64 N="PercentComplete">50</I64><PR N="Record"><AV>Preparing modules for first use.</AV></PR></MS></Obj></Objs>';
const CLIXML_ERROR =
  '#< CLIXML\r\n<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04">' +
  '<Obj S="progress" RefId="0"><MS><I64 N="PercentComplete">50</I64></MS></Obj>' +
  '<S S="Error">ipconfig : something failed._x000D__x000A_</S></Objs>';

function deps(extra: Record<string, unknown> = {}) {
  const dialogs: string[][] = [];
  const ran: string[] = [];
  return {
    dialogs, ran,
    platform: "win32", home: "/tmp", chromeGuard: {},
    showMessage: (t: string, m: string, d: string) => { dialogs.push([t, m, d]); },
    openExternal: async () => {},
    execFile: (f: string, a: string[], _o: unknown, cb: any) => {
      ran.push(`${f} ${a.join(" ")}`);
      cb(null, CLIXML_PROGRESS, CLIXML_PROGRESS);
    },
    ...extra,
  };
}

describe("CLIXML never reaches the user", () => {
  it("strips CLIXML/progress XML, keeps real error text", () => {
    expect(cleanCommandOutput(CLIXML_PROGRESS)).toBe("");
    expect(cleanCommandOutput(CLIXML_ERROR)).toBe("ipconfig : something failed.");
    expect(cleanCommandOutput(`real line\n${CLIXML_PROGRESS}`)).toBe("real line");
    expect(stripCommandLog(`Done. ${CLIXML_PROGRESS}`)).not.toMatch(/CLIXML|Objs|progress/);
    expect(naturalReply("chrome kholo", true, `Opening Chrome. ${CLIXML_PROGRESS}`, "open-app"))
      .not.toMatch(/CLIXML|Objs/);
  });

  it("app-launch commands are detected; real commands are not", () => {
    expect(appLaunchFromCommand("start chrome", "win32")).toEqual({ app: "chrome" });
    expect(appLaunchFromCommand('start "" chrome', "win32")).toEqual({ app: "chrome" });
    expect(appLaunchFromCommand("Start-Process notepad", "win32")).toEqual({ app: "notepad" });
    expect(appLaunchFromCommand("chrome.exe", "win32")).toEqual({ app: "chrome" });
    expect(appLaunchFromCommand("ipconfig", "win32")).toBeNull();
    expect(appLaunchFromCommand("echo hello", "win32")).toBeNull();
    expect(appLaunchFromCommand("dir C:\\", "win32")).toBeNull();
  });

  it("guardrails: app-launch/read-only commands ordinary, destructive guarded", () => {
    for (const c of ["start chrome", "chrome.exe", "ipconfig", "echo hello", "dir C:\\"])
      expect(isOrdinaryCommand(c), c).toBe(true);
    for (const c of ["del file.txt", "ipconfig | del x", "npm install x", "format C:"])
      expect(isOrdinaryCommand(c), c).toBe(false);
    expect(guardClassify({ kind: "run-command", target: "start chrome" }).level).toBe("allow");
    expect(guardClassify({ kind: "run-command", target: "del file.txt" }).level).toBe("approval");
    // Voice open-app target never carries politeness filler.
    expect(parseVoiceIntent("Kelik, could you please open Chrome for me?").target).toBe("Chrome");
  });

  it("'start chrome' as run-command: no dialog, no raw output, natural reply", async () => {
    const d = deps();
    const ur = await executePlan(
      { kind: "run-command", request: "command chala kar chrome kholo", target: "start chrome" }, d);
    expect(ur.ok).toBe(true);
    expect(ur.message).toMatch(/Chrome khul gaya|Chrome khol diya|Chrome samne hai/);
    expect(ur.message).not.toMatch(/CLIXML|Objs|Command finished/);
    expect(d.dialogs).toEqual([]);
    expect(d.ran.join(" ")).toContain("start");
    expect(d.ran.join(" ")).toContain("chrome");

    const en = await executePlan(
      { kind: "run-command", request: "run command start chrome", target: "start chrome" }, deps());
    expect(en.ok).toBe(true);
    expect(en.message).toMatch(/Chrome is open/);
  });

  it("real shell command runs (scope lock lifted 2026-12-17): output shown, no CLIXML", async () => {
    const d = deps({
      execFile: (_f: string, _a: string[], _o: unknown, cb: any) =>
        cb(null, `IPv4 Address: 192.168.1.5\n${CLIXML_PROGRESS}`, CLIXML_ERROR),
    });
    const r = await executePlan(
      { kind: "run-command", request: "run command ipconfig", target: "ipconfig" }, d);
    expect(r.message).not.toMatch(/next update/i);
    expect(r.message).not.toMatch(/CLIXML|Objs|PercentComplete|Preparing modules/);
    // Output dialog may show, but never with CLIXML garbage.
    expect(JSON.stringify(d.dialogs)).not.toMatch(/CLIXML|Objs|PercentComplete|Preparing modules/);
  });
});

describe("form-fill routing: Chrome mention is not just 'open Chrome'", () => {
  it("Roman Urdu + English Chrome form phrases route to fill-form, locally", () => {
    for (const phrase of [
      "mere chrome pe form fill karo",
      "Chrome mein jao aur form bhar do",
      "mere chrome par form bhar do",
      "chrome pe form fill kar do",
      "open chrome and fill the form",
      "fill the form in chrome",
      "chrome kholo aur form bhar do",
      "open facebook and fill the form",
    ]) {
      expect(parseVoiceIntent(phrase).kind, phrase).toBe("fill-form");
      expect(isEverydayCommand(phrase), phrase).toBe(true);
    }
    // Chrome alone still just opens Chrome.
    expect(parseVoiceIntent("open chrome").kind).toBe("open-app");
    expect(parseVoiceIntent("chrome kholo").kind).toBe("open-app");
    // Run-command target keeps the whole command for the executor gate.
    expect(parseVoiceIntent("run command start chrome").target).toBe("start Chrome");
  });

  it("executor fill-form: fresh browser still attempts fill, Urdu reply, secrets stripped", async () => {
    let seenDetails: any = null;
    const r = await executePlan(
      { kind: "fill-form", request: "Chrome mein jao aur form bhar do",
        target: JSON.stringify({ email: "zain@example.com", password: "hunter2", otp: "123456" }) },
      { platform: "linux", home: "/tmp",
        formDetails: { name: "Zain", password: "also-secret" },
        browserPage: {
          ensureOpen: async () => ({ open: true, url: "", asked: true }),
          fillForm: async (details: any) => {
            seenDetails = details;
            return { fieldsFound: 2, filled: ["email"], missing: [], sensitive: ["password"], cursorVisible: true };
          },
        } });
    expect(r.ok).toBe(true);
    expect(seenDetails).toEqual({ name: "Zain", email: "zain@example.com" });
    expect(r.message).toContain("Form bhar diya hai");
    expect(r.message).toContain("password neeche secure card mein");
    expect(r.message).toContain("store kabhi nahi");
    expect(r.message).not.toContain("hunter2");
  });

  it("extension bridge routes fill-form into the user's Chrome (sandbox sender)", async () => {
    const sent: any[] = [];
    const bridge = createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd);
        return { ok: true, fieldsFound: 2, filled: ["email"], missing: [],
          sensitive: ["password"], cursorVisible: true, visited: [{ kind: "email" }, { kind: "password" }] };
      },
    });
    const plan = parseVoiceIntent("mere chrome pe form fill karo");
    const r = await bridge.routePlan(plan, { name: "Zain", email: "zain@example.com", password: "nope" });
    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe("fill-form");
    expect(sent[0].details).toEqual({ name: "Zain", email: "zain@example.com" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Tumhare Chrome mein form bhar diya hai");
    expect(r.message).toContain("password");
    // Explicit Kelik Browser stays in Kelik Browser (no extension route).
    const local = await bridge.routePlan(
      { kind: "fill-form", request: "fill the form in kelik browser", target: "{}" }, {});
    expect(local).toBeNull();
  });
});

// Real DOM (headless Chromium when available; sandbox only).
const FORM = `<!doctype html><html><head><title>Log in</title></head><body>
<h1>Login</h1><form onsubmit="return false">
  <label>Full name <input id="name" name="name" autocomplete="name" style="width:260px;height:34px"></label>
  <label>Email <input id="email" type="email" name="email" autocomplete="email" style="width:260px;height:34px"></label>
  <label>City <input id="city" name="city" style="width:260px;height:34px"></label>
  <label>Password <input id="pass" type="password" name="pass" autocomplete="current-password" style="width:260px;height:34px"></label>
  <label>Verification code <input id="otp" name="otp" autocomplete="one-time-code" style="width:260px;height:34px"></label>
  <label>Card number <input id="card" name="card" autocomplete="cc-number" style="width:260px;height:34px"></label>
  <button type="submit">Log in</button>
</form></body></html>`;

async function withPage(fn: (page: any) => Promise<void>) {
  let chromium: any;
  try { ({ chromium } = require("playwright-core")); } catch { return false; }
  let browser: any;
  try { browser = await chromium.launch({ headless: true }); } catch { return false; }
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    await page.setContent(FORM);
    await fn(page);
    return true;
  } finally { await browser.close(); }
}

describe("real DOM form fill (sandbox): glide, type, sensitive left for user", () => {
  it("Kelik Browser filler: name/email/city typed+verified, password/OTP/card untouched", async () => {
    const ran = await withPage(async (page) => {
      const r = await page.evaluate(buildFillFormScript(
        { name: "Zain Ali", email: "zain@example.com", city: "Lahore", password: "hunter2" }));
      expect(r.filled).toEqual(expect.arrayContaining(["name", "email", "city"]));
      expect(r.sensitive).toEqual(expect.arrayContaining(["password", "verification code", "card details"]));
      expect(r.cursorVisible).toBe(true);
      // Cursor visited every field in order (visible glide trail).
      expect(r.visited.map((v: any) => v.kind)).toEqual(
        ["name", "email", "city", "password", "otp", "card"]);
      const vals = await page.evaluate(`({name:document.getElementById('name').value,
        email:document.getElementById('email').value, city:document.getElementById('city').value,
        pass:document.getElementById('pass').value, otp:document.getElementById('otp').value,
        card:document.getElementById('card').value,
        passOutline:document.getElementById('pass').style.outline})`);
      expect(vals).toMatchObject({ name: "Zain Ali", email: "zain@example.com", city: "Lahore",
        pass: "", otp: "", card: "" });
      expect(vals.passOutline).toContain("solid");
    });
    if (!ran) return;
  }, 30000);

  it("extension content script: same fill in the user's Chrome tab (sandbox)", async () => {
    const ran = await withPage(async (page) => {
      const src = readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
      const r = await page.evaluate(async (code: string) => {
        let listener: any = null;
        (window as any).chrome = { runtime: { onMessage: { addListener: (fn: any) => { listener = fn; } } } };
        eval(code);
        return new Promise((resolve) => {
          listener({ kelikCommand: true, command: { type: "fill-form",
            details: { name: "Zain Ali", email: "zain@example.com", city: "Lahore" } } },
            null, resolve);
        });
      }, src);
      expect(r.filled).toEqual(expect.arrayContaining(["name", "email", "city"]));
      expect(r.sensitive).toEqual(expect.arrayContaining(["password", "verification code", "card details"]));
      expect(r.cursorVisible).toBe(true);
      expect(r.visited.map((v: any) => v.kind)).toEqual(
        ["name", "email", "city", "password", "otp", "card"]);
      expect(await page.evaluate("document.getElementById('email').value")).toBe("zain@example.com");
      expect(await page.evaluate("document.getElementById('pass').value")).toBe("");
      expect(await page.evaluate("document.getElementById('card').value")).toBe("");
    });
    if (!ran) return;
  }, 30000);
});
