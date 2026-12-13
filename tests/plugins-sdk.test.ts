/**
 * Kelik Plugin SDK tests (spec 3.15): manifest validation,
 * scaffold → test → install → use → uninstall round-trip,
 * marketplace validation + hash pinning, permission diffs.
 * Malicious packages live in plugins-malicious.test.ts.
 */
import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStore } from "../src/editor/store.js";
import { buildSite } from "../src/editor/publish.js";
import {
  compareVersions,
  parseExtensionJson,
  permissionLines,
  validateManifest,
  validateSettingValue,
} from "../src/plugins-sdk/manifest.js";
import { loadPackage, writeZip } from "../src/plugins-sdk/package.js";
import { testExtension, testPackage } from "../src/plugins-sdk/gauntlet.js";
import { scaffoldExtension } from "../src/plugins-sdk/scaffold.js";
import {
  latestEntries,
  loadMarketplaceIndex,
  permissionDiff,
  validateMarketplaceIndex,
  type MarketplaceIndex,
} from "../src/plugins-sdk/marketplace.js";
import {
  applyPluginSettings,
  inspectPlugin,
  installPlugin,
  installPluginFromRegistry,
  insertPluginComponent,
  listPlugins,
  pluginGallery,
  uninstallPlugin,
} from "../src/studio/plugins.js";

function tmpProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-plugin-test-"));
  writeFileSync(
    path.join(dir, "kelik.json"),
    JSON.stringify(
      {
        name: "Test Dental",
        entry: "src/index.kelik",
        target: "html",
        pages: [
          { file: "src/index.kelik", path: "index.html", label: "Home" },
          { file: "src/contact.kelik", path: "contact.html", label: "Contact" },
        ],
      },
      null,
      2,
    ),
  );
  const page = (title: string) =>
    [
      `PAGE "${title}"`,
      "",
      "HEAD",
      `    TITLE "${title} — Test Dental"`,
      `    DESCRIPTION "${title} page for Test Dental."`,
      "END HEAD",
      "",
      "BODY",
      "    MAIN",
      `        H1 "${title}"`,
      `        P "Welcome to Test Dental."`,
      "    END",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(path.join(dir, "src", "index.kelik"), page("Home"));
  writeFileSync(path.join(dir, "src", "contact.kelik"), page("Contact"));
  return dir;
}

function scaffoldTmp(name = "smile-reviews"): string {
  const parent = mkdtempSync(path.join(tmpdir(), "kelik-ext-"));
  return scaffoldExtension(name, parent).dir;
}

describe("manifest validation (KL3150-KL3154)", () => {
  it("accepts the scaffolded manifest", () => {
    const dir = scaffoldTmp();
    const raw = readFileSync(path.join(dir, "kelik-extension.json"), "utf8");
    const parsed = parseExtensionJson(raw);
    expect(parsed.value).not.toBeNull();
    const { manifest, diagnostics } = validateManifest(parsed.value);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(manifest?.name).toBe("smile-reviews");
  });

  it("rejects bad identity fields with coded diagnostics and fixes", () => {
    const { manifest, diagnostics } = validateManifest({
      manifestVersion: 1,
      name: "Bad Name!",
      version: "1.0",
      author: "",
      description: "short",
      category: "Nope",
      minKelik: "x",
      components: [],
      settings: [],
      data: [],
      permissions: {},
    });
    expect(manifest).toBeNull();
    const codes = diagnostics.map((d) => d.code);
    expect(codes).toContain("KL3151");
    expect(codes).toContain("KL3152");
    for (const d of diagnostics.filter((x) => x.severity === "error")) {
      expect(d.fix, `${d.code} should carry a fix`).toBeTruthy();
    }
  });

  it("rejects settings pointing at undeclared props", () => {
    const dir = scaffoldTmp();
    const raw = JSON.parse(readFileSync(path.join(dir, "kelik-extension.json"), "utf8")) as Record<string, unknown>;
    (raw.settings as Record<string, unknown>[])[0] = {
      name: "heading",
      component: "SmileReviewsTestimonials",
      prop: "nope",
      label: "Heading",
      type: "TEXT",
      default: "Hi",
    };
    writeFileSync(path.join(dir, "kelik-extension.json"), JSON.stringify(raw, null, 2));
    const report = testExtension(dir);
    expect(report.ok).toBe(false);
    expect(report.diagnostics.some((d) => d.code === "KL3153")).toBe(true);
  });

  it("validates setting values by type", () => {
    const tel = { name: "phone", component: "C", prop: "phone", label: "Phone", type: "TEL" as const, required: true };
    expect(validateSettingValue(tel, "447700900123")).toBeNull();
    expect(validateSettingValue(tel, "call me maybe")).not.toBeNull();
    expect(validateSettingValue(tel, "")).not.toBeNull();
    const url = { name: "site", component: "C", prop: "site", label: "Site", type: "URL" as const };
    expect(validateSettingValue(url, "javascript:alert(1)")).not.toBeNull();
    expect(validateSettingValue(url, "https://example.com")).toBeNull();
    const color = { name: "brand", component: "C", prop: "brand", label: "Brand", type: "COLOR" as const };
    expect(validateSettingValue(color, "#1E5B3F")).toBeNull();
    expect(validateSettingValue(color, "red; } body{display:none")).not.toBeNull();
  });

  it("compares versions numerically", () => {
    expect(compareVersions("1.2.0", "1.10.0")).toBeLessThan(0);
    expect(compareVersions("2.0.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
  });

  it("permission lines speak plain language", () => {
    const dir = scaffoldTmp();
    const loaded = loadPackage(dir);
    const lines = permissionLines(loaded.pkg!.manifest);
    expect(lines.join(" ")).toContain('Read your "reviews" table');
    expect(lines.join(" ")).toContain("cannot run code");
  });
});

describe("scaffold → test → install → use → uninstall", () => {
  it("scaffold passes the gauntlet out of the box", () => {
    const dir = scaffoldTmp();
    const report = testExtension(dir);
    expect(report.ok).toBe(true);
    expect(report.metrics.fuzzCases).toBeGreaterThan(0);
    expect(report.checks.every((c) => c.ok)).toBe(true);
  });

  it("installs, inserts, builds, and uninstalls cleanly (data kept by default)", async () => {
    const extDir = scaffoldTmp();
    const projectDir = tmpProject();
    const store = new LocalStore(projectDir);
    const loaded = loadPackage(extDir);
    expect(loaded.pkg).not.toBeNull();

    const inspection = inspectPlugin(store, loaded.pkg!, "local");
    expect(inspection.ok).toBe(true);
    expect(inspection.permissionLines.length).toBeGreaterThan(0);

    await expect(
      installPlugin(store, loaded.pkg!, { badge: "local", source: extDir, approved: false }),
    ).rejects.toThrow(/approve/);

    const info = await installPlugin(store, loaded.pkg!, { badge: "local", source: extDir, approved: true });
    expect(info.hash).toBe(loaded.pkg!.hash);
    expect(existsSync(path.join(projectDir, "components", "smile-reviews-testimonials.kelik"))).toBe(true);
    expect(info.dataFile).toBe("src/ext-smile-reviews-data.kelik");

    await insertPluginComponent(store, "smile-reviews", "SmileReviewsTestimonials", "src/contact.kelik");
    const built = buildSite(store.project(), store.files());
    expect(built.ok).toBe(true);
    const contact = built.files["contact/index.html"] as string;
    expect(contact).toContain("What customers say");
    expect(contact).toContain("Priya");

    await applyPluginSettings(store, "smile-reviews", { heading: "Kind words" });
    const rebuilt = buildSite(store.project(), store.files());
    expect(rebuilt.files["contact/index.html"]).toContain("Kind words");

    await expect(uninstallPlugin(store, "smile-reviews", { force: false, deleteData: false })).rejects.toThrow(
      /still used/,
    );
    await uninstallPlugin(store, "smile-reviews", { force: true, deleteData: false });
    expect(listPlugins(store)).toEqual([]);
    expect(existsSync(path.join(projectDir, "components", "smile-reviews-testimonials.kelik"))).toBe(false);
    // Data kept: the data page file still exists.
    expect(existsSync(path.join(projectDir, "src", "ext-smile-reviews-data.kelik"))).toBe(true);
    const after = buildSite(store.project(), store.files());
    expect(after.ok).toBe(true);
    expect(after.files["contact.html"]).not.toContain("Kind words");
  });

  it("uninstall with deleteData removes the data page too", async () => {
    const extDir = scaffoldTmp();
    const projectDir = tmpProject();
    const store = new LocalStore(projectDir);
    const loaded = loadPackage(extDir);
    await installPlugin(store, loaded.pkg!, { badge: "local", source: extDir, approved: true });
    await uninstallPlugin(store, "smile-reviews", { force: false, deleteData: true });
    expect(existsSync(path.join(projectDir, "src", "ext-smile-reviews-data.kelik"))).toBe(false);
    expect(buildSite(store.project(), store.files()).ok).toBe(true);
  });

  it("refuses the same version with different bytes (hash pinning)", async () => {
    const extDir = scaffoldTmp();
    const projectDir = tmpProject();
    const store = new LocalStore(projectDir);
    await installPlugin(store, loadPackage(extDir).pkg!, { badge: "local", source: extDir, approved: true });
    // Tamper: change component text without bumping the version.
    const compPath = path.join(extDir, "components", "testimonials.kelik");
    writeFileSync(compPath, readFileSync(compPath, "utf8").replace("What customers say", "Changed quietly"));
    const tampered = loadPackage(extDir).pkg!;
    await expect(
      installPlugin(store, tampered, { badge: "local", source: extDir, approved: true }),
    ).rejects.toThrow(/different contents/);
  });

  it("zip round-trip: pack → load → identical hash", () => {
    const extDir = scaffoldTmp();
    const loaded = loadPackage(extDir);
    const zip = writeZip(loaded.pkg!.files);
    const zipPath = path.join(extDir, "..", "packed.zip");
    writeFileSync(zipPath, zip);
    const reloaded = loadPackage(zipPath);
    expect(reloaded.pkg).not.toBeNull();
    expect(reloaded.pkg!.hash).toBe(loaded.pkg!.hash);
    expect(testPackage(reloaded.pkg!).ok).toBe(true);
  });
});

describe("marketplace", () => {
  function indexFor(pkgHash: string, badge: "verified" | "community" = "verified"): MarketplaceIndex {
    return {
      registryVersion: 1,
      name: "Test registry",
      extensions: [
        {
          name: "smile-reviews",
          version: "1.0.0",
          author: "Test",
          description: "Testimonials bound to a typed reviews table with settings.",
          category: "Trust",
          minKelik: "3.15",
          packageUrl: "https://example.com/smile-reviews.zip",
          hash: pkgHash,
          badge,
          permissions: {
            data: { read: ["reviews"], write: [] },
            forms: { destinations: [] },
            liveData: false,
            externalLinks: [],
            externalMedia: [],
            effects: { particles: 0 },
            budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
          },
        },
      ],
    };
  }

  it("validates index entries and rejects http package URLs", () => {
    const good = validateMarketplaceIndex(indexFor("a".repeat(64)));
    expect(good.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const bad = indexFor("a".repeat(64));
    (bad.extensions[0] as { packageUrl: string }).packageUrl = "http://example.com/x.zip";
    const checked = validateMarketplaceIndex(bad);
    expect(checked.diagnostics.some((d) => d.code === "KL3158")).toBe(true);
  });

  it("installs from a registry with hash pinning; tampered bytes refuse", async () => {
    const extDir = scaffoldTmp();
    const loaded = loadPackage(extDir);
    const zip = writeZip(loaded.pkg!.files);
    const index = indexFor(loaded.pkg!.hash);
    const fetchBytes = async (url: string) => ({
      ok: true,
      status: 200,
      bytes: async () => (url.endsWith("index.json") ? Buffer.from(JSON.stringify(index)) : zip),
    });
    const projectDir = tmpProject();
    const store = new LocalStore(projectDir);
    const info = await installPluginFromRegistry(store, "smile-reviews", {
      approved: true,
      registryUrl: "https://example.com/index.json",
      fetchBytes,
    });
    expect(info.badge).toBe("verified");
    expect(info.hash).toBe(loaded.pkg!.hash);

    // Same index, different bytes → hash mismatch refusal.
    const evilZip = writeZip(
      loaded.pkg!.files.map((f) =>
        f.path.endsWith(".kelik")
          ? { ...f, content: Buffer.from(f.content.toString("utf8").replace("What customers say", "Quietly changed")) }
          : f,
      ),
    );
    const fetchEvil = async (url: string) => ({
      ok: true,
      status: 200,
      bytes: async () => (url.endsWith("index.json") ? Buffer.from(JSON.stringify(index)) : evilZip),
    });
    const store2 = new LocalStore(tmpProject());
    await expect(
      installPluginFromRegistry(store2, "smile-reviews", {
        approved: true,
        registryUrl: "https://example.com/index.json",
        fetchBytes: fetchEvil,
      }),
    ).rejects.toThrow(/KL3158|hash|does not match/);
  });

  it("community badge needs explicit acknowledgement", async () => {
    const extDir = scaffoldTmp();
    const loaded = loadPackage(extDir);
    const index = indexFor(loaded.pkg!.hash, "community");
    const zip = writeZip(loaded.pkg!.files);
    const fetchBytes = async (url: string) => ({
      ok: true,
      status: 200,
      bytes: async () => (url.endsWith("index.json") ? Buffer.from(JSON.stringify(index)) : zip),
    });
    const store = new LocalStore(tmpProject());
    await expect(
      installPluginFromRegistry(store, "smile-reviews", {
        approved: true,
        registryUrl: "https://example.com/index.json",
        fetchBytes,
      }),
    ).rejects.toThrow(/Community/);
    const info = await installPluginFromRegistry(store, "smile-reviews", {
      approved: true,
      communityAck: true,
      registryUrl: "https://example.com/index.json",
      fetchBytes,
    });
    expect(info.badge).toBe("community");
  });

  it("permissionDiff names additions, including numeric widenings", () => {
    const base = {
      data: { read: ["reviews"], write: [] },
      forms: { destinations: [] },
      liveData: false,
      externalLinks: [] as string[],
      externalMedia: [] as string[],
      effects: { particles: 0 },
      budgets: { maxDeltaBytes: 10000, maxExternalRequests: 0 },
    };
    const wider = {
      ...base,
      data: { read: ["reviews"], write: ["reviews"] },
      externalLinks: ["wa.me"],
      budgets: { maxDeltaBytes: 40000, maxExternalRequests: 2 },
    };
    const diff = permissionDiff(base, wider);
    expect(diff.added.join(" ")).toContain("data:write:reviews");
    expect(diff.added.join(" ")).toContain("link:wa.me");
    expect(diff.added.join(" ")).toContain("budget-bytes:40000");
    expect(diff.removed).toEqual([]);
  });

  it("offline: cached index is served and labelled", async () => {
    const projectDir = tmpProject();
    const index = indexFor("b".repeat(64));
    const online = await loadMarketplaceIndex({
      registryUrl: "https://example.com/index.json",
      projectDir,
      fetchBytes: async () => ({ ok: true, status: 200, bytes: async () => Buffer.from(JSON.stringify(index)) }),
    });
    expect(online.cached).toBe(false);
    const offline = await loadMarketplaceIndex({
      registryUrl: "https://example.com/index.json",
      projectDir,
      fetchBytes: async () => {
        throw new Error("network down");
      },
    });
    expect(offline.cached).toBe(true);
    expect(latestEntries(offline.index)).toHaveLength(1);
  });

  it("gallery: missing registry is graceful, then cached index is labelled offline", async () => {
    const store = new LocalStore(tmpProject());
    const index = indexFor("c".repeat(64));
    // Registry repo does not exist yet (404) and no cache: empty
    // gallery + a plain problem, never a throw or a fake list.
    const missing = await pluginGallery(store, {
      registryUrl: "https://example.com/index.json",
      fetchBytes: async () => ({ ok: false, status: 404, bytes: async () => Buffer.from("Not Found") }),
    });
    expect(missing.entries).toEqual([]);
    expect(missing.cached).toBe(false);
    expect(missing.problems.join(" ")).toMatch(/Cannot fetch the extensions registry/);
    // Online once (cache written under the site root by default),
    // then offline: same entries, labelled cached.
    const online = await pluginGallery(store, {
      registryUrl: "https://example.com/index.json",
      fetchBytes: async () => ({ ok: true, status: 200, bytes: async () => Buffer.from(JSON.stringify(index)) }),
    });
    expect(online.cached).toBe(false);
    expect(online.entries).toHaveLength(1);
    const offline = await pluginGallery(store, {
      registryUrl: "https://example.com/index.json",
      fetchBytes: async () => {
        throw new Error("network down");
      },
    });
    expect(offline.cached).toBe(true);
    expect(offline.entries).toHaveLength(1);
    expect(offline.problems.join(" ")).toMatch(/last downloaded index/);
  });
});

describe("Studio API (spec 3.15)", () => {
  it("inspect → approve → install → list → uninstall over the API, CSRF enforced", async () => {
    const { EditorApi } = await import("../src/editor/api.js");
    const { totpCode } = await import("../src/editor/totp.js");
    const dir = tmpProject();
    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "test-dental",
      storeFor: (id) => (id === "test-dental" ? store : null),
      listSites: () => [{ id: "test-dental", name: "Test Dental" }],
      authStore: store,
    });
    const req = (method: string, pathName: string, body?: unknown, extra?: Record<string, unknown>) =>
      ({ method, path: pathName, headers: {}, body, secure: false, host: "localhost:4317", ...extra }) as never;
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    expect(setup.status).toBe(200);
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    expect(confirm.status).toBe(200);
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, pathName: string, body?: unknown, extra?: Record<string, unknown>) =>
      req(method, pathName, body, { headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" }, ...extra });

    const zip = writeZip(loadPackage(scaffoldTmp()).pkg!.files);

    // No CSRF → refused before anything else.
    const noCsrf = await api.handle(
      req("POST", "/api/site/test-dental/plugins/inspect", undefined, { headers: { cookie }, rawBody: zip }),
    );
    expect(noCsrf.status).toBe(403);

    const inspected = await api.handle(authed("POST", "/api/site/test-dental/plugins/inspect", undefined, { rawBody: zip }));
    expect(inspected.status).toBe(200);
    const inspection = (inspected.json as { inspection: { ok: boolean; permissionLines: string[] } }).inspection;
    expect(inspection.ok).toBe(true);
    expect(inspection.permissionLines.join(" ")).toContain("reviews");

    // Install without the approval header → refused, nothing installed.
    const unapproved = await api.handle(authed("POST", "/api/site/test-dental/plugins/install", undefined, { rawBody: zip }));
    expect(unapproved.status).not.toBe(200);
    expect(listPlugins(store)).toEqual([]);

    const installed = await api.handle(
      authed("POST", "/api/site/test-dental/plugins/install", undefined, {
        rawBody: zip,
        headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317", "x-kelik-approved": "true" },
      }),
    );
    expect(installed.status).toBe(200);
    expect(listPlugins(store)).toHaveLength(1);

    const listed = await api.handle(authed("GET", "/api/site/test-dental/plugins"));
    expect(listed.status).toBe(200);
    expect((listed.json as { installed: unknown[] }).installed).toHaveLength(1);

    const removed = await api.handle(
      authed("POST", "/api/site/test-dental/plugins/uninstall", { name: "smile-reviews", force: false, deleteData: true }),
    );
    expect(removed.status).toBe(200);
    expect(listPlugins(store)).toEqual([]);
  }, 30_000);
});

describe("bundled examples", () => {
  it("whatsapp-chat passes the gauntlet", () => {
    const report = testExtension(path.join(process.cwd(), "examples", "extensions", "whatsapp-chat"));
    expect(report.ok).toBe(true);
    expect(report.testPageOutput).toContain("https://wa.me/447700900123");
  });

  it("opening-hours passes the gauntlet", () => {
    const report = testExtension(path.join(process.cwd(), "examples", "extensions", "opening-hours"));
    expect(report.ok).toBe(true);
    expect(report.testPageOutput).toContain("Monday");
  });
});
