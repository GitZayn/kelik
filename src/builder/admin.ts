/**
 * Kelik Website Builder (spec 3.8) — admin dashboard generator.
 *
 * `kelik admin --from page.kelik` reads the page's DATA schemas
 * and generates an admin app *as Kelik source* (dogfooding): the
 * output is an ordinary page with an ACCOUNT login, DATASTATS
 * panels, searchable/paginated DATATABLE browsers, a pending
 * moderation queue for `SUBMIT "queue"` tables, and add-record
 * DATAFORMs. Because the admin is generated source, it compiles
 * to both targets, carries the same proof record, and can be
 * edited by hand or in Kelik Studio afterwards.
 *
 * The admin reuses the page's DATA blocks verbatim (same
 * backends, fields, PERMITs), so GitHub, Supabase and
 * MySQL/PostgreSQL pages all get a working dashboard. When a
 * page mixes backends, the ACCOUNT login matches the first
 * table's backend; tables on other backends render read-only
 * with a note (one ACCOUNT declares one login provider).
 */

import type {
  AccountNode,
  BodyNode,
  ContainerNode,
  DataNode,
  DataViewNode,
  HeadNode,
  LeafNode,
  PageNode,
  ProgramNode,
  Prop,
  StyleNode,
} from "../ast.js";
import type { SourceSpan } from "../diagnostics.js";
import { SPEC_VERSION } from "../grammar.js";
import { parse } from "../parser.js";
import { print } from "../printer.js";
import { defaultTitle, labelFor } from "../data/schema.js";
import type { Diagnostic } from "../diagnostics.js";

const SPAN: SourceSpan = { line: 1, column: 1, endLine: 1, endColumn: 1 };

function prop(name: string, value: string | boolean): Prop {
  return { name, value, span: SPAN };
}

function leaf(tag: LeafNode["tag"], text: string): LeafNode {
  return { kind: "Leaf", tag, text, span: SPAN };
}

function section(children: BodyNode[]): ContainerNode {
  return { kind: "Container", tag: "SECTION", props: [], children, span: SPAN };
}

function dataView(kind: DataViewNode["kind"], table: string, props: Prop[]): DataViewNode {
  return { kind, table, props, span: SPAN };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function loginModeFor(table: DataNode): string {
  if (table.backend === "supabase") return "supabase";
  if (table.backend === "mysql" || table.backend === "postgres") return "api";
  return "github";
}

function submitModeOf(table: DataNode): string {
  const submit = table.props.find((p) => p.name === "SUBMIT");
  return typeof submit?.value === "string" ? submit.value.trim().toLowerCase() : "direct";
}

function singular(title: string): string {
  const lower = title.toLowerCase();
  return lower.endsWith("s") && lower.length > 1 ? lower.slice(0, -1) : lower;
}

function searchFieldsOf(table: DataNode): string[] {
  return table.fields
    .filter((f) => !f.owner && !f.private && ["TEXT", "EMAIL", "TEL", "CHOICE"].includes(f.type.toUpperCase()))
    .slice(0, 3)
    .map((f) => f.name);
}

function joinPairsOf(table: DataNode, tables: DataNode[]): string[] {
  const pairs: string[] = [];
  for (const field of table.fields) {
    if (field.relation === undefined) continue;
    const target = tables.find((t) => t.name === field.relation);
    if (!target) continue;
    const label =
      target.fields.find((f) => f.name === "name" && !f.private) ??
      target.fields.find((f) => !f.private && !f.owner && f.relation === undefined);
    if (label) pairs.push(`${target.name}.${label.name}`);
  }
  return pairs;
}

function tableSection(table: DataNode, tables: DataNode[], loginMode: string): ContainerNode {
  const title = defaultTitle(table.name);
  const loginMatches = loginModeFor(table) === loginMode;
  const submit = submitModeOf(table);
  const search = searchFieldsOf(table);
  const joins = joinPairsOf(table, tables);
  const numericFields = table.fields
    .filter((f) => ["NUMBER", "MONEY"].includes(f.type.toUpperCase()))
    .map((f) => f.name);

  const children: BodyNode[] = [leaf("H2", title)];

  const statsProps: Prop[] = [prop("TITLE", `${title} at a glance`), prop("COUNT", true)];
  if (numericFields.length > 0) statsProps.push(prop("SUM", numericFields.join(",")));
  statsProps.push(prop("RECENT", true));
  children.push(dataView("DataStats", table.name, statsProps));

  const tableProps = (heading: string, pending: boolean): Prop[] => {
    const props: Prop[] = [prop("TITLE", heading)];
    if (pending) props.push(prop("FILTER", "status=pending"));
    if (loginMatches) props.push(prop("EDITABLE", true));
    if (search.length > 0) props.push(prop("SEARCH", search.join(",")));
    props.push(prop("PAGE", "25"));
    props.push(prop("SORT", "created desc"));
    if (joins.length > 0) props.push(prop("JOIN", joins.join(",")));
    return props;
  };

  if (submit === "queue") {
    children.push(dataView("DataTable", table.name, tableProps(`Pending ${title.toLowerCase()}`, true)));
  }
  children.push(dataView("DataTable", table.name, tableProps(`${title} records`, false)));

  if (loginMatches) {
    children.push(
      dataView("DataForm", table.name, [
        prop("TITLE", `Add ${singular(title)}`),
        prop("SUBMIT", "direct"),
        prop("BUTTON", "Add record"),
      ]),
    );
  } else if (submit === "pr" || submit === "queue") {
    children.push(
      dataView("DataForm", table.name, [
        prop("TITLE", `Add ${singular(title)}`),
        prop("SUBMIT", submit),
        prop("BUTTON", "Add record"),
      ]),
    );
    children.push(
      leaf(
        "P",
        `This table uses a different sign-in than the rest of this admin page, so its records are read-only here. Submissions still arrive through the form above.`,
      ),
    );
  } else {
    children.push(
      leaf(
        "P",
        `This table uses a different sign-in than the rest of this admin page, so it is read-only here.`,
      ),
    );
  }

  return section(children);
}

/** Generate admin Kelik source from a parsed page program. */
export function generateAdminSource(program: ProgramNode): string {
  const page = program.page;
  const pageName = page?.name ?? "Site";
  const tables = page?.data ?? [];
  const loginMode = tables.length > 0 ? loginModeFor(tables[0] as DataNode) : "github";

  const language = page?.head?.props.find((p) => p.name === "LANGUAGE");
  const head: HeadNode = {
    kind: "Head",
    props: [
      prop("TITLE", `${pageName} admin`),
      prop("DESCRIPTION", `Admin dashboard for ${pageName}: records, approvals and totals.`),
      ...(language && typeof language.value === "string" ? [prop("LANGUAGE", language.value)] : [prop("LANGUAGE", "English")]),
    ],
    span: SPAN,
  };
  const style: StyleNode = page?.style
    ? clone(page.style)
    : {
        kind: "Style",
        props: [prop("BACKGROUND", "#F7F7F8"), prop("COLOR", "#1F2430"), prop("FONT", "Arial")],
        rules: [],
        span: SPAN,
      };
  const account: AccountNode | null =
    tables.length > 0 ? { kind: "Account", props: [prop("LOGIN", loginMode)], span: SPAN } : null;

  const bodyChildren: BodyNode[] = [
    leaf("H1", `${pageName} admin`),
    leaf(
      "P",
      tables.length > 0
        ? "Sign in to manage records. Approvals, edits and totals save to the same database as the public page."
        : "This page declares no DATA tables yet, so there is nothing to administer. Add a DATA block to the page and run kelik admin again.",
    ),
  ];
  for (const table of tables) bodyChildren.push(tableSection(table, tables, loginMode));

  const adminPage: PageNode = {
    kind: "Page",
    name: `${pageName} Admin`,
    head,
    style,
    body: { kind: "Body", children: bodyChildren, span: SPAN },
    script: null,
    account,
    data: clone(tables),
    layout: null,
    business: null,
    styles: page?.styles ? clone(page.styles) : null,
    fonts: page?.fonts ? clone(page.fonts) : [],
    actions: [],
    payments: [],
    functions: [],
    triggers: [],
    schedules: [],
    apis: [],
    components: [],
    span: SPAN,
  };
  const adminProgram: ProgramNode = {
    kind: "Program",
    specVersion: SPEC_VERSION,
    declaredVersion: SPEC_VERSION,
    page: adminPage,
    span: SPAN,
  };
  return print(adminProgram);
}

/** Parse page source and generate its admin source. */
export function generateAdminFromSource(source: string): { source: string | null; diagnostics: Diagnostic[] } {
  const { ast, diagnostics } = parse(source);
  if (ast === null || ast.page === null) return { source: null, diagnostics };
  return { source: generateAdminSource(ast), diagnostics };
}
