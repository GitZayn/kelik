/**
 * 3.20 Studio: form inbox (reply status, role-gated, honest
 * local vs live-backend labelling) + version history with
 * verify-gated one-click rollback. Pure models in
 * src/studio/inbox.ts + src/studio/versions.ts, wired into the
 * Studio "Inbox & versions" tab; the editor server enforces the
 * same rollback rule over its publish history.
 */

import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  enquiryCounts,
  enquirySourceLabel,
  fetchEnquiries,
  formInbox,
  normaliseEnquiry,
  setEnquiryStatus,
  siteForms,
  type FormEnquiry,
} from "../src/studio/inbox.js";
import {
  addVersion,
  createVersionSnapshot,
  listVersions,
  planRollback,
  versionLabel,
  type VersionSnapshot,
} from "../src/studio/versions.js";
import type { TeamMember } from "../src/shop.js";
import { EditorApi, type ApiRequest } from "../src/editor/api.js";
import { LocalStore } from "../src/editor/store.js";
import { totpCode } from "../src/editor/totp.js";

const owner: TeamMember = { email: "owner@studio.local", role: "owner", invitedBy: "", status: "active" };
const editor: TeamMember = { email: "editor@studio.local", role: "editor", invitedBy: "", status: "active" };
const viewer: TeamMember = { email: "viewer@studio.local", role: "viewer", invitedBy: "", status: "active" };

const app = readFileSync(new URL("../studio/app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../studio/index.html", import.meta.url), "utf8");

describe("form inbox model", () => {
  const rows: FormEnquiry[] = [
    normaliseEnquiry(
      { id: "e1", createdAt: "2026-12-10T09:00:00Z", name: "Priya Shah", email: "priya@example.co.uk", message: "Wedding bouquet quote please", status: "new" },
      "local",
    ),
    normaliseEnquiry(
      { id: "e2", created_at: "2026-12-11T09:00:00Z", Name: "Tom Reed", Email: "tom@example.co.uk", Phone: "07123 456789", Message: "Weekly subscription", status: "replied" },
      "backend",
    ),
    normaliseEnquiry({ id: "e3", createdAt: "2026-12-09T09:00:00Z", email: "a@b.co.uk", status: "bogus" }, "local"),
  ];

  it("normalises local + backend rows, unknown status becomes new", () => {
    expect(rows[1]?.name).toBe("Tom Reed");
    expect(rows[1]?.phone).toBe("07123 456789");
    expect(rows[1]?.source).toBe("backend");
    expect(rows[2]?.status).toBe("new");
    expect(rows[0]?.fields.message).toContain("Wedding");
  });

  it("lists newest first with status + search filters and counts", () => {
    expect(formInbox(rows).map((r) => r.id)).toEqual(["e2", "e1", "e3"]);
    expect(formInbox(rows, { status: "new" }).map((r) => r.id)).toEqual(["e1", "e3"]);
    expect(formInbox(rows, { query: "subscription" }).map((r) => r.id)).toEqual(["e2"]);
    expect(enquiryCounts(rows)).toEqual({ new: 2, replied: 1, done: 0 });
  });

  it("status changes are role-gated: viewer read-only, editor/owner allowed", () => {
    expect(() => setEnquiryStatus(rows, viewer, "e1", "replied")).toThrow(/read-only/);
    const next = setEnquiryStatus(rows, editor, "e1", "done", "2026-12-12T10:00:00Z");
    expect(next.find((r) => r.id === "e1")?.status).toBe("done");
    expect(next.find((r) => r.id === "e1")?.statusBy).toBe(editor.email);
    expect(rows.find((r) => r.id === "e1")?.status).toBe("new"); // input untouched
    expect(() => setEnquiryStatus(rows, owner, "missing", "done")).toThrow(/not found/);
  });

  it("labels local vs live backend honestly", () => {
    expect(enquirySourceLabel("local", 2)).toMatch(/this browser only/);
    expect(enquirySourceLabel("local", 2)).toMatch(/not to Kelik/);
    expect(enquirySourceLabel("backend", 1)).toMatch(/your own backend/);
    expect(enquirySourceLabel("backend", 1)).toMatch(/stores nothing centrally/);
  });

  it("inventories site forms from the compiler form model", () => {
    const forms = siteForms([
      {
        name: "Contact",
        source: `PAGE "Contact"\nHEAD\n    TITLE "Contact"\nEND HEAD\nBODY\n    H1 "Contact"\n    FORM "Enquiry"\n        ACTION "web3forms"\n        KEY "real-key-123"\n        INPUT\n            TYPE "EMAIL"\n            NAME "email"\n        END INPUT\n    END FORM\nEND BODY\nEND PAGE\n`,
      },
      {
        name: "Quote",
        source: `PAGE "Quote"\nHEAD\n    TITLE "Quote"\nEND HEAD\nDATA "enquiries" GITHUB "owner/repo"\n    FIELD "name" TEXT REQUIRED\nEND DATA\nBODY\n    H1 "Quote"\n    DATAFORM "enquiries"\n        TITLE "Send an enquiry"\n    END DATAFORM\n    FORM "Broken"\n        INPUT\n            TYPE "TEXT"\n            NAME "name"\n        END INPUT\n    END FORM\nEND BODY\nEND PAGE\n`,
      },
    ]);
    const web3 = forms.find((f) => f.web3forms);
    expect(web3?.configured).toBe(true);
    expect(web3?.note).toMatch(/cannot read Web3Forms submissions back/);
    const dataform = forms.find((f) => f.kind === "dataform");
    expect(dataform?.table).toBe("enquiries");
    const broken = forms.find((f) => !f.configured);
    expect(broken?.note).toMatch(/Not connected/);
  });

  it("fetches backend enquiries, refusing non-https and bad shapes", async () => {
    const okFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => [{ id: "b1", name: "Ana", email: "ana@example.co.uk", message: "Hi" }],
    });
    const loaded = await fetchEnquiries("https://example.co.uk/api/enquiries", okFetch);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.source).toBe("backend");
    await expect(fetchEnquiries("http://example.co.uk/api", okFetch)).rejects.toThrow(/https/);
    await expect(
      fetchEnquiries("https://example.co.uk/api", async () => ({ ok: false, status: 500, json: async () => ({}) })),
    ).rejects.toThrow(/500/);
    await expect(
      fetchEnquiries("https://example.co.uk/api", async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) })),
    ).rejects.toThrow(/did not return/);
  });
});

describe("version history model", () => {
  const pass = { ok: true, claimsPassed: 12, claimsTotal: 12, problems: [] };
  const fail = { ok: false, claimsPassed: 11, claimsTotal: 12, problems: ["index.kelik: proof claim failed"] };
  const page = { name: "Home", file: "index.kelik", path: "index.html", source: "PAGE \"Home\"\n" };
  const snap = (id: string, at: string): VersionSnapshot =>
    createVersionSnapshot(owner, {
      projectName: "Demo", pages: [page], files: {}, summary: `Publish ${id}`, verify: pass,
    }, at, id);

  it("snapshots on publish only when verify passes; viewer refused", () => {
    expect(snap("v1", "2026-12-10T09:00:00Z").verify.ok).toBe(true);
    expect(() =>
      createVersionSnapshot(owner, { projectName: "Demo", pages: [page], files: {}, summary: "x", verify: fail }),
    ).toThrow(/no snapshot taken/);
    expect(() =>
      createVersionSnapshot(viewer, { projectName: "Demo", pages: [page], files: {}, summary: "x", verify: pass }),
    ).toThrow(/read-only/);
  });

  it("lists newest first and caps history without dropping the latest", () => {
    let versions: VersionSnapshot[] = [];
    for (let i = 1; i <= 25; i += 1) {
      versions = addVersion(versions, snap(`v${i}`, `2026-12-${String(i).padStart(2, "0")}T09:00:00Z`));
    }
    expect(versions).toHaveLength(20);
    expect(listVersions(versions)[0]?.id).toBe("v25");
    expect(versionLabel(versions[0] as VersionSnapshot)).toMatch(/verify 12\/12/);
  });

  it("rollback restores only on verify PASS, else keeps current with a clear error", () => {
    const versions = [snap("v2", "2026-12-11T09:00:00Z"), snap("v1", "2026-12-10T09:00:00Z")];
    const good = planRollback(versions, editor, "v1", () => pass);
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.restored.id).toBe("v1");

    const bad = planRollback(versions, owner, "v1", () => fail);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error).toMatch(/current version is unchanged/);
      expect(bad.error).toMatch(/proof claim failed/);
    }

    const missing = planRollback(versions, owner, "nope", () => pass);
    expect(missing.ok).toBe(false);
    expect(() => planRollback(versions, viewer, "v1", () => pass)).toThrow(/read-only/);
  });
});

describe("studio wiring", () => {
  it("Inbox & versions tab is wired to both models", () => {
    expect(html).toContain('data-tab="inbox"');
    expect(html).toContain('id="tab-inbox"');
    for (const model of [
      "formInbox", "setEnquiryStatus", "fetchEnquiries", "siteForms",
      "createVersionSnapshot", "planRollback", "addVersion", "verifyPages",
      "Publish &amp; snapshot", "Roll back to this version",
    ]) {
      expect(app, model).toContain(model);
    }
  });
});

describe("editor rollback verify gate", () => {
  it("a version that no longer verifies keeps the current sources + dist", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "kelik-rollback-gate-"));
    mkdirSync(path.join(dir, "src"), { recursive: true });
    writeFileSync(path.join(dir, "kelik.json"), JSON.stringify({
      name: "demo", entry: "src/index.kelik", outDir: "dist", target: "html",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
    }, null, 2));
    const source = (price: string) =>
      `PAGE "Home"\nHEAD\n    TITLE "Demo — Home"\n    DESCRIPTION "Demo site."\nEND HEAD\nBODY\n    MAIN\n        SECTION\n            H1 "Demo"\n            P "One hour lesson: ${price}"\n        END SECTION\n    END MAIN\nEND BODY\nEND PAGE\n`;
    writeFileSync(path.join(dir, "src", "index.kelik"), source("£38"));

    const store = new LocalStore(dir);
    const api = new EditorApi({
      mode: "site",
      siteId: "demo",
      storeFor: (id) => (id === "demo" ? store : null),
      listSites: () => [{ id: "demo", name: "Demo" }],
      authStore: store,
    });
    const req = (method: string, pathName: string, body?: unknown, headers: Record<string, string> = {}): ApiRequest =>
      ({ method, path: pathName, headers, body, secure: false, host: "localhost:4317" });
    const setup = await api.handle(req("POST", "/api/auth/setup", { username: "owner", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }));
    const secret = (setup.json as { totpSecret: string }).totpSecret;
    const confirm = await api.handle(req("POST", "/api/auth/setup/confirm", { code: totpCode(secret) }));
    const cookie = (confirm.headers?.["set-cookie"] as string).split(";")[0] as string;
    const csrf = (confirm.json as { csrf: string }).csrf;
    const authed = (method: string, pathName: string, body?: unknown) =>
      req(method, pathName, body, { cookie, "x-kelik-csrf": csrf, origin: "http://localhost:4317" });

    const pub1 = await api.handle(authed("POST", "/api/site/demo/publish", { summary: "First" }));
    expect(pub1.status).toBe(200);
    const entry1 = (pub1.json as { entry: { id: string } }).entry;

    // Current version moves on; the old snapshot then breaks
    // (e.g. a compiler change makes it unverifiable).
    await store.writeSource("src/index.kelik", source("£42"));
    const pub2 = await api.handle(authed("POST", "/api/site/demo/publish", { summary: "Price rise" }));
    expect(pub2.status).toBe(200);
    const distBefore = readFileSync(path.join(dir, "dist", "index.html"), "utf8");
    expect(distBefore).toContain("£42");
    writeFileSync(
      path.join(dir, ".kelik-history", entry1.id, "sources", "src", "index.kelik"),
      'PAGE "Home"\nBODY\n    H1 "Broken"\n',
    );

    const rollback = await api.handle(authed("POST", "/api/site/demo/rollback", { id: entry1.id }));
    expect(rollback.status).toBe(422);
    expect((rollback.json as { message: string }).message).toMatch(/current version is unchanged/);
    // Current sources and published output are exactly as before.
    expect(store.files().read("src/index.kelik")).toContain("£42");
    expect(readFileSync(path.join(dir, "dist", "index.html"), "utf8")).toBe(distBefore);
    const history = await api.handle(authed("GET", "/api/site/demo/history"));
    expect((history.json as { history: unknown[] }).history).toHaveLength(2);
  });
});
