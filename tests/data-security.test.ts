/**
 * Kelik Data security audit (3.3 hardening) — adversarial tests.
 *
 * Each test maps to a finding in docs/SECURITY-AUDIT-3.3.md:
 * AAD binding, IV uniqueness, key separation, parser hardening
 * (prototype pollution, malformed files, size caps), revision
 * merge under clock skew, tombstones, visibility re-checks,
 * rate-limit typing, large-file guards, PR races, password
 * policy/verifier, and XSS-inert rendering guarantees.
 */

import { describe, it, expect } from "vitest";
import {
  checkVerifier,
  decryptFieldAny,
  deriveDataKey,
  deriveDataKeys,
  encryptField,
  encryptFieldV2,
  generateSealKeypair,
  makeVerifier,
  passwordPolicyError,
  rotateRecordKeys,
  sealField,
  unsealField,
  PBKDF2_ITERATIONS_V2,
  type FieldContext,
} from "../src/data/crypto.js";
import {
  compareRecords,
  DataParseError,
  isMalformedProtectedValue,
  mergeRecords,
  mergeRecordsDetailed,
  parseTableFile,
  parseTableFileDetailed,
  sanitizeRecord,
  tombstoneRecord,
  visibleRecords,
  type DataRecord,
  type DataTableSchema,
} from "../src/data/schema.js";
import { GitHubClient, GitHubError, createSubmissionPr, writeTableFile } from "../src/data/github.js";
import { buildDataRuntime } from "../src/data/runtime.js";
import { compile } from "../src/compiler.js";
import { verifyDocument } from "../src/verify.js";
import { startMockGitHub } from "./mock-github.js";

const REPO = "GitZayn/kelik-demo-orders";
const TABLE: DataTableSchema = {
  name: "orders",
  repo: REPO,
  visibility: "private",
  submit: "pr",
  fields: [
    { name: "name", type: "TEXT", private: true, required: true },
    { name: "phone", type: "TEL", private: true, required: false },
    { name: "item", type: "TEXT", private: false, required: false },
  ],
};

function ctx(recordId: string, field: string, table = "orders", repo = REPO): FieldContext {
  return { repo, table, recordId, field };
}

function record(id: string, updated: string, fields: Record<string, unknown>, rev = 0): DataRecord {
  return { id, created: "2026-12-10T00:00:00.000Z", updated, rev, fields };
}

describe("format v2 encryption (audit E1–E5)", () => {
  it("uses PBKDF2 600000 for v2 keys", () => {
    expect(PBKDF2_ITERATIONS_V2).toBe(600000);
  });

  it("round-trips and binds ciphertext to repo/table/record/field (AAD)", async () => {
    const keys = await deriveDataKeys("correct horse battery", REPO);
    const sealed = await encryptFieldV2(keys, ctx("r1", "phone"), "07700900123");
    expect(sealed.v).toBe(2);
    expect(await decryptFieldAny(keys, ctx("r1", "phone"), sealed)).toBe("07700900123");
    // Swapped into another field, record, table or repo: must fail.
    await expect(decryptFieldAny(keys, ctx("r1", "name"), sealed)).rejects.toThrow();
    await expect(decryptFieldAny(keys, ctx("r2", "phone"), sealed)).rejects.toThrow();
    await expect(decryptFieldAny(keys, ctx("r1", "phone", "bookings"), sealed)).rejects.toThrow();
    const otherRepoKeys = await deriveDataKeys("correct horse battery", "GitZayn/other");
    await expect(decryptFieldAny(otherRepoKeys, ctx("r1", "phone", "orders", "GitZayn/other"), sealed)).rejects.toThrow();
  });

  it("never reuses an IV across 1000 encryptions", async () => {
    const keys = await deriveDataKeys("correct horse battery", REPO);
    const ivs = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const sealed = await encryptFieldV2(keys, ctx("r1", "phone"), `value-${i}`);
      ivs.add(sealed.iv);
    }
    expect(ivs.size).toBe(1000);
  });

  it("pads plaintext so ciphertext length leaks less", async () => {
    const keys = await deriveDataKeys("correct horse battery", REPO);
    const short = await encryptFieldV2(keys, ctx("r1", "name"), "Al");
    const longer = await encryptFieldV2(keys, ctx("r1", "name"), "Alexander Hamilton");
    // Both pad into the same 32-byte bucket (+16-byte GCM tag).
    expect(Buffer.from(short.ct, "base64")).toHaveLength(Buffer.from(longer.ct, "base64").length);
  });

  it("separates keys by purpose: the token key cannot open field ciphertext", async () => {
    const keys = await deriveDataKeys("correct horse battery", REPO);
    const sealed = await encryptFieldV2(keys, ctx("r1", "phone"), "07700900123");
    const { webcrypto } = await import("node:crypto");
    await expect(
      webcrypto.subtle.decrypt(
        { name: "AES-GCM", iv: Buffer.from(sealed.iv, "base64") },
        keys.tokenKey as never,
        Buffer.from(sealed.ct, "base64"),
      ),
    ).rejects.toThrow();
  });

  it("still decrypts legacy v1 values and upgrades them on rotation", async () => {
    const legacyKey = await deriveDataKey("correct horse battery", REPO);
    const v1 = await encryptField(legacyKey, "Legacy Person");
    const keys = await deriveDataKeys("correct horse battery", REPO);
    expect(await decryptFieldAny(keys, ctx("r9", "name"), v1)).toBe("Legacy Person");
    const rec = record("r9", "2026-12-10T00:00:00.000Z", { name: v1, item: "Sofa" }, 3);
    const { record: rotated, rotated: count } = await rotateRecordKeys(TABLE, rec, keys, keys);
    expect(count).toBe(1);
    const upgraded = rotated.fields.name as { v?: number };
    expect(upgraded.v).toBe(2);
    expect(await decryptFieldAny(keys, ctx("r9", "name"), rotated.fields.name as never)).toBe("Legacy Person");
  });

  it("sealed v2 values are AAD-bound; v1 sealed values still open", async () => {
    const pair = await generateSealKeypair();
    const v2 = await sealField(pair.publicKey, REPO, "07700900123", ctx("r1", "phone"));
    expect(v2.v).toBe(2);
    expect(await unsealField(pair.privateKey, REPO, v2, ctx("r1", "phone"))).toBe("07700900123");
    await expect(unsealField(pair.privateKey, REPO, v2, ctx("r1", "name"))).rejects.toThrow();
    await expect(unsealField(pair.privateKey, REPO, v2)).rejects.toThrow();
    const v1 = await sealField(pair.publicKey, REPO, "07700900123");
    expect(v1.v).toBeUndefined();
    expect(await unsealField(pair.privateKey, REPO, v1, ctx("r1", "phone"))).toBe("07700900123");
  });

  it("verifier proves the password and rejects a wrong one", async () => {
    const keys = await deriveDataKeys("correct horse battery", REPO);
    const verifier = await makeVerifier(keys);
    expect(await checkVerifier(keys, verifier)).toBe(true);
    const wrong = await deriveDataKeys("wrong horse battery", REPO);
    expect(await checkVerifier(wrong, verifier)).toBe(false);
  });

  it("password policy gates weak new passwords", () => {
    expect(passwordPolicyError("short")).toMatch(/at least 10/);
    expect(passwordPolicyError("aaaaaaaaaa")).toMatch(/repeated/);
    expect(passwordPolicyError("password123")).toMatch(/common-password/);
    expect(passwordPolicyError("correct horse battery")).toBeNull();
  });

  it("malformed protected values are recognised and never treated as plaintext", () => {
    expect(isMalformedProtectedValue({ k: "aes-gcm", iv: "x", ct: "y" })).toBe(true);
    expect(isMalformedProtectedValue({ k: "aes-gcm", v: 3, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAA" })).toBe(true);
    expect(isMalformedProtectedValue({ k: "sealed", epk: "bogus", iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAA" })).toBe(true);
    expect(isMalformedProtectedValue("plain")).toBe(false);
  });
});

describe("hardened parsing (audit G3/G4)", () => {
  it("fails closed on malformed JSON instead of reading as empty", () => {
    expect(() => parseTableFile("{not json", "orders", TABLE)).toThrow(DataParseError);
    expect(() => parseTableFile("[1,2,3]", "orders", TABLE)).toThrow(DataParseError);
    expect(() => parseTableFile('{"kelikData":99,"records":[]}', "orders", TABLE)).toThrow(DataParseError);
  });

  it("refuses oversized table files", () => {
    const big = `{"kelikData":1,"records":[],"pad":"${"x".repeat(4_100_000)}"}`;
    expect(() => parseTableFile(big, "orders", TABLE)).toThrow(/refusing to load it/);
  });

  it("drops __proto__ and other reserved keys without polluting prototypes", () => {
    const text = JSON.stringify({
      kelikData: 1,
      table: "orders",
      records: [
        {
          id: "r1",
          created: "2026-12-10T00:00:00.000Z",
          updated: "2026-12-10T00:00:00.000Z",
          fields: JSON.parse('{"__proto__":{"polluted":true},"constructor":"x","item":"Sofa","unknown_field":"drop me"}'),
        },
      ],
    });
    const parsed = parseTableFileDetailed(text, "orders", TABLE);
    expect(parsed.file.records).toHaveLength(1);
    expect(parsed.file.records[0]?.fields).toEqual({ item: "Sofa" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("drops records with inert-id violations, non-scalar values and fake ciphertext", () => {
    const good = record("ok-1", "2026-12-10T00:00:00.000Z", { item: "Sofa" });
    const badId = { ...good, id: "../evil" };
    const badValue = record("ok-2", "2026-12-10T00:00:00.000Z", { item: { nested: true } });
    const fakeCipher = record("ok-3", "2026-12-10T00:00:00.000Z", { name: { k: "aes-gcm", iv: "x", ct: "y" } });
    const cipherInPlain = record("ok-4", "2026-12-10T00:00:00.000Z", {
      item: { k: "aes-gcm", iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAA" },
    });
    expect(sanitizeRecord(badId, TABLE)).toBeNull();
    expect(sanitizeRecord(badValue, TABLE)).toBeNull();
    expect(sanitizeRecord(fakeCipher, TABLE)).toBeNull();
    expect(sanitizeRecord(cipherInPlain, TABLE)).toBeNull();
    expect(sanitizeRecord(good, TABLE)).not.toBeNull();
  });

  it("fuzz: malformed shapes never crash the parser", () => {
    const shapes: unknown[] = [
      null, 42, "text", [], { records: "nope" }, { records: [null, 1, "x", [], {}] },
      { records: [{ id: 7, fields: {} }] }, { records: [{ id: "a", fields: [] }] },
      { records: [{ id: "a", fields: { item: ["x"] } }] },
      { records: [{ id: "a", rev: "NaN", fields: { item: 5 } }] },
      { records: [{ id: "a", rev: -3, deleted: "yes", fields: { item: true } }] },
    ];
    for (const shape of shapes) {
      const text = JSON.stringify(shape);
      try {
        const parsed = parseTableFileDetailed(text, "orders", TABLE);
        expect(Array.isArray(parsed.file.records)).toBe(true);
      } catch (err) {
        expect(err).toBeInstanceOf(DataParseError);
      }
    }
  });
});

describe("revision merge + tombstones (audit C1/C2)", () => {
  it("higher rev wins even when the losing clock is ahead (clock skew)", () => {
    const skewed = record("r1", "2027-01-01T00:00:00.000Z", { item: "skewed clock edit" }, 2);
    const newer = record("r1", "2026-12-10T00:00:00.000Z", { item: "real newer edit" }, 3);
    expect(compareRecords(newer, skewed)).toBeGreaterThan(0);
    const merged = mergeRecords([skewed], [newer]);
    expect(merged[0]?.fields.item).toBe("real newer edit");
  });

  it("same-rev conflicts resolve deterministically in both orders and are reported", () => {
    const a = record("r1", "2026-12-10T01:00:00.000Z", { item: "edit A" }, 2);
    const b = record("r1", "2026-12-10T01:00:00.000Z", { item: "edit B" }, 2);
    const ab = mergeRecordsDetailed([a], [b]);
    const ba = mergeRecordsDetailed([b], [a]);
    expect(ab.records[0]?.fields.item).toBe(ba.records[0]?.fields.item);
    expect(ab.conflicts).toHaveLength(1);
    expect(ba.conflicts).toHaveLength(1);
  });

  it("concurrent edits to different records both survive", () => {
    const base = [record("r1", "2026-12-10T00:00:00.000Z", { item: "Sofa" }, 1)];
    const mine = [...base, record("r2", "2026-12-10T01:00:00.000Z", { item: "Chair" }, 1)];
    const theirs = [...base, record("r3", "2026-12-10T01:00:00.000Z", { item: "Bed" }, 1)];
    const merged = mergeRecords(mine, theirs);
    expect(visibleRecords(merged).map((r) => r.id)).toEqual(["r1", "r2", "r3"]);
  });

  it("a tombstone beats an older edit; a newer edit resurrects", () => {
    const original = record("r1", "2026-12-10T00:00:00.000Z", { item: "Sofa" }, 1);
    const tomb = tombstoneRecord(original, "2026-12-10T02:00:00.000Z");
    const staleEdit = record("r1", "2026-12-10T03:00:00.000Z", { item: "edited offline" }, 1);
    const merged = mergeRecords([tomb], [staleEdit]);
    expect(merged[0]?.deleted).toBe(true);
    expect(visibleRecords(merged)).toHaveLength(0);
    const resurrect = record("r1", "2026-12-10T04:00:00.000Z", { item: "back again" }, 3);
    const merged2 = mergeRecords(merged, [resurrect]);
    expect(visibleRecords(merged2)[0]?.fields.item).toBe("back again");
    // Tombstones carry no values.
    expect(tomb.fields).toEqual({});
  });
});

describe("GitHub write guards (audit G1/G2/G4, C3)", () => {
  it("refuses to write PRIVATE data after the repo flips public (TOCTOU)", async () => {
    const mock = await startMockGitHub();
    try {
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("kelik-demo-orders", { private: true });
      await writeTableFile(client, TABLE, [], "init");
      const repo = mock.repos.get(REPO);
      if (!repo) throw new Error("mock repo missing");
      repo.private = false;
      await expect(writeTableFile(client, TABLE, [record("r1", "2026-12-10T00:00:00.000Z", { item: "Sofa" })], "add"))
        .rejects.toThrow(/public but table/);
      await expect(createSubmissionPr(client, TABLE, record("r2", "2026-12-10T00:00:00.000Z", { item: "Bed" })))
        .rejects.toThrow(/public but table/);
    } finally {
      await mock.close();
    }
  });

  it("types rate-limit responses and carries the retry delay", async () => {
    const fetchFn = (async () =>
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "retry-after": "17", "content-type": "application/json" },
      })) as typeof fetch;
    const client = new GitHubClient({ token: "t", apiBase: "https://api.github.test", fetchFn });
    const err = await client.getRepo("o", "r").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).rateLimited).toBe(true);
    expect((err as GitHubError).retryAfterSec).toBe(17);
  });

  it("refuses files the Contents API cannot return inline (no silent empty)", async () => {
    const fetchFn = (async () =>
      new Response(JSON.stringify({ content: "", sha: "abc", encoding: "none", size: 2_000_000 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    const client = new GitHubClient({ token: "t", apiBase: "https://api.github.test", fetchFn });
    await expect(client.getFile("o", "r", "data/orders.json")).rejects.toThrow(/too large/);
  });

  it("returns the existing PR when creation races (422)", async () => {
    const calls: string[] = [];
    const fetchFn = (async (url: string | URL, init?: RequestInit) => {
      const path = String(url);
      calls.push(`${init?.method ?? "GET"} ${path}`);
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (path.endsWith("/repos/o/r")) return json(200, { full_name: "o/r", private: true, default_branch: "main" });
      if (path.includes("/git/ref/heads/main")) return json(200, { object: { sha: "base1" } });
      if (path.endsWith("/git/refs")) return json(422, { message: "Reference already exists" });
      if (path.includes("/contents/") && (init?.method ?? "GET") === "GET")
        return json(200, { content: Buffer.from('{"kelikData":1,"table":"orders","records":[]}').toString("base64"), sha: "s1", encoding: "base64", size: 40 });
      if (path.includes("/contents/")) return json(200, { content: { sha: "s2" } });
      if (path.endsWith("/pulls") && init?.method === "POST") return json(422, { message: "A pull request already exists" });
      if (path.includes("/pulls?head=")) return json(200, [{ number: 7, html_url: "https://github.com/o/r/pull/7" }]);
      return json(404, { message: "Not Found" });
    }) as typeof fetch;
    const client = new GitHubClient({ token: "t", apiBase: "https://api.github.test", fetchFn });
    const table: DataTableSchema = { ...TABLE, repo: "o/r" };
    const pr = await createSubmissionPr(client, table, record("sub9", "2026-12-10T00:00:00.000Z", { item: "Bed" }, 1));
    expect(pr.number).toBe(7);
    expect(calls.some((c) => c.includes("/pulls?head="))).toBe(true);
  });
});

describe("runtime rendering safety (audit T1/XSS)", () => {
  it("the generated runtime renders record text without innerHTML", () => {
    const runtime = buildDataRuntime();
    expect(runtime).not.toMatch(/innerHTML\s*=/);
    expect(runtime).toContain("textContent");
    expect(runtime).toContain("600000");
    expect(runtime).toContain("kelik-field-v2");
  });

  it("compiled data pages verify, and verify rejects an innerHTML sink", () => {
    const source = `PAGE "Orders"
HEAD
    TITLE "Orders"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "item" TEXT
END DATA
BODY
    DATATABLE "orders"
        TITLE "Orders"
        EDITABLE TRUE
    END DATATABLE
END BODY
END PAGE`;
    const result = compile(source);
    expect(result.output).toBeTruthy();
    const report = verifyDocument(result.output as string);
    expect(report.claims.find((c) => c.name === "data-encryption")?.ok).toBe(true);
    const poisoned = (result.output as string).replace(
      'cell.textContent = text;',
      'cell.innerHTML = text;',
    );
    const poisonedReport = verifyDocument(poisoned);
    expect(poisonedReport.claims.find((c) => c.name === "data-encryption")?.ok).toBe(false);
  });

  it("SEALKEY pin compiles into the config; a malformed pin is KL3056", () => {
    const pin = Buffer.alloc(32, 7).toString("base64");
    const good = compile(`PAGE "Orders"
HEAD
    TITLE "Orders"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    SEALKEY "${pin}"
    FIELD "name" TEXT PRIVATE REQUIRED
END DATA
BODY
    DATAFORM "orders"
        SUBMIT "pr"
    END DATAFORM
END BODY
END PAGE`);
    expect(good.output).toContain(pin);
    const bad = compile(`PAGE "Orders"
HEAD
    TITLE "Orders"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "owner/repo"
    SEALKEY "not-a-key"
    FIELD "name" TEXT PRIVATE REQUIRED
END DATA
BODY
    DATAFORM "orders"
        SUBMIT "pr"
    END DATAFORM
END BODY
END PAGE`);
    expect(bad.diagnostics.some((d) => d.code === "KL3056")).toBe(true);
  });
});
