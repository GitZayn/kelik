/**
 * LSP server (spec 3.10): handshake, diagnostics round-trip on a
 * broken file, hover, completion, formatting, quick fixes, and
 * the Content-Length framing transport.
 */

import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  codeActionsFor,
  completionsAt,
  computeDiagnostics,
  formattingEdits,
  hoverAt,
  loadProjectContext,
  uriToPath,
} from "../src/lsp/features.js";
import { FrameParser, LspServer, encodeFrame, type LspMessage } from "../src/lsp/server.js";

const BROKEN = [
  "// kelik: 3.9",
  'PAGE "Broken"',
  "HEAD",
  '    TARGET "canvs"',
  "END HEAD",
  "BODY",
  '    H1 "Hi"',
  "    IMAGE",
  '        SOURCE "/x.jpg"',
  "    END",
  "END BODY",
  "END PAGE",
  "",
].join("\n");

const URI = "file:///tmp/kelik-lsp-test/broken.kelik";

function request(id: number, method: string, params: unknown): LspMessage {
  return { jsonrpc: "2.0", id, method, params: params as Record<string, unknown> };
}

function notify(method: string, params: unknown): LspMessage {
  return { jsonrpc: "2.0", method, params: params as Record<string, unknown> };
}

async function openServer(): Promise<LspServer> {
  const server = new LspServer();
  await server.handleMessage(request(1, "initialize", { capabilities: {} }));
  await server.handleMessage(notify("initialized", {}));
  await server.handleMessage(
    notify("textDocument/didOpen", {
      textDocument: { uri: URI, languageId: "kelik", version: 1, text: BROKEN },
    }),
  );
  return server;
}

describe("lsp: handshake and lifecycle", () => {
  it("answers initialize with the Kelik capabilities", async () => {
    const server = new LspServer();
    const { messages } = await server.handleMessage(request(1, "initialize", { capabilities: {} }));
    const result = messages[0]?.result as {
      capabilities: Record<string, unknown>;
      serverInfo: { name: string; version: string };
    };
    expect(result.serverInfo.name).toBe("kelik");
    expect(result.capabilities.hoverProvider).toBe(true);
    expect(result.capabilities.documentFormattingProvider).toBe(true);
    expect(result.capabilities.completionProvider).toBeDefined();
    expect(result.capabilities.codeActionProvider).toBeDefined();
    expect(result.capabilities.textDocumentSync).toMatchObject({ openClose: true, change: 1 });
  });

  it("rejects requests before initialize with -32002", async () => {
    const server = new LspServer();
    const { messages } = await server.handleMessage(
      request(9, "textDocument/hover", { textDocument: { uri: URI }, position: { line: 0, character: 0 } }),
    );
    expect(messages[0]?.error?.code).toBe(-32002);
  });

  it("answers unknown methods with -32601 and ignores unknown notifications", async () => {
    const server = await openServer();
    const { messages } = await server.handleMessage(request(9, "textDocument/rename", {}));
    expect(messages[0]?.error?.code).toBe(-32601);
    const ignored = await server.handleMessage(notify("workspace/didCreateFiles", {}));
    expect(ignored.messages).toEqual([]);
  });

  it("shutdown then exit yields code 0; exit alone yields 1", async () => {
    const clean = await openServer();
    const shut = await clean.handleMessage(request(9, "shutdown", {}));
    expect(shut.messages[0]?.result).toBeNull();
    expect((await clean.handleMessage(notify("exit", {}))).exitCode).toBe(0);

    const abrupt = await openServer();
    expect((await abrupt.handleMessage(notify("exit", {}))).exitCode).toBe(1);
  });
});

describe("lsp: diagnostics", () => {
  it("publishes compiler diagnostics on didOpen with codes and fix hints", async () => {
    const server = new LspServer();
    await server.handleMessage(request(1, "initialize", { capabilities: {} }));
    const { messages } = await server.handleMessage(
      notify("textDocument/didOpen", {
        textDocument: { uri: URI, languageId: "kelik", version: 1, text: BROKEN },
      }),
    );
    const publish = messages.find((m) => m.method === "textDocument/publishDiagnostics");
    expect(publish).toBeDefined();
    const params = publish?.params as unknown as {
      uri: string;
      diagnostics: { code: string; severity: number; message: string; range: unknown }[];
    };
    expect(params.uri).toBe(URI);
    const target = params.diagnostics.find((d) => d.code === "KL3024");
    expect(target?.severity).toBe(1);
    expect(target?.message).toContain('(fix: Change TARGET to "canvas")');
    expect(target?.range).toEqual({
      start: { line: 3, character: 4 },
      end: { line: 3, character: 18 },
    });
    expect(params.diagnostics.some((d) => d.code === "KL3014")).toBe(true);
  });

  it("republishes on didChange and clears on didClose", async () => {
    const server = await openServer();
    const fixed = BROKEN.replace('"canvs"', '"canvas"');
    const changed = await server.handleMessage(
      notify("textDocument/didChange", {
        textDocument: { uri: URI, version: 2 },
        contentChanges: [{ text: fixed }],
      }),
    );
    const publish = changed.messages.find((m) => m.method === "textDocument/publishDiagnostics");
    const diagnostics = (publish?.params as { diagnostics: { code: string }[] }).diagnostics;
    expect(diagnostics.some((d) => d.code === "KL3024")).toBe(false);

    const closed = await server.handleMessage(
      notify("textDocument/didClose", { textDocument: { uri: URI } }),
    );
    const cleared = closed.messages.find((m) => m.method === "textDocument/publishDiagnostics");
    expect((cleared?.params as { diagnostics: unknown[] }).diagnostics).toEqual([]);
  });

  it("computeDiagnostics groups partial diagnostics under their own URI", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-lsp-test-"));
    try {
      writeFileSync(
        join(dir, "kelik.json"),
        JSON.stringify({ name: "t", pages: [{ file: "index.kelik", path: "index.html", label: "Home" }] }),
      );
      writeFileSync(join(dir, "partial.kelik"), 'SECTION\n    IMAGE\n        SOURCE "/x.jpg"\n    END\nEND\n');
      const page = 'PAGE "T"\nHEAD\n    TITLE "T"\nEND HEAD\nBODY\n    INCLUDE "partial.kelik"\nEND BODY\nEND PAGE\n';
      const uri = pathToFileURL(join(dir, "index.kelik")).href;
      const context = await loadProjectContext(join(dir, "index.kelik"));
      const { byUri } = computeDiagnostics(page, uri, context);
      const partialUri = pathToFileURL(join(dir, "partial.kelik")).href;
      const partialDiags = byUri.get(partialUri) ?? [];
      expect(partialDiags.some((d) => d.code === "KL3014")).toBe(true);
      expect((byUri.get(uri) ?? []).some((d) => d.code === "KL3014")).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("lsp: hover", () => {
  it("documents commands from the grammar tables", () => {
    const hover = hoverAt(BROKEN, { line: 7, character: 5 });
    expect(hover?.contents.value).toContain("**IMAGE** (propBlock)");
    expect(hover?.contents.value).toContain("SOURCE is required");
    expect(hover?.range).toEqual({
      start: { line: 7, character: 4 },
      end: { line: 7, character: 9 },
    });
  });

  it("documents properties in block context", () => {
    const hover = hoverAt(BROKEN, { line: 3, character: 6 });
    expect(hover?.contents.value).toContain("**TARGET** — property of HEAD");
    expect(hover?.contents.value).toContain("canvas");
  });

  it("explains enum values inside strings", () => {
    const hover = hoverAt(BROKEN, { line: 3, character: 13 });
    expect(hover?.contents.value).toContain("not an allowed value");
  });

  it("documents END lines and returns null off-token", () => {
    const hover = hoverAt(BROKEN, { line: 4, character: 1 });
    expect(hover?.contents.value).toContain("END HEAD");
    expect(hoverAt(BROKEN, { line: 6, character: 0 })).toBeNull();
  });

  it("answers hover requests through the server", async () => {
    const server = await openServer();
    const { messages } = await server.handleMessage(
      request(2, "textDocument/hover", {
        textDocument: { uri: URI },
        position: { line: 8, character: 10 },
      }),
    );
    const result = messages[0]?.result as { contents: { value: string } } | null;
    expect(result?.contents.value).toContain("**SOURCE**");
  });
});

describe("lsp: completion", () => {
  it("offers block properties (minus used ones) inside IMAGE", () => {
    const items = completionsAt(BROKEN, { line: 8, character: 8 });
    const labels = items.map((i) => i.label);
    expect(labels).toContain("ALT");
    expect(labels).not.toContain("SOURCE");
    expect(labels).toContain("END IMAGE");
    const alt = items.find((i) => i.label === "ALT");
    expect(alt?.insertText).toBe('ALT "$1"');
    expect(alt?.insertTextFormat).toBe(2);
  });

  it("offers body commands inside BODY", () => {
    const items = completionsAt(BROKEN, { line: 6, character: 4 });
    const labels = items.map((i) => i.label);
    expect(labels).toContain("SECTION");
    expect(labels).toContain("FORM");
    expect(labels).toContain("END BODY");
    const image = items.find((i) => i.label === "IMAGE");
    expect(image?.insertText).toContain('SOURCE "$1"');
  });

  it("offers enum values after a property name and inside its string", () => {
    const after = completionsAt(BROKEN, { line: 3, character: 11 });
    expect(after.map((i) => i.label)).toEqual(expect.arrayContaining(["html", "canvas"]));
    const inside = completionsAt(BROKEN, { line: 3, character: 13 });
    expect(inside.map((i) => i.insertText)).toEqual(expect.arrayContaining(["html", "canvas"]));
  });

  it("offers HEAD properties inside HEAD and PAGE at the root", () => {
    const head = completionsAt(BROKEN, { line: 3, character: 4 });
    expect(head.map((i) => i.label)).toContain("TITLE");
    const root = completionsAt("", { line: 0, character: 0 });
    expect(root.map((i) => i.label)).toContain("PAGE");
  });

  it("answers completion requests through the server", async () => {
    const server = await openServer();
    const { messages } = await server.handleMessage(
      request(3, "textDocument/completion", {
        textDocument: { uri: URI },
        position: { line: 6, character: 4 },
      }),
    );
    const result = messages[0]?.result as { items: { label: string }[] };
    expect(result.items.length).toBeGreaterThan(10);
  });
});

describe("lsp: formatting and code actions", () => {
  it("returns one whole-document edit, and none when formatted", () => {
    const edits = formattingEdits(BROKEN, { tabSize: 4, insertSpaces: true });
    expect(edits).toHaveLength(1);
    expect(edits[0]?.newText).toContain("END IMAGE");
    expect(formattingEdits(edits[0]?.newText as string, {})).toEqual([]);
  });

  it("answers formatting requests through the server", async () => {
    const server = await openServer();
    const { messages } = await server.handleMessage(
      request(4, "textDocument/formatting", {
        textDocument: { uri: URI },
        options: { tabSize: 4, insertSpaces: true },
      }),
    );
    const result = messages[0]?.result as { newText: string }[];
    expect(result[0]?.newText).toContain("END IMAGE");
  });

  it("offers quick fixes that apply the diagnostic's machine edits", async () => {
    const context = await loadProjectContext(uriToPath(URI));
    const { own } = computeDiagnostics(BROKEN, URI, context);
    const actions = codeActionsFor(
      URI,
      { start: { line: 3, character: 0 }, end: { line: 3, character: 20 } },
      own,
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]?.title).toBe('Fix KL3024: Change TARGET to "canvas"');
    expect(actions[0]?.kind).toBe("quickfix");
    const edit = actions[0]?.edit.changes[URI]?.[0];
    expect(edit?.newText).toBe('TARGET "canvas"');
    expect(edit?.range.start).toEqual({ line: 3, character: 4 });
  });

  it("answers codeAction requests through the server", async () => {
    const server = await openServer();
    const { messages } = await server.handleMessage(
      request(5, "textDocument/codeAction", {
        textDocument: { uri: URI },
        range: { start: { line: 3, character: 0 }, end: { line: 3, character: 20 } },
        context: { diagnostics: [] },
      }),
    );
    const result = messages[0]?.result as { title: string }[];
    expect(result.map((a) => a.title)).toContain('Fix KL3024: Change TARGET to "canvas"');
  });
});

describe("lsp: framing", () => {
  it("round-trips frames split across chunks", () => {
    const parser = new FrameParser();
    const frame = encodeFrame(request(1, "initialize", { capabilities: {} }));
    const bytes = Buffer.from(frame, "utf8");
    const payloads: string[] = [];
    for (let i = 0; i < bytes.length; i += 7) {
      payloads.push(...parser.push(bytes.subarray(i, i + 7)));
    }
    expect(payloads).toHaveLength(1);
    expect(JSON.parse(payloads[0] as string).method).toBe("initialize");
  });

  it("parses two frames in one chunk and survives unicode bodies", () => {
    const parser = new FrameParser();
    const a = encodeFrame(notify("initialized", {}));
    const b = encodeFrame(request(2, "textDocument/hover", { note: "héllo → wörld" }));
    const payloads = parser.push(Buffer.from(a + b, "utf8"));
    expect(payloads).toHaveLength(2);
    expect(JSON.parse(payloads[1] as string).params.note).toBe("héllo → wörld");
  });
});
