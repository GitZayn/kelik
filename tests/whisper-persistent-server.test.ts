/**
 * Persistent whisper-server: model stays loaded, one localhost
 * POST per utterance; any failure falls back to one-shot CLI.
 */
import { afterEach, describe, expect, it } from "vitest";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  WHISPER_ENGINE, stopWhisperServer, transcribeWav, whisperPaths,
} from "../src/agent/whisper.js";

function installedDir(withServer = true): string {
  const dir = mkdtempSync(join(tmpdir(), "kelik-whisper-srv-"));
  const paths = whisperPaths(dir);
  mkdirSync(join(paths.engineDir, "Release"), { recursive: true });
  writeFileSync(paths.exe, "exe");
  if (withServer) writeFileSync(paths.serverExe, "exe");
  writeFileSync(paths.model, "");
  truncateSync(paths.model, WHISPER_ENGINE.modelBytes);
  return dir;
}

const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(200)]);

function fakeChild() {
  const child = new EventEmitter() as EventEmitter & {
    exitCode: number | null; killed: boolean; kill: () => boolean;
  };
  child.exitCode = null;
  child.killed = false;
  child.kill = () => { child.killed = true; child.exitCode = 0; child.emit("exit", 0); return true; };
  return child;
}

afterEach(() => stopWhisperServer());

describe("persistent whisper-server", () => {
  it("spawns once, reuses for second utterance, posts multipart to 127.0.0.1", async () => {
    const dir = installedDir();
    let spawns = 0;
    const spawnImpl = (file: string, args: string[]) => {
      spawns++;
      expect(file).toContain("whisper-server");
      expect(args).toContain("--host");
      expect(args[args.indexOf("--host") + 1]).toBe("127.0.0.1");
      expect(args).toContain("--prompt");
      return fakeChild();
    };
    const posts: string[] = [];
    const serverFetchImpl = async (url: string, init?: { method?: string; body?: Buffer }) => {
      if (init?.method === "POST") {
        posts.push(url);
        expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/inference$/);
        expect(init.body?.toString("latin1")).toContain('name="file"');
        expect(init.body?.toString("latin1")).toContain("Pasoori");
        return { ok: true, status: 200, text: async () => JSON.stringify({ text: " Open Nolan " }) };
      }
      return { ok: true, status: 200, text: async () => "<html>whisper</html>" };
    };
    const opts = { platform: "win32", spawnImpl: spawnImpl as never, serverFetchImpl: serverFetchImpl as never };
    const a = await transcribeWav(dir, wav, opts);
    const b = await transcribeWav(dir, wav, opts);
    expect(a).toMatchObject({ ok: true, text: "Open Notepad", via: "server" });
    expect(b.ok).toBe(true);
    expect(spawns).toBe(1); // model loaded once
    expect(posts).toHaveLength(2);
  });

  it("server inference failure falls back to CLI for same utterance", async () => {
    const dir = installedDir();
    const spawnImpl = () => fakeChild();
    const serverFetchImpl = async (_url: string, init?: { method?: string }) => {
      if (init?.method === "POST") throw new Error("connection reset");
      return { ok: true, status: 200, text: async () => "ok" };
    };
    // execImpl would force CLI, so simulate CLI by removing server exe path
    // is not possible here; instead verify fallback via missing server below.
    const out = await transcribeWav(dir, wav, {
      platform: "win32", spawnImpl: spawnImpl as never,
      serverFetchImpl: serverFetchImpl as never,
    });
    // CLI exe is a fake file: real exec fails -> honest error, via cli.
    expect(out.via).toBe("cli");
    expect(out.ok).toBe(false);
  });

  it("missing whisper-server.exe uses CLI path (old installs)", async () => {
    const dir = installedDir(false);
    let spawned = false;
    const out = await transcribeWav(dir, wav, {
      platform: "win32",
      spawnImpl: (() => { spawned = true; return fakeChild(); }) as never,
      serverFetchImpl: (async () => ({ ok: true, status: 200, text: async () => "{}" })) as never,
    });
    expect(spawned).toBe(false);
    expect(out.via).toBe("cli");
  });

  it("server never ready -> cooldown + CLI fallback, no hang", async () => {
    const dir = installedDir();
    const child = fakeChild();
    child.exitCode = 1; // died at startup
    const started = Date.now();
    const out = await transcribeWav(dir, wav, {
      platform: "win32",
      spawnImpl: (() => child) as never,
      serverFetchImpl: (async () => { throw new Error("refused"); }) as never,
    });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(out.via).toBe("cli");
  });
});
