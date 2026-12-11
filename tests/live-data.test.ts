/**
 * Live-Data Mode (spec 3.12): BIND content bindings, snapshot
 * baking, the refresh runtime, proof/verify claims, the
 * server-side write API and the demo endpoint.
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compile } from "../src/compiler.js";
import { parse } from "../src/parser.js";
import { print, canonicalize } from "../src/printer.js";
import { verifyDocument } from "../src/verify.js";
import { parseProjectJson } from "../src/project.js";
import { extractDataSchema } from "../src/data/schema.js";
import {
  acceptLivePayload,
  collectBindings,
  extractLiveConfig,
  parseLivePayload,
  snapshotHashOf,
  substitutePlaceholders,
  type LiveProjectConfig,
} from "../src/live/model.js";
import { fetchLiveRows, liveWrite, readLocalTable, validateLiveWrite } from "../src/live/write.js";
import { createLiveServer } from "../src/live/serve.js";

const LIVE_GITHUB: LiveProjectConfig = { backend: "github", repo: "me/site" };
const PUBLIC_REPOS = { "me/site": "public" as const };

function livePage(bindBody: string, dataExtra = "", dataHead = 'DATA "prices" GITHUB "me/site" LIVE'): string {
  return [
    'PAGE "Gym"',
    "HEAD",
    '    TITLE "Gym prices"',
    '    DESCRIPTION "Live gym prices and reviews."',
    "END HEAD",
    dataHead,
    '    REPO "public"',
    '    FIELD "name" TEXT REQUIRED',
    '    FIELD "price" MONEY REQUIRED',
    ...(dataExtra ? [dataExtra] : []),
    "    RECORD",
    '        "name" "Standard"',
    '        "price" "45"',
    "    END RECORD",
    "    RECORD",
    '        "name" "Premium"',
    '        "price" "65"',
    "    END RECORD",
    "END DATA",
    "BODY",
    "    MAIN",
    '        H1 "Gym"',
    bindBody,
    "    END",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

const BIND = [
  '        BIND "prices"',
  "            TEMPLATE",
  '                H3 "{name}"',
  '                P "From £{price} per month"',
  "            END TEMPLATE",
  "        END BIND",
].join("\n");

function errors(source: string, options?: Parameters<typeof compile>[1]): string[] {
  return compile(source, { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS, ...options })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
}

describe("live grammar + parsing", () => {
  it("parses DATA LIVE and BIND/TEMPLATE", () => {
    const { ast, diagnostics } = parse(livePage(BIND));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ast?.page?.data[0]?.live).toBe(true);
    const main = ast?.page?.body?.children.find((c) => c.kind === "Container");
    const bind = main?.kind === "Container" ? main.children.find((c) => c.kind === "Bind") : undefined;
    expect(bind?.kind).toBe("Bind");
    if (bind?.kind === "Bind") {
      expect(bind.table).toBe("prices");
      expect(bind.template).toHaveLength(2);
    }
  });

  it("printer round-trips BIND and the LIVE header", () => {
    const source = livePage(BIND);
    const first = parse(source);
    expect(first.ast).not.toBeNull();
    const printed = print(first.ast as NonNullable<typeof first.ast>);
    expect(printed).toContain('BIND "prices"');
    expect(printed).toContain("LIVE");
    const second = parse(printed);
    expect(canonicalize(second.ast as NonNullable<typeof second.ast>)).toEqual(
      canonicalize(first.ast as NonNullable<typeof first.ast>),
    );
  });

  it("LIVE TRUE prop line also marks the table live", () => {
    const source = livePage(BIND, "    LIVE TRUE", 'DATA "prices" GITHUB "me/site"');
    const result = compile(source, { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    expect(result.proof?.live?.bindings[0]?.live).toBe(true);
    expect(result.html).toContain("window.KelikLive");
  });
});

describe("live semantic checks (KL3121–KL3129)", () => {
  it("KL3121 unknown BIND table", () => {
    expect(errors(livePage(BIND.replace('"prices"', '"prcies"')))).toContain("KL3121");
  });

  it("KL3122 unknown placeholder field", () => {
    expect(errors(livePage(BIND.replace("{name}", "{naem}")))).toContain("KL3122");
  });

  it("KL3123 no resolvable read URL", () => {
    const source = livePage(BIND, "", 'DATA "prices" LIVE');
    expect(errors(source, { live: null })).toContain("KL3123");
  });

  it("KL3124 protected field in template", () => {
    const source = livePage(
      BIND.replace("{name}", "{secret}"),
      '    FIELD "secret" TEXT PRIVATE',
    );
    expect(errors(source)).toContain("KL3124");
  });

  it("KL3125 github repo not recorded public", () => {
    const source = livePage(BIND).replace('    REPO "public"\n', "");
    expect(errors(source, { dataRepos: {} })).toContain("KL3125");
  });

  it("KL3126 disallowed template node + empty template", () => {
    const withInput = livePage(
      [
        '        BIND "prices"',
        "            TEMPLATE",
        "                INPUT",
        '                    TYPE "TEXT"',
        '                    NAME "x"',
        "                END",
        "            END TEMPLATE",
        "        END BIND",
      ].join("\n"),
    );
    expect(errors(withInput)).toContain("KL3126");
    const empty = livePage(
      ['        BIND "prices"', "            TEMPLATE", "            END TEMPLATE", "        END BIND"].join("\n"),
    );
    expect(errors(empty)).toContain("KL3126");
  });

  it("KL3127 invalid REFRESH", () => {
    const source = livePage(BIND.replace('BIND "prices"', 'BIND "prices"\n            REFRESH "5"'));
    expect(errors(source)).toContain("KL3127");
  });

  it("KL3128 live table without FIELD schema", () => {
    const source = [
      'PAGE "Gym"',
      "HEAD",
      '    TITLE "Gym"',
      "END HEAD",
      'DATA "prices" GITHUB "me/site" LIVE',
      '    REPO "public"',
      "END DATA",
      "BODY",
      "    MAIN",
      '        H1 "Gym"',
      BIND,
      "    END",
      "END BODY",
      "END PAGE",
    ].join("\n");
    expect(errors(source)).toContain("KL3128");
  });

  it("KL3129 BIND inside FORM", () => {
    const source = livePage(["        FORM", BIND, "        END FORM"].join("\n"));
    expect(errors(source)).toContain("KL3129");
  });

  it("a clean live page compiles with no live errors", () => {
    expect(errors(livePage(BIND))).toEqual([]);
  });
});

describe("live codegen (HTML)", () => {
  it("bakes the snapshot, embeds the config and ships the runtime", () => {
    const result = compile(livePage(BIND), { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    expect(result.html).not.toBeNull();
    const html = result.html as string;
    expect(html).toContain("Standard");
    expect(html).toContain("£45");
    expect(html).toContain('data-kelik-bind="bind-prices"');
    expect(html).toContain("window.KelikLive");
    const config = extractLiveConfig(html);
    expect(config?.bindings).toHaveLength(1);
    expect(config?.bindings[0]?.url).toContain("raw.githubusercontent.com/me/site");
    expect(config?.bindings[0]?.tpl).toContain("{name}");
    expect(config?.bindings[0]?.snapshot).toHaveLength(2);
    expect(result.proof?.live?.runtime).toBe(true);
    expect(result.proof?.live?.bindings[0]?.snapshot).toBe(snapshotHashOf(config?.bindings[0]?.snapshot ?? []));
  });

  it("non-live BIND bakes the snapshot but ships no runtime", () => {
    const source = livePage(BIND, "", 'DATA "prices" GITHUB "me/site"');
    const result = compile(source, { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    const html = result.html as string;
    expect(html).toContain("Standard");
    expect(html).not.toContain("window.KelikLive");
    expect(result.proof?.live?.runtime).toBe(false);
    expect(result.proof?.live?.bindings[0]?.live).toBe(false);
  });

  it("pages without BIND ship no live code at all", () => {
    const result = compile(livePage('        P "No binding here."'), {
      live: LIVE_GITHUB,
      dataRepos: PUBLIC_REPOS,
    });
    expect(result.html).not.toContain("kelik-live-config");
    expect(result.html).not.toContain("KelikLive");
    expect(result.proof?.live).toBeUndefined();
  });

  it("build-fetched snapshots override RECORD seeds", () => {
    const result = compile(livePage(BIND), {
      live: LIVE_GITHUB,
      dataRepos: PUBLIC_REPOS,
      liveSnapshots: { prices: [{ name: "Fetched", price: "99" }] },
    });
    expect(result.html).toContain("Fetched");
    expect(result.html).toContain("£99");
    expect(result.proof?.live?.bindings[0]?.rows).toBe(1);
  });

  it("hostile RECORD text is escaped in the baked snapshot", () => {
    const source = livePage(BIND).replace('"Standard"', '"<script>alert(1)</script>"');
    const result = compile(source, { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    expect(result.html).not.toContain("<script>alert(1)</script>");
    expect(result.html).toContain("&lt;script&gt;");
  });

  it("live runtime never assigns innerHTML (textContent-only swaps)", () => {
    const result = compile(livePage(BIND), { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    expect(result.html).not.toMatch(/\.innerHTML\s*=/);
  });
});

describe("live codegen (canvas)", () => {
  it("scene carries the bind with snapshot, template and refresh wiring", () => {
    const result = compile(livePage(BIND), { target: "canvas", live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    const html = result.html as string;
    expect(html).toContain('"bind"');
    expect(html).toContain("liveBindsOf");
    expect(html).toContain("Standard");
    expect(result.proof?.live?.runtime).toBe(true);
    const verify = verifyDocument(html);
    expect(verify.claims.find((c) => c.name === "live")?.ok).toBe(true);
  });
});

describe("live proof + verify", () => {
  it("verify passes a live document and catches snapshot tampering", () => {
    const result = compile(livePage(BIND), { live: LIVE_GITHUB, dataRepos: PUBLIC_REPOS });
    const html = result.html as string;
    expect(verifyDocument(html).ok).toBe(true);
    const tampered = html.replace('"name":"Standard"', '"name":"Tampered"');
    expect(tampered).not.toBe(html);
    const verify = verifyDocument(tampered);
    expect(verify.claims.find((c) => c.name === "live")?.ok).toBe(false);
  });
});

describe("live payload validation", () => {
  const { ast } = parse(livePage(BIND));
  const tables = extractDataSchema(ast?.page as NonNullable<typeof ast.page>);
  const bindings = collectBindings(ast?.page as NonNullable<typeof ast.page>, tables, LIVE_GITHUB);
  const fields = bindings[0]?.fields ?? [];

  it("accepts the three payload shapes and drops tombstones", () => {
    const rows = [{ name: "A", price: "10" }, { name: "B", price: "20", _deleted: true }];
    expect(parseLivePayload(rows, fields)).toEqual([{ name: "A", price: "10" }]);
    expect(parseLivePayload({ table: "prices", rev: 3, rows }, fields)).toHaveLength(1);
    expect(parseLivePayload({ rows }, fields)).toHaveLength(1);
    expect(parseLivePayload({ nope: true }, fields)).toBeNull();
  });

  it("rejects schema-invalid rows whole", () => {
    expect(acceptLivePayload([{ name: "A", price: "not-a-number" }], fields)).toBeNull();
    expect(acceptLivePayload([{ price: "10" }], fields)).toBeNull();
    expect(acceptLivePayload([{ name: "A", price: "10" }], fields)).toEqual([{ name: "A", price: "10" }]);
  });

  it("placeholder substitution honours {{ escapes", () => {
    expect(substitutePlaceholders("{{name} {name}", { name: "Gym" })).toBe("{name} Gym");
  });

  it("fetchLiveRows falls back to null on any failure", async () => {
    const binding = bindings[0] as NonNullable<(typeof bindings)[0]>;
    const down = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    expect(await fetchLiveRows(binding, down)).toBeNull();
    const bad = (async () => new Response(JSON.stringify([{ name: "A", price: "x" }]), { status: 200 })) as typeof fetch;
    expect(await fetchLiveRows(binding, bad)).toBeNull();
    const good = (async () =>
      new Response(JSON.stringify({ version: 7, rows: [{ name: "A", price: "10" }] }), { status: 200 })) as typeof fetch;
    expect(await fetchLiveRows(binding, good)).toEqual({ rows: [{ name: "A", price: "10" }], version: 7 });
  });
});

describe("live write API", () => {
  const { ast } = parse(livePage(BIND));
  const table = extractDataSchema(ast?.page as NonNullable<typeof ast.page>)[0] as NonNullable<
    ReturnType<typeof extractDataSchema>[0]
  >;

  it("rejects bad types and unknown fields server-side", () => {
    expect(validateLiveWrite(table, [{ name: "A", price: "x" }]).length).toBeGreaterThan(0);
    expect(validateLiveWrite(table, [{ name: "A", price: "10", hacker: "y" }]).length).toBeGreaterThan(0);
    expect(validateLiveWrite(table, [{ name: "A", price: "10" }])).toEqual([]);
  });

  it("local store round-trips with rev conflicts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-live-"));
    const file = join(dir, "live-store.json");
    try {
      const first = await liveWrite(table, [{ name: "A", price: "10" }], { kind: "local", file });
      expect(first).toEqual({ ok: true, version: 1 });
      expect(readLocalTable(file, "prices").rows[0]?.name).toBe("A");
      const stale = await liveWrite(table, [{ name: "B", price: "20" }], { kind: "local", file }, { expectedRev: 5 });
      expect(stale.ok).toBe(false);
      const invalid = await liveWrite(table, [{ name: "B", price: "x" }], { kind: "local", file });
      expect(invalid.ok).toBe(false);
      expect(readLocalTable(file, "prices").rows[0]?.name).toBe("A");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supabase writes upsert via PostgREST with the service key", async () => {
    const calls: { url: string; method: string; headers: Record<string, string> }[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({
        url: String(url),
        method: init?.method ?? "GET",
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return new Response(JSON.stringify([]), { status: 200 });
    }) as typeof fetch;
    const result = await liveWrite(
      table,
      [{ name: "A", price: "10" }],
      { kind: "supabase", url: "https://x.supabase.co", serviceKey: "svc" },
      { fetchImpl: fakeFetch },
    );
    expect(result.ok).toBe(true);
    expect(calls.some((c) => c.method === "POST" && c.url.includes("on_conflict=id"))).toBe(true);
    expect(calls.every((c) => c.headers.Authorization === "Bearer svc")).toBe(true);
  });

  it("github writes commit with a rev check", async () => {
    const puts: string[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "GET") return new Response("not found", { status: 404 });
      puts.push(String(init?.body ?? ""));
      return new Response(JSON.stringify({ content: {} }), { status: 200 });
    }) as typeof fetch;
    const result = await liveWrite(
      table,
      [{ name: "A", price: "10" }],
      { kind: "github", repo: "me/site", token: "tok" },
      { fetchImpl: fakeFetch },
    );
    expect(result).toEqual({ ok: true, version: 1 });
    const body = JSON.parse(puts[0] as string) as { content: string };
    const committed = JSON.parse(Buffer.from(body.content, "base64").toString("utf8")) as { rev: number };
    expect(committed.rev).toBe(1);
  });
});

describe("kelik.json live config", () => {
  it("parses a valid live block", () => {
    const { project, diagnostics } = parseProjectJson(
      JSON.stringify({ live: { backend: "github", repo: "me/site", branch: "main" } }),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(project.live).toEqual({ backend: "github", repo: "me/site", branch: "main" });
  });

  it("rejects bad backend, repo shape and non-https URLs (KL4002)", () => {
    for (const live of [
      { backend: "ftp" },
      { backend: "github", repo: "not-a-repo" },
      { backend: "supabase", url: "http://evil.example.com" },
    ]) {
      const { diagnostics } = parseProjectJson(JSON.stringify({ live }));
      expect(diagnostics.some((d) => d.code === "KL4002")).toBe(true);
    }
    const local = parseProjectJson(
      JSON.stringify({ live: { backend: "github", readUrl: "http://localhost:4319/api/live" } }),
    );
    expect(local.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
});

describe("kelik live serve endpoint", () => {
  it("serves reads publicly and gates + validates writes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-live-serve-"));
    const storeFile = join(dir, "live-store.json");
    writeFileSync(join(dir, "index.html"), "<html><body>hi</body></html>");
    const { ast } = parse(livePage(BIND));
    const tables = new Map(extractDataSchema(ast?.page as NonNullable<typeof ast.page>).map((t) => [t.name, t]));
    const server = createLiveServer({ distDir: dir, storeFile, tables, token: "test-token" });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address() as { port: number };
    const base = `http://localhost:${address.port}`;
    try {
      const read = await fetch(`${base}/api/live/prices`);
      expect(read.status).toBe(200);
      expect(read.headers.get("etag")).toBe('"v0"');
      const notModified = await fetch(`${base}/api/live/prices`, { headers: { "If-None-Match": '"v0"' } });
      expect(notModified.status).toBe(304);

      const unauthenticated = await fetch(`${base}/api/live/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: [{ name: "A", price: "10" }] }),
      });
      expect(unauthenticated.status).toBe(401);

      const invalid = await fetch(`${base}/api/live/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-kelik-admin": "test-token" },
        body: JSON.stringify({ rows: [{ name: "A", price: "x" }] }),
      });
      expect(invalid.status).toBe(422);

      const written = await fetch(`${base}/api/live/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-kelik-admin": "test-token" },
        body: JSON.stringify({ rows: [{ name: "A", price: "10" }] }),
      });
      expect(written.status).toBe(200);
      const after = (await (await fetch(`${base}/api/live/prices.json`)).json()) as { version: number; rows: unknown[] };
      expect(after.version).toBe(1);
      expect(after.rows).toHaveLength(1);

      const appended = await fetch(`${base}/api/live/prices/rows`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-kelik-admin": "test-token" },
        body: JSON.stringify({ row: { name: "B", price: "20" } }),
      });
      expect(appended.status).toBe(200);
      const store = JSON.parse(readFileSync(storeFile, "utf8")) as { tables: { prices: { rows: { id: string }[] } } };
      const id = store.tables.prices.rows[0]?.id as string;
      const deleted = await fetch(`${base}/api/live/prices/rows/${id}`, {
        method: "DELETE",
        headers: { "x-kelik-admin": "test-token" },
      });
      expect(deleted.status).toBe(200);
      expect(readLocalTable(storeFile, "prices").rows).toHaveLength(1);
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("placeholder field names with underscores (3.15.1 regression)", () => {
  it("substitutes {date_label} and {cover_alt} in snapshot rows", async () => {
    const { substitutePlaceholders } = await import("../src/live/model.js");
    const row = { date_label: "11 December 2026", cover_alt: "Clinic photo", title: "Hi" } as never;
    expect(substitutePlaceholders("{date_label}", row)).toBe("11 December 2026");
    expect(substitutePlaceholders("{cover_alt}", row)).toBe("Clinic photo");
    expect(substitutePlaceholders("{title} — {date_label}", row)).toBe("Hi — 11 December 2026");
  });
});
