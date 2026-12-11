/**
 * Kelik Data sealed submissions: PR-mode PRIVATE fields are sealed
 * to the owner's X25519 key (ephemeral ECDH + HKDF + AES-GCM) so
 * a submission branch never carries plaintext. Covers the crypto
 * round-trip, fail-closed behaviour, schema handling, the PR
 * payload guarantee, and the `kelik db` seal lifecycle.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.js";
import {
  decryptField,
  decryptFieldAny,
  deriveDataKey,
  deriveDataKeys,
  deriveSealPublicKey,
  encryptField,
  generateSealKeypair,
  sealField,
  sealRecordValues,
  unsealField,
  unsealRecord,
  x25519Available,
} from "../src/data/crypto.js";
import { GitHubClient, createSubmissionPr, writeTableFile } from "../src/data/github.js";
import {
  countSealedPending,
  countUnsealed,
  isAesGcmValue,
  isEncryptedValue,
  isSealedValue,
  isValidSealKey,
  parseTableFile,
  schemaFileJson,
  schemaSealKey,
  validateRecordValues,
  type DataRecord,
  type DataTableSchema,
} from "../src/data/schema.js";
import { getSealKeyPair } from "../src/data/secrets.js";
import { buildDataRuntime } from "../src/data/runtime.js";
import { startMockGitHub, type MockGitHub } from "./mock-github.js";

const REPO = "GitZayn/kelik-demo-orders";
const SECRET_NAME = "TOPSECRET-NAME-12345";
// Distinctive canary for plaintext-leak greps; valid TEL format
// since 3.10 runtime validation rejects letters in phone fields.
const SECRET_PHONE = "+44 7700 900123";

const TABLE: DataTableSchema = {
  name: "orders",
  repo: REPO,
  visibility: "private",
  submit: "pr",
  fields: [
    { name: "name", type: "TEXT", private: true, required: true },
    { name: "phone", type: "TEL", private: true, required: false },
    { name: "email", type: "EMAIL", private: true, required: false },
    { name: "item", type: "TEXT", private: false, required: false },
  ],
};

function sealedRecord(fields: Record<string, unknown>): DataRecord {
  return { id: "r1", created: "2026-12-10T00:00:00.000Z", updated: "2026-12-10T00:00:00.000Z", fields };
}

describe("sealed-box crypto (Node WebCrypto)", () => {
  it("X25519 is available in this runtime", async () => {
    expect(await x25519Available()).toBe(true);
  });

  it("generates a keypair whose public half derives from the private half", async () => {
    const pair = await generateSealKeypair();
    expect(isValidSealKey(pair.publicKey)).toBe(true);
    expect(isValidSealKey(pair.privateKey)).toBe(true);
    expect(Buffer.from(pair.publicKey, "base64")).toHaveLength(32);
    expect(await deriveSealPublicKey(pair.privateKey)).toBe(pair.publicKey);
  });

  it("seal → unseal round-trips and hides the plaintext", async () => {
    const pair = await generateSealKeypair();
    const sealed = await sealField(pair.publicKey, REPO, SECRET_NAME);
    expect(sealed.k).toBe("sealed");
    expect(isValidSealKey(sealed.epk)).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain(SECRET_NAME);
    expect(await unsealField(pair.privateKey, REPO, sealed)).toBe(SECRET_NAME);
  });

  it("uses a fresh ephemeral key and IV per value", async () => {
    const pair = await generateSealKeypair();
    const a = await sealField(pair.publicKey, REPO, "same value");
    const b = await sealField(pair.publicKey, REPO, "same value");
    expect(a.epk).not.toBe(b.epk);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("rejects tampered ciphertext, epk and iv", async () => {
    const pair = await generateSealKeypair();
    const sealed = await sealField(pair.publicKey, REPO, SECRET_NAME);
    const flip = (b64: string): string => {
      const bytes = Buffer.from(b64, "base64");
      bytes[0] = (bytes[0] as number) ^ 1;
      return bytes.toString("base64");
    };
    await expect(unsealField(pair.privateKey, REPO, { ...sealed, ct: flip(sealed.ct) })).rejects.toThrow();
    await expect(unsealField(pair.privateKey, REPO, { ...sealed, epk: flip(sealed.epk) })).rejects.toThrow();
    await expect(unsealField(pair.privateKey, REPO, { ...sealed, iv: flip(sealed.iv) })).rejects.toThrow();
  });

  it("fails closed with the wrong seal private key or repository", async () => {
    const pair = await generateSealKeypair();
    const other = await generateSealKeypair();
    const sealed = await sealField(pair.publicKey, REPO, SECRET_NAME);
    await expect(unsealField(other.privateKey, REPO, sealed)).rejects.toThrow();
    await expect(unsealField(pair.privateKey, "GitZayn/other-repo", sealed)).rejects.toThrow();
    await expect(unsealField("not-a-key", REPO, sealed)).rejects.toThrow();
  });

  it("wrong password fails closed on aes-gcm values; sealed values refuse password decryption", async () => {
    const key = await deriveDataKey("correct horse", REPO);
    const encrypted = await encryptField(key, SECRET_NAME);
    const wrong = await deriveDataKey("wrong horse", REPO);
    await expect(decryptField(wrong, encrypted)).rejects.toThrow();

    const pair = await generateSealKeypair();
    const sealed = await sealField(pair.publicKey, REPO, SECRET_NAME);
    await expect(decryptField(key, sealed)).rejects.toThrow(/sealed/);
  });

  it("unsealRecord converts sealed + legacy plaintext to password encryption, failing closed", async () => {
    const pair = await generateSealKeypair();
    const other = await generateSealKeypair();
    const key = await deriveDataKey("owner password", REPO);
    const fields = await sealRecordValues(
      TABLE,
      { name: SECRET_NAME, phone: SECRET_PHONE, item: "Sofa" },
      pair.publicKey,
    );
    fields.phone = "legacy-plaintext";
    const result = await unsealRecord(TABLE, sealedRecord(fields), pair.privateKey, key);
    expect(result.unsealed).toBe(1);
    expect(result.encryptedPlaintext).toBe(1);
    expect(isAesGcmValue(result.record.fields.name)).toBe(true);
    expect(await decryptField(key, result.record.fields.name as never)).toBe(SECRET_NAME);
    expect(await decryptField(key, result.record.fields.phone as never)).toBe("legacy-plaintext");
    expect(result.record.fields.item).toBe("Sofa");

    const sealedFields = await sealRecordValues(TABLE, { name: SECRET_NAME }, pair.publicKey);
    await expect(unsealRecord(TABLE, sealedRecord(sealedFields), other.privateKey, key)).rejects.toThrow();
  });

  it("sealRecordValues refuses PRIVATE values without a valid seal key", async () => {
    await expect(sealRecordValues(TABLE, { name: SECRET_NAME }, null)).rejects.toThrow(/Refusing/);
    await expect(sealRecordValues(TABLE, { name: SECRET_NAME }, "bogus")).rejects.toThrow(/Refusing/);
    // No PRIVATE values → no seal key needed.
    const fields = await sealRecordValues(TABLE, { item: "Chair" }, null);
    expect(fields).toMatchObject({ item: "Chair", name: "" });
  });
});

describe("sealed values in the schema model", () => {
  it("validation accepts sealed values (required + format checks skip ciphertext)", async () => {
    const pair = await generateSealKeypair();
    const sealedEmail = await sealField(pair.publicKey, REPO, "aisha@example.co.uk");
    const sealedName = await sealField(pair.publicKey, REPO, SECRET_NAME);
    expect(validateRecordValues(TABLE, { name: sealedName, email: sealedEmail })).toEqual([]);
    // Plaintext still validated.
    expect(validateRecordValues(TABLE, { name: "x", email: "not-an-email" })).toHaveLength(1);
    expect(validateRecordValues(TABLE, {})).toContain("Name is required");
  });

  it("counts sealed as sealed (not plaintext) and tracks sealed-pending", async () => {
    const pair = await generateSealKeypair();
    const sealedFields = await sealRecordValues(TABLE, { name: SECRET_NAME }, pair.publicKey);
    const records = [
      sealedRecord(sealedFields),
      { ...sealedRecord({ name: "plaintext" }), id: "r2" },
      { ...sealedRecord({ item: "Sofa" }), id: "r3" },
    ];
    expect(countUnsealed(TABLE, records)).toBe(1);
    expect(countSealedPending(TABLE, records)).toBe(1);
    expect(isEncryptedValue(sealedFields.name)).toBe(true);
    expect(isSealedValue(sealedFields.name)).toBe(true);
    expect(isAesGcmValue(sealedFields.name)).toBe(false);
  });

  it("schema.json publishes sealKey beside the tables; hash input excludes it", async () => {
    const pair = await generateSealKeypair();
    const withKey = schemaFileJson([TABLE], pair.publicKey);
    expect(schemaSealKey(withKey)).toBe(pair.publicKey);
    expect(JSON.parse(withKey).tables.orders.fields).toHaveLength(4);
    expect(schemaSealKey(schemaFileJson([TABLE]))).toBeNull();
    expect(schemaSealKey("not json")).toBeNull();
  });
});

describe("sealed PR submissions (mock GitHub)", () => {
  it("branch payload and PR text contain no plaintext PRIVATE substring", async () => {
    const mock = await startMockGitHub();
    try {
      const pair = await generateSealKeypair();
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("kelik-demo-orders", { private: true });
      await client.putFile("GitZayn", "kelik-demo-orders", "schema.json", schemaFileJson([TABLE], pair.publicKey), "schema");
      await writeTableFile(client, TABLE, [], "init");

      const fields = await sealRecordValues(
        TABLE,
        { name: SECRET_NAME, phone: SECRET_PHONE, item: "Sofa" },
        pair.publicKey,
      );
      const pr = await createSubmissionPr(client, TABLE, sealedRecord(fields));
      expect(pr.number).toBe(1);

      const repo = mock.repos.get(REPO);
      const branchFile = repo?.branches.get(pr.branch)?.get("data/orders.json");
      const branchText = branchFile?.text ?? "";
      expect(branchText).not.toContain(SECRET_NAME);
      expect(branchText).not.toContain(SECRET_PHONE);
      expect(branchText).not.toContain("TOPSECRET");
      const stored = parseTableFile(branchText, "orders").records[0];
      expect(isSealedValue(stored?.fields.name)).toBe(true);
      expect(isSealedValue(stored?.fields.phone)).toBe(true);
      expect(stored?.fields.item).toBe("Sofa");
      expect(JSON.stringify(repo?.pulls)).not.toContain(SECRET_NAME);
      expect(repo?.pulls[0]?.body).toContain("sealed to the owner's seal key");

      // The owner can open exactly what landed on the branch.
      const key = await deriveDataKey("owner password", REPO);
      const unsealed = await unsealRecord(TABLE, stored as DataRecord, pair.privateKey, key);
      expect(await decryptField(key, unsealed.record.fields.name as never)).toBe(SECRET_NAME);
    } finally {
      await mock.close();
    }
  });

  it("refuses to open a PR carrying plaintext PRIVATE values", async () => {
    const mock = await startMockGitHub();
    try {
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("kelik-demo-orders", { private: true });
      await writeTableFile(client, TABLE, [], "init");
      await expect(
        createSubmissionPr(client, TABLE, sealedRecord({ name: SECRET_NAME, item: "Sofa" })),
      ).rejects.toThrow(/plaintext/);
      expect(mock.repos.get(REPO)?.pulls).toHaveLength(0);
    } finally {
      await mock.close();
    }
  });
});

describe("browser runtime sealing", () => {
  it("runtime parses and carries the sealed-box format + fallback refusal", () => {
    const js = buildDataRuntime();
    expect(() => new Function(js)).not.toThrow();
    // Format markers shared with src/data/crypto.ts.
    for (const marker of ["X25519", "kelik-seal:", "kelik-sealed-field", "HKDF", "Seal key (owner, optional)"]) {
      expect(js).toContain(marker);
    }
    // Feature-detect + honest refusal, never a plaintext fallback.
    expect(js).toContain('generateKey({ name: "X25519" }');
    expect(js).toContain("never sent unsealed");
    // The old plaintext window is gone.
    expect(js).not.toContain("arrive unsealed");
    expect(js).not.toContain("record.fields[f.name] = values[f.name]");
  });
});

describe("browser runtime ↔ Node interop (executed runtime string)", () => {
  it("PR submit seals in the runtime; owner unlock with seal key unseals and re-encrypts", async () => {
    const mock = await startMockGitHub();
    const pair = await generateSealKeypair();
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    await client.createRepo("kelik-demo-orders", { private: true });
    await client.putFile("GitZayn", "kelik-demo-orders", "schema.json", schemaFileJson([TABLE], pair.publicKey), "schema");
    await writeTableFile(client, TABLE, [], "init");

    // Minimal DOM/localStorage stubs: enough for the runtime to
    // boot, sign in and submit through its public API.
    class StubEl {
      className = "";
      textContent = "";
      children: unknown[] = [];
      attrs = new Map<string, string>();
      style: Record<string, string> = {};
      classList = { contains: () => false };
      parentNode: StubEl | null = null;
      constructor(public tag: string) {}
      setAttribute(name: string, value: string): void {
        this.attrs.set(name, value);
      }
      getAttribute(name: string): string | null {
        return this.attrs.get(name) ?? null;
      }
      addEventListener(): void {}
      appendChild(child: unknown): unknown {
        this.children.push(child);
        return child;
      }
      insertBefore(child: unknown): unknown {
        this.children.push(child);
        return child;
      }
      querySelector(selector: string): StubEl | null {
        if (selector === ".kd-status") return statusEl;
        if (selector === "form.kd-form") return formEl;
        return null;
      }
      querySelectorAll(): StubEl[] {
        return [];
      }
      remove(): void {}
      reset(): void {}
      focus(): void {}
    }
    const statusEl = new StubEl("p");
    const formEl = new StubEl("form");
    const panel = new StubEl("section");
    panel.setAttribute("data-kelik-table", "orders");
    panel.setAttribute("data-kelik-view", "form");
    panel.setAttribute("data-kelik-submit", "pr");

    const config = { v: 1, account: false, tables: [TABLE] };
    const storage = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    const saved = { document: g.document, window: g.window, localStorage: g.localStorage };
    g.window = g;
    g.KELIK_DATA_API = mock.base;
    g.localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    };
    g.document = {
      getElementById: (id: string) =>
        id === "kelik-data-config" ? { textContent: JSON.stringify(config) } : null,
      querySelectorAll: (selector: string) => (selector === "[data-kelik-table]" ? [panel] : []),
      createElement: (tag: string) => new StubEl(tag),
      createTextNode: (text: string) => ({ textContent: text }),
    };
    try {
      new Function(buildDataRuntime())();
      const api = g.KelikData as {
        ready: Promise<boolean>;
        unlock: (pw: string, token: string | null, sealKey?: string | null) => Promise<{ sealedPending: number }>;
        submitForm: (table: string, values: Record<string, string>) => Promise<{ number: number }>;
        getRecords: (table: string) => Promise<{ fields: Record<string, unknown> }[]>;
        refresh: () => Promise<void>;
        lock: () => void;
      };
      await api.ready;
      await api.unlock("owner password", "test-token");
      const pr = await api.submitForm("orders", { name: SECRET_NAME, phone: SECRET_PHONE, item: "Sofa" });
      expect(pr.number).toBe(1);

      const repo = mock.repos.get(REPO);
      const branch = [...(repo?.branches.keys() ?? [])].find((b) => b.startsWith("kelik-submit/")) as string;
      const payload = repo?.branches.get(branch)?.get("data/orders.json")?.text ?? "";
      expect(payload).not.toContain(SECRET_NAME);
      expect(payload).not.toContain(SECRET_PHONE);
      const sealedStored = parseTableFile(payload, "orders").records[0];
      expect(isSealedValue(sealedStored?.fields.name)).toBe(true);
      expect((sealedStored?.fields.name as { v?: number }).v).toBe(2);
      // Node opens exactly what the browser runtime sealed (v2: AAD-bound).
      expect(
        await unsealField(pair.privateKey, REPO, sealedStored?.fields.name as never, {
          repo: REPO,
          table: "orders",
          recordId: sealedStored?.id ?? "",
          field: "name",
        }),
      ).toBe(SECRET_NAME);

      // Owner merges, then signs in with the seal key: the
      // runtime unseals + re-encrypts under the password key.
      await fetch(`${mock.base}/repos/GitZayn/kelik-demo-orders/pulls/1/merge`, {
        method: "PUT",
        headers: { Authorization: "Bearer test-token" },
      });
      api.lock();
      const unlocked = await api.unlock("owner password", "test-token", pair.privateKey);
      expect(unlocked.sealedPending).toBe(0);
      const mainText = (await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json"))?.text ?? "";
      expect(mainText).not.toContain(SECRET_NAME);
      const converted = parseTableFile(mainText, "orders").records[0];
      expect(isAesGcmValue(converted?.fields.name)).toBe(true);
      const keys = await deriveDataKeys("owner password", REPO);
      expect(
        await decryptFieldAny(keys, { repo: REPO, table: "orders", recordId: converted?.id ?? "", field: "name" }, converted?.fields.name as never),
      ).toBe(SECRET_NAME);
      const visible = await api.getRecords("orders");
      expect(visible[0]?.fields.name).toBe(SECRET_NAME);
    } finally {
      g.document = saved.document;
      g.window = saved.window;
      g.localStorage = saved.localStorage;
      delete g.KelikData;
      delete g.KELIK_DATA_API;
      await mock.close();
    }
  });
});

/* ---------------- CLI lifecycle ---------------- */

const SOURCE = `PAGE "Orders"
HEAD
    TITLE "Kelik Orders"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "GitZayn/kelik-demo-orders"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "phone" TEL PRIVATE
    FIELD "item" TEXT
    REPO "private"
    SUBMIT "pr"
END DATA
BODY
    H1 "Kelik Orders"
    DATATABLE "orders"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        SUBMIT "pr"
    END DATAFORM
END BODY
END PAGE
`;

let dir: string;
let originalCwd: string;
let mock: MockGitHub;
let stdoutText: string;
let stderrText: string;
const originalWrite = process.stdout.write.bind(process.stdout);
const originalErrWrite = process.stderr.write.bind(process.stderr);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "kelik-seal-"));
  originalCwd = process.cwd();
  process.chdir(dir);
  mock = await startMockGitHub();
  process.env.KELIK_GITHUB_TOKEN = "test-token";
  process.env.KELIK_GITHUB_API = mock.base;
  stdoutText = "";
  stderrText = "";
  process.stdout.write = ((chunk: string) => {
    stdoutText += chunk;
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string) => {
    stderrText += chunk;
    return true;
  }) as typeof process.stderr.write;
  writeFileSync(join(dir, "main.kelik"), SOURCE, "utf8");
});

afterEach(async () => {
  process.stdout.write = originalWrite;
  process.stderr.write = originalErrWrite;
  process.chdir(originalCwd);
  delete process.env.KELIK_GITHUB_TOKEN;
  delete process.env.KELIK_GITHUB_API;
  delete process.env.KELIK_DATA_PASSWORD;
  delete process.env.KELIK_SEAL_KEY;
  await mock.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("kelik db seal lifecycle", () => {
  it("db create publishes sealKey and keeps the private key out of every repo payload", async () => {
    expect(await main(["db", "create", "orders", "--json"])).toBe(0);
    const created = JSON.parse(stdoutText) as { sealKey: string; sealPrivateKeyStored: string };
    expect(isValidSealKey(created.sealKey)).toBe(true);

    const pair = getSealKeyPair(dir, REPO);
    expect(pair?.publicKey).toBe(created.sealKey);
    expect(existsSync(join(dir, ".kelik-secrets.json"))).toBe(true);
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toContain(".kelik-secrets.json");
    expect(readFileSync(join(dir, "kelik.json"), "utf8")).not.toContain(pair?.privateKey as string);

    const repo = mock.repos.get(REPO);
    const schema = repo?.branches.get("main")?.get("schema.json");
    expect(schemaSealKey(schema?.text ?? "")).toBe(created.sealKey);
    // The private key appears in NO file on any branch.
    for (const branch of repo?.branches.values() ?? []) {
      for (const file of branch.values()) {
        expect(file.text).not.toContain(pair?.privateKey as string);
      }
    }

    // Idempotent: a second create reuses the same keypair.
    stdoutText = "";
    expect(await main(["db", "create", "orders", "--json"])).toBe(0);
    expect((JSON.parse(stdoutText) as { sealKey: string }).sealKey).toBe(created.sealKey);
    expect(getSealKeyPair(dir, REPO)?.privateKey).toBe(pair?.privateKey);
  });

  it("status reports sealKey presence and sealed-pending counts", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const pair = getSealKeyPair(dir, REPO) as { publicKey: string; privateKey: string };
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const fields = await sealRecordValues(TABLE, { name: SECRET_NAME, item: "Sofa" }, pair.publicKey);
    await writeTableFile(client, TABLE, [sealedRecord(fields)], "seed sealed");

    stdoutText = "";
    expect(await main(["db", "status", "--json"])).toBe(0);
    const status = JSON.parse(stdoutText) as {
      sealKeyPresent: boolean;
      sealPrivateKeyLocal: boolean;
      tables: { sealedPending: number; unsealedPrivate: number }[];
    };
    expect(status.sealKeyPresent).toBe(true);
    expect(status.sealPrivateKeyLocal).toBe(true);
    expect(status.tables[0]).toMatchObject({ sealedPending: 1, unsealedPrivate: 0 });
  });

  it("db unseal converts sealed submissions to password encryption", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const pair = getSealKeyPair(dir, REPO) as { publicKey: string; privateKey: string };
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const fields = await sealRecordValues(
      TABLE,
      { name: SECRET_NAME, phone: SECRET_PHONE, item: "Sofa" },
      pair.publicKey,
    );
    await writeTableFile(client, TABLE, [sealedRecord(fields)], "seed sealed");

    process.env.KELIK_DATA_PASSWORD = "owner password";
    stdoutText = "";
    expect(await main(["db", "unseal", "--json"])).toBe(0);
    const report = JSON.parse(stdoutText) as { totalUnsealed: number; ok: boolean };
    expect(report).toMatchObject({ totalUnsealed: 2, ok: true });

    const stored = parseTableFile(
      (await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json"))?.text ?? "",
      "orders",
    ).records[0];
    expect(isAesGcmValue(stored?.fields.name)).toBe(true);
    // Unseal now writes format v2 (AAD-bound, PBKDF2-600k keys).
    expect((stored?.fields.name as { v?: number }).v).toBe(2);
    const keys = await deriveDataKeys("owner password", REPO);
    expect(
      await decryptFieldAny(keys, { repo: REPO, table: "orders", recordId: stored?.id ?? "", field: "name" }, stored?.fields.name as never),
    ).toBe(SECRET_NAME);
    expect(
      await decryptFieldAny(keys, { repo: REPO, table: "orders", recordId: stored?.id ?? "", field: "phone" }, stored?.fields.phone as never),
    ).toBe(SECRET_PHONE);

    stdoutText = "";
    expect(await main(["db", "status", "--json"])).toBe(0);
    expect((JSON.parse(stdoutText) as { tables: { sealedPending: number }[] }).tables[0]?.sealedPending).toBe(0);
  });

  it("db unseal fails closed on a wrong seal key or wrong password", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const pair = getSealKeyPair(dir, REPO) as { publicKey: string; privateKey: string };
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const key = await deriveDataKey("owner password", REPO);
    const fields = await sealRecordValues(TABLE, { name: SECRET_NAME }, pair.publicKey);
    // Seed an existing password-encrypted value too, so the
    // password check has something to verify against.
    const existing = await encryptField(key, "Existing Person");
    await writeTableFile(
      client,
      TABLE,
      [sealedRecord(fields), { ...sealedRecord({ name: existing }), id: "r2" }],
      "seed",
    );
    const before = (await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json"))?.text;

    const wrong = await generateSealKeypair();
    process.env.KELIK_SEAL_KEY = wrong.privateKey;
    process.env.KELIK_DATA_PASSWORD = "owner password";
    expect(await main(["db", "unseal"])).toBe(1);
    expect(stderrText).toContain("does not match");
    delete process.env.KELIK_SEAL_KEY;

    process.env.KELIK_DATA_PASSWORD = "wrong password";
    expect(await main(["db", "unseal"])).toBe(1);
    expect(stderrText).toContain("does not open the existing encrypted");

    const after = (await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json"))?.text;
    expect(after).toBe(before);
  });

  it("sealkey export/import round-trips and refuses a mismatched key", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const pair = getSealKeyPair(dir, REPO) as { publicKey: string; privateKey: string };

    stdoutText = "";
    expect(await main(["db", "sealkey", "--export", "--json"])).toBe(0);
    const exported = JSON.parse(stdoutText) as { publicKey: string; privateKey: string };
    expect(exported.privateKey).toBe(pair.privateKey);

    rmSync(join(dir, ".kelik-secrets.json"));
    expect(getSealKeyPair(dir, REPO)).toBeNull();
    const wrong = await generateSealKeypair();
    expect(await main(["db", "sealkey", "--import", wrong.privateKey])).toBe(1);
    expect(getSealKeyPair(dir, REPO)).toBeNull();

    expect(await main(["db", "sealkey", "--import", exported.privateKey])).toBe(0);
    expect(getSealKeyPair(dir, REPO)?.privateKey).toBe(pair.privateKey);

    stdoutText = "";
    expect(await main(["db", "sealkey", "--json"])).toBe(0);
    const report = JSON.parse(stdoutText) as { sealKeyPresent: boolean; privateKeyLocal: boolean; sealKey: string };
    expect(report).toMatchObject({ sealKeyPresent: true, privateKeyLocal: true, sealKey: pair.publicKey });
  });

  it("sealkey --regen refuses while sealed submissions are pending, then rotates", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const pair = getSealKeyPair(dir, REPO) as { publicKey: string; privateKey: string };
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const fields = await sealRecordValues(TABLE, { name: SECRET_NAME }, pair.publicKey);
    await writeTableFile(client, TABLE, [sealedRecord(fields)], "seed sealed");

    expect(await main(["db", "sealkey", "--regen"])).toBe(1);
    expect(stderrText).toContain("still sealed to the current key");

    process.env.KELIK_DATA_PASSWORD = "owner password";
    expect(await main(["db", "unseal"])).toBe(0);
    stdoutText = "";
    expect(await main(["db", "sealkey", "--regen", "--json"])).toBe(0);
    const rotated = JSON.parse(stdoutText) as { publicKey: string };
    expect(rotated.publicKey).not.toBe(pair.publicKey);
    const schema = await client.getFile("GitZayn", "kelik-demo-orders", "schema.json");
    expect(schemaSealKey(schema?.text ?? "")).toBe(rotated.publicKey);
    expect(getSealKeyPair(dir, REPO)?.publicKey).toBe(rotated.publicKey);
  });
});
