/**
 * Real execution of approved voice plans (3.20.36): open apps and
 * websites, search, files, commands, install, create website,
 * mouse/keyboard on Windows — and honest refusal for passwords
 * and payments. Runs only after the permission card allowed it.
 */
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs") as {
  executePlan: (plan: { kind: string; request: string; target?: string }, deps: Record<string, unknown>) => Promise<{ ok: boolean; message: string }>;
};

const decodeRan = (ran: string[]) => ran.map((line) => {
  const m = /-EncodedCommand\s+(\S+)/.exec(line);
  return m ? Buffer.from(m[1] as string, "base64").toString("utf16le") : line;
}).join(" ");

function deps(extra: Record<string, unknown> = {}) {
  const opened: string[] = [];
  const studioOpened: string[] = [];
  const ran: string[] = [];
  const fake = makeFakeStepPage();
  return {
    opened, studioOpened, ran, fake,
    openStudioCreate: (brief: string) => { studioOpened.push(brief); },
    platform: "win32", chromeGuard: {}, stepSettleMs: 0,
    home: mkdtempSync(join(tmpdir(), "kelik-exec-")),
    openExternal: async (url: string) => { opened.push(url); await fake.openExternal(url); },
    browserPage: fake.browserPage,
    execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
      ran.push(`${file} ${args.join(" ")}`);
      cb(null, "done-output", "");
    },
    showMessage: () => {},
    trashItem: async () => {},
    ...extra,
  };
}

describe("approved plan execution", () => {
  it("opens Chrome, websites, search and songs for real", async () => {
    const d = deps();
    expect((await executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, d)).ok).toBe(true);
    expect(d.ran.join(" ")).toContain("chrome");
    await executePlan({ kind: "open-website", request: "open youtube.com", target: "youtube.com" }, d);
    expect(d.opened).toContain("https://youtube.com/");
    // Step-by-step search: Google home only, then cursor/type/click.
    const searched = await executePlan({ kind: "search-web", request: "search driving lessons", target: "driving lessons" }, d);
    expect(searched.ok).toBe(true);
    expect(d.opened).toContain("https://www.google.com/");
    expect(d.opened.some((u) => u.includes("google.com/search"))).toBe(false);
    const played = await executePlan({ kind: "play-song", request: "play Pasoori", target: "Pasoori" }, d);
    expect(played.ok).toBe(true);
    expect(played.message).toMatch(/Playing Pasoori.*on YouTube now|Pasoori.*is playing/);
    // Only YouTube home was navigated to — results/watch were
    // reached by clicking, never by URL.
    const ytOpened = d.opened.filter((u) => u.includes("youtube"));
    expect(ytOpened.length).toBeGreaterThan(0);
    // Bare vs www host is not the contract — home page only is.
    for (const u of ytOpened) expect(u).toMatch(/^https:\/\/(www\.)?youtube\.com\/$/);
    expect(d.opened.some((u) => /results|watch/.test(u))).toBe(false);
  });

  it("files outside the browser are next update in 3.20.51 (scope lock)", async () => {
    const d = deps();
    for (const plan of [
      { kind: "write-file", request: "write notes.txt", target: "notes.txt" },
      { kind: "read-file", request: "read notes.txt", target: "notes.txt" },
      { kind: "delete-file", request: "delete notes.txt", target: "notes.txt" },
    ]) {
      const r = await executePlan(plan, d);
      expect(r.ok, plan.kind).toBe(false);
      expect(r.message, plan.kind).toMatch(/next update/i);
    }
    expect(existsSync(join(d.home as string, "Documents", "notes.txt"))).toBe(false);
    expect(d.ran).toEqual([]);
  });

  it("shell commands and installs are next update in 3.20.51 (scope lock)", async () => {
    const d = deps();
    const r = await executePlan(
      { kind: "run-command", request: "run command ipconfig", target: "ipconfig" }, d);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/next update/i);
    const i = await executePlan({ kind: "install-software", request: "install VLC", target: "VLC" }, d);
    expect(i.ok).toBe(false);
    expect(i.message).toMatch(/next update/i);
    expect(d.ran).toEqual([]); // no shell, no winget
  });

  it("creates real .kelik source + compiled HTML, details in chat, no Studio", async () => {
    const d = deps();
    const r = await executePlan({ kind: "create-website", request: "create a website for my bakery", target: "my bakery" }, d);
    expect(r.ok).toBe(true);
    const dir = join(d.home as string, "Documents", "Kelik Websites", "my-bakery");
    expect(existsSync(join(dir, "index.html"))).toBe(true);
    expect(existsSync(join(dir, "index.kelik"))).toBe(true);
    expect(readFileSync(join(dir, "index.html"), "utf8")).toContain("My Bakery");
    expect(r.message).toContain("Studio nahi khula");
    expect(r.message).toMatch(/proof \d+\/\d+/);
    expect(d.studioOpened).toEqual([]);
    expect(d.opened).toEqual([]);
  });

  it("physical mouse/keyboard are next update; in-browser scroll still works", async () => {
    const d = deps();
    for (const plan of [
      { kind: "mouse", request: "click", target: "click" },
      { kind: "mouse", request: "move the mouse to the centre and click", target: "centre" },
      { kind: "mouse", request: "drag to the top left", target: "top left" },
      { kind: "keyboard", request: "type hello", target: "type hello" },
    ]) {
      const r = await executePlan(plan, d);
      expect(r.ok, plan.request).toBe(false);
      expect(r.message, plan.request).toMatch(/next update/i);
    }
    expect(d.ran).toEqual([]); // no PowerShell mouse/keyboard spawn
    const scrolled = await executePlan(
      { kind: "mouse", request: "scroll down", target: "scroll down" },
      deps({ browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://example.com/" }),
        scroll: async () => ({ ok: true, verified: true }),
      } }));
    expect(scrolled.ok).toBe(true);
    expect(scrolled.message).toContain("Kelik Browser");
  });

  it("never enters passwords or makes payments", async () => {
    const d = deps();
    const login = await executePlan({ kind: "use-login", request: "log in to my account" }, d);
    expect(login.ok).toBe(false);
    // Bare login with no site asks which site; the password
    // still only ever comes from the secure card.
    expect(login.message).toContain("secure card");
    expect(login.message).toContain("never stored");
    const pay = await executePlan({ kind: "make-payment", request: "pay for this" }, d);
    expect(pay.ok).toBe(false);
    expect(pay.message).toContain("never makes payments");
  });

  it("PC apps are next update; browser failures and file URLs are honest", async () => {
    const spawned: string[] = [];
    const { EventEmitter } = await import("node:events");
    const d = deps({
      spawn: (file: string) => {
        spawned.push(file);
        const child = new EventEmitter() as InstanceType<typeof EventEmitter> & { unref: () => void };
        child.unref = () => {};
        queueMicrotask(() => child.emit("spawn"));
        return child;
      },
    });
    const note = await executePlan({ kind: "open-app", request: "open Notepad", target: "Notepad" }, d);
    expect(note.ok).toBe(false);
    expect(note.message).toMatch(/next update/i);
    expect(d.ran).toEqual([]);
    expect(spawned).toEqual([]);
    const noBrowser = deps({ openExternal: async () => { throw new Error("no browser"); } });
    const site = await executePlan({ kind: "open-website", request: "open youtube.com", target: "youtube.com" }, noBrowser);
    expect(site.ok).toBe(false);
    expect(site.message).toContain("couldn't open https://youtube.com/");
    const created = await executePlan({ kind: "create-website", request: "create a website for my bakery", target: "my bakery" }, d);
    expect(created.ok).toBe(true);
    // Zain 2026-12-16: no Studio open, details in chat — never browser/search/file URL.
    expect(d.studioOpened).toEqual([]);
    expect(d.opened.some((u) => u.startsWith("file:"))).toBe(false);
  });

  it("missing files and unknown apps fail honestly", async () => {
    const d = deps();
    writeFileSync(join(d.home as string, "real.txt"), "x");
    expect((await executePlan({ kind: "read-file", request: "read nope.txt", target: "nope.txt" }, d)).ok).toBe(false);
    const failing = deps({
      execFile: (_f: string, _a: string[], _o: unknown, cb: (e: Error, out: string, err: string) => void) =>
        cb(new Error("not found"), "", ""),
    });
    expect((await executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, failing)).ok).toBe(false);
  });

  it("click sign in button searches for sign in, never dead-ends", async () => {
    const seen: string[] = [];
    const open = deps({ browserPage: {
      ensureOpen: async () => ({ open: true, url: "https://www.google.com/" }),
      clickText: async (t: string) => { seen.push(t); return t === "sign in"; },
      clickVideo: async () => false,
    }});
    const r = await executePlan({ kind: "mouse", request: "click sign in button", target: "sign in button" }, open);
    expect(r.ok).toBe(true);
    expect(seen[0]).toBe("sign in");
    // Browser closed, no last site: opens side browser and asks.
    const asked = deps({ browserPage: {
      ensureOpen: async () => ({ open: true, url: "", asked: true }),
      clickText: async () => false, clickVideo: async () => false,
    }});
    const a = await executePlan({ kind: "mouse", request: "click sign in button", target: "sign in" }, asked);
    expect(a.ok).toBe(true);
    expect(a.message).toContain("Which website");
    // Last site reopened, button missing: honest, asks for site name.
    const missing = deps({ browserPage: {
      ensureOpen: async () => ({ open: true, url: "https://example.com/", reopened: true }),
      clickText: async () => false, clickVideo: async () => false,
    }});
    const m = await executePlan({ kind: "mouse", request: "click sign in button", target: "sign in" }, missing);
    expect(m.ok).toBe(false);
    expect(m.message).toContain("Tell me the website name");
  });

  it("click first hotel result clicks first result, also off Windows", async () => {
    const seen: number[] = [];
    const linux = deps({ platform: "linux", browserPage: {
      ensureOpen: async () => ({ open: true, url: "https://www.google.com/search?q=best+hotel+near+me" }),
      clickText: async () => false, clickVideo: async () => false,
      clickFirstResult: async (n: number) => { seen.push(n); return true; },
    }});
    const r = await executePlan({ kind: "mouse", request: "click first hotel result", target: "first hotel result" }, linux);
    expect(r.ok).toBe(true);
    expect(seen).toEqual([0]);
    expect(r.message).toContain("first result");
  });
});
