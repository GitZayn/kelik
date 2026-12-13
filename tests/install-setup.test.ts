/** Install-time setup (Zain 2026-12-13): database + site details
 * once at install, like WordPress — never asked again after opening. */
import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { startStudioServer } from "../src/editor/server.js";
import { totpCode } from "../src/editor/totp.js";

describe("install setup: database + site name + admin email, one time", () => {
  it("creates the website, installs the database, stores owner; no repeat prompts in UI", async () => {
    const workspace = mkdtempSync(path.join(tmpdir(), "kelik-install-"));
    const studio = await startStudioServer(workspace, { port: 0 });
    try {
      const base = studio.url;
      let cookie = "";
      const call = async (p: string, body?: unknown) => {
        const res = await fetch(`${base}${p}`, {
          method: body === undefined ? "GET" : "POST",
          headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const sc = res.headers.get("set-cookie");
        if (sc) cookie = sc.split(";")[0] as string;
        return res.json() as Promise<Record<string, unknown>>;
      };
      const bad = await call("/api/auth/setup", {
        siteName: "MAK Test", adminEmail: "not-an-email", username: "owner",
        password: "velvet compass harvest 42",
        database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true, connection: {} },
      });
      expect(bad.ok).toBe(false);

      const setup = await call("/api/auth/setup", {
        siteName: "MAK Test", adminEmail: "admin@example.co.uk", username: "owner",
        password: "velvet compass harvest 42",
        database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true, connection: {} },
      });
      expect(setup.ok).toBe(true);
      const confirm = await call("/api/auth/setup/confirm", { code: totpCode(setup.totpSecret as string) });
      expect(confirm.ok).toBe(true);
      expect(confirm.databaseInstalled).toBe(true);
      expect(confirm.siteName).toBe("MAK Test");
      expect(confirm.email).toBe("admin@example.co.uk");
      const siteId = confirm.siteId as string;
      expect(siteId).toBeTruthy();
      const config = JSON.parse(readFileSync(path.join(workspace, siteId, "kelik.json"), "utf8")) as { database?: { backend?: string } };
      expect(config.database?.backend).toBe("local");
      expect(existsSync(path.join(workspace, siteId, "index.kelik"))).toBe(true);

      const state = await call("/api/auth/state");
      expect(state.setupRequired).toBe(false);
    } finally {
      await studio.close();
    }
  });

  it("editor UI asks database only in install wizard, never after opening", () => {
    const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");
    expect(admin).toContain("Install Kelik Studio — Step 1 of 3: database");
    expect(admin).toContain("Website name");
    expect(admin).toContain("Admin email");
    expect(admin).toContain("Database connection");
    expect(admin).not.toContain("databaseSetupBanner");
    expect(admin).not.toContain("Open Database setup");
    expect(admin).not.toContain("Database setup (optional)");
  });
});
