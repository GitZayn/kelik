/**
 * Kelik LSP server (spec 3.10): Language Server Protocol over stdio.
 *
 * Hand-rolled JSON-RPC 2.0 with Content-Length framing — zero
 * runtime dependencies, mirroring the MCP server's approach
 * (src/mcp/server.ts). Implements:
 *
 *   - initialize / initialized / shutdown / exit
 *   - textDocument/didOpen / didChange / didClose / didSave
 *     (full-document sync) → textDocument/publishDiagnostics
 *   - textDocument/hover (grammar-table documentation)
 *   - textDocument/completion (block-aware commands, properties,
 *     enum values)
 *   - textDocument/formatting (the `kelik fmt` formatter)
 *   - textDocument/codeAction (quick fixes from diagnostic fixes)
 *   - workspace/didChangeWatchedFiles (project-context refresh)
 *
 * Diagnostics are the compiler's own, compiled with the document's
 * kelik.json project context so the editor matches `kelik check`.
 * Nothing but protocol frames is written to stdout; the server is
 * fully local (project files are read from disk, never the network)
 * and EPIPE-safe: a client that disconnects mid-write ends the
 * server cleanly instead of crashing it.
 */
import { COMPILER_VERSION } from "../grammar.js";
import { codeActionsFor, completionsAt, computeDiagnostics, formattingEdits, hoverAt, loadProjectContext, uriToPath, } from "./features.js";
const ERR_PARSE = -32700;
const ERR_INVALID_REQUEST = -32600;
const ERR_METHOD_NOT_FOUND = -32601;
const ERR_INVALID_PARAMS = -32602;
const ERR_INTERNAL = -32603;
const ERR_SERVER_NOT_INITIALIZED = -32002;
function errorMessage(id, code, message) {
    return { jsonrpc: "2.0", id, error: { code, message } };
}
function resultMessage(id, result) {
    return { jsonrpc: "2.0", id, result };
}
function notification(method, params) {
    return { jsonrpc: "2.0", method, params: params };
}
function asPosition(value) {
    if (typeof value !== "object" || value === null)
        return null;
    const pos = value;
    if (typeof pos.line !== "number" || typeof pos.character !== "number")
        return null;
    return { line: pos.line, character: pos.character };
}
function asRange(value) {
    if (typeof value !== "object" || value === null)
        return null;
    const range = value;
    const start = asPosition(range.start);
    const end = asPosition(range.end);
    return start && end ? { start, end } : null;
}
function textDocumentUri(params) {
    const doc = params.textDocument;
    if (typeof doc !== "object" || doc === null)
        return null;
    const uri = doc.uri;
    return typeof uri === "string" ? uri : null;
}
/**
 * The LSP server state machine. `handleMessage` returns the
 * messages to write back (responses and notifications), plus an
 * exit code when the client sends `exit`. Tests drive this class
 * directly; runLspStdioServer wraps it in the stdio transport.
 */
export class LspServer {
    documents = new Map();
    contexts = new Map();
    initialized = false;
    shutdownRequested = false;
    contextFor(uri) {
        const docPath = uriToPath(uri);
        const key = docPath ?? uri;
        let cached = this.contexts.get(key);
        if (cached === undefined) {
            cached = loadProjectContext(docPath);
            this.contexts.set(key, cached);
        }
        return cached;
    }
    async publishDiagnostics(uri) {
        const doc = this.documents.get(uri);
        if (doc === undefined)
            return [];
        const context = await this.contextFor(uri);
        // The document may have changed (or closed) while the project
        // context loaded; only publish for the text we compiled.
        if (this.documents.get(uri) !== doc)
            return [];
        const { byUri, own } = computeDiagnostics(doc.text, uri, context);
        doc.diagnostics = own;
        const messages = [];
        const nextUris = new Set();
        for (const [targetUri, diagnostics] of byUri) {
            nextUris.add(targetUri);
            messages.push(notification("textDocument/publishDiagnostics", {
                uri: targetUri,
                version: targetUri === uri ? doc.version : undefined,
                diagnostics,
            }));
        }
        // Clear diagnostics previously published to files this compile
        // no longer reports on (e.g. a partial whose error was fixed).
        for (const stale of doc.publishedUris) {
            if (!nextUris.has(stale)) {
                messages.push(notification("textDocument/publishDiagnostics", { uri: stale, diagnostics: [] }));
            }
        }
        doc.publishedUris = nextUris;
        return messages;
    }
    async republishAll() {
        const messages = [];
        for (const uri of this.documents.keys()) {
            messages.push(...(await this.publishDiagnostics(uri)));
        }
        return messages;
    }
    async handleMessage(msg) {
        if (typeof msg !== "object" || msg === null || Array.isArray(msg)) {
            return { messages: [errorMessage(null, ERR_INVALID_REQUEST, "request must be a JSON-RPC object")] };
        }
        const req = msg;
        const id = req.id ?? null;
        const isNotification = req.id === undefined;
        if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
            return {
                messages: isNotification
                    ? []
                    : [errorMessage(id, ERR_INVALID_REQUEST, 'jsonrpc "2.0" and a method are required')],
            };
        }
        const method = req.method;
        const params = (typeof req.params === "object" && req.params !== null ? req.params : {});
        try {
            if (method === "exit") {
                return { messages: [], exitCode: this.shutdownRequested ? 0 : 1 };
            }
            if (method === "initialize") {
                this.initialized = true;
                return {
                    messages: [
                        resultMessage(id, {
                            capabilities: {
                                textDocumentSync: { openClose: true, change: 1, save: true },
                                hoverProvider: true,
                                completionProvider: { triggerCharacters: [" ", '"'] },
                                documentFormattingProvider: true,
                                codeActionProvider: { codeActionKinds: ["quickfix"] },
                            },
                            serverInfo: { name: "kelik", version: COMPILER_VERSION },
                        }),
                    ],
                };
            }
            if (!this.initialized) {
                return {
                    messages: isNotification
                        ? []
                        : [errorMessage(id, ERR_SERVER_NOT_INITIALIZED, "server not initialized")],
                };
            }
            if (this.shutdownRequested && !isNotification) {
                return { messages: [errorMessage(id, ERR_INVALID_REQUEST, "server is shutting down")] };
            }
            switch (method) {
                case "initialized":
                case "$/cancelRequest":
                case "$/setTrace":
                case "workspace/didChangeConfiguration":
                    return { messages: [] };
                case "shutdown":
                    this.shutdownRequested = true;
                    return { messages: isNotification ? [] : [resultMessage(id, null)] };
                case "workspace/didChangeWatchedFiles": {
                    this.contexts.clear();
                    return { messages: await this.republishAll() };
                }
                case "textDocument/didOpen": {
                    const doc = params.textDocument;
                    const uri = textDocumentUri(params);
                    if (uri === null || typeof doc?.text !== "string")
                        return { messages: [] };
                    this.documents.set(uri, {
                        text: doc.text,
                        version: typeof doc.version === "number" ? doc.version : 0,
                        diagnostics: [],
                        publishedUris: new Set(),
                    });
                    return { messages: await this.publishDiagnostics(uri) };
                }
                case "textDocument/didChange": {
                    const uri = textDocumentUri(params);
                    if (uri === null)
                        return { messages: [] };
                    const doc = this.documents.get(uri);
                    if (doc === undefined)
                        return { messages: [] };
                    const changes = params.contentChanges;
                    if (!Array.isArray(changes) || changes.length === 0)
                        return { messages: [] };
                    const last = changes[changes.length - 1];
                    if (typeof last.text !== "string")
                        return { messages: [] };
                    doc.text = last.text;
                    const version = params.textDocument?.version;
                    if (typeof version === "number")
                        doc.version = version;
                    return { messages: await this.publishDiagnostics(uri) };
                }
                case "textDocument/didSave": {
                    const uri = textDocumentUri(params);
                    if (uri === null)
                        return { messages: [] };
                    if (uri.endsWith("kelik.json")) {
                        this.contexts.clear();
                        return { messages: await this.republishAll() };
                    }
                    return { messages: await this.publishDiagnostics(uri) };
                }
                case "textDocument/didClose": {
                    const uri = textDocumentUri(params);
                    if (uri === null)
                        return { messages: [] };
                    const doc = this.documents.get(uri);
                    this.documents.delete(uri);
                    const messages = [
                        notification("textDocument/publishDiagnostics", { uri, diagnostics: [] }),
                    ];
                    for (const published of doc?.publishedUris ?? []) {
                        if (published !== uri) {
                            messages.push(notification("textDocument/publishDiagnostics", {
                                uri: published,
                                diagnostics: [],
                            }));
                        }
                    }
                    return { messages };
                }
                case "textDocument/hover": {
                    const uri = textDocumentUri(params);
                    const position = asPosition(params.position);
                    if (uri === null || position === null) {
                        return { messages: [errorMessage(id, ERR_INVALID_PARAMS, "hover requires textDocument.uri and position")] };
                    }
                    const doc = this.documents.get(uri);
                    const hover = doc ? hoverAt(doc.text, position) : null;
                    return { messages: [resultMessage(id, hover)] };
                }
                case "textDocument/completion": {
                    const uri = textDocumentUri(params);
                    const position = asPosition(params.position);
                    if (uri === null || position === null) {
                        return { messages: [errorMessage(id, ERR_INVALID_PARAMS, "completion requires textDocument.uri and position")] };
                    }
                    const doc = this.documents.get(uri);
                    if (!doc)
                        return { messages: [resultMessage(id, { isIncomplete: false, items: [] })] };
                    const context = await this.contextFor(uri);
                    const items = completionsAt(doc.text, position, context);
                    return { messages: [resultMessage(id, { isIncomplete: false, items })] };
                }
                case "textDocument/formatting": {
                    const uri = textDocumentUri(params);
                    if (uri === null) {
                        return { messages: [errorMessage(id, ERR_INVALID_PARAMS, "formatting requires textDocument.uri")] };
                    }
                    const doc = this.documents.get(uri);
                    if (!doc)
                        return { messages: [resultMessage(id, [])] };
                    const options = (typeof params.options === "object" && params.options !== null ? params.options : {});
                    const edits = formattingEdits(doc.text, {
                        tabSize: typeof options.tabSize === "number" ? options.tabSize : undefined,
                        insertSpaces: typeof options.insertSpaces === "boolean" ? options.insertSpaces : undefined,
                    });
                    return { messages: [resultMessage(id, edits)] };
                }
                case "textDocument/codeAction": {
                    const uri = textDocumentUri(params);
                    const range = asRange(params.range);
                    if (uri === null || range === null) {
                        return { messages: [errorMessage(id, ERR_INVALID_PARAMS, "codeAction requires textDocument.uri and range")] };
                    }
                    const doc = this.documents.get(uri);
                    const actions = doc ? codeActionsFor(uri, range, doc.diagnostics) : [];
                    return { messages: [resultMessage(id, actions)] };
                }
                default:
                    return {
                        messages: isNotification
                            ? []
                            : [errorMessage(id, ERR_METHOD_NOT_FOUND, `method not found: ${method}`)],
                    };
            }
        }
        catch (err) {
            return {
                messages: isNotification
                    ? []
                    : [errorMessage(id, ERR_INTERNAL, `internal error: ${err instanceof Error ? err.message : String(err)}`)],
            };
        }
    }
}
/* ------------------------------------------------------------------ */
/* Content-Length framing                                              */
/* ------------------------------------------------------------------ */
/**
 * Incremental parser for LSP base-protocol frames:
 * `Content-Length: N\r\n\r\n<N bytes of JSON>`. Tolerates headers
 * split across chunks and bodies containing header-like text.
 */
export class FrameParser {
    buffer = Buffer.alloc(0);
    /** Feed a chunk; returns the complete JSON payloads it contained. */
    push(chunk) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        const payloads = [];
        for (;;) {
            const headerEnd = this.findHeaderEnd();
            if (headerEnd === -1)
                break;
            const header = this.buffer.subarray(0, headerEnd).toString("ascii");
            const match = /content-length:\s*(\d+)/i.exec(header);
            if (match === null) {
                // A header block without Content-Length is unrecoverable;
                // drop it and resynchronise on the next frame.
                this.buffer = this.buffer.subarray(headerEnd + this.separatorLength(headerEnd));
                continue;
            }
            const length = Number.parseInt(match[1], 10);
            const bodyStart = headerEnd + this.separatorLength(headerEnd);
            if (this.buffer.length < bodyStart + length)
                break;
            payloads.push(this.buffer.subarray(bodyStart, bodyStart + length).toString("utf8"));
            this.buffer = this.buffer.subarray(bodyStart + length);
        }
        return payloads;
    }
    findHeaderEnd() {
        const crlf = this.buffer.indexOf("\r\n\r\n");
        const lf = this.buffer.indexOf("\n\n");
        if (crlf === -1)
            return lf;
        if (lf === -1)
            return crlf;
        return Math.min(crlf, lf);
    }
    separatorLength(headerEnd) {
        return this.buffer.subarray(headerEnd, headerEnd + 4).toString("ascii") === "\r\n\r\n" ? 4 : 2;
    }
}
/** Serialize one message as a Content-Length framed payload. */
export function encodeFrame(message) {
    const body = JSON.stringify(message);
    return `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`;
}
/**
 * Run the stdio transport until the client sends `exit` or closes
 * stdin. Resolves with the process exit code (0 after a clean
 * shutdown, 1 when exit arrives without shutdown). Used by
 * `kelik lsp` and the `kelik-lsp` bin.
 */
export function runLspStdioServer(input = process.stdin, output = process.stdout) {
    return new Promise((resolve) => {
        const server = new LspServer();
        const parser = new FrameParser();
        let chain = Promise.resolve();
        let closed = false;
        let exitCode = 0;
        const finish = (code) => {
            if (closed)
                return;
            closed = true;
            exitCode = code;
            input.off("data", onData);
            output.off("error", onOutputError);
            // The LSP `exit` notification requires the process to
            // terminate even though the client may keep stdin open:
            // pause and unref stdin so the event loop can drain.
            const stdin = input;
            if (typeof stdin.pause === "function")
                stdin.pause();
            if (typeof stdin.unref === "function")
                stdin.unref();
            resolve(exitCode);
        };
        const onOutputError = () => finish(exitCode);
        output.on("error", onOutputError);
        const write = (message) => {
            if (closed)
                return;
            try {
                output.write(encodeFrame(message));
            }
            catch {
                finish(exitCode);
            }
        };
        const onData = (chunk) => {
            const payloads = parser.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            for (const payload of payloads) {
                chain = chain.then(async () => {
                    if (closed)
                        return;
                    let parsed;
                    try {
                        parsed = JSON.parse(payload);
                    }
                    catch {
                        write(errorMessage(null, ERR_PARSE, "parse error: frame is not valid JSON"));
                        return;
                    }
                    const { messages, exitCode: code } = await server.handleMessage(parsed);
                    for (const message of messages)
                        write(message);
                    if (code !== undefined)
                        finish(code);
                });
            }
        };
        input.on("data", onData);
        input.on("end", () => {
            chain.then(() => finish(exitCode));
        });
        input.on("error", () => finish(exitCode));
    });
}
//# sourceMappingURL=server.js.map