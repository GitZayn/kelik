/**
 * Hosted-born screens in the editor Studio (parity lock):
 * Forms, SEO, Data tables, Site health, Diagnostics, QA,
 * Deploy plan and Source run on the same pure models as hosted,
 * server-side via /parity/tools + parity ops. No dead nav entries.
 */
import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

const KELIK_JSON = {
  name: "tools-demo",
  entry: "src/index.kelik",
  outDir: "dist",
  target: "html",
  layouts: { main: "layouts/main.kelik" },
  tokens: { brand: "#0B57D0", ink: "#14213D", paper: "#FFFFFF" },
  admin: true,
  pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
};
const LAYOUT = `LAYOUT "main"\nHEAD\n    TITLE "Demo"\nEND HEAD\nBODY\n    HEADER\n        TEXT "Demo"\n    END HEADER\n    SLOT\n    FOOTER\n        TEXT "Call us"\n    END FOOTER\nEND BODY\nEND LAYOUT\n`;
const INDEX = `PAGE "Home"\nHEAD\n    TITLE "Demo — Home"\n    DESCRIPTION "Lessons."\nEND HEAD\nLAYOUT "main"\nBODY\n    MAIN\n        SECTION\n            H1 "Learn to drive"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`;

function req(method: string, pathName: string, body?: unknown, extra?: Partial<ApiRequest>): ApiRequest {
  return {
    method, path: pathName, headers: { host: "localhost:4317" },
    body: body ?? {}, secure: false, host: "localhost:4317", ...extra,
  };
}

async function setupStudio() {
  const dir = mkdtempSync(path.join(tmpdir(), "kelik-tools-"));
  mkdirSync(path.join(dir, "src"), { recursive: true });
  mkdirSync(path.join(dir, "layouts"), { recursive: true });
  writeFileSync(path.join(dir, "kelik.json"), JSON.stringify(KELIK_JSON, null, 2));
  writeFileSync(path.join(dir, "layouts/main.kelik"), LAYOUT);
  writeFileSync(path.join(dir, "src/index.kelik"), INDEX);
  const store = new LocalStore(dir);
  const api = new EditorApi({
    storeFor: (id) => (id === "main" ? store : null),
    listSites: () => [{ id: "main", name: "tools-demo" }],
    mode: "studio",
    authStore: store,
  });
  const setup = await api.handle(req("POST", "/api/auth/setup", {
    username: "admin",
    password: "velvet compass harvest 42",
    database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true },
  }));
  const secret = (setup.json as { totpSecret: string }).totpSecret;
  const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
  const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
  const csrf = (confirm.json as { csrf: string }).csrf;
  const authed = (method: string, p: string, body?: unknown) =>
    api.handle(req(method, p, body, {
      headers: { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317", host: "localhost:4317" },
    }));
  const op = (body: Record<string, unknown>) => authed("POST", "/api/site/main/parity/op", body);
  return { dir, store, api, authed, op };
}

type Tools = {
  pages: { name: string; file: string; source: string }[];
  seo: { origin: string; report: { score: number; pages: { title: string }[] }; sitemap: string };
  forms: { def: { title: string; fields: { name: string }[] }; errors: string[]; source: string };
  health: { report: { score: number | null; checks: unknown[] } };
  diagnostics: { items: unknown[] }[];
  qa: { checks: { status: string; label: string }[] }[];
  deploy: Record<string, { steps: string[]; files: Record<string, string> }>;
  dataTables: { tables: unknown[] }[];
};

describe("hosted-born screens in editor Studio (tools parity)", () => {
  it("tools bundle carries every screen's real model output", async () => {
    const { authed } = await setupStudio();
    const res = await authed("GET", "/api/site/main/parity/tools");
    expect(res.status).toBe(200);
    const tools = (res.json as { tools: Tools }).tools;
    expect(tools.pages).toHaveLength(1);
    expect(tools.seo.report.pages[0]?.title).toContain("Demo");
    expect(tools.forms.def.fields.map((f) => f.name)).toEqual(["Name", "Email", "Message"]);
    expect(tools.forms.source).toContain("FORM");
    expect(tools.health.report.checks.length).toBeGreaterThan(5);
    expect(tools.diagnostics[0]?.items).toEqual([]);
    expect(tools.qa[0]?.checks.some((c) => c.label.includes("Proof record"))).toBe(true);
    expect(tools.deploy.vercel?.steps.length).toBeGreaterThan(2);
    expect(Object.keys(tools.deploy.vercel?.files ?? {})).toContain("vercel.json");
    expect(tools.dataTables[0]?.tables).toEqual([]);
  });

  it("SEO origin + save + canonical fill write through to page source", async () => {
    const { dir, op } = await setupStudio();
    const origin = await op({ op: "seo-origin", origin: "https://example.co.uk" });
    expect((origin.json as { tools: Tools }).tools.seo.sitemap).toContain("example.co.uk");
    const saved = await op({
      op: "seo-save", file: "src/index.kelik",
      edit: {
        title: "Driving lessons in Leeds", description: "Pass first time.",
        canonical: "", ogImage: "", robots: "",
      },
    });
    expect((saved.json as { ok: boolean }).ok).toBe(true);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8")).toContain("Driving lessons in Leeds");
    const filled = await op({ op: "seo-fill-canonicals" });
    expect((filled.json as { ok: boolean }).ok).toBe(true);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8")).toContain("https://example.co.uk/");
  });

  it("form insert lands on the page; test submission lands in the local inbox", async () => {
    const { dir, authed, op } = await setupStudio();
    const inserted = await op({ op: "form-insert", file: "src/index.kelik" });
    expect((inserted.json as { ok: boolean }).ok).toBe(true);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8")).toContain("FORM");
    const test = await op({
      op: "form-test",
      values: { Name: "Sam", Email: "sam@example.co.uk", Message: "Hello, I want lessons." },
    });
    const json = test.json as { ok: boolean; verdict: string; stored: boolean };
    expect(json.ok).toBe(true);
    expect(json.verdict).not.toBe("spam");
    expect(json.stored).toBe(true);
    const inbox = await authed("GET", "/api/site/main/inbox");
    const enquiries = (inbox.json as { enquiries: { name?: string }[] }).enquiries;
    expect(enquiries.length).toBeGreaterThan(0);
  });

  it("Web3Forms key never lands in project files; insert carries it as public KEY", async () => {
    const { dir, op } = await setupStudio();
    const saved = await op({
      op: "form-def",
      def: {
        title: "Contact us", action: "web3forms", key: "secret-session-key-123",
        submitLabel: "Send",
        fields: [{ name: "Name", type: "text", required: true }],
      },
    });
    const tools = (saved.json as { tools: Tools & { forms: { def: { key?: string } } } }).tools;
    expect(tools.forms.def.key).toBeUndefined();
    expect(readFileSync(path.join(dir, "kelik.json"), "utf8")).not.toContain("secret-session-key-123");
    const inserted = await op({
      op: "form-insert", file: "src/index.kelik", key: "secret-session-key-123",
    });
    expect((inserted.json as { ok: boolean }).ok).toBe(true);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8"))
      .toContain('KEY "secret-session-key-123"');
    expect(readFileSync(path.join(dir, "kelik.json"), "utf8")).not.toContain("secret-session-key-123");
  });

  it("health facts, deploy files and source compile gate", async () => {
    const { dir, op } = await setupStudio();
    const health = await op({
      op: "health-facts",
      facts: {
        domain: "example.co.uk", httpsOk: true, sslExpiresAt: null,
        wwwRedirectOk: true, databaseLastOkAt: null, lastBackupAt: null,
        sitemapReady: true, accountsWithoutMfa: 0,
      },
    });
    expect((health.json as { tools: Tools }).tools.health.report.score).not.toBeNull();

    const deploy = await op({ op: "deploy-add-files", target: "vercel" });
    expect((deploy.json as { added: string[] }).added).toContain("vercel.json");
    expect(existsSync(path.join(dir, "vercel.json"))).toBe(true);
    const pages = await op({ op: "deploy-add-files", target: "github-pages" });
    const added = (pages.json as { added: string[] }).added;
    expect(added.some((f) => f.startsWith(".github/workflows/"))).toBe(true);
    for (const file of added) expect(existsSync(path.join(dir, file))).toBe(true);

    const broken = await op({
      op: "source-save", file: "src/index.kelik", source: "PAGE \"Home\"\nBODY\n",
    });
    expect((broken.json as { ok: boolean }).ok).toBe(false);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8")).toContain("Learn to drive");

    const good = await op({
      op: "source-save", file: "src/index.kelik",
      source: INDEX.replace("Learn to drive", "Learn to drive with us"),
    });
    expect((good.json as { ok: boolean }).ok).toBe(true);
    expect(readFileSync(path.join(dir, "src/index.kelik"), "utf8")).toContain("Learn to drive with us");
  });
});
