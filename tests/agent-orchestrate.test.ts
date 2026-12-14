/**
 * Agent orchestration: database intelligence (parseSchema,
 * schemaFromProject, planMigration, validateQuery), structured
 * generation contracts (defineContract, checkContract, scaffoldPage)
 * and multi-agent orchestration (AGENT_ROLES, planTask, run state
 * machine, handoff). Scaffolds are verified with the real compiler.
 */
import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import {
  AGENT_ROLES,
  checkContract,
  completeTask,
  createRun,
  defineContract,
  failTask,
  handoff,
  parseSchema,
  planMigration,
  planTask,
  retryTask,
  runSummary,
  scaffoldPage,
  schemaFromProject,
  validateQuery,
} from "../src/agent/orchestrate.js";

const USERS_SQL = `
CREATE TABLE users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  bio TEXT,
  balance DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE orders (
  id BIGINT NOT NULL,
  user_id INT NOT NULL,
  total DECIMAL(10,2),
  status ENUM('pending','paid','shipped') DEFAULT 'pending',
  PRIMARY KEY (id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
`;

describe("parseSchema", () => {
  it("parses tables, columns, types, nullability and primary keys", () => {
    const schema = parseSchema(USERS_SQL);
    expect(schema.tables.map((t) => t.name)).toEqual(["users", "orders"]);
    const users = schema.tables[0];
    expect(users.columns.map((c) => c.name)).toEqual(["id", "name", "email", "bio", "balance", "created_at"]);
    expect(users.columns[0]).toMatchObject({ type: "INT", primaryKey: true, nullable: false });
    expect(users.columns[1]).toMatchObject({ type: "VARCHAR(255)", nullable: false, primaryKey: false });
    expect(users.columns[3]).toMatchObject({ type: "TEXT", nullable: true });
    expect(users.columns[4].type).toBe("DECIMAL(10,2)");
    const orders = schema.tables[1];
    expect(orders.columns.find((c) => c.name === "id")).toMatchObject({ primaryKey: true, nullable: false });
    expect(orders.columns.find((c) => c.name === "status")?.type).toContain("ENUM");
  });

  it("parses foreign keys table-level and inline, with actions", () => {
    const orders = parseSchema(USERS_SQL).tables[1];
    expect(orders.foreignKeys).toEqual([
      { column: "user_id", referencesTable: "users", referencesColumn: "id", onDelete: "CASCADE" },
    ]);
    expect(orders.columns.find((c) => c.name === "user_id")?.references).toEqual({ table: "users", column: "id" });

    const inline = parseSchema("CREATE TABLE posts (id INT PRIMARY KEY, author_id INT REFERENCES users(id));");
    expect(inline.tables[0].columns[1].references).toEqual({ table: "users", column: "id" });
    expect(inline.tables[0].foreignKeys).toHaveLength(1);
  });

  it("handles Postgres-ish and quoted/schema-qualified definitions", () => {
    const schema = parseSchema(`
      CREATE TABLE IF NOT EXISTS public."Accounts" (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        tags TEXT[],
        score DOUBLE PRECISION,
        starts_at TIMESTAMP WITH TIME ZONE,
        amount NUMERIC(12, 2) UNSIGNED
      );
      CREATE TABLE \`order-items\` (\`id\` INT, qty INT NOT NULL, PRIMARY KEY (\`id\`));
    `);
    expect(schema.tables.map((t) => t.name)).toEqual(["Accounts", "order-items"]);
    const cols = Object.fromEntries(schema.tables[0].columns.map((c) => [c.name, c]));
    expect(cols.id).toMatchObject({ type: "BIGSERIAL", primaryKey: true, nullable: false });
    expect(cols.tags.type).toBe("TEXT[]");
    expect(cols.score.type).toBe("DOUBLE PRECISION");
    expect(cols.starts_at.type).toBe("TIMESTAMP WITH TIME ZONE");
    expect(schema.tables[1].columns[0].primaryKey).toBe(true);
  });

  it("ignores non-CREATE-TABLE statements, comments and index entries", () => {
    const schema = parseSchema(`
      -- a comment with CREATE TABLE fake (x INT);
      INSERT INTO users VALUES (1);
      CREATE TABLE t (id INT, name VARCHAR(50), UNIQUE KEY uq_name (name), KEY idx (id), CHECK (id > 0));
      DROP TABLE old;
    `);
    expect(schema.tables.map((t) => t.name)).toEqual(["t"]);
    expect(schema.tables[0].columns.map((c) => c.name)).toEqual(["id", "name"]);
    expect(parseSchema("")).toEqual({ tables: [] });
    expect(parseSchema("SELECT 1;")).toEqual({ tables: [] });
  });

  it("last CREATE TABLE wins for a repeated table", () => {
    const schema = parseSchema("CREATE TABLE t (a INT); CREATE TABLE t (b TEXT);");
    expect(schema.tables).toHaveLength(1);
    expect(schema.tables[0].columns.map((c) => c.name)).toEqual(["b"]);
  });
});

describe("schemaFromProject", () => {
  it("merges .sql files and Kelik DATA blocks", () => {
    const schema = schemaFromProject({
      "db/schema.sql": USERS_SQL,
      "pages/menu.kelik": [
        'PAGE "Menu"',
        'DATA "menu" GITHUB "owner/repo"',
        '    FIELD "name" TEXT REQUIRED',
        '    FIELD "price" MONEY REQUIRED',
        '    FIELD "blurb" TEXT',
        "END DATA",
        'DATA "orders" SUPABASE "https://x.supabase.co"',
        '    FIELD "customer_id" RELATION "customers"',
        '    FIELD "item" TEXT REQUIRED',
        "END DATA",
        "BODY",
        '    H1 "Menu"',
        "END BODY",
        "END PAGE",
      ].join("\n"),
      "README.md": "CREATE TABLE ignored (x INT);",
    });
    const names = schema.tables.map((t) => t.name);
    expect(names).toContain("users");
    expect(names).toContain("menu");
    expect(names).not.toContain("ignored");
    const menu = schema.tables.find((t) => t.name === "menu")!;
    expect(menu.columns[0]).toMatchObject({ name: "id", primaryKey: true, nullable: false });
    expect(menu.columns.find((c) => c.name === "name")).toMatchObject({ type: "TEXT", nullable: false });
    expect(menu.columns.find((c) => c.name === "blurb")?.nullable).toBe(true);
    // SQL orders and Kelik orders merged into one table.
    const orders = schema.tables.filter((t) => t.name === "orders");
    expect(orders).toHaveLength(1);
    const colNames = orders[0].columns.map((c) => c.name);
    expect(colNames).toContain("user_id"); // from SQL
    expect(colNames).toContain("customer_id"); // from Kelik
    expect(orders[0].foreignKeys.some((f) => f.column === "customer_id" && f.referencesTable === "customers")).toBe(true);
  });

  it("infers columns from RECORD-only DATA tables and is deterministic", () => {
    const files = {
      "b.kelik": 'DATA "notes" GITHUB "o/r"\n    RECORD\n        "title" "Hi"\n        "body" "Text"\n    END RECORD\nEND DATA\n',
      "a.sql": "CREATE TABLE zed (id INT);",
    };
    const first = schemaFromProject(files);
    expect(first).toEqual(schemaFromProject(files));
    expect(first.tables.map((t) => t.name)).toEqual(["zed", "notes"]); // sorted paths
    expect(first.tables[1].columns.map((c) => c.name)).toEqual(["id", "title", "body"]);
    expect(schemaFromProject({})).toEqual({ tables: [] });
  });
});

describe("planMigration", () => {
  it("adds tables and columns with rollback, not destructive", () => {
    const plan = planMigration(
      "CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(255));",
      `CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(255), email VARCHAR(255));
       CREATE TABLE posts (id INT PRIMARY KEY, user_id INT, FOREIGN KEY (user_id) REFERENCES users(id));`,
    );
    expect(plan.destructive).toBe(false);
    expect(plan.statements.some((s) => s.startsWith("CREATE TABLE posts"))).toBe(true);
    expect(plan.statements.some((s) => s.includes("ADD COLUMN email"))).toBe(true);
    expect(plan.rollback.some((s) => s.includes("DROP TABLE IF EXISTS posts"))).toBe(true);
    expect(plan.rollback.some((s) => s.includes("DROP COLUMN email"))).toBe(true);
    // Creates come before alters (data-preserving order).
    expect(plan.statements.findIndex((s) => s.startsWith("CREATE TABLE")))
      .toBeLessThan(plan.statements.findIndex((s) => s.includes("ADD COLUMN")));
  });

  it("flags dropped columns/tables destructive with warnings and structure rollback", () => {
    const plan = planMigration(USERS_SQL, "CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(255) NOT NULL);");
    expect(plan.destructive).toBe(true);
    expect(plan.statements.some((s) => s.includes("DROP TABLE orders"))).toBe(true);
    expect(plan.statements.some((s) => s.includes("DROP COLUMN email"))).toBe(true);
    expect(plan.warnings.filter((w) => w.startsWith("DESTRUCTIVE"))).toHaveLength(5); // email, bio, balance, created_at + orders table
    expect(plan.warnings.some((w) => w.includes('dropping table "orders"'))).toBe(true);
    expect(plan.rollback.some((s) => s.startsWith("CREATE TABLE orders"))).toBe(true);
    expect(plan.rollback.some((s) => s.includes("ADD COLUMN email"))).toBe(true);
    // Drops happen last.
    const last = plan.statements[plan.statements.length - 1];
    expect(last).toContain("DROP TABLE");
  });

  it("alters types and nullability with reverse rollback and narrowing warning", () => {
    const plan = planMigration(
      "CREATE TABLE t (id INT PRIMARY KEY, name VARCHAR(255), qty INT);",
      "CREATE TABLE t (id INT PRIMARY KEY, name VARCHAR(50) NOT NULL, qty BIGINT);",
    );
    expect(plan.destructive).toBe(false);
    expect(plan.statements.some((s) => s.includes("ALTER COLUMN name TYPE VARCHAR(50)"))).toBe(true);
    expect(plan.statements.some((s) => s.includes("ALTER COLUMN qty TYPE BIGINT"))).toBe(true);
    expect(plan.statements.some((s) => s.includes("SET NOT NULL"))).toBe(true);
    expect(plan.rollback.some((s) => s.includes("ALTER COLUMN name TYPE VARCHAR(255)"))).toBe(true);
    expect(plan.rollback.some((s) => s.includes("DROP NOT NULL"))).toBe(true);
    expect(plan.warnings.some((w) => w.includes("may lose"))).toBe(true); // VARCHAR shrink
    expect(plan.warnings.some((w) => w.includes("becomes NOT NULL"))).toBe(true);
  });

  it("warns on NOT NULL column without default and on primary-key changes", () => {
    const plan = planMigration(
      "CREATE TABLE t (id INT, name TEXT);",
      "CREATE TABLE t (id INT PRIMARY KEY, name TEXT, code VARCHAR(10) NOT NULL);",
    );
    expect(plan.warnings.some((w) => w.includes("NOT NULL with no default"))).toBe(true);
    expect(plan.warnings.some((w) => w.includes("Primary key change"))).toBe(true);
  });

  it("identical schemas produce an empty plan", () => {
    expect(planMigration(USERS_SQL, USERS_SQL)).toEqual({ statements: [], rollback: [], warnings: [], destructive: false });
    expect(planMigration("", "")).toEqual({ statements: [], rollback: [], warnings: [], destructive: false });
  });
});

describe("validateQuery", () => {
  const schema = parseSchema(USERS_SQL);
  const codes = (sql: string) => validateQuery(sql, schema).map((f) => f.code);

  it("accepts a clean parameterised query", () => {
    expect(validateQuery("SELECT id, name, email FROM users WHERE id = ?", schema)).toEqual([]);
    expect(validateQuery("SELECT u.name, o.total FROM users u JOIN orders o ON o.user_id = u.id WHERE o.status = $1", schema)).toEqual([]);
    expect(validateQuery("INSERT INTO users (name, email) VALUES (?, ?)", schema)).toEqual([]);
    expect(validateQuery("UPDATE users SET name = ? WHERE id = ?", schema)).toEqual([]);
    expect(validateQuery("DELETE FROM orders WHERE id = ?", schema)).toEqual([]);
    expect(validateQuery("SELECT COUNT(*) AS n FROM users ORDER BY n", schema)).toEqual([]);
  });

  it("flags unknown tables and columns", () => {
    expect(codes("SELECT id FROM customers")).toContain("KDB001");
    expect(codes("SELECT nickname FROM users")).toContain("KDB002");
    expect(codes("SELECT u.nickname FROM users u")).toContain("KDB002");
    expect(codes("SELECT id FROM users WHERE age > 3")).toContain("KDB002");
    expect(codes("INSERT INTO users (name, nickname) VALUES (?, ?)")).toContain("KDB002");
  });

  it("warns on SELECT *", () => {
    const findings = validateQuery("SELECT * FROM users", schema);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ code: "KDB003", severity: "warning" });
    expect(codes("SELECT u.* FROM users u")).toContain("KDB003");
  });

  it("errors on DELETE/UPDATE without WHERE", () => {
    expect(validateQuery("DELETE FROM users", schema)[0]).toMatchObject({ code: "KDB004", severity: "error" });
    expect(codes("UPDATE users SET name = 'x'")).toContain("KDB004");
    expect(codes("DELETE FROM users WHERE id = 1")).not.toContain("KDB004");
  });

  it("errors on string-concatenation injection risk", () => {
    expect(codes("SELECT id FROM users WHERE name = '\" + name + \"'")).toContain("KDB005");
    expect(codes("SELECT id FROM users WHERE name = '${name}'")).toContain("KDB005");
    expect(codes("SELECT id FROM users WHERE name = 'x' || suffix")).toContain("KDB005");
    expect(codes("SELECT id FROM users WHERE name = ?")).not.toContain("KDB005");
  });

  it("handles empty SQL, destructive statements, CTEs and table arrays", () => {
    expect(codes("  ")).toEqual(["KDB000"]);
    expect(codes("DROP TABLE users")).toContain("KDB006");
    expect(codes("WITH recent AS (SELECT id, user_id FROM orders) SELECT id FROM recent")).not.toContain("KDB001");
    expect(validateQuery("SELECT id FROM users", schema.tables)).toEqual([]);
  });
});

describe("defineContract / checkContract", () => {
  it("normalises terms, drops blanks and duplicates, does not mutate input", () => {
    const spec = { page: "  Home ", components: ["hero", "Hero", " pricing ", ""], required: ["booking-form"], forbidden: ["CUSTOM"] };
    const contract = defineContract(spec);
    expect(contract).toEqual({ page: "Home", components: ["HERO", "PRICING"], required: ["BOOKING_FORM"], forbidden: ["CUSTOM"] });
    expect(spec.components).toEqual(["hero", "Hero", " pricing ", ""]);
    expect(defineContract({ page: "X" })).toEqual({ page: "X", components: [], required: [], forbidden: [] });
  });

  it("passes a conforming page, including alias components", () => {
    const contract = defineContract({ page: "Home", components: ["hero", "pricing"], required: ["FORM"], forbidden: ["CUSTOM"] });
    const source = scaffoldPage(contract);
    expect(checkContract(source, contract)).toEqual({ ok: true, findings: [] });
  });

  it("reports page problems with KCON001/KCON002", () => {
    const contract = defineContract({ page: "Home" });
    expect(checkContract("BODY\nEND BODY\n", contract).findings.map((f) => f.code)).toContain("KCON001");
    const wrong = checkContract('PAGE "About"\nBODY\nEND BODY\nEND PAGE\n', contract);
    expect(wrong.ok).toBe(false);
    expect(wrong.findings.map((f) => f.code)).toContain("KCON002");
  });

  it("reports missing required/component and present forbidden", () => {
    const contract = defineContract({ page: "Home", components: ["FOOTER"], required: ["FORM"], forbidden: ["CUSTOM"] });
    const source = 'PAGE "Home"\nBODY\n    H1 "Home"\n    CUSTOM\n    END\nEND BODY\nEND PAGE\n';
    const codes = checkContract(source, contract).findings.map((f) => f.code);
    expect(codes).toContain("KCON008"); // FOOTER component
    expect(codes).toContain("KCON003"); // FORM required
    expect(codes).toContain("KCON004"); // CUSTOM forbidden
  });

  it("does not count constructs mentioned in comments or strings", () => {
    const contract = defineContract({ page: "Home", required: ["FORM"] });
    const source = 'PAGE "Home"\nBODY\n    // FORM goes here\n    P "FORM"\nEND BODY\nEND PAGE\n';
    expect(checkContract(source, contract).findings.map((f) => f.code)).toContain("KCON003");
  });

  it("checks balanced END blocks: extra, unclosed and mismatched", () => {
    const contract = defineContract({ page: "Home" });
    const extra = checkContract('PAGE "Home"\nBODY\nEND BODY\nEND PAGE\nEND\n', contract);
    expect(extra.findings.map((f) => f.code)).toContain("KCON005");
    const unclosed = checkContract('PAGE "Home"\nBODY\n    SECTION\n        H2 "x"\nEND BODY\nEND PAGE\n', contract);
    expect(unclosed.findings.map((f) => f.code)).toContain("KCON007"); // END BODY closes SECTION
    const never = checkContract('PAGE "Home"\nBODY\n    SECTION\n', contract);
    expect(never.findings.filter((f) => f.code === "KCON006").length).toBeGreaterThanOrEqual(2);
    // Style blocks with bare H1 must balance too.
    const styled = 'PAGE "Home"\nSTYLE\n    H1\n        SIZE "40px"\n    END\nEND STYLE\nBODY\n    H1 "Home"\nEND BODY\nEND PAGE\n';
    expect(checkContract(styled, contract)).toEqual({ ok: true, findings: [] });
  });

  it("flags a required-and-forbidden contradiction once", () => {
    const contract = defineContract({ page: "Home", required: ["FORM"], forbidden: ["form"] });
    const codes = checkContract(scaffoldPage(defineContract({ page: "Home" })), contract).findings.map((f) => f.code);
    expect(codes).toEqual(["KCON009"]);
  });
});

describe("scaffoldPage", () => {
  it("compiles and passes its own contract for varied contracts", () => {
    const contracts = [
      defineContract({ page: "Home" }),
      defineContract({ page: "Home", components: ["header", "hero", "pricing", "testimonials", "footer"] }),
      defineContract({ page: "Book", components: ["booking"], required: ["FORM", "NAV"], forbidden: ["CUSTOM"] }),
      defineContract({ page: "Gallery", components: ["gallery", "columns", "list", "table", "image", "button", "link"] }),
      defineContract({ page: "Odd", components: ["hero"], forbidden: ["SECTION"] }),
      defineContract({ page: "Odd2", components: ["booking"], forbidden: ["FORM", "SECTION"] }),
      defineContract({ page: "Custom Bits", components: ["warranty-checker"], required: ["opening hours"] }),
    ];
    for (const contract of contracts) {
      const source = scaffoldPage(contract);
      expect(checkContract(source, contract), source).toEqual({ ok: true, findings: [] });
      const result = compile(source);
      expect(result.output, source).not.toBeNull();
      expect(result.diagnostics.filter((d) => d.severity === "error"), source).toEqual([]);
      expect(scaffoldPage(contract)).toBe(source); // deterministic
    }
  });
});

describe("AGENT_ROLES", () => {
  it("defines all six roles with responsibilities and allowed tools", () => {
    expect(Object.keys(AGENT_ROLES).sort()).toEqual(["database", "debugger", "developer", "planner", "security", "testing"]);
    for (const def of Object.values(AGENT_ROLES)) {
      expect(def.responsibilities.length).toBeGreaterThan(0);
      expect(def.allowedTools.length).toBeGreaterThan(0);
    }
    expect(AGENT_ROLES.planner.allowedTools).not.toContain("write_file");
    expect(AGENT_ROLES.database.allowedTools).toContain("plan_migration");
    expect(AGENT_ROLES.security.allowedTools).toContain("validate_query");
  });
});

describe("planTask", () => {
  it("always starts with planner and ends with testing, ids t1..tn", () => {
    const plan = planTask("Add a contact page");
    expect(plan.map((t) => t.id)).toEqual(plan.map((_, i) => `t${i + 1}`));
    expect(plan[0].role).toBe("planner");
    expect(plan[plan.length - 1].role).toBe("testing");
    expect(plan.some((t) => t.role === "developer")).toBe(true);
    for (const t of plan) {
      expect(t.acceptance.length).toBeGreaterThan(0);
      for (const dep of t.dependsOn) expect(plan.findIndex((x) => x.id === dep)).toBeLessThan(plan.findIndex((x) => x.id === t.id));
    }
    expect(planTask("Add a contact page")).toEqual(plan); // deterministic
  });

  it("routes keywords: booking/auth/design/bug", () => {
    const booking = planTask("Add online booking with login and payment");
    expect(booking.map((t) => t.role)).toEqual(["planner", "database", "developer", "security", "testing"]);
    const bug = planTask("Fix the broken checkout error");
    expect(bug[1].role).toBe("debugger");
    expect(bug.map((t) => t.role)).toContain("database"); // checkout implies data
    expect(bug[bug.length - 1].role).toBe("testing");
    const design = planTask("Redesign the homepage layout for mobile");
    expect(design.some((t) => t.role === "developer" && t.title.startsWith("Design"))).toBe(true);
    expect(design.some((t) => t.acceptance.some((a) => a.includes("mobile")))).toBe(true);
  });

  it("fills inputs from project files by relevance", () => {
    const plan = planTask("Add booking database", {
      "db/schema.sql": USERS_SQL,
      "pages/home.kelik": 'PAGE "Home"\nDATA "bookings" GITHUB "o/r"\n    FIELD "name" TEXT\nEND DATA\n',
      "notes.txt": "hello",
      "tests/home.test.ts": "test",
    });
    const db = plan.find((t) => t.role === "database")!;
    expect(db.inputs[0]).toBe("db/schema.sql");
    expect(db.inputs).toContain("pages/home.kelik");
    expect(db.inputs).not.toContain("notes.txt");
    const testing = plan[plan.length - 1];
    expect(testing.inputs).toContain("tests/home.test.ts");
    expect(planTask("Anything")[0].inputs).toEqual([]);
  });
});

describe("run state machine", () => {
  const plan = () => planTask("Add online booking with login");

  it("walks ready -> done and completes", () => {
    const run = createRun(plan());
    expect(run.status).toBe("pending");
    expect(runSummary(run)).toMatchObject({ total: 5, done: 0, ready: 1, next: ["t1"], complete: false });
    expect(() => completeTask(run, "t3")).toThrow(/not ready/);
    expect(() => completeTask(run, "nope")).toThrow(/Unknown task/);
    completeTask(run, "t1", { summary: "Planned" });
    expect(run.status).toBe("running");
    expect(runSummary(run).next).toEqual(["t2"]);
    for (const id of ["t2", "t3", "t4", "t5"]) completeTask(run, id);
    expect(run.status).toBe("complete");
    expect(runSummary(run)).toMatchObject({ done: 5, complete: true, next: [] });
    expect(() => completeTask(run, "t5")).toThrow(/not ready/);
  });

  it("does not mutate the plan it was created from", () => {
    const p = plan();
    const snapshot = structuredClone(p);
    const run = createRun(p);
    completeTask(run, "t1");
    expect(p).toEqual(snapshot);
  });

  it("failure blocks dependents; retry resets failed and blocked", () => {
    const run = createRun(plan());
    completeTask(run, "t1");
    failTask(run, "t2", "Schema clash");
    let summary = runSummary(run);
    expect(summary).toMatchObject({ done: 1, failed: 1, blocked: 3, ready: 0, complete: false });
    expect(run.status).toBe("failed");
    expect(() => completeTask(run, "t3")).toThrow(/blocked/);
    retryTask(run, "t2");
    summary = runSummary(run);
    expect(summary).toMatchObject({ failed: 0, blocked: 0, ready: 1, next: ["t2"] });
    expect(run.tasks.find((t) => t.id === "t2")?.error).toBeUndefined();
    // Retrying via a blocked dependent also recovers the run.
    failTask(run, "t2", "Again");
    retryTask(run, "t4");
    expect(runSummary(run).next).toEqual(["t2"]);
    expect(() => retryTask(run, "t1")).toThrow(/only failed or blocked/);
    for (const id of ["t2", "t3", "t4", "t5"]) completeTask(run, id);
    expect(runSummary(run).complete).toBe(true);
    expect(run.tasks.find((t) => t.id === "t2")?.attempts).toBe(3);
  });
});

describe("handoff", () => {
  it("builds a context packet from recorded results and open risks", () => {
    const run = createRun(planTask("Add online booking with login"));
    completeTask(run, "t1", { decisions: ["Use one bookings table"], evidence: ["Plan reviewed"] });
    completeTask(run, "t2", {
      summary: "Schema done",
      filesChanged: ["db/schema.sql"],
      evidence: ["Migration rollback checked"],
      openRisks: ["Timezone handling unconfirmed"],
    });
    const packet = handoff(run, "database", "developer");
    expect(packet.from).toBe("database");
    expect(packet.to).toBe("developer");
    expect(packet.task).toContain("Implement");
    expect(packet.decisions).toContain("Use one bookings table");
    expect(packet.decisions).toContain("Schema done");
    expect(packet.filesChanged).toEqual(["db/schema.sql"]);
    expect(packet.evidence).toContain("Migration rollback checked");
    expect(packet.openRisks).toEqual(["Timezone handling unconfirmed"]);

    failTask(run, "t3", "Compile error KL3001");
    const after = handoff(run, "developer", "testing");
    expect(after.openRisks.some((r) => r.includes("failed") && r.includes("KL3001"))).toBe(true);
    expect(after.openRisks.some((r) => r.includes("blocked"))).toBe(true);
    expect(() => handoff(run, "database", "nope" as never)).toThrow(/Unknown agent role/);
  });

  it("counts string results as evidence", () => {
    const run = createRun(planTask("Add a page"));
    completeTask(run, "t1", "Plan written");
    expect(handoff(run, "planner", "developer").evidence).toContain("Plan written");
  });
});
