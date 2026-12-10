/**
 * Kelik Data (spec 3.3): language surface, compiler enforcement,
 * codegen + proof claims, encryption and GitHub write paths.
 */

import { describe, it, expect } from "vitest";
import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import { explain } from "../src/explain.js";
import { applyFix } from "../src/fixes.js";
import { deriveDataKey, encryptField, decryptField } from "../src/data/crypto.js";
import { GitHubClient, writeTableFile, createSubmissionPr } from "../src/data/github.js";
import {
  mergeRecords,
  parseTableFile,
  tableSchemaHash,
  type DataRecord,
  type DataTableSchema,
} from "../src/data/schema.js";
import { startMockGitHub } from "./mock-github.js";

const ORDERS = `PAGE "Orders"
HEAD
    TITLE "Kelik Orders"
    DESCRIPTION "A small shop orders app powered by GitHub."
END HEAD
ACCOUNT
    LOGIN "github"
END ACCOUNT
DATA "orders" GITHUB "GitZayn/kelik-demo-orders"
    FIELD "name" TEXT PRIVATE REQUIRED
    FIELD "phone" TEL PRIVATE
    FIELD "item" TEXT
    FIELD "status" TEXT
    REPO "private"
    SUBMIT "pr"
END DATA
BODY
    H1 "Kelik Orders"
    P "Orders live in a GitHub repository."
    DATATABLE "orders"
        TITLE "Orders"
        EDITABLE TRUE
    END DATATABLE
    DATAFORM "orders"
        TITLE "Place an order"
        SUBMIT "pr"
        BUTTON "Send order"
    END DATAFORM
END BODY
END PAGE
`;

function codes(source: string, dataRepos?: Record<string, "public" | "private">): string[] {
  return compile(source, { dataRepos }).diagnostics.map((d) => d.code);
}

describe("Kelik Data parsing", () => {
  it("parses ACCOUNT, DATA with FIELD lines, DATATABLE and DATAFORM", () => {
    const { ast, diagnostics } = parse(ORDERS);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ast?.page?.account?.props[0]?.value).toBe("github");
    const table = ast?.page?.data[0];
    expect(table?.name).toBe("orders");
    expect(table?.repo).toBe("GitZayn/kelik-demo-orders");
    expect(table?.fields).toHaveLength(4);
    expect(table?.fields[0]).toMatchObject({ name: "name", type: "TEXT", private: true, required: true });
    expect(table?.fields[2]).toMatchObject({ name: "item", type: "TEXT", private: false, required: false });
    const kinds = ast?.page?.body?.children.map((c) => c.kind);
    expect(kinds).toContain("DataTable");
    expect(kinds).toContain("DataForm");
  });

  it("accepts GITHUB as a prop line inside DATA", () => {
    const source = ORDERS.replace(
      'DATA "orders" GITHUB "GitZayn/kelik-demo-orders"',
      'DATA "orders"\n    GITHUB "GitZayn/kelik-demo-orders"',
    );
    const { ast } = parse(source);
    expect(ast?.page?.data[0]?.repo).toBe("GitZayn/kelik-demo-orders");
    expect(compile(source).output).not.toBeNull();
  });

  it("round-trips through the printer", () => {
    const first = parse(ORDERS);
    expect(first.ast).not.toBeNull();
    const printed = print(first.ast as NonNullable<typeof first.ast>);
    const second = parse(printed);
    expect(second.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(canonicalize(second.ast as NonNullable<typeof second.ast>)).toEqual(
      canonicalize(first.ast as NonNullable<typeof first.ast>),
    );
  });

  it("rejects FIELD lines outside a DATA block (KL3031)", () => {
    const source = ORDERS.replace('    H1 "Kelik Orders"', '    FIELD "name" TEXT\n    H1 "Kelik Orders"');
    expect(codes(source)).toContain("KL3031");
    expect(compile(source).output).toBeNull();
  });
});

describe("Kelik Data compiler enforcement", () => {
  it("fails the build for PRIVATE fields in a public repository (KL3033)", () => {
    const source = ORDERS.replace('REPO "private"', 'REPO "public"');
    const result = compile(source);
    expect(result.output).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3033");
    expect(diag?.severity).toBe("error");
    expect(diag?.fix).toBeDefined();
    const repaired = applyFix(source, diag as NonNullable<typeof diag>);
    expect(repaired).not.toBeNull();
    expect(compile(repaired as string).output).not.toBeNull();
  });

  it("kelik.json visibility overrides the source REPO prop (KL3033)", () => {
    // Source says private, but the recorded repository is public.
    const result = compile(ORDERS, { dataRepos: { "GitZayn/kelik-demo-orders": "public" } });
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3033");
  });

  it("rejects a token-like string in source (KL3030)", () => {
    const source = ORDERS.replace(
      'P "Orders live in a GitHub repository."',
      'P "token ghp_1234567890abcdefghij1234567890abcd here"',
    );
    const result = compile(source);
    expect(result.output).toBeNull();
    expect(result.diagnostics.map((d) => d.code)).toContain("KL3030");
  });

  it("rejects a TOKEN property (KL3030)", () => {
    const source = ORDERS.replace('    LOGIN "github"', '    LOGIN "github"\n    TOKEN "abc"');
    expect(codes(source)).toContain("KL3030");
  });

  it("requires ACCOUNT for writes (KL3034)", () => {
    const source = ORDERS.replace("ACCOUNT\n    LOGIN \"github\"\nEND ACCOUNT\n", "");
    const result = compile(source);
    expect(result.output).toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3034");
    expect(diag?.fix).toBeDefined();
    const repaired = applyFix(source, diag as NonNullable<typeof diag>);
    expect(compile(repaired as string).output).not.toBeNull();
  });

  it("allows PR-mode forms without ACCOUNT", () => {
    const source = ORDERS.replace("ACCOUNT\n    LOGIN \"github\"\nEND ACCOUNT\n", "").replace(
      "        EDITABLE TRUE\n",
      "",
    );
    expect(compile(source).output).not.toBeNull();
  });

  it("flags an unknown table binding (KL3034)", () => {
    const source = ORDERS.replace('DATATABLE "orders"', 'DATATABLE "orderz"');
    expect(codes(source)).toContain("KL3034");
  });

  it("flags bad FIELD types (KL3031), reserved names (KL3037) and bad SUBMIT (KL3036)", () => {
    expect(codes(ORDERS.replace('FIELD "item" TEXT', 'FIELD "item" BANANA'))).toContain("KL3031");
    expect(codes(ORDERS.replace('FIELD "item" TEXT', 'FIELD "id" TEXT'))).toContain("KL3037");
    expect(codes(ORDERS.replace('SUBMIT "pr"\nEND DATA', 'SUBMIT "email"\nEND DATA'))).toContain("KL3036");
  });

  it("flags a malformed repository (KL3032) and bad LOGIN (KL3035)", () => {
    expect(codes(ORDERS.replace('"GitZayn/kelik-demo-orders"', '"just-a-name"'))).toContain("KL3032");
    expect(codes(ORDERS.replace('LOGIN "github"', 'LOGIN "google"'))).toContain("KL3035");
  });

  it("warns about an unused table (KL3034 warning)", () => {
    const source = ORDERS.replace(/    DATATABLE[\s\S]*?END DATAFORM\n/, "");
    const result = compile(source);
    expect(result.output).not.toBeNull();
    const diag = result.diagnostics.find((d) => d.code === "KL3034");
    expect(diag?.severity).toBe("warning");
  });
});

describe("Kelik Data codegen + proof", () => {
  it("compiles and verifies on the html target with data claims", () => {
    const result = compile(ORDERS);
    expect(result.output).not.toBeNull();
    const report = verifyDocument(result.output as string);
    expect(report.ok).toBe(true);
    const names = report.claims.map((c) => c.name);
    expect(names).toContain("data-schema");
    expect(names).toContain("data-encryption");
    expect(result.proof?.data?.tables[0]).toMatchObject({
      name: "orders",
      repo: "GitZayn/kelik-demo-orders",
      priv: 2,
      submit: "pr",
    });
    expect(result.output).toContain('id="kelik-data-config"');
    expect(result.output).toContain('data-kelik-table="orders"');
    expect(result.output).toContain("AES-GCM");
    expect(result.output).not.toMatch(/ghp_[A-Za-z0-9]{20,}/);
  });

  it("compiles and verifies on the canvas target with DOM panels", () => {
    const result = compile(ORDERS, { target: "canvas" });
    expect(result.output).not.toBeNull();
    const report = verifyDocument(result.output as string);
    expect(report.ok).toBe(true);
    expect(result.output).toContain("kelik-data-panel");
    expect(result.output).toContain('id="kelik-data-config"');
    // Mirror carries the panel static text, never dynamic rows.
    expect(result.output).toContain("Records load live from GitHub");
  });

  it("is deterministic", () => {
    const a = compile(ORDERS).output;
    const b = compile(ORDERS).output;
    expect(a).toBe(b);
    const c = compile(ORDERS, { target: "canvas" }).output;
    const d = compile(ORDERS, { target: "canvas" }).output;
    expect(c).toBe(d);
  });

  it("leaves non-data pages free of data machinery", () => {
    const plain = `PAGE "Plain"\nHEAD\n    TITLE "Plain"\nEND HEAD\nBODY\n    H1 "Plain"\n    P "No data here."\nEND BODY\nEND PAGE\n`;
    const result = compile(plain);
    expect(result.output).not.toBeNull();
    expect(result.output).not.toContain("kelik-data-config");
    expect(result.output).not.toContain("KelikData");
    expect(result.proof?.data).toBeUndefined();
    const report = verifyDocument(result.output as string);
    expect(report.claims.map((c) => c.name)).not.toContain("data-schema");
  });

  it("verify fails when the embedded config is tampered with", () => {
    const result = compile(ORDERS);
    const tampered = (result.output as string).replace('"private":true', '"private":false');
    const report = verifyDocument(tampered);
    expect(report.ok).toBe(false);
    expect(report.claims.find((c) => c.name === "data-schema")?.ok).toBe(false);
  });

  it("explain describes the data tables and encryption", () => {
    const report = explain(ORDERS);
    expect(report.data.account).toBe(true);
    expect(report.data.tables).toHaveLength(1);
    expect(report.data.tables[0]?.fields.filter((f) => f.private)).toHaveLength(2);
    expect(report.checks.find((c) => c.id === "data-encryption")?.pass).toBe(true);
  });
});

describe("Kelik Data encryption", () => {
  it("round-trips a PRIVATE field value", async () => {
    const key = await deriveDataKey("correct horse", "GitZayn/kelik-demo-orders");
    const sealed = await encryptField(key, "Aisha Khan");
    expect(sealed.k).toBe("aes-gcm");
    expect(sealed.ct).not.toContain("Aisha");
    expect(await decryptField(key, sealed)).toBe("Aisha Khan");
  });

  it("fails to decrypt with the wrong password or repository salt", async () => {
    const key = await deriveDataKey("correct horse", "GitZayn/kelik-demo-orders");
    const sealed = await encryptField(key, "secret");
    const wrongPassword = await deriveDataKey("wrong horse", "GitZayn/kelik-demo-orders");
    await expect(decryptField(wrongPassword, sealed)).rejects.toThrow();
    const wrongRepo = await deriveDataKey("correct horse", "GitZayn/other");
    await expect(decryptField(wrongRepo, sealed)).rejects.toThrow();
  });
});

const ORDERS_TABLE: DataTableSchema = {
  name: "orders",
  repo: "GitZayn/kelik-demo-orders",
  visibility: "private",
  submit: "pr",
  fields: [
    { name: "name", type: "TEXT", private: true, required: true },
    { name: "phone", type: "TEL", private: true, required: false },
    { name: "item", type: "TEXT", private: false, required: false },
    { name: "status", type: "TEXT", private: false, required: false },
  ],
};

function record(id: string, updated: string, item: string): DataRecord {
  return { id, created: "2026-12-10T00:00:00.000Z", updated, fields: { item } };
}

describe("Kelik Data record merging", () => {
  it("merges by id with newer updated winning, deterministically ordered", () => {
    const merged = mergeRecords(
      [record("b", "2026-12-10T01:00:00.000Z", "old"), record("a", "2026-12-10T01:00:00.000Z", "x")],
      [record("b", "2026-12-10T02:00:00.000Z", "new"), record("c", "2026-12-10T01:00:00.000Z", "y")],
    );
    expect(merged.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(merged.find((r) => r.id === "b")?.fields.item).toBe("new");
  });

  it("schema hash is stable and field-sensitive", () => {
    const a = tableSchemaHash(ORDERS_TABLE);
    expect(tableSchemaHash(ORDERS_TABLE)).toBe(a);
    const changed: DataTableSchema = {
      ...ORDERS_TABLE,
      fields: ORDERS_TABLE.fields.map((f) => (f.name === "phone" ? { ...f, private: false } : f)),
    };
    expect(tableSchemaHash(changed)).not.toBe(a);
  });
});

describe("Kelik Data GitHub writes (mock API)", () => {
  it("writes a table file and merges through a SHA conflict", async () => {
    const mock = await startMockGitHub();
    try {
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("kelik-demo-orders", { private: true });
      const first = await writeTableFile(client, ORDERS_TABLE, [record("a", "2026-12-10T01:00:00.000Z", "Sofa")], "add a");
      expect(first.records).toHaveLength(1);
      mock.failNextPutWith409();
      const second = await writeTableFile(
        client,
        ORDERS_TABLE,
        [record("b", "2026-12-10T02:00:00.000Z", "Chair")],
        "add b",
      );
      expect(second.records.map((r) => r.id)).toEqual(["a", "b"]);
      const stored = await client.getFile("GitZayn", "kelik-demo-orders", "data/orders.json");
      expect(parseTableFile(stored?.text ?? "", "orders").records).toHaveLength(2);
    } finally {
      await mock.close();
    }
  });

  it("creates a submission branch + Pull Request with the record appended", async () => {
    const mock = await startMockGitHub();
    try {
      const client = new GitHubClient({ token: "test-token", apiBase: mock.base });
      await client.createRepo("kelik-demo-orders", { private: true });
      await writeTableFile(client, ORDERS_TABLE, [], "init");
      const pr = await createSubmissionPr(client, ORDERS_TABLE, record("sub1", "2026-12-10T03:00:00.000Z", "Bed"));
      expect(pr.number).toBe(1);
      expect(pr.branch).toBe("kelik-submit/orders-sub1");
      const repo = mock.repos.get("GitZayn/kelik-demo-orders");
      expect(repo?.pulls[0]?.title).toBe("New orders submission");
      const branchFile = repo?.branches.get(pr.branch)?.get("data/orders.json");
      expect(parseTableFile(branchFile?.text ?? "", "orders").records.map((r) => r.id)).toEqual(["sub1"]);
      // Main is untouched until merge.
      const mainFile = repo?.branches.get("main")?.get("data/orders.json");
      expect(parseTableFile(mainFile?.text ?? "", "orders").records).toEqual([]);
    } finally {
      await mock.close();
    }
  });
});
