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
  const ran: string[] = [];
  return {
    opened, ran,
    platform: "win32",
    home: mkdtempSync(join(tmpdir(), "kelik-exec-")),
    openExternal: async (url: string) => { opened.push(url); },
    execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
      ran.push(`${file} ${args.join(" ")}`);
      cb(null, "done-output", "");
    },
    showMessage: () => {},
    // Realistic YouTube results shape: pickSongVideo requires the
    // result TITLE to match the song (a bare videoId can be an ad /
    // kids video — Zain got phonics instead of his song), so the
    // mock must carry a matching title like the real page does.
    fetchImpl: async () => ({ text: async () => JSON.stringify({ contents: [{ videoRenderer: {
      videoId: "abc123XYZ_-", title: { runs: [{ text: "Pasoori - Official Audio" }] },
    } }] }) }),
    trashItem: async () => {},
    ...extra,
  };
}

describe("approved plan execution", () => {
  it("opens apps, websites, search and songs for real", async () => {
    const d = deps();
    expect((await executePlan({ kind: "open-app", request: "open Chrome", target: "Chrome" }, d)).ok).toBe(true);
    expect(d.ran.join(" ")).toContain("chrome");
    await executePlan({ kind: "open-website", request: "open youtube.com", target: "youtube.com" }, d);
    expect(d.opened).toContain("https://youtube.com");
    await executePlan({ kind: "search-web", request: "search driving lessons", target: "driving lessons" }, d);
    expect(d.opened.some((u) => u.includes("google.com/search"))).toBe(true);
    const played = await executePlan({ kind: "play-song", request: "play Pasoori", target: "Pasoori" }, d);
    expect(played.ok).toBe(true);
    // Natural reply (reply-style): "Enjoy — Pasoori … is playing."
    expect(played.message).toMatch(/Pasoori.*(is playing|is on)/);
    expect(d.opened).toContain("https://www.youtube.com/watch?v=abc123XYZ_-&autoplay=1");
    const noLookup = deps({ fetchImpl: async () => { throw new Error("offline"); } });
    const fallback = await executePlan({ kind: "play-song", request: "play Pasoori", target: "Pasoori" }, noLookup);
    expect(fallback.message).toContain("could not start");
    expect(noLookup.opened.some((u) => u.includes("youtube.com/results"))).toBe(true);
  });

  it("writes, reads and trashes real files without overwriting", async () => {
    const d = deps();
    const w = await executePlan({ kind: "write-file", request: "write notes.txt", target: "notes.txt" }, d);
    expect(w.ok).toBe(true);
    const file = join(d.home as string, "Documents", "notes.txt");
    expect(readFileSync(file, "utf8")).toContain("Created by Kelik Voice");
    const w2 = await executePlan({ kind: "write-file", request: "write notes.txt", target: "notes.txt" }, d);
    expect(w2.message).toContain("notes-1.txt");
    let shown = "";
    const r = await executePlan(
      { kind: "read-file", request: "read notes.txt", target: "notes.txt" },
      { ...d, showMessage: (_t: string, _m: string, detail: string) => { shown = detail; } },
    );
    expect(r.ok).toBe(true);
    expect(shown).toContain("Created by Kelik Voice");
    let trashed = "";
    const del = await executePlan(
      { kind: "delete-file", request: "delete notes.txt", target: "notes.txt" },
      { ...d, trashItem: async (f: string) => { trashed = f; const { unlinkSync } = await import("node:fs"); unlinkSync(f); } },
    );
    expect(del.ok).toBe(true);
    expect(trashed).toBe(file);
    // Natural reply: "Notes.txt is in the bin — you can bring it back…"
    expect(del.message).toContain("is in the bin");
    expect(del.message).toContain("bring it back");
  });

  it("runs commands and installs with winget, showing output", async () => {
    const d = deps();
    let detail = "";
    const r = await executePlan(
      { kind: "run-command", request: "run command ipconfig", target: "ipconfig" },
      { ...d, showMessage: (_t: string, _m: string, x: string) => { detail = x; } },
    );
    expect(r.ok).toBe(true);
    expect(detail).toContain("done-output");
    const i = await executePlan({ kind: "install-software", request: "install VLC", target: "VLC" }, d);
    expect(i.ok).toBe(true);
    expect(d.ran.join(" ")).toContain("winget install");
  });

  it("creates a real website starter and opens it", async () => {
    const d = deps();
    const r = await executePlan({ kind: "create-website", request: "create a website for my bakery", target: "my bakery" }, d);
    expect(r.ok).toBe(true);
    const file = join(d.home as string, "Documents", "Kelik Websites", "my-bakery", "index.html");
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("My Bakery");
  });

  it("mouse and keyboard run on Windows, honestly unavailable elsewhere", async () => {
    const d = deps();
    expect((await executePlan({ kind: "mouse", request: "click", target: "click" }, d)).ok).toBe(true);
    expect(decodeRan(d.ran)).toContain("mouse_event");
    expect((await executePlan({ kind: "keyboard", request: "type hello", target: "type hello" }, d)).ok).toBe(true);
    expect(decodeRan(d.ran)).toContain("SendKeys");
    const linux = deps({ platform: "linux" });
    expect((await executePlan({ kind: "mouse", request: "click" }, linux)).ok).toBe(false);
    // Agent-style mouse: glides smoothly instead of teleporting, drag works.
    const glide = deps();
    const moved = await executePlan({ kind: "mouse", request: "move the mouse to the centre and click", target: "centre" }, glide);
    expect(moved.ok).toBe(true);
    expect(decodeRan(glide.ran)).toContain("Move-KelikMouse");
    expect(decodeRan(glide.ran)).toContain("GetCursorPos");
    const drag = deps();
    expect((await executePlan({ kind: "mouse", request: "drag to the top left", target: "top left" }, drag)).ok).toBe(true);
    expect(decodeRan(drag.ran)).toContain("Move-KelikMouse");
  });

  it("never enters passwords or makes payments", async () => {
    const d = deps();
    const login = await executePlan({ kind: "use-login", request: "log in to my account" }, d);
    expect(login.ok).toBe(false);
    expect(login.message).toContain("never types your passwords");
    const pay = await executePlan({ kind: "make-payment", request: "pay for this" }, d);
    expect(pay.ok).toBe(false);
    expect(pay.message).toContain("never makes payments");
  });

  it("GUI apps launch detached, browser failures and file URLs are honest", async () => {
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
    expect(note.ok).toBe(true);
    expect(d.ran.join(" ")).toContain("start");
    expect(d.ran.join(" ")).toContain("notepad"); // shell-start: Store/UWP-safe (3.20.43)
    const noBrowser = deps({ openExternal: async () => { throw new Error("no browser"); } });
    const site = await executePlan({ kind: "open-website", request: "open youtube.com", target: "youtube.com" }, noBrowser);
    expect(site.ok).toBe(false);
    expect(site.message).toContain("couldn't open https://youtube.com");
    const created = await executePlan({ kind: "create-website", request: "create a website for my bakery", target: "my bakery" }, d);
    expect(created.ok).toBe(true);
    expect(d.opened.some((u) => u.startsWith("file:") && u.includes("Kelik%20Websites"))).toBe(true);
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
