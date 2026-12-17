/**
 * Kelik MCP server (spec 3.9): protocol handshake, every tool's
 * happy and error paths, generate → compile → verify end-to-end
 * through MCP calls, and determinism. Drives handleMessage /
 * handleLine directly plus one real stdio subprocess session.
 */

import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { handleLine, handleMessage, DEFAULT_PROTOCOL } from "../src/mcp/server.js";
import { COMPILER_VERSION } from "../src/grammar.js";

const PAGE = `// kelik: 3.9
PAGE "Hello"
HEAD
    TITLE "Hello"
    DESCRIPTION "A first Kelik page."
END HEAD
BODY
    MAIN
        H1 "Hello"
        P "Built with Kelik."
    END
END BODY
END PAGE`;

const BROKEN = `// kelik: 3.9
PAGE "Broken"
HEAD
    TITLE "Broken"
    DESCRIPTION "Missing its END PAGE."
END HEAD
BODY
    MAIN
        H1 "Broken"
    END
END BODY`;

interface RpcResult {
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

async function rpc(method: string, params?: Record<string, unknown>, id: number | string = 1): Promise<RpcResult> {
  const res = await handleMessage({ jsonrpc: "2.0", id, method, params });
  expect(res).not.toBeNull();
  return res as RpcResult;
}

async function callTool(name: string, args: Record<string, unknown>): Promise<{ data: Record<string, unknown>; isError: boolean }> {
  const res = await rpc("tools/call", { name, arguments: args });
  expect(res.error).toBeUndefined();
  const result = res.result as { structuredContent: Record<string, unknown>; isError?: boolean; content: { type: string; text: string }[] };
  expect(result.content[0]?.type).toBe("text");
  expect(JSON.parse(result.content[0]?.text as string)).toEqual(result.structuredContent);
  return { data: result.structuredContent, isError: result.isError === true };
}

describe("MCP protocol", () => {
  it("negotiates a supported protocol version", async () => {
    const res = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } });
    const result = res.result as { protocolVersion: string; serverInfo: { name: string; version: string }; capabilities: Record<string, unknown> };
    expect(result.protocolVersion).toBe("2025-06-18");
    expect(result.serverInfo).toEqual({ name: "kelik", version: COMPILER_VERSION });
    expect(result.capabilities.tools).toBeDefined();
    expect(result.capabilities.resources).toBeDefined();
  });

  it("falls back to the default protocol for unknown versions", async () => {
    const res = await rpc("initialize", { protocolVersion: "1999-01-01" });
    expect((res.result as { protocolVersion: string }).protocolVersion).toBe(DEFAULT_PROTOCOL);
  });

  it("answers ping and stays silent on notifications", async () => {
    const ping = await rpc("ping");
    expect(ping.result).toEqual({});
    expect(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect(await handleMessage({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 9 } })).toBeNull();
  });

  it("rejects unknown methods and malformed lines cleanly", async () => {
    const res = await rpc("nope/nope");
    expect(res.error?.code).toBe(-32601);
    const parse = await handleLine("{not json");
    expect(parse?.error?.code).toBe(-32700);
    expect(await handleLine("   ")).toBeNull();
    const badShape = await handleMessage({ method: "ping" });
    expect(badShape?.error?.code).toBe(-32600);
  });

  it("lists all tools with JSON schemas", async () => {
    const res = await rpc("tools/list");
    const tools = (res.result as { tools: { name: string; description: string; inputSchema: { type: string } }[] }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      "kelik_grammar",
      "kelik_compile",
      "kelik_verify",
      "kelik_proof_report",
      "kelik_explain",
      "kelik_generate",
      "kelik_repair",
      "kelik_qa",
      "kelik_agent",
      "kelik_permission",
      "kelik_voice",
      "kelik_review",
      "kelik_fix",
      "kelik_proof",
    ]);
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe("object");
    }
  });

  it("serves the grammar resources", async () => {
    const list = await rpc("resources/list");
    const resources = (list.result as { resources: { uri: string }[] }).resources;
    expect(resources.map((r) => r.uri)).toEqual(["kelik://card", "kelik://grammar"]);
    const card = await rpc("resources/read", { uri: "kelik://card" });
    const text = (card.result as { contents: { text: string }[] }).contents[0]?.text as string;
    expect(text).toContain("Kelik language card");
    expect(text).toContain("CAROUSEL");
    const bad = await rpc("resources/read", { uri: "kelik://nope" });
    expect(bad.error?.code).toBe(-32602);
  });
});

describe("MCP tools", () => {
  it("kelik_grammar returns the card and the JSON grammar", async () => {
    const card = await callTool("kelik_grammar", {});
    expect(card.data.ok).toBe(true);
    expect(card.data.card).toContain("## Rules");
    expect(card.data.card).toContain("KL3022");
    const json = await callTool("kelik_grammar", { format: "json" });
    const grammar = json.data.grammar as { compilerVersion: string; commands: unknown[] };
    expect(grammar.compilerVersion).toBe(COMPILER_VERSION);
    expect(grammar.commands.length).toBeGreaterThan(50);
    const bad = await callTool("kelik_grammar", { format: "yaml" });
    expect(bad.isError).toBe(true);
  });

  it("kelik_compile builds a page and reports proof + stats", async () => {
    const { data } = await callTool("kelik_compile", { source: PAGE });
    expect(data.ok).toBe(true);
    expect(data.target).toBe("html");
    expect(data.bytes as number).toBeGreaterThan(500);
    expect(data.html).toBeUndefined();
    const proof = data.proof as { buildHash: string; mirrorOk: boolean };
    expect(proof.buildHash).toMatch(/^[0-9a-f]{16,}$/);
    expect(proof.mirrorOk).toBe(true);
    const full = await callTool("kelik_compile", { source: PAGE, output: "full", target: "canvas" });
    expect(full.data.target).toBe("canvas");
    expect(full.data.html).toContain("<canvas");
  });

  it("kelik_compile never returns partial success on errors", async () => {
    const { data } = await callTool("kelik_compile", { source: BROKEN, output: "full" });
    expect(data.ok).toBe(false);
    expect(data.html).toBeNull();
    expect(data.errorCount as number).toBeGreaterThan(0);
    const diags = data.diagnostics as { code: string; span: { line: number } }[];
    expect(diags[0]?.code).toMatch(/^KL\d+$/);
    expect(diags[0]?.span.line).toBeGreaterThan(0);
    const invalid = await callTool("kelik_compile", {});
    expect(invalid.isError).toBe(true);
    const badTarget = await callTool("kelik_compile", { source: PAGE, target: "pdf" });
    expect(badTarget.isError).toBe(true);
  });

  it("kelik_compile builds a multi-page project from a file map", async () => {
    const files = {
      "kelik.json": JSON.stringify({ name: "demo", entry: "index.kelik", pages: [{ file: "index.kelik", path: "index.html", label: "Home" }] }),
      "index.kelik": PAGE,
    };
    const { data } = await callTool("kelik_compile", { files });
    expect(data.ok).toBe(true);
    const pages = data.pages as { path: string; ok: boolean }[];
    expect(pages).toHaveLength(1);
    expect(pages[0]?.ok).toBe(true);
  });

  it("kelik_verify passes a real build and fails a tampered one", async () => {
    const full = await callTool("kelik_compile", { source: PAGE, output: "full" });
    const html = full.data.html as string;
    const good = await callTool("kelik_verify", { html });
    expect(good.data.ok).toBe(true);
    expect(good.data.verdict).toBe("PASS");
    const tampered = await callTool("kelik_verify", { html: html.replace("Built with Kelik.", "Tampered text here.") });
    expect(tampered.data.ok).toBe(false);
    expect(tampered.data.verdict).toBe("FAIL");
    const missing = await callTool("kelik_verify", {});
    expect(missing.isError).toBe(true);
  });

  it("kelik_explain covers codes, constructs and source walkthroughs", async () => {
    const code = await callTool("kelik_explain", { code: "KL3022" });
    expect(code.data.ok).toBe(true);
    expect(code.data.meaning).toContain("budget");
    const construct = await callTool("kelik_explain", { construct: "carousel" });
    expect(construct.data.ok).toBe(true);
    expect((construct.data.construct as { name: string }).name).toBe("CAROUSEL");
    const walk = await callTool("kelik_explain", { source: PAGE });
    expect(walk.data.ok).toBe(true);
    expect((walk.data.report as { title: string }).title).toBe("Hello");
    const unknown = await callTool("kelik_explain", { code: "KL9999" });
    expect(unknown.data.ok).toBe(false);
    const empty = await callTool("kelik_explain", {});
    expect(empty.isError).toBe(true);
  });

  it("kelik_repair fixes what the compiler can fix and reports the rest", async () => {
    const { data } = await callTool("kelik_repair", { source: BROKEN });
    expect(typeof data.source).toBe("string");
    // KL2002 (unclosed PAGE) carries a machine fix: repair closes it.
    expect(data.fixesApplied as number).toBeGreaterThanOrEqual(1);
    expect(data.ok).toBe(true);
    expect(data.source).toContain("END PAGE");
    const rebuilt = await callTool("kelik_compile", { source: data.source as string });
    expect(rebuilt.data.ok).toBe(true);
    const clean = await callTool("kelik_repair", { source: PAGE });
    expect(clean.data.ok).toBe(true);
    expect(clean.data.fixesApplied).toBe(0);
    expect(clean.data.source).toBe(PAGE);
  });

  it("kelik_qa reports structured checks", async () => {
    const { data } = await callTool("kelik_qa", { source: PAGE });
    const summary = data.summary as { pass: number; fail: number };
    expect(summary.pass).toBeGreaterThan(0);
    const broken = await callTool("kelik_qa", { source: BROKEN, full: true });
    expect((broken.data.checks as unknown[]).length).toBeGreaterThan(0);
    const invalid = await callTool("kelik_qa", {});
    expect(invalid.isError).toBe(true);
  });

  it("kelik_generate runs brief → generate → repair → QA end to end", async () => {
    const brief = {
      name: "Brightpath Tutoring",
      type: "generic-business",
      tagline: "Maths and English tuition in Leeds",
      description: "One-to-one tutoring for GCSE and A-level students.",
      location: { city: "Leeds", areas: ["Headingley", "Roundhay"] },
      contact: { phone: "0113 496 0000", email: "hello@brightpath.example" },
      services: [{ name: "GCSE Maths", description: "Weekly one-to-one sessions." }],
      hoursText: "Monday to Saturday, 9am to 7pm",
    };
    const { data } = await callTool("kelik_generate", { brief });
    expect(data.ok).toBe(true);
    const files = data.files as Record<string, string>;
    expect(Object.keys(files).some((f) => f.endsWith(".kelik"))).toBe(true);
    // Honesty: no price was in the brief, so none may appear.
    const allSource = Object.values(files).join("\n");
    expect(allSource).not.toMatch(/£\d/);
    expect((data.todos as unknown[]).length).toBeGreaterThan(0);
    const qa = data.qa as { summary: { fail: number } };
    expect(qa.summary.fail).toBe(0);
    // Generated sources compile and verify through MCP too.
    const compiled = await callTool("kelik_compile", { files, output: "full" });
    expect(compiled.data.ok).toBe(true);
    const firstPage = (compiled.data.pages as { html: string }[])[0];
    const verified = await callTool("kelik_verify", { html: firstPage?.html as string });
    expect(verified.data.verdict).toBe("PASS");
  });

  it("kelik_generate rejects an invalid brief with KB diagnostics", async () => {
    const { data } = await callTool("kelik_generate", { brief: { type: "spaceship" } });
    expect(data.ok).toBe(false);
    expect(data.stage).toBe("validate");
    const diags = data.diagnostics as { code: string }[];
    expect(diags[0]?.code).toMatch(/^KB\d+$/);
  });

  it("unknown tools are MCP errors, not crashes", async () => {
    const res = await callTool("kelik_nope", {});
    expect(res.isError).toBe(true);
    expect(res.data.error).toContain("unknown tool");
  });

  it("is deterministic: same input, byte-identical tool output", async () => {
    const a = await callTool("kelik_compile", { source: PAGE, output: "full" });
    const b = await callTool("kelik_compile", { source: PAGE, output: "full" });
    expect(JSON.stringify(a.data)).toBe(JSON.stringify(b.data));
    const g1 = await callTool("kelik_grammar", {});
    const g2 = await callTool("kelik_grammar", {});
    expect(g1.data.card).toBe(g2.data.card);
  });
});

describe("MCP stdio subprocess", () => {
  const binPath = new URL("../dist/mcp/bin.js", import.meta.url).pathname;
  const hasBuild = existsSync(binPath);

  it.skipIf(!hasBuild)("committed dist is complete: every relative import resolves", () => {
    // CI runs `npm test` before `npm run build`, against the dist/
    // committed to the repo. A src file whose dist output was never
    // pushed (dist/shop.js, 2026-12-12) makes the MCP bin crash with
    // ERR_MODULE_NOT_FOUND and exit 1. Guard: walk dist, every
    // relative import must point at a file that exists.
    const distDir = resolve(dirname(binPath), "..");
    const missing: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".js")) {
          const code = readFileSync(full, "utf8");
          for (const m of code.matchAll(/(?:from\s+|import\s+)"(\.[^"$]+\.js)"/g)) {
            const target = resolve(dirname(full), m[1] as string);
            if (!existsSync(target)) missing.push(`${full} -> ${m[1]}`);
          }
        }
      }
    };
    walk(distDir);
    expect(missing).toEqual([]);
  });

  it.skipIf(!hasBuild)("serves a full session over real stdio", async () => {
    const child = spawn("node", [binPath], { stdio: ["pipe", "pipe", "pipe"] });
    const lines: string[] = [];
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let idx = buffer.indexOf("\n");
      while (idx >= 0) {
        lines.push(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf("\n");
      }
    });
    const send = (obj: unknown): void => {
      child.stdin.write(`${JSON.stringify(obj)}\n`);
    };
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "vitest", version: "0" } } });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "kelik_compile", arguments: { source: PAGE } } });
    send({ jsonrpc: "2.0", id: 3, method: "ping" });
    child.stdin.end();
    const exitCode = await new Promise<number | null>((resolve) => child.on("close", resolve));
    expect(exitCode).toBe(0);
    expect(lines).toHaveLength(3);
    const init = JSON.parse(lines[0] as string) as { result: { protocolVersion: string } };
    expect(init.result.protocolVersion).toBe("2024-11-05");
    const call = JSON.parse(lines[1] as string) as { result: { structuredContent: { ok: boolean } } };
    expect(call.result.structuredContent.ok).toBe(true);
  }, 30_000);
});
