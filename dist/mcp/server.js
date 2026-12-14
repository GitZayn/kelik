/**
 * Kelik MCP server (spec 3.9): Model Context Protocol over stdio.
 *
 * Hand-rolled JSON-RPC 2.0 — zero runtime dependencies, so the npm
 * package stays light and the server starts instantly. Implements:
 *   - initialize (protocol version negotiation)
 *   - notifications/initialized
 *   - ping
 *   - tools/list, tools/call
 *   - resources/list, resources/read (kelik://grammar, kelik://card)
 *
 * Transport: newline-delimited JSON on stdin/stdout (the MCP stdio
 * transport). Nothing but protocol frames is ever written to stdout;
 * diagnostics go to stderr. The server is fully local: it makes no
 * network calls and touches no files — tools operate on the inputs
 * they are given.
 */
import { createInterface } from "node:readline";
import { COMPILER_VERSION, SPEC_VERSION } from "../grammar.js";
import { buildLanguageCard } from "./language-card.js";
import { buildGrammarJson } from "../grammar.js";
import { MCP_TOOLS, callTool } from "./tools.js";
/** MCP protocol revisions this server speaks, newest first. */
export const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const DEFAULT_PROTOCOL = "2025-03-26";
const ERR_PARSE = -32700;
const ERR_INVALID_REQUEST = -32600;
const ERR_METHOD_NOT_FOUND = -32601;
const ERR_INVALID_PARAMS = -32602;
const ERR_INTERNAL = -32603;
const RESOURCES = [
    {
        uri: "kelik://card",
        name: "Kelik language card",
        description: "Compact complete brief for authoring valid Kelik (commands, style props, rules, error codes).",
        mimeType: "text/markdown",
    },
    {
        uri: "kelik://grammar",
        name: "Kelik grammar.json",
        description: "Machine-readable language definition generated from the compiler's grammar tables.",
        mimeType: "application/json",
    },
];
function negotiateProtocol(requested) {
    if (typeof requested === "string" && SUPPORTED_PROTOCOLS.includes(requested)) {
        return requested;
    }
    return DEFAULT_PROTOCOL;
}
function errorResponse(id, code, message) {
    return { jsonrpc: "2.0", id, error: { code, message } };
}
/**
 * Handle one JSON-RPC message. Returns the response to write, or
 * null for notifications (which never get a response). Pure apart
 * from tool execution, so tests can drive it directly.
 */
export async function handleMessage(msg) {
    if (typeof msg !== "object" || msg === null || Array.isArray(msg)) {
        return errorResponse(null, ERR_INVALID_REQUEST, "request must be a JSON-RPC object");
    }
    const req = msg;
    const id = req.id ?? null;
    const wellFormed = req.jsonrpc === "2.0" && typeof req.method === "string";
    const isNotification = wellFormed && req.id === undefined;
    if (!wellFormed) {
        return isNotification ? null : errorResponse(id, ERR_INVALID_REQUEST, "jsonrpc \"2.0\" and a method are required");
    }
    const method = req.method;
    const params = (typeof req.params === "object" && req.params !== null ? req.params : {});
    try {
        switch (method) {
            case "initialize": {
                if (isNotification)
                    return null;
                return {
                    jsonrpc: "2.0",
                    id,
                    result: {
                        protocolVersion: negotiateProtocol(params.protocolVersion),
                        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
                        serverInfo: { name: "kelik", version: COMPILER_VERSION },
                        instructions: "Kelik is an AI Website Generation Engine with compile-time guarantees. Call kelik_grammar first to learn the language, write Kelik source, kelik_compile to build it (fix diagnostics with kelik_repair), kelik_qa to check quality, and kelik_verify to prove the output. Or hand kelik_generate a business brief for a complete site: it returns a downloadable ZIP attachment to offer the user. Kelik does not generate photos — if the user wants images in the website, generate them yourself and pass them to kelik_generate as attachments; if you cannot generate images, declare agentCanGenerateImages: false and tell the user plainly. Never invent prices or facts — the engine reports missing data as TODOs.",
                    },
                };
            }
            case "notifications/initialized":
            case "notifications/cancelled":
                return null;
            case "ping":
                return isNotification ? null : { jsonrpc: "2.0", id, result: {} };
            case "tools/list":
                return isNotification ? null : { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
            case "tools/call": {
                if (isNotification)
                    return null;
                const name = params.name;
                if (typeof name !== "string")
                    return errorResponse(id, ERR_INVALID_PARAMS, "tools/call requires params.name");
                const args = (typeof params.arguments === "object" && params.arguments !== null ? params.arguments : {});
                const result = await callTool(name, args);
                // A ZIP attachment travels as an MCP embedded resource (the
                // host offers it as a download); its base64 is kept out of
                // the text/structured copies so the agent's context is not
                // flooded with the archive bytes.
                const attachment = result.data.attachment;
                const hasAttachment = attachment !== undefined &&
                    typeof attachment.filename === "string" &&
                    typeof attachment.dataBase64 === "string";
                const { attachment: _attachment, ...dataWithoutAttachment } = result.data;
                const structured = hasAttachment
                    ? { ...dataWithoutAttachment, attachment: { ...attachment, dataBase64: undefined, download: "embedded resource in this result" } }
                    : result.data;
                return {
                    jsonrpc: "2.0",
                    id,
                    result: {
                        content: [
                            { type: "text", text: JSON.stringify(structured, null, 2) },
                            ...(hasAttachment
                                ? [{
                                        type: "resource",
                                        resource: {
                                            uri: `kelik://download/${attachment.filename}`,
                                            mimeType: typeof attachment.mimeType === "string" ? attachment.mimeType : "application/zip",
                                            blob: attachment.dataBase64,
                                        },
                                    }]
                                : []),
                        ],
                        structuredContent: structured,
                        ...(result.isError ? { isError: true } : {}),
                    },
                };
            }
            case "resources/list":
                return isNotification ? null : { jsonrpc: "2.0", id, result: { resources: RESOURCES } };
            case "resources/read": {
                if (isNotification)
                    return null;
                const uri = params.uri;
                if (uri === "kelik://card") {
                    return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "text/markdown", text: buildLanguageCard() }] } };
                }
                if (uri === "kelik://grammar") {
                    return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(buildGrammarJson(), null, 2) }] } };
                }
                return errorResponse(id, ERR_INVALID_PARAMS, `unknown resource: ${String(uri)}`);
            }
            default:
                return isNotification ? null : errorResponse(id, ERR_METHOD_NOT_FOUND, `method not found: ${method}`);
        }
    }
    catch (err) {
        return isNotification
            ? null
            : errorResponse(id, ERR_INTERNAL, `internal error: ${err instanceof Error ? err.message : String(err)}`);
    }
}
/** Parse one stdio line into a response (handles malformed JSON). */
export async function handleLine(line) {
    const trimmed = line.trim();
    if (trimmed === "")
        return null;
    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    }
    catch {
        return errorResponse(null, ERR_PARSE, "parse error: line is not valid JSON");
    }
    return handleMessage(parsed);
}
/**
 * Run the stdio transport until stdin closes. Returns a promise that
 * resolves when the client disconnects. Used by `kelik mcp` and the
 * `kelik-mcp` bin.
 */
export function runStdioServer(input = process.stdin, output = process.stdout) {
    return new Promise((resolve) => {
        const rl = createInterface({ input, crlfDelay: Infinity });
        let chain = Promise.resolve();
        let closed = false;
        // A client that disconnects mid-write must not crash the server
        // with an unhandled EPIPE: stop writing and resolve cleanly.
        const onOutputError = () => {
            closed = true;
            rl.close();
        };
        output.on("error", onOutputError);
        rl.on("line", (line) => {
            chain = chain.then(async () => {
                if (closed)
                    return;
                const response = await handleLine(line);
                if (response && !closed) {
                    try {
                        output.write(`${JSON.stringify(response)}\n`);
                    }
                    catch {
                        onOutputError();
                    }
                }
            });
        });
        rl.on("close", () => {
            chain.then(() => {
                output.off("error", onOutputError);
                resolve();
            });
        });
    });
}
export { COMPILER_VERSION as MCP_SERVER_VERSION, SPEC_VERSION as MCP_SPEC_VERSION };
//# sourceMappingURL=server.js.map