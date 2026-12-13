/**
 * Content types completion: repeater/group/relationship fields
 * with validation, entry DB wiring (auto tables + parameterised
 * SQL for MySQL/Postgres, Supabase DDL, local store), admin
 * model functions, and build-time archive/single/term page
 * generation (published only, sources compile clean).
 */
import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler.js";
import {
  contentStoreFromRows,
  contentStoreReadQueries,
  contentStoreReplaceStatements,
  contentStoreToRows,
  createEntry,
  createLocalContentStore,
  deleteContentType,
  deleteTaxonomy,
  duplicateEntry,
  emptyContentStore,
  loadContentStoreSql,
  parseContentStore,
  registerContentType,
  relationshipOptions,
  resolveRelationship,
  saveContentStoreSql,
  setEntryStatus,
  updateContentType,
  validateEntryValues,
  validateFieldDef,
  validateFieldValue,
  type ContentStore,
  type CustomFieldDef,
} from "../src/studio/content-types.js";
import {
  autoTablePlan,
  CONTENT_TABLES,
  supabaseAutoTablesSql,
} from "../src/studio/auto-tables.js";
import {
  generateEntryPages,
  prepareEntryPages,
  visibleEntries,
} from "../src/studio/entry-pages.js";

const NOW = new Date("2026-12-13T10:00:00Z");

function seededStore(): ContentStore {
  let store = emptyContentStore();
  store = registerContentType(store, {
    slug: "agents",
    label: "Agents",
    singular: "Agent",
    fields: [
      { name: "phone", label: "Phone", type: "text", required: true },
      {
        name: "office",
        label: "Office",
        type: "group",
        subFields: [
          { name: "town", label: "Town", type: "text", required: true },
          { name: "postcode", label: "Postcode", type: "text", defaultValue: "TBC" },
        ],
      },
    ],
  });
  store = registerContentType(store, {
    slug: "properties",
    label: "Properties",
    singular: "Property",
    taxonomies: [
      {
        slug: "areas",
        label: "Areas",
        hierarchical: true,
        terms: [
          { slug: "kent", label: "Kent" },
          { slug: "maidstone", label: "Maidstone", parent: "kent" },
        ],
      },
    ],
    fields: [
      { name: "price", label: "Price", type: "number", min: 0 },
      {
        name: "rooms",
        label: "Rooms",
        type: "repeater",
        minRows: 1,
        maxRows: 3,
        subFields: [
          { name: "name", label: "Room name", type: "text", required: true },
          { name: "size", label: "Size (m²)", type: "number", min: 1 },
        ],
      },
      {
        name: "agent",
        label: "Agent",
        type: "relationship",
        relatedType: "agents",
        required: true,
      },
      {
        name: "similar",
        label: "Similar properties",
        type: "relationship",
        relatedType: "properties",
        multiple: true,
      },
    ],
  });
  store = createEntry(store, "agents", {
    title: "Ada Lovelace",
    slug: "ada",
    status: "published",
    values: { phone: "01622 000000", office: { town: " Maidstone " } },
  }, { now: NOW, id: "agent-1" }).store;
  store = createEntry(store, "properties", {
    title: "Rose Cottage",
    slug: "rose-cottage",
    status: "published",
    body: "A **lovely** cottage.\n\n## Garden\n\nBig and sunny.",
    excerpt: "A lovely cottage in Maidstone.",
    cover: "assets/rose.jpg",
    coverAlt: "Rose Cottage front",
    author: "Ada",
    terms: { areas: ["maidstone"] },
    values: {
      price: 350000,
      rooms: [
        { name: "Kitchen", size: 14 },
        { name: "Lounge", size: 20 },
      ],
      agent: "ada",
    },
  }, { now: NOW, id: "prop-1" }).store;
  store = createEntry(store, "properties", {
    title: "Secret Draft House",
    slug: "secret-draft",
    status: "draft",
    values: { rooms: [{ name: "Hall" }], agent: "agent-1" },
  }, { now: NOW, id: "prop-2" }).store;
  return store;
}

describe("composite field definitions", () => {
  it("group/repeater need sub-fields; duplicates and misplaced config refused", () => {
    expect(validateFieldDef({ name: "g", label: "G", type: "group" })[0]?.message)
      .toMatch(/needs at least one sub-field/);
    expect(validateFieldDef({
      name: "r", label: "R", type: "repeater",
      subFields: [
        { name: "a", label: "A", type: "text" },
        { name: "a", label: "A again", type: "text" },
      ],
    }).map((p) => p.message).join(" ")).toMatch(/defined twice/);
    expect(validateFieldDef({
      name: "t", label: "T", type: "text",
      subFields: [{ name: "a", label: "A", type: "text" }],
    })[0]?.message).toMatch(/cannot hold sub-fields/);
  });

  it("repeater row bounds and nesting depth are checked", () => {
    const bad = validateFieldDef({
      name: "r", label: "R", type: "repeater", minRows: 5, maxRows: 2,
      subFields: [{ name: "a", label: "A", type: "text" }],
    });
    expect(bad.map((p) => p.message).join(" ")).toMatch(/at least 5 rows but allows at most 2/);
    const nest = (depth: number): CustomFieldDef =>
      depth === 0
        ? { name: "leaf", label: "Leaf", type: "text" }
        : { name: `g${depth}`, label: `G${depth}`, type: "group", subFields: [nest(depth - 1)] };
    expect(validateFieldDef(nest(5)).map((p) => p.message).join(" "))
      .toMatch(/more than 3 levels deep/);
    expect(validateFieldDef(nest(2))).toEqual([]);
  });

  it("relationship must name a registered, non-reserved type", () => {
    expect(validateFieldDef({ name: "x", label: "X", type: "relationship" })[0]?.message)
      .toMatch(/must name the content type/);
    expect(validateFieldDef({
      name: "x", label: "X", type: "relationship", relatedType: "posts",
    })[0]?.message).toMatch(/built-in screen/);
    expect(() =>
      registerContentType(emptyContentStore(), {
        slug: "homes", label: "Homes",
        fields: [{ name: "agent", label: "Agent", type: "relationship", relatedType: "agents" }],
      }),
    ).toThrow(/not registered yet\. Register "agents" first/);
    // Self-relationship is allowed at registration time.
    const store = registerContentType(emptyContentStore(), {
      slug: "homes", label: "Homes",
      fields: [{ name: "similar", label: "Similar", type: "relationship", relatedType: "homes", multiple: true }],
    });
    expect(store.types).toHaveLength(1);
  });
});

describe("composite field values", () => {
  it("group values normalise: trim, defaults, unknown keys refused", () => {
    const store = seededStore();
    const ada = store.entries.find((e) => e.slug === "ada");
    expect(ada?.values.office).toEqual({ town: "Maidstone", postcode: "TBC" });
    const type = store.types.find((t) => t.slug === "agents") as never;
    const bad = validateEntryValues(type, {
      phone: "1", office: { town: "Kent", bogus: true },
    }, { store });
    expect(bad.ok).toBe(false);
    expect(bad.problems.map((p) => p.message).join(" ")).toMatch(/not a sub-field of "Office"/);
    const missing = validateEntryValues(type, { phone: "1", office: {} }, { store });
    expect(missing.problems.map((p) => p.message).join(" ")).toMatch(/Office › Town" is required/);
  });

  it("repeater enforces row bounds and per-row sub-field rules", () => {
    const store = seededStore();
    const type = store.types.find((t) => t.slug === "properties") as never;
    const base = { agent: "ada" };
    expect(validateEntryValues(type, { ...base, rooms: [] }, { store })
      .problems.map((p) => p.message).join(" ")).toMatch(/at least 1 row/);
    expect(validateEntryValues(type, {
      ...base,
      rooms: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }],
    }, { store }).problems.map((p) => p.message).join(" ")).toMatch(/at most 3 rows/);
    expect(validateEntryValues(type, {
      ...base, rooms: [{ name: "Kitchen" }, { size: 0 }],
    }, { store }).problems.map((p) => p.message).join(" "))
      .toMatch(/Rooms row 2 › Room name" is required/);
    const ok = validateEntryValues(type, {
      ...base, rooms: [{ name: " Kitchen ", size: 12 }],
    }, { store });
    expect(ok.ok).toBe(true);
    expect(ok.values.rooms).toEqual([{ name: "Kitchen", size: 12 }]);
  });

  it("relationship checks existence, de-duplicates and refuses self-links", () => {
    const store = seededStore();
    const type = store.types.find((t) => t.slug === "properties") as never;
    const rooms = [{ name: "Hall" }];
    expect(validateEntryValues(type, { rooms, agent: "nobody" }, { store })
      .problems.map((p) => p.message).join(" ")).toMatch(/not a Agent entry/);
    const deduped = validateEntryValues(type, {
      rooms, agent: "ada", similar: ["rose-cottage", "rose-cottage"],
    }, { store });
    expect(deduped.ok).toBe(true);
    expect(deduped.values.similar).toEqual(["rose-cottage"]);
    expect(() =>
      createEntry(store, "properties", {
        title: "Self Linker", slug: "self-linker",
        values: { rooms, agent: "ada", similar: ["self-linker"] },
      }, { now: NOW }),
    ).toThrow(/cannot link an entry to itself/);
    // Linking to a draft is allowed at save time (it may publish later).
    const withDraft = createEntry(store, "properties", {
      title: "Draft Linker", slug: "draft-linker", status: "published",
      values: { rooms, agent: "ada", similar: ["secret-draft"] },
    }, { now: NOW });
    expect(withDraft.entry.values.similar).toEqual(["secret-draft"]);
  });

  it("validateFieldValue works standalone for composite shapes", () => {
    const field: CustomFieldDef = {
      name: "rooms", label: "Rooms", type: "repeater", minRows: 1,
      subFields: [{ name: "name", label: "Name", type: "text", required: true }],
    };
    expect(validateFieldValue(field, [{ name: "Hall" }])).toBeNull();
    expect(validateFieldValue(field, "nope")).toMatch(/list of rows/);
    expect(validateFieldValue(field, [])).toMatch(/at least 1 row/);
  });
});

describe("admin model functions", () => {
  it("updateContentType refuses a schema that would break entries", () => {
    const store = seededStore();
    const renamed = updateContentType(store, "properties", { label: "Homes for sale" });
    expect(renamed.types.find((t) => t.slug === "properties")?.label).toBe("Homes for sale");
    expect(() =>
      updateContentType(store, "properties", {
        fields: [
          { name: "price", label: "Price", type: "number", required: true, min: 999999 },
        ],
      }),
    ).toThrow(/would break/);
  });

  it("deleteContentType guards entries and inbound relationships", () => {
    const store = seededStore();
    expect(() => deleteContentType(store, "properties")).toThrow(/still has 2 entries/);
    expect(() => deleteContentType(store, "agents", { force: true }))
      .toThrow(/links to "Agents"/);
    const gone = deleteContentType(store, "properties", { force: true });
    expect(gone.types.map((t) => t.slug)).toEqual(["agents"]);
    expect(gone.entries.every((e) => e.typeSlug === "agents")).toBe(true);
    expect(() => deleteTaxonomy(store, "areas")).toThrow(/used by "Properties"/);
  });

  it("duplicate, status, picker options and resolution", () => {
    const store = seededStore();
    const dup = duplicateEntry(store, "properties", "rose-cottage", NOW);
    expect(dup.entry.slug).toBe("rose-cottage-copy");
    expect(dup.entry.status).toBe("draft");
    expect(dup.entry.values.rooms).toEqual([
      { name: "Kitchen", size: 14 },
      { name: "Lounge", size: 20 },
    ]);
    const published = setEntryStatus(dup.store, "properties", "secret-draft", "published", NOW);
    expect(visibleEntries(published.store, "properties").map((e) => e.slug))
      .toContain("secret-draft");
    expect(relationshipOptions(store, "agents", "ada")).toEqual([
      { id: "agent-1", slug: "ada", title: "Ada Lovelace", status: "published" },
    ]);
    const agentField = store.types
      .find((t) => t.slug === "properties")?.fields
      .find((f) => f.name === "agent") as CustomFieldDef;
    expect(resolveRelationship(store, agentField, "ada").map((e) => e.title))
      .toEqual(["Ada Lovelace"]);
  });
});

describe("entry DB wiring", () => {
  it("auto tables include content tables for MySQL, Postgres and Supabase", () => {
    expect(CONTENT_TABLES.map((t) => t.name))
      .toEqual(["content_types", "content_taxonomies", "content_entries"]);
    for (const dialect of ["mysql", "postgres"] as const) {
      const plan = autoTablePlan(dialect, "kelik_");
      const names = plan.map((t) => t.name);
      expect(names).toContain("kelik_content_types");
      expect(names).toContain("kelik_content_entries");
      const entries = plan.find((t) => t.name === "kelik_content_entries");
      expect(entries?.sql).toMatch(/type_slug/);
      expect(entries?.sql).not.toMatch(/\bDROP\b|TRUNCATE/i);
    }
    const supabase = supabaseAutoTablesSql("kelik_");
    expect(supabase).toContain("create table if not exists kelik_content_entries");
    expect(supabase).toContain("alter table kelik_content_entries enable row level security;");
  });

  it("rows round-trip through the store shape", () => {
    const store = seededStore();
    const rows = contentStoreToRows(store);
    expect(rows.entries.find((r) => r.slug === "rose-cottage")?.type_slug).toBe("properties");
    const back = contentStoreFromRows(rows);
    expect(back.problems).toEqual([]);
    expect(back.store).toEqual(store);
    const broken = contentStoreFromRows({
      types: [{ id: "x", data: "{not json" }],
    });
    expect(broken.problems[0]?.message).toMatch(/could not be read/);
  });

  it("replace statements are parameterised for both dialects", () => {
    const store = seededStore();
    const mysql = contentStoreReplaceStatements("mysql", "kelik_", store);
    expect(mysql[0]?.sql).toBe("DELETE FROM `kelik_content_entries`");
    const insert = mysql.find(
      (s) => s.sql.startsWith("INSERT INTO `kelik_content_entries`") && s.params.includes("Rose Cottage"),
    );
    expect(insert?.sql).toContain("VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    expect(insert?.sql).not.toContain("Rose Cottage");
    expect(insert?.params).toContain("Rose Cottage");
    const pg = contentStoreReplaceStatements("postgres", "site_", store);
    const pgInsert = pg.find((s) => s.sql.startsWith("INSERT INTO site_content_entries"));
    expect(pgInsert?.sql).toContain("VALUES ($1, $2, $3, $4, $5, $6, $7, $8)");
    expect(() => contentStoreReplaceStatements("mysql", "bad;prefix", store))
      .toThrow(/not a safe SQL identifier/);
    expect(contentStoreReadQueries("postgres", "kelik_").map((q) => q.key))
      .toEqual(["types", "taxonomies", "entries"]);
  });

  it("save/load through a SQL executor round-trips the store", async () => {
    const store = seededStore();
    const tables = new Map<string, Record<string, unknown>[]>();
    const executor = {
      async query(sql: string, params: unknown[]) {
        const del = /^DELETE FROM (\w+)$/.exec(sql);
        if (del) { tables.set(del[1] as string, []); return []; }
        const ins = /^INSERT INTO (\w+) \(([^)]+)\)/.exec(sql);
        if (ins) {
          const columns = (ins[2] as string).split(", ");
          const row = Object.fromEntries(columns.map((c, i) => [c, params[i]]));
          tables.set(ins[1] as string, [...(tables.get(ins[1] as string) ?? []), row]);
          return [];
        }
        const sel = /^SELECT .* FROM (\w+)$/.exec(sql);
        if (sel) return tables.get(sel[1] as string) ?? [];
        throw new Error(`unexpected SQL: ${sql}`);
      },
    };
    await saveContentStoreSql(executor, "postgres", "kelik_", store);
    const loaded = await loadContentStoreSql(executor, "postgres", "kelik_");
    expect(loaded.problems).toEqual([]);
    expect(loaded.store).toEqual(store);
  });

  it("local store persists, labels itself and refuses invalid saves", () => {
    const store = seededStore();
    let text: string | null = null;
    const local = createLocalContentStore({
      read: () => text,
      write: (t) => { text = t; },
    });
    expect(local.kind).toBe("local");
    expect(local.label).toMatch(/Local only/);
    expect(local.load().store.types).toEqual([]);
    local.save(store);
    expect(local.load().store).toEqual(store);
    const invalid = parseContentStore({
      version: 1,
      types: [{ slug: "posts", label: "Posts", supports: [], taxonomies: [], fields: [], hasArchive: true, permalinkBase: "posts" }],
      taxonomies: [], entries: [],
    }).store;
    expect(() => local.save(invalid)).toThrow(/built-in screen/);
  });
});

describe("build-time entry pages", () => {
  it("generates archive, single and term pages; drafts never appear", () => {
    const store = seededStore();
    const { pages, problems } = generateEntryPages(store, {
      siteName: "Rose Estates",
      siteUrl: "https://rose.example.co.uk",
    });
    expect(problems).toEqual([]);
    const paths = pages.map((p) => p.path);
    expect(paths).toContain("properties/index.html");
    expect(paths).toContain("properties/rose-cottage/index.html");
    expect(paths).toContain("agents/index.html");
    expect(paths).toContain("areas/maidstone/index.html");
    expect(paths).toContain("areas/kent/index.html"); // hierarchical: descendant entries count
    const allSources = pages.map((p) => p.source).join("\n");
    expect(allSources).not.toContain("Secret Draft House");
    expect(allSources).not.toContain("secret-draft");

    const archive = pages.find((p) => p.path === "properties/index.html");
    expect(archive?.nav).toBe(true);
    expect(archive?.source).toContain('H1 "Properties"');
    expect(archive?.source).toContain("Rose Cottage");
    expect(archive?.source).toContain('URL "rose-cottage/"');
    expect(archive?.source).toContain('CANONICAL "https://rose.example.co.uk/properties/"');

    const single = pages.find((p) => p.path === "properties/rose-cottage/index.html");
    expect(single?.nav).toBe(false);
    expect(single?.source).toContain('H1 "Rose Cottage"');
    expect(single?.source).toContain("Price"); // scalar field
    expect(single?.source).toContain("350000");
    expect(single?.source).toContain("Rooms"); // repeater
    expect(single?.source).toContain("Room name: Kitchen");
    expect(single?.source).toContain("Ada Lovelace"); // relationship link text
    expect(single?.source).toContain('URL "../../agents/ada/"');
    expect(single?.source).toContain('URL "../"'); // back to archive
    expect(single?.source).toContain("Maidstone"); // term label
  });

  it("relationship to a draft renders without the link and reports it", () => {
    let store = seededStore();
    store = createEntry(store, "properties", {
      title: "Draft Linker", slug: "draft-linker", status: "published",
      values: { rooms: [{ name: "Hall" }], agent: "ada", similar: ["secret-draft"] },
    }, { now: NOW }).store;
    const { pages, problems } = generateEntryPages(store);
    const single = pages.find((p) => p.path === "properties/draft-linker/index.html");
    expect(single?.source).not.toContain("Secret Draft House");
    expect(problems.map((p) => p.message).join(" ")).toMatch(/not published/);
  });

  it("every generated source compiles clean", () => {
    const store = seededStore();
    const { pages } = generateEntryPages(store, { siteName: "Rose Estates" });
    expect(pages.length).toBeGreaterThanOrEqual(5);
    for (const page of pages) {
      const result = compile(page.source);
      const errors = result.diagnostics.filter((d) => d.severity === "error");
      expect(errors, `${page.path}: ${JSON.stringify(errors)}`).toEqual([]);
      expect(result.html).toBeTruthy();
    }
    const single = compile(
      pages.find((p) => p.path === "properties/rose-cottage/index.html")?.source as string,
    );
    expect(single.html).toContain("Rose Cottage");
    expect(single.html).toContain("Kitchen");
  });

  it("prepareEntryPages augments a project like prepareBlog", () => {
    const store = seededStore();
    const project = {
      name: "Rose Estates",
      entry: "src/index.kelik",
      pages: [{ file: "src/index.kelik", path: "index.html", label: "Home" }],
      layouts: { main: "src/layouts/main.kelik" },
    } as never;
    const files = { read: () => null, list: () => [] };
    const prepared = prepareEntryPages(project, files, store);
    expect(prepared).not.toBeNull();
    const paths = (prepared?.project.pages ?? []).map((p) => p.path);
    expect(paths[0]).toBe("index.html");
    expect(paths).toContain("properties/index.html");
    expect(paths).toContain("properties/rose-cottage/index.html");
    expect(prepared?.files.read("src/properties/rose-cottage.kelik"))
      .toContain('LAYOUT "main"');
    expect(prepareEntryPages(project, files, emptyContentStore())).toBeNull();
  });
});
