/**
 * Create is optional (Zain, 2026-12-13: "create website required
 * nahi, log apni theme bana sakty hain"): nothing is required to
 * create a website, blank/theme starts exist, a created site
 * opens in Edit/Themes, and the database never gates the editor.
 */
import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { generateSite, validateBrief } from "../src/engine/index.js";
import { startStudioServer } from "../src/editor/server.js";
import { totpCode } from "../src/editor/totp.js";

describe("brief defaults: nothing required", () => {
  it("{} is a valid brief with My Website / generic-business defaults", () => {
    const result = validateBrief({});
    expect(result.ok).toBe(true);
    expect(result.brief?.name).toBe("My Website");
    expect(result.brief?.type).toBe("generic-business");
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("blank strings and null containers are absent, not errors", () => {
    const result = validateBrief({
      name: "  ",
      type: "",
      tagline: "",
      tone: "",
      contact: { phone: "", email: null, whatsapp: "" },
      location: { city: "", areas: ["", " "] },
      services: [{ name: "", price: "£10" }],
      photos: [{ src: "", alt: "" }],
      reviews: [{ author: "", text: "" }],
      brand: null,
      pages: [],
    });
    expect(result.ok).toBe(true);
    expect(result.brief?.name).toBe("My Website");
    expect(result.brief?.type).toBe("generic-business");
    expect(result.brief?.services).toEqual([]);
    expect(result.brief?.pages).toBeUndefined();
  });

  it("format errors only for typed-wrong values", () => {
    for (const bad of [
      { name: 123 },
      { type: "spaceship" },
      { contact: { email: "not-an-email" } },
      { brand: { primary: "green" } },
      { services: "lots" },
      { pages: "moon" },
      { pages: [123] },
    ]) {
      expect(validateBrief(bad).ok).toBe(false);
    }
    // Custom page slugs are valid (arbitrary page lists, Apex fix):
    // "moon" is a custom page, not a format error.
    const custom = validateBrief({ pages: ["home", "moon"] });
    expect(custom.ok).toBe(true);
    expect(custom.brief?.pages).toContain("moon");
  });

  it("generateSite({}) builds the full default site; pages:[home] is the blank site", () => {
    const full = generateSite({});
    expect(full.ok).toBe(true);
    expect(full.pages.length).toBeGreaterThan(1);
    expect(full.files["kelik.json"]).toContain("my-website");

    const blank = generateSite({ pages: ["home"] });
    expect(blank.ok).toBe(true);
    expect(blank.pages.map((p) => p.path)).toEqual(["index.html"]);
    for (const file of ["kelik.json", "index.kelik", "layouts/main.kelik", "styles.kelik"]) {
      expect(blank.files[file]).toBeTypeOf("string");
    }
  });
});

describe("POST /api/sites/create: {}, {brief:{}}, {blank:true}", () => {
  it("all succeed, blank is a minimal admin site, typed-wrong still fails", async () => {
    const workspace = mkdtempSync(path.join(tmpdir(), "kelik-create-optional-"));
    const studio = await startStudioServer(workspace, { port: 0 });
    try {
      const base = studio.url;
      let cookie = "";
      let csrf = "";
      const call = async (p: string, body?: unknown) => {
        const res = await fetch(`${base}${p}`, {
          method: body === undefined ? "GET" : "POST",
          headers: {
            ...(body !== undefined ? { "content-type": "application/json" } : {}),
            ...(cookie ? { cookie } : {}),
            ...(csrf ? { "x-kelik-csrf": csrf } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const setCookie = res.headers.get("set-cookie");
        if (setCookie) cookie = setCookie.split(";")[0] as string;
        return res.json() as Promise<Record<string, unknown>>;
      };

      const setup = await call("/api/auth/setup", {
        username: "owner",
        password: "velvet compass harvest 42",
        database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
      });
      const confirm = await call("/api/auth/setup/confirm", { code: totpCode(setup.totpSecret as string) });
      csrf = confirm.csrf as string;
      expect(confirm.ok).toBe(true);

      const empty = await call("/api/sites/create", {});
      expect(empty.ok).toBe(true);
      expect(empty.id).toBe("my-website");
      expect(empty.name).toBe("My Website");

      const emptyBrief = await call("/api/sites/create", { brief: {} });
      expect(emptyBrief.ok).toBe(true);
      expect(emptyBrief.id).toBe("my-website-2");

      const blank = await call("/api/sites/create", { blank: true });
      expect(blank.ok).toBe(true);
      expect(blank.blank).toBe(true);
      const blankId = blank.id as string;
      for (const file of ["kelik.json", "index.kelik", "layouts/main.kelik", "styles.kelik"]) {
        expect(existsSync(path.join(workspace, blankId, file))).toBe(true);
      }
      const config = JSON.parse(
        readFileSync(path.join(workspace, blankId, "kelik.json"), "utf8"),
      ) as { admin?: boolean; pages?: unknown[] };
      expect(config.admin).toBe(true);
      expect(config.pages).toHaveLength(1);

      const wrong = await call("/api/sites/create", { brief: { name: 123 } });
      expect(wrong.ok).toBe(false);
    } finally {
      await studio.close();
    }
  });
});

describe("editor UI: three entry cards, created site opens, no database gate", () => {
  const admin = readFileSync(new URL("../editor/ui/admin.js", import.meta.url), "utf8");

  it("Create / empty My Sites / onboarding share the three cards", () => {
    expect(admin).toContain("function renderCreateOptions(holder, opts)");
    expect(admin).toContain('"Answer questions"');
    expect(admin).toContain('"Start blank"');
    expect(admin).toContain('"Build my theme"');
    expect(admin).toContain('body: { blank: true }');
    // All three surfaces use the component.
    expect(admin.match(/renderCreateOptions\(/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("created site opens in Edit (Themes for theme card) with a success notice", () => {
    expect(admin).toContain("function openCreatedSite(result, targetView)");
    expect(admin).toContain('state.view = targetView === "themes" ? "themes" : "edit"');
    expect(admin).toContain("Website created");
    expect(admin).not.toContain('state.view = databaseSetupRequired() ? "database" : "edit"');
  });

  it("database is install-time only, never asked after opening", () => {
    expect(admin).not.toContain("function databaseSetupBanner()");
    expect(admin).not.toContain("Database setup (optional)");
    expect(admin).not.toContain('["sites", "create", "database"].indexOf(state.view)');
    expect(admin).not.toContain("Please give the business a name.");
  });

  it("current site persists across reloads", () => {
    expect(admin).toContain('localStorage.setItem(SITE_ID_KEY, id)');
    expect(admin).toContain("storedSiteId()");
    expect(admin).not.toContain("state.siteId = state.sites[0].id");
  });
});

describe("hosted Studio brief landing", () => {
  it("name is not required and blank/theme starts exist", () => {
    const index = readFileSync(new URL("../studio/index.html", import.meta.url), "utf8");
    expect(index).not.toContain('name="name" type="text" required');
    const app = readFileSync(new URL("../studio/app.js", import.meta.url), "utf8");
    expect(app).toContain('"Start blank"');
    expect(app).toContain('"Build my theme"');
    expect(app).toContain("function applyGeneratedSite(brief, target)");
  });
});
