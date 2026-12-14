/**
 * Kelik desktop app (3.20.30): config, main-process shape and the
 * `kelik desktop` CLI command. Electron itself is not launched in
 * tests — syntax is checked with node --check, the installer
 * config is asserted from desktop/package.json, and the CLI is
 * exercised on its help and not-installed paths (the honest
 * message, never a pretend launch).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { COMPILER_VERSION } from "../src/grammar.js";
import { commandDesktop } from "../src/cli.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const desktopPkg = JSON.parse(read("desktop/package.json")) as {
  name: string;
  version: string;
  main: string;
  scripts: Record<string, string>;
  build: {
    appId: string;
    productName: string;
    files: string[];
    extraResources: { from: string; to: string; filter?: string[] }[];
    win: { target: string[] };
    nsis: { artifactName: string; shortcutName: string };
    mac: { target: string[]; extendInfo: Record<string, string> };
    linux: { target: string[] };
  };
};

describe("desktop app package", () => {
  it("is named Kelik and matches the compiler version", () => {
    expect(desktopPkg.name).toBe("kelik-desktop");
    expect(desktopPkg.version).toBe(COMPILER_VERSION);
    expect(desktopPkg.main).toBe("main.cjs");
    expect(desktopPkg.build.productName).toBe("Kelik");
    expect(desktopPkg.build.appId).toBe("uk.co.zee-developers.kelik");
  });

  it("has installer targets: Windows NSIS Kelik-Setup, macOS dmg, Linux AppImage", () => {
    expect(desktopPkg.build.win.target).toContain("nsis");
    expect(desktopPkg.build.nsis.artifactName).toContain("Kelik-Setup");
    expect(desktopPkg.build.nsis.shortcutName).toBe("Kelik");
    expect(desktopPkg.build.mac.target).toContain("dmg");
    expect(desktopPkg.build.mac.extendInfo.NSMicrophoneUsageDescription).toContain("microphone");
    expect(desktopPkg.build.linux.target).toContain("AppImage");
    expect(desktopPkg.scripts["dist:win"]).toContain("--win");
    expect(desktopPkg.scripts["dist:mac"]).toContain("--mac");
    expect(desktopPkg.scripts["dist:linux"]).toContain("--linux");
  });

  it("bundles the real voice interface build, not a copy of the page", () => {
    const extra = desktopPkg.build.extraResources[0];
    expect(extra?.from).toBe("../dist/agent");
    expect(extra?.filter).toContain("voice-interface.js");
    expect(extra?.filter).toContain("permissions.js");
    expect(desktopPkg.build.files).toContain("assets/icon.png");
    expect(existsSync(join(root, "desktop/assets/icon.png"))).toBe(true);
  });

  it("packaged voice build is marked as ES modules (no import-outside-module crash)", async () => {
    // Regression: the installer copies dist/agent/*.js (ES modules) to
    // resources/kelik/dist/agent, outside the app archive. Without a
    // package.json there, Electron's Node treats .js as CommonJS and the
    // app dies on start: "Cannot use import statement outside a module".
    const marker = desktopPkg.build.extraResources.find((e) => e.to === "kelik/package.json");
    expect(marker?.from).toBe("esm/package.json");
    const esmPkg = JSON.parse(read("desktop/esm/package.json")) as { type?: string };
    expect(esmPkg.type).toBe("module");
    // Simulate the packaged layout and load it the way main.cjs does.
    const resources = mkdtempSync(join(tmpdir(), "kelik-packaged-"));
    const agentDir = join(resources, "kelik", "dist", "agent");
    mkdirSync(agentDir, { recursive: true });
    copyFileSync(join(root, "desktop/esm/package.json"), join(resources, "kelik", "package.json"));
    writeFileSync(join(agentDir, "permissions.js"), "export const ok = 41;\n");
    writeFileSync(
      join(agentDir, "voice-interface.js"),
      'import { ok } from "./permissions.js";\nexport const answer = ok + 1;\n',
    );
    const mod = (await import(pathToFileURL(join(agentDir, "voice-interface.js")).href)) as {
      answer: number;
    };
    expect(mod.answer).toBe(42);
  });

  it("main, preload and server are valid JavaScript", () => {
    for (const file of ["desktop/main.cjs", "desktop/preload.cjs", "desktop/server.cjs", "desktop/make-icon.cjs"]) {
      execFileSync(process.execPath, ["--check", join(root, file)]);
    }
  });

  it("main process: single instance, mic only for the local page, no Node in renderer", () => {
    const main = read("desktop/main.cjs");
    expect(main).toContain("requestSingleInstanceLock");
    expect(main).toContain("setPermissionRequestHandler");
    expect(main).toContain('permission === "media"');
    expect(main).toContain("127.0.0.1");
    expect(main).toContain("contextIsolation: true");
    expect(main).toContain("nodeIntegration: false");
    expect(main).toContain("voice-interface.js");
    expect(main).not.toContain("demo");
  });

  it("server reuses the voice session logic and binds locally", () => {
    const server = read("desktop/server.cjs");
    expect(server).toContain("voiceInterfaceHtml");
    expect(server).toContain("handleVoiceUtterance");
    expect(server).toContain("answerVoicePermission");
    expect(server).toContain('"127.0.0.1"');
  });
});

describe("kelik desktop CLI", () => {
  it("--help explains the app, the installer and voice-app", () => {
    const out: string[] = [];
    const orig = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string) => { out.push(String(chunk)); return true; }) as typeof process.stdout.write;
    try {
      expect(commandDesktop(["--help"])).toBe(0);
    } finally {
      process.stdout.write = orig;
    }
    const text = out.join("");
    expect(text).toContain("kelik desktop");
    expect(text).toContain("Kelik-Setup");
    expect(text).toContain("kelik voice-app");
  });

  it("unknown option is a usage error", () => {
    expect(commandDesktop(["--nope"])).toBe(2);
  });

  it("when Electron is missing it says so honestly and exits 1", () => {
    const prevDir = process.env.KELIK_DESKTOP_DIR;
    const prevExe = process.env.KELIK_ELECTRON;
    process.env.KELIK_DESKTOP_DIR = join(root, "desktop-does-not-exist");
    delete process.env.KELIK_ELECTRON;
    const err: string[] = [];
    const orig = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: string) => { err.push(String(chunk)); return true; }) as typeof process.stderr.write;
    try {
      expect(commandDesktop([])).toBe(1);
    } finally {
      process.stderr.write = orig;
      if (prevDir === undefined) delete process.env.KELIK_DESKTOP_DIR; else process.env.KELIK_DESKTOP_DIR = prevDir;
      if (prevExe === undefined) delete process.env.KELIK_ELECTRON; else process.env.KELIK_ELECTRON = prevExe;
    }
    expect(err.join("")).toContain("not installed");
    expect(err.join("")).toContain("kelik voice-app");
  });
});

describe("desktop installer workflow", () => {
  it("builds win/mac/linux installers without touching publish.yml", () => {
    const wf = read(".github/workflows/desktop.yml");
    expect(wf).toContain("windows-latest");
    expect(wf).toContain("macos-latest");
    expect(wf).toContain("ubuntu-latest");
    expect(wf).toContain("dist:win");
    expect(wf).toContain("workflow_dispatch");
    const publish = read(".github/workflows/publish.yml");
    expect(publish).toContain("npm publish");
  });
});
