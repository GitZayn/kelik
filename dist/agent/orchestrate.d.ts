/** Kelik agent orchestration (3.20.27): database intelligence,
 * structured generation contracts, and multi-agent task planning.
 *
 * Everything here is pure and deterministic: same input, same output,
 * no I/O, no model calls. Any AI model/agent drives these tools;
 * Kelik supplies the schema knowledge, the contract checks, and the
 * task graph. Inputs are never mutated (the one exception is a Run,
 * which is state by design — transitions update it in place and also
 * return it, so both `completeTask(run, ...)` and
 * `run = completeTask(run, ...)` styles work).
 */
import type { AgentFiles, Finding } from "./types.js";
export interface SchemaColumn {
    name: string;
    /** Normalised type, e.g. "VARCHAR(255)", "INT", "DECIMAL(10,2)". */
    type: string;
    nullable: boolean;
    primaryKey: boolean;
    references?: {
        table: string;
        column?: string;
    };
}
export interface ForeignKey {
    column: string;
    referencesTable: string;
    referencesColumn?: string;
    onDelete?: string;
    onUpdate?: string;
}
export interface SchemaTable {
    name: string;
    columns: SchemaColumn[];
    foreignKeys: ForeignKey[];
}
export interface Schema {
    tables: SchemaTable[];
}
/**
 * Parse CREATE TABLE statements (MySQL/Postgres-ish) into a schema.
 * Handles quoted identifiers, schema-qualified names, inline and
 * table-level PRIMARY KEY / FOREIGN KEY, inline REFERENCES, NOT NULL,
 * sized types (VARCHAR(255), DECIMAL(10,2), ENUM(...)), UNSIGNED and
 * Postgres array types. Non-CREATE-TABLE statements are ignored, as
 * are UNIQUE/KEY/INDEX/CHECK entries. A repeated table replaces the
 * earlier definition (last CREATE wins, like a re-run migration file).
 */
export declare function parseSchema(sql: string): Schema;
/**
 * Merged schema for a whole project: every `.sql` file (CREATE TABLE)
 * plus Kelik DATA blocks in `.kelik` files. Files are read in sorted
 * path order for determinism; same-named tables merge column-wise,
 * later definitions winning per column.
 */
export declare function schemaFromProject(files: AgentFiles): Schema;
export interface MigrationPlan {
    statements: string[];
    rollback: string[];
    warnings: string[];
    /** True when the forward plan drops a table or column. */
    destructive: boolean;
}
/**
 * Plan a migration between two SQL schemas. Order is data-preserving:
 * create new tables, add columns, alter columns, and only then drop
 * columns/tables (each drop is flagged destructive with a warning).
 * Rollback reverses every step where possible; rolling back a drop
 * restores structure only — the warning says the data is gone.
 * Primary-key changes are reported as warnings, never auto-planned.
 */
export declare function planMigration(fromSql: string, toSql: string): MigrationPlan;
/**
 * Validate one SQL statement against a schema. Findings use KDB codes:
 * KDB000 empty, KDB001 unknown table, KDB002 unknown column,
 * KDB003 SELECT * (warning), KDB004 DELETE/UPDATE without WHERE
 * (error), KDB005 string-concatenation injection risk (error),
 * KDB006 destructive statement (warning). Column checking is
 * heuristic (identifiers outside keywords/functions/aliases must
 * exist on a referenced table) and only runs when at least one
 * referenced table is known.
 */
export declare function validateQuery(sql: string, schema: Schema | SchemaTable[]): Finding[];
export interface ContractSpec {
    page: string;
    components?: string[];
    required?: string[];
    forbidden?: string[];
}
export interface Contract {
    page: string;
    components: string[];
    required: string[];
    forbidden: string[];
}
export interface ContractCheck {
    ok: boolean;
    findings: Finding[];
}
/**
 * Normalise a generation contract: page name trimmed, component /
 * required / forbidden lists trimmed, single-word constructs
 * uppercased (hero -> HERO, booking-form -> BOOKING_FORM), blanks and
 * duplicates dropped, order preserved. The input spec is not mutated.
 */
export declare function defineContract(spec: ContractSpec): Contract;
/**
 * Check generated Kelik source against a contract. KCON codes:
 * KCON001 no PAGE, KCON002 page name mismatch, KCON003 required
 * missing, KCON004 forbidden present, KCON005 END with nothing open,
 * KCON006 unclosed block, KCON007 END name mismatch, KCON008
 * component missing, KCON009 required-and-forbidden contradiction.
 * `ok` is true when no error-severity finding exists.
 */
export declare function checkContract(source: string, contract: Contract): ContractCheck;
/**
 * Deterministic, compilable Kelik skeleton for a contract: PAGE/HEAD/
 * BODY with an H1, then each component (and each required construct
 * not already covered) as a valid block. Named components such as
 * HERO or PRICING become labelled SECTIONs, which checkContract
 * accepts. Anything also listed as forbidden is omitted. The result
 * passes checkContract and compiles with compile().
 */
export declare function scaffoldPage(contract: Contract): string;
export type AgentRole = "planner" | "developer" | "debugger" | "database" | "security" | "testing";
export interface RoleDefinition {
    role: AgentRole;
    title: string;
    responsibilities: string[];
    allowedTools: string[];
}
export declare const AGENT_ROLES: Record<AgentRole, RoleDefinition>;
export interface PlannedTask {
    id: string;
    role: AgentRole;
    title: string;
    dependsOn: string[];
    inputs: string[];
    acceptance: string[];
}
/**
 * Decompose a request into a deterministic, ordered task graph
 * (ids t1..tn). Keyword-driven: bug/fix -> debugger first;
 * booking/database/schema -> database step; auth/payment/security ->
 * security review; design/layout -> developer design step. Always
 * starts with the planner and ends with a testing/verification step.
 * `files`, when given, fills each task's inputs with the most
 * relevant paths.
 */
export declare function planTask(task: string, files?: AgentFiles): PlannedTask[];
export type TaskStatus = "pending" | "ready" | "done" | "failed" | "blocked";
export type RunStatus = "pending" | "running" | "complete" | "failed" | "blocked";
export interface TaskResult {
    summary?: string;
    decisions?: string[];
    filesChanged?: string[];
    evidence?: string[];
    openRisks?: string[];
    [key: string]: unknown;
}
export interface RunTask extends PlannedTask {
    status: TaskStatus;
    result?: TaskResult | string;
    error?: string;
    attempts: number;
}
export interface Run {
    status: RunStatus;
    tasks: RunTask[];
}
/** Start a run from a plan. The plan is deep-cloned, never mutated. */
export declare function createRun(plan: PlannedTask[]): Run;
/** Mark a ready task done, storing its result for handoffs. */
export declare function completeTask(run: Run, id: string, result?: TaskResult | string): Run;
/** Mark a ready task failed; every transitive dependent is blocked. */
export declare function failTask(run: Run, id: string, error: string): Run;
/**
 * Recovery: reset a failed task (and its blocked dependents) so the
 * run can proceed. Retrying a blocked task resets the failed
 * ancestor(s) blocking it. Done tasks are never reset.
 */
export declare function retryTask(run: Run, id: string): Run;
export interface RunSummary {
    status: RunStatus;
    total: number;
    done: number;
    failed: number;
    blocked: number;
    ready: number;
    pending: number;
    /** Ids of tasks that can start now. */
    next: string[];
    complete: boolean;
}
export declare function runSummary(run: Run): RunSummary;
export interface HandoffPacket {
    from: AgentRole;
    to: AgentRole;
    /** Title of the next task awaiting the receiving role. */
    task: string;
    decisions: string[];
    filesChanged: string[];
    evidence: string[];
    openRisks: string[];
}
/**
 * Structured context packet from one role to another, built from the
 * run state: decisions/files/evidence recorded via completeTask
 * results (string results count as evidence), plus open risks from
 * failed/blocked tasks and recorded risks.
 */
export declare function handoff(run: Run, fromRole: AgentRole, toRole: AgentRole): HandoffPacket;
