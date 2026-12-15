/**
 * Windows installer upgrade-in-place (Zain, 2026-12-14): installing a
 * new Kelik version must replace the old one automatically — no manual
 * uninstall first — and keep settings/login/hearing/learning, which
 * live in Electron userData (%APPDATA%\Kelik), never in the install dir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "desktop/package.json"), "utf8"));
const nsis = pkg.build.nsis;

describe("Windows NSIS installer upgrades in place", () => {
  it("is one-click so a new version installs over the old one", () => {
    expect(nsis.oneClick).toBe(true);
    expect(nsis.perMachine).toBe(false);
  });

  it("keeps a stable guid/appId so NSIS finds the previous install", () => {
    expect(pkg.build.appId).toBe("uk.co.zee-developers.kelik");
    expect(nsis.guid).toBe(pkg.build.appId);
  });

  it("never deletes user data on uninstall/upgrade", () => {
    expect(nsis.deleteAppDataOnUninstall).toBe(false);
  });

  it("closes a running Kelik before replacing files, keeps data", () => {
    expect(nsis.include).toBe("build/installer.nsh");
    const script = readFileSync(join(root, "desktop/build/installer.nsh"), "utf8")
      .split("\n").filter((l) => !l.trim().startsWith(";")).join("\n");
    expect(script).toContain("taskkill /F /IM Kelik.exe");
    expect(script).not.toMatch(/RMDir.*APPDATA/i);
    expect(script).not.toMatch(/Delete.*APPDATA/i);
  });

  it("user data lives in userData, outside the install directory", () => {
    const main = readFileSync(join(root, "desktop/main.cjs"), "utf8");
    expect(main).toContain('app.getPath("userData")');
    expect(main).toContain("kelik-settings.json");
  });
});
