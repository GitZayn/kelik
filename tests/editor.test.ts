/**
 * Kelik Studio / Client Editor — functional tests (spec 3.11).
 * Edit→source mapping, DATA forms, publish gate, rollback,
 * site creation, and the GitHub-backed live store (fake fetch).
 */
import { describe, expect, it, beforeEach } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { MockGitHubStore } from "../src/editor/mock-store.js";
import { GitHubStore } from "../src/editor/github-store.js";
import { buildSiteModel } from "../src/editor/model.js";
import { applyTextEdit, applyRecordOp, applyBusinessEdit } from "../src/editor/edits.js";
import { buildSite } from "../src/editor/publish.js";
import { totpCode } from "../src/editor/totp.js";
import { startStudioServer } from "../src/editor/server.js";

const KELIK_JSON = {
  name: "demo-driving",
  entry: "src/index.kelik",
  outDir: "dist",
  target: "html",
  layouts: { main: "layouts/main.kelik" },
  tokens: { brand: "#0B57D0", ink: "#14213D", paper: "#FFFFFF" },
  admin: true,
  pages: [
    { file: "src/index.kelik", path: "index.html", label: "Home" },
    { file: "src/prices.kelik", path: "prices.html", label: "Prices" },
  ],
};

const LAYOUT = `LAYOUT "main"
HEAD
    TITLE "Demo"
END HEAD
BODY
    HEADER
        TEXT "Demo Driving School"
    END HEADER
    SLOT
    FOOTER
        TEXT "Call 07700 900123"
    END FOOTER
END BODY
END LAYOUT
`;

const INDEX = `PAGE "Home"
HEAD
    TITLE "Demo Driving School — Home"
    DESCRIPTION "Driving lessons in Luton."
END HEAD
LAYOUT "main"
BUSINESS
    TYPE "DrivingSchool"
    NAME "Demo Driving School"
    PHONE "07700 900123"
    EMAIL "hello@demo.example"
END BUSINESS
DATA "prices" GITHUB "demo/prices"
    FIELD "lesson" TEXT REQUIRED
    FIELD "price" MONEY REQUIRED
    FIELD "note" TEXT
    RECORD
        "lesson" "One hour lesson"
        "price" "38"
    END RECORD
    RECORD
        "lesson" "Ten hour block"
        "price" "350"
    END RECORD
END DATA
BODY
    MAIN
        SECTION
            H1 "Learn to drive in Luton"
            P "Patient lessons with a DVSA approved instructor."
            IMAGE
                SOURCE "assets/car.jpg"
                ALT "Our training car"
            END IMAGE
        END SECTION
        SECTION
            H2 "Prices"
            DATATABLE "prices"
        END SECTION
    END MAIN
END BODY
END PAGE
`;

const PRICES = `PAGE "Prices"
HEAD
    TITLE "Prices — Demo Driving School"
    DESCRIPTION "Lesson prices."
END HEAD
LAYOUT "main"
BUSINESS
    TYPE "DrivingSchool"
    NAME "Demo Driving School"
    PHONE "07700 900123"
END BUSINESS
BODY
    MAIN
        SECTION
            H1 "Lesson prices"
            P "One hour lesson: £38"
        END SECTION
    END MAIN
END BODY
END PAGE
`;

function makeProject(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-editor-test-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  mkdirSync(path.join(dir, "assets"), { recursive: true });
  writeFileSync(path.join(dir, "kelik.json"), JSON.stringify(KELIK_JSON, null, 2));
  writeFileSync(path.join(dir, "layouts", "main.kelik"), LAYOUT);
  writeFileSync(path.join(dir, "src", "index.kelik"), INDEX);
  writeFileSync(path.join(dir, "src", "prices.kelik"), PRICES);
  return dir;
}

function makeApi(dir: string): { api: EditorApi; store: LocalStore } {
  const store = new LocalStore(dir);
  const api = new EditorApi({
    mode: "site",
    siteId: "demo-driving",
    storeFor: (id) => (id === "demo-driving" ? store : null),
    listSites: () => [{ id: "demo-driving", name: "Demo Driving School" }],
    authStore: store,
  });
  return { api, store };
}

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return {
    method,
    path: pathName,
    headers: {},
    body,
    secure: false,
    host: "localhost:4317",
    ...extra,
  };
}

async function setupAndLogin(api: EditorApi): Promise<{ cookie: string; csrf: string; secret: string }> {
  const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
  expect(setup.status).toBe(200);
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  expect(confirm.status).toBe(200);
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  return { cookie, csrf, secret };
}

function authed(method: string, pathName: string, auth: { cookie: string; csrf: string }, body?: unknown): ApiRequest {
  return req(method, pathName, body, {
    headers: { cookie: auth.cookie, "x-kelik-csrf": auth.csrf, origin: "http://localhost:4317" },
  });
}

describe("editor model + edits", () => {
  it("builds a model with editables, DATA records, tokens and business", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const model = buildSiteModel(store.project(), store.files());
    expect(model.pages).toHaveLength(2);
    const home = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    expect(home.editables.some((e) => e.text === "Learn to drive in Luton")).toBe(true);
    expect(home.editables.some((e) => e.isImage && e.alt === "Our training car")).toBe(true);
    expect(model.tables).toHaveLength(1);
    expect(model.tables[0]?.records).toEqual([
      { lesson: "One hour lesson", price: "38" },
      { lesson: "Ten hour block", price: "350" },
    ]);
    expect(model.tokens.brand).toBe("#0B57D0");
    expect(model.business.props.PHONE).toBe("07700 900123");
  });

  it("text edit rewrites exactly the targeted source text", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const model = buildSiteModel(store.project(), store.files());
    const home = model.pages[0] as NonNullable<(typeof model.pages)[0]>;
    const h1 = home.editables.find((e) => e.text === "Learn to drive in Luton") as NonNullable<(typeof home.editables)[0]>;
    const source = store.files().read("src/index.kelik") as string;
    const next = applyTextEdit(source, { section: h1.section, path: h1.path, value: "Learn to drive in Dunstable" });
    expect(next).toContain("Learn to drive in Dunstable");
    expect(next).not.toContain("Learn to drive in Luton");
    expect(next).toContain("Patient lessons with a DVSA approved instructor.");
  });

  it("DATA record ops add/update/remove with typed validation", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const source = store.files().read("src/index.kelik") as string;
    const added = applyRecordOp(source, "prices", { op: "add", values: { lesson: "Mock test", price: "60" } });
    expect(added).toContain("Mock test");
    expect(() =>
      applyRecordOp(source, "prices", { op: "add", values: { lesson: "X", price: "abc" } }),
    ).toThrow(/needs a number like 38/);
    expect(() =>
      applyRecordOp(source, "prices", { op: "add", values: { lesson: "", price: "10" } }),
    ).toThrow(/needs a value/);
    const removed = applyRecordOp(added, "prices", { op: "remove", index: 0 });
    expect(removed).not.toContain("One hour lesson");
  });

  it("business edit updates the BUSINESS block", () => {
    const next = applyBusinessEdit(INDEX, "PHONE", "07123 456789");
    expect(next).toContain('PHONE "07123 456789"');
    expect(() => applyBusinessEdit(INDEX, "EMAIL", "not-an-email")).toThrow(/email/);
  });
});

describe("editor publish pipeline", () => {
  it("builds + verifies the fixture site", () => {
    const dir = makeProject();
    const store = new LocalStore(dir);
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    expect(Object.keys(result.files).sort()).toEqual(["index.html", "prices.html", "prices/index.html"]);
    expect(result.claimsPassed).toBe(result.claimsTotal);
    expect(result.claimsTotal).toBeGreaterThan(0);
  });

  it("publish writes dist + admin + headers, rollback restores byte-identical output", async () => {
    const dir = makeProject();
    const { api } = makeApi(dir);
    const auth = await setupAndLogin(api);

    const pub1 = await api.handle(authed("POST", "/api/site/demo-driving/publish", auth, { summary: "First" }));
    expect(pub1.status).toBe(200);
    const distV1 = readFileSync(path.join(dir, "dist", "prices", "index.html"), "utf8");
    expect(distV1).toContain("£38");
    expect(existsSync(path.join(dir, "dist", "admin", "index.html"))).toBe(true);
    expect(existsSync(path.join(dir, "dist", "admin", "config.json"))).toBe(true);
    expect(readFileSync(path.join(dir, "dist", "_headers"), "utf8")).toContain("Content-Security-Policy");
    expect(existsSync(path.join(dir, "dist", ".well-known", "security.txt"))).toBe(true);
    const entry1 = (pub1.json as { entry: { id: string } }).entry;

    // Edit the price text, publish v2.
    const modelRes = await api.handle(authed("GET", "/api/site/demo-driving/model", auth));
    const model = (modelRes.json as { model: { pages: { path: string; file: string; editables: { section: number; path: string; text: string }[] }[] } }).model;
    const prices = model.pages.find((p) => p.path === "prices.html") as NonNullable<(typeof model.pages)[0]>;
    const priceText = prices.editables.find((e) => e.text.includes("£38")) as NonNullable<(typeof prices.editables)[0]>;
    const edit = await api.handle(authed("POST", "/api/site/demo-driving/edit", auth, {
      file: prices.file, section: priceText.section, path: priceText.path, value: "One hour lesson: £42",
    }));
    expect(edit.status).toBe(200);
    const pub2 = await api.handle(authed("POST", "/api/site/demo-driving/publish", auth, { summary: "Price rise" }));
    expect(pub2.status).toBe(200);
    expect(readFileSync(path.join(dir, "dist", "prices", "index.html"), "utf8")).toContain("£42");

    // Rollback to v1: dist must be byte-identical to v1.
    const rollback = await api.handle(authed("POST", "/api/site/demo-driving/rollback", auth, { id: entry1.id }));
    expect(rollback.status).toBe(200);
    expect(readFileSync(path.join(dir, "dist", "prices", "index.html"), "utf8")).toBe(distV1);

    const history = await api.handle(authed("GET", "/api/site/demo-driving/history", auth));
    expect((history.json as { history: unknown[] }).history).toHaveLength(3);
  });

  it("publish gate blocks a broken source and leaves dist untouched", async () => {
    const dir = makeProject();
    const { api, store } = makeApi(dir);
    const auth = await setupAndLogin(api);
    await api.handle(authed("POST", "/api/site/demo-driving/publish", auth, { summary: "First" }));
    const before = readFileSync(path.join(dir, "dist", "index.html"), "utf8");
    // Corrupt the source directly (simulates a hostile/broken edit).
    const source = store.files().read("src/index.kelik") as string;
    await store.writeSource("src/index.kelik", source.replace('H1 "Learn to drive in Luton"', 'H1 "Learn" WIDTH "full"'));
    const blocked = await api.handle(authed("POST", "/api/site/demo-driving/publish", auth, { summary: "Broken" }));
    expect(blocked.status).toBe(422);
    expect((blocked.json as { problems: { plain: string }[] }).problems.length).toBeGreaterThan(0);
    expect(readFileSync(path.join(dir, "dist", "index.html"), "utf8")).toBe(before);
  });
});

describe("mock GitHub live store", () => {
  it("publishes commits and rolls back", async () => {
    const dir = makeProject();
    const store = new MockGitHubStore(dir);
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const entry = await store.publish(result, "owner", "First live publish");
    expect(existsSync(path.join(dir, "dist", "index.html"))).toBe(true);
    expect(existsSync(path.join(dir, ".kelik-history", `${entry.id}.json`))).toBe(true);
    const history = await store.history();
    expect(history).toHaveLength(1);
    await store.restoreSources(entry.id);
    expect(await store.hasDraftChanges()).toBe(true);
  });
});

describe("GitHubStore (fake fetch)", () => {
  it("publishes via blobs→tree→commit→ref and commits nothing on verify failure", async () => {
    const dir = makeProject();
    const local = new LocalStore(dir);
    const calls: string[] = [];
    const files = new Map<string, string>();
    for (const rel of ["kelik.json", "src/index.kelik", "src/prices.kelik", "layouts/main.kelik"]) {
      files.set(rel, local.files().read(rel) as string);
    }
    const fakeFetch = (async (url: string, init?: { method?: string; body?: string }) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url.replace("https://api.github.com", "")}`);
      const json = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
      if (url.includes("/git/trees/") && method === "GET") {
        return json({ tree: [...files.keys()].map((p, i) => ({ path: p, type: "blob", sha: `sha${i}` })) });
      }
      if (url.includes("/git/blobs/")) {
        const sha = url.split("/").pop() as string;
        const idx = Number(sha.replace("sha", ""));
        const content = [...files.values()][idx] as string;
        return json({ content: Buffer.from(content).toString("base64"), encoding: "base64" });
      }
      if (url.endsWith("/git/blobs")) return json({ sha: "newblob" });
      if (url.includes("/git/ref/heads/")) return json({ object: { sha: "basecommit" } });
      if (url.includes("/git/commits/basecommit")) return json({ tree: { sha: "basetree" } });
      if (url.endsWith("/git/trees")) return json({ sha: "newtree" });
      if (url.endsWith("/git/commits")) return json({ sha: "newcommit" });
      if (url.includes("/git/refs/heads/")) return json({});
      return { ok: false, status: 404, json: async () => ({}) };
    }) as typeof fetch;

    const store = new GitHubStore({ owner: "o", repo: "r", branch: "main", token: "test-token", fetchFn: fakeFetch });
    await store.preload();
    const result = buildSite(store.project(), store.files());
    expect(result.ok).toBe(true);
    const entry = await store.publish(result, "owner", "Live publish");
    expect(entry.summary).toBe("Live publish");
    expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/git/commits"))).toBe(true);
    expect(calls.some((c) => c.startsWith("PATCH"))).toBe(true);

    // Verify failure: buildSite returns ok:false → publish refuses.
    await store.writeSource("src/index.kelik", "PAGE \"x\"\nBODY\n SECTION\n  H1 \"x\" WIDTH \"full\"\n END SECTION\nEND BODY\nEND PAGE\n");
    const bad = buildSite(store.project(), store.files());
    expect(bad.ok).toBe(false);
    await expect(store.publish(bad, "owner", "bad")).rejects.toThrow(/cannot be published/);
  });
});

describe("studio server (HTTP)", () => {
  it("serves UI + API, creates a site from a brief, publishes it", async () => {
    const workspace = mkdtempSync(path.join(tmpdir(), "kelik-studio-test-"));
    const studio = await startStudioServer(workspace, { port: 0 });
    try {
      const base = studio.url;
      const ui = await fetch(`${base}/`);
      expect(ui.status).toBe(200);
      expect(ui.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect(ui.headers.get("x-robots-tag")).toContain("noindex");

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

      const setup = await call("/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } });
      const secret = setup.totpSecret as string;
      const confirm = await call("/api/auth/setup/confirm", { code: totpCode(secret) });
      csrf = confirm.csrf as string;
      expect(confirm.ok).toBe(true);

      const created = await call("/api/sites/create", {
        brief: {
          name: "Bright Smiles Dental",
          type: "generic-business",
          tagline: "Gentle dentistry in Leeds",
          contact: { phone: "0113 496 0000", email: "hello@brightsmiles.example" },
          location: { city: "Leeds", areas: ["Leeds", "Harrogate"] },
          services: [{ name: "Check-up", price: "£45" }],
          brand: { primary: "#0B6E4F" },
        },
      });
      expect(created.ok).toBe(true);
      const siteId = created.id as string;
      expect(existsSync(path.join(workspace, siteId, "kelik.json"))).toBe(true);
      const config = JSON.parse(readFileSync(path.join(workspace, siteId, "kelik.json"), "utf8")) as { admin?: boolean };
      expect(config.admin).toBe(true);

      const published = await call(`/api/site/${siteId}/publish`, { summary: "First publish" });
      expect(published.ok).toBe(true);
      expect(existsSync(path.join(workspace, siteId, "dist", "index.html"))).toBe(true);
      expect(existsSync(path.join(workspace, siteId, "dist", "admin", "index.html"))).toBe(true);
    } finally {
      await studio.close();
    }
  });
});
