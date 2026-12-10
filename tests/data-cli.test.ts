/**
 * Kelik Data CLI (spec 3.3): `kelik db create|migrate|status`
 * against a mocked GitHub API.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.js";
import { loadProject } from "../src/project.js";
import { GitHubClient, writeTableFile } from "../src/data/github.js";
import { parseTableFile, tombstoneRecord, type DataTableSchema } from "../src/data/schema.js";
import { deriveDataKeys, encryptFieldV2 } from "../src/data/crypto.js";
import { startMockGitHub, type MockGitHub } from "./mock-github.js";

const SOURCE_V1 = `PAGE "Orders"
HEAD
    TITLE "Kelik Orders"
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "GitZayn/kelik-demo-orders"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "item" TEXT
    REPO "private"
    SUBMIT "pr"
END DATA
BODY
    H1 "Kelik Orders"
    DATATABLE "orders"
        EDITABLE TRUE
    END DATATABLE
END BODY
END PAGE
`;

const SOURCE_V2 = SOURCE_V1.replace(
  '    FIELD "item" TEXT\n',
  '    FIELD "item" TEXT\n    FIELD "status" TEXT\n',
).replace('    FIELD "name" TEXT PRIVATE REQUIRED\n', "");

let dir: string;
let originalCwd: string;
let mock: MockGitHub;
let stdoutText: string;
let stderrText: string;
const originalWrite = process.stdout.write.bind(process.stdout);
const originalErrWrite = process.stderr.write.bind(process.stderr);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "kelik-db-"));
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
  writeFileSync(join(dir, "main.kelik"), SOURCE_V1, "utf8");
});

afterEach(async () => {
  process.stdout.write = originalWrite;
  process.stderr.write = originalErrWrite;
  process.chdir(originalCwd);
  delete process.env.KELIK_GITHUB_TOKEN;
  delete process.env.KELIK_GITHUB_API;
  await mock.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("kelik db", () => {
  it("create makes a private repo, schema, table files and kelik.json without secrets", async () => {
    const code = await main(["db", "create", "orders"]);
    expect(code).toBe(0);
    const repo = mock.repos.get("GitZayn/kelik-demo-orders");
    expect(repo?.private).toBe(true);
    const mainBranch = repo?.branches.get("main");
    expect(mainBranch?.get("schema.json")?.text).toContain('"orders"');
    expect(mainBranch?.get("data/orders.json")?.text).toContain('"records": []');
    expect(repo?.protection).not.toBeNull();

    const { project, diagnostics } = loadProject(dir);
    expect(diagnostics).toEqual([]);
    expect(project.data?.repo).toBe("GitZayn/kelik-demo-orders");
    expect(project.data?.tables.orders).toEqual({ visibility: "private", submit: "pr" });
    const kelikJson = readFileSync(join(dir, "kelik.json"), "utf8");
    expect(kelikJson).not.toContain("test-token");
    expect(stdoutText).toContain("GitZayn/kelik-demo-orders");
  });

  it("create is idempotent when the repository already exists", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    stdoutText = "";
    expect(await main(["db", "create", "orders"])).toBe(0);
    expect(stdoutText).toContain("Found existing");
  });

  it("status reports record counts and schema sync", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const table: DataTableSchema = {
      name: "orders",
      repo: "GitZayn/kelik-demo-orders",
      visibility: "private",
      submit: "pr",
      fields: [
        { name: "name", type: "TEXT", private: true, required: true },
        { name: "item", type: "TEXT", private: false, required: false },
      ],
    };
    await writeTableFile(
      client,
      table,
      [
        {
          id: "r1",
          created: "2026-12-10T00:00:00.000Z",
          updated: "2026-12-10T00:00:00.000Z",
          fields: { name: "unsealed-name", item: "Sofa" },
        },
      ],
      "seed",
    );
    stdoutText = "";
    expect(await main(["db", "status", "--json"])).toBe(0);
    const status = JSON.parse(stdoutText) as {
      visibility: string;
      tables: { name: string; records: number; unsealedPrivate: number; schemaInSync: boolean }[];
    };
    expect(status.visibility).toBe("private");
    expect(status.tables[0]).toMatchObject({ name: "orders", records: 1, unsealedPrivate: 1, schemaInSync: true });
  });

  it("migrate applies schema changes and preserves records", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const table: DataTableSchema = {
      name: "orders",
      repo: "GitZayn/kelik-demo-orders",
      visibility: "private",
      submit: "pr",
      fields: [
        { name: "name", type: "TEXT", private: true, required: true },
        { name: "item", type: "TEXT", private: false, required: false },
      ],
    };
    await writeTableFile(
      client,
      table,
      [
        {
          id: "r1",
          created: "2026-12-10T00:00:00.000Z",
          updated: "2026-12-10T00:00:00.000Z",
          fields: { name: { k: "aes-gcm", iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAA" }, item: "Sofa" },
        },
      ],
      "seed",
    );

    // v2: "name" removed, "status" added.
    writeFileSync(join(dir, "main.kelik"), SOURCE_V2, "utf8");
    stdoutText = "";
    expect(await main(["db", "migrate"])).toBe(0);
    expect(stdoutText).toContain('field "status" added');
    expect(stdoutText).toContain('field "name" removed');

    const schema = await client.getFile("GitZayn", "kelik-demo-orders", "schema.json");
    const parsed = JSON.parse(schema?.text ?? "{}") as {
      tables: { orders: { fields: { name: string; removed?: boolean }[] } };
    };
    const fields = parsed.tables.orders.fields;
    expect(fields.find((f) => f.name === "status")?.removed).toBeUndefined();
    expect(fields.find((f) => f.name === "name")?.removed).toBe(true);

    const data = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
    const records = parseTableFile(data?.text ?? "", "orders").records;
    expect(records).toHaveLength(1);
    expect(records[0]?.fields.item).toBe("Sofa");

    // Second migrate is a no-op.
    stdoutText = "";
    expect(await main(["db", "migrate"])).toBe(0);
    expect(stdoutText).toContain("already up to date");
  });

  it("build enforces KL3033 from kelik.json visibility", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    // Simulate the repository having been made public on GitHub.
    const repo = mock.repos.get("GitZayn/kelik-demo-orders") as { private: boolean };
    repo.private = false;
    expect(await main(["db", "status"])).toBe(0);
    stderrText = "";
    const code = await main(["build"]);
    expect(code).toBe(1);
    expect(stderrText).toContain("KL3033");
  });

  it("compact removes old tombstones and keeps recent ones", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const table: DataTableSchema = {
      name: "orders",
      repo: "GitZayn/kelik-demo-orders",
      visibility: "private",
      submit: "pr",
      fields: [
        { name: "name", type: "TEXT", private: true, required: true },
        { name: "item", type: "TEXT", private: false, required: false },
      ],
    };
    const live = {
      id: "r1",
      created: "2026-12-10T00:00:00.000Z",
      updated: "2026-12-10T00:00:00.000Z",
      rev: 1,
      fields: { item: "Sofa" },
    };
    const oldTomb = tombstoneRecord({ ...live, id: "r2" }, "2020-01-01T00:00:00.000Z");
    const newTomb = tombstoneRecord({ ...live, id: "r3" }, new Date().toISOString());
    await writeTableFile(client, table, [live, oldTomb, newTomb], "seed");
    stdoutText = "";
    expect(await main(["db", "compact", "--json"])).toBe(0);
    const result = JSON.parse(stdoutText) as { totalRemoved: number };
    expect(result.totalRemoved).toBe(1);
    const data = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
    const records = parseTableFile(data?.text ?? "", "orders", table).records;
    expect(records.map((r) => r.id).sort()).toEqual(["r1", "r3"]);
    // --days 0 without --force refuses.
    expect(await main(["db", "compact", "--days", "0"])).toBe(1);
  });

  it("rotate-password re-encrypts PRIVATE values and republishes the verifier", async () => {
    expect(await main(["db", "create", "orders"])).toBe(0);
    const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
    const table: DataTableSchema = {
      name: "orders",
      repo: "GitZayn/kelik-demo-orders",
      visibility: "private",
      submit: "pr",
      fields: [
        { name: "name", type: "TEXT", private: true, required: true },
        { name: "item", type: "TEXT", private: false, required: false },
      ],
    };
    const oldKeys = await deriveDataKeys("old password 123", "GitZayn/kelik-demo-orders");
    const sealed = await encryptFieldV2(
      oldKeys,
      { repo: "GitZayn/kelik-demo-orders", table: "orders", recordId: "r1", field: "name" },
      "Aisha Khan",
    );
    await writeTableFile(
      client,
      table,
      [{ id: "r1", created: "2026-12-10T00:00:00.000Z", updated: "2026-12-10T00:00:00.000Z", rev: 1, fields: { name: sealed, item: "Sofa" } }],
      "seed",
    );
    process.env.KELIK_DATA_PASSWORD = "old password 123";
    process.env.KELIK_DATA_NEW_PASSWORD = "short";
    expect(await main(["db", "rotate-password"])).toBe(1);
    expect(stderrText).toContain("at least 10");
    process.env.KELIK_DATA_NEW_PASSWORD = "new password 456";
    stdoutText = "";
    expect(await main(["db", "rotate-password", "--json"])).toBe(0);
    const result = JSON.parse(stdoutText) as { totalRotated: number; ok: boolean };
    expect(result.ok).toBe(true);
    expect(result.totalRotated).toBe(1);
    const data = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
    const records = parseTableFile(data?.text ?? "", "orders", table).records;
    const { decryptFieldAny } = await import("../src/data/crypto.js");
    const newKeys = await deriveDataKeys("new password 456", "GitZayn/kelik-demo-orders");
    expect(
      await decryptFieldAny(
        newKeys,
        { repo: "GitZayn/kelik-demo-orders", table: "orders", recordId: "r1", field: "name" },
        records[0]?.fields.name as never,
      ),
    ).toBe("Aisha Khan");
    await expect(
      decryptFieldAny(
        oldKeys,
        { repo: "GitZayn/kelik-demo-orders", table: "orders", recordId: "r1", field: "name" },
        records[0]?.fields.name as never,
      ),
    ).rejects.toThrow();
    const schema = await client.getFile("GitZayn", "kelik-demo-orders", "schema.json");
    expect(schema?.text).toContain('"verifier"');
    delete process.env.KELIK_DATA_PASSWORD;
    delete process.env.KELIK_DATA_NEW_PASSWORD;
  });
});
