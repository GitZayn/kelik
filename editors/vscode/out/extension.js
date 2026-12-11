"use strict";
/**
 * Kelik VS Code extension (spec 3.10).
 *
 * Primary path: a Language Server Protocol client
 * (vscode-languageclient) running `kelik lsp`, which provides
 * compiler diagnostics (with quick fixes), hover documentation
 * from the grammar tables, block-aware completion, and formatting
 * via `kelik fmt`. The server compiles with the document's
 * kelik.json project context, so editor diagnostics match
 * `kelik check`.
 *
 * Fallback path (kelik.useLanguageServer = false, or the server
 * fails to start): the extension runs `kelik check <file> --json`
 * on open/save for diagnostics and pipes documents through
 * `kelik fmt -` for formatting, so the editor stays useful with
 * only the CLI installed.
 *
 * Syntax highlighting comes from the TextMate grammar generated
 * from grammar.json (scripts/gen-textmate.mjs).
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const node_child_process_1 = require("node:child_process");
const node_1 = require("vscode-languageclient/node");
let client;
let output;
let fallback;
function config() {
    return vscode.workspace.getConfiguration("kelik");
}
function cliPath() {
    return config().get("cliPath") || "kelik";
}
function useLanguageServer() {
    return config().get("useLanguageServer") ?? true;
}
/* ------------------------------------------------------------------ */
/* Language server client                                              */
/* ------------------------------------------------------------------ */
async function startClient(context) {
    const serverOptions = {
        command: cliPath(),
        args: ["lsp"],
        transport: node_1.TransportKind.stdio,
    };
    const clientOptions = {
        documentSelector: [
            { scheme: "file", language: "kelik" },
            { scheme: "untitled", language: "kelik" },
        ],
        synchronize: {
            // Project changes (kelik.json, partials, layouts) refresh the
            // server's project context and re-publish diagnostics.
            fileEvents: [
                vscode.workspace.createFileSystemWatcher("**/kelik.json"),
                vscode.workspace.createFileSystemWatcher("**/*.kelik"),
            ],
        },
        outputChannel: output,
    };
    client = new node_1.LanguageClient("kelik", "Kelik Language Server", serverOptions, clientOptions);
    try {
        await client.start();
        output.appendLine(`Kelik language server started (${cliPath()} lsp).`);
    }
    catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        output.appendLine(`Kelik language server failed to start: ${message}`);
        client = undefined;
        void vscode.window.showWarningMessage(`Kelik: could not start "${cliPath()} lsp". Install the Kelik CLI (npm install -g kelik) or set kelik.cliPath. Falling back to check-on-save diagnostics.`);
        enableFallback(context);
    }
}
async function stopClient() {
    if (client === undefined)
        return;
    const stopping = client;
    client = undefined;
    await stopping.stop();
}
class FallbackSupport {
    collection;
    disposables = [];
    warnedMissingCli = false;
    constructor() {
        this.collection = vscode.languages.createDiagnosticCollection("kelik");
        this.disposables.push(this.collection, vscode.workspace.onDidOpenTextDocument((doc) => this.check(doc)), vscode.workspace.onDidSaveTextDocument((doc) => this.check(doc)), vscode.workspace.onDidCloseTextDocument((doc) => this.collection.delete(doc.uri)), vscode.languages.registerDocumentFormattingEditProvider("kelik", {
            provideDocumentFormattingEdits: (document) => this.format(document),
        }));
        for (const document of vscode.workspace.textDocuments)
            this.check(document);
    }
    dispose() {
        for (const disposable of this.disposables)
            disposable.dispose();
    }
    check(document) {
        if (document.languageId !== "kelik" || document.uri.scheme !== "file")
            return;
        const file = document.uri.fsPath;
        (0, node_child_process_1.execFile)(cliPath(), ["check", file, "--json"], { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
            if (error && !stdout) {
                output.appendLine(`kelik check failed to run: ${error.message}`);
                if (!this.warnedMissingCli) {
                    this.warnedMissingCli = true;
                    void vscode.window.showWarningMessage(`Kelik: could not run "${cliPath()} check". Install the Kelik CLI (npm install -g kelik) or set kelik.cliPath.`);
                }
                return;
            }
            let parsed = [];
            try {
                parsed = JSON.parse(stdout);
            }
            catch {
                output.appendLine(`kelik check returned unparseable output for ${file}`);
                return;
            }
            this.collection.set(document.uri, parsed.map(toVscodeDiagnostic));
        });
    }
    format(document) {
        return new Promise((resolve) => {
            const proc = (0, node_child_process_1.spawn)(cliPath(), ["fmt", "-"], { stdio: ["pipe", "pipe", "pipe"] });
            let stdout = "";
            proc.stdout.setEncoding("utf8");
            proc.stdout.on("data", (chunk) => {
                stdout += chunk;
            });
            proc.on("error", () => resolve([]));
            proc.on("close", () => {
                if (stdout === "" || stdout === document.getText()) {
                    resolve([]);
                    return;
                }
                const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
                resolve([vscode.TextEdit.replace(fullRange, stdout)]);
            });
            proc.stdin.end(document.getText());
        });
    }
}
function toVscodeDiagnostic(d) {
    const range = new vscode.Range(Math.max(0, d.line - 1), Math.max(0, d.column - 1), Math.max(0, d.endLine - 1), Math.max(0, d.endColumn - 1));
    const message = d.fix ? `${d.message} (fix: ${d.fix.description})` : d.message;
    const diagnostic = new vscode.Diagnostic(range, message, d.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
    diagnostic.code = d.code;
    diagnostic.source = "kelik";
    return diagnostic;
}
function enableFallback(context) {
    if (fallback !== undefined)
        return;
    fallback = new FallbackSupport();
    context.subscriptions.push(fallback);
}
function disableFallback() {
    fallback?.dispose();
    fallback = undefined;
}
/* ------------------------------------------------------------------ */
/* Activation                                                          */
/* ------------------------------------------------------------------ */
async function activate(context) {
    output = vscode.window.createOutputChannel("Kelik");
    context.subscriptions.push(output);
    context.subscriptions.push(vscode.commands.registerCommand("kelik.restartServer", async () => {
        disableFallback();
        await stopClient();
        if (useLanguageServer()) {
            await startClient(context);
            void vscode.window.showInformationMessage("Kelik language server restarted.");
        }
        else {
            enableFallback(context);
            void vscode.window.showInformationMessage("Kelik language server is disabled (kelik.useLanguageServer); using check-on-save diagnostics.");
        }
    }), vscode.workspace.onDidChangeConfiguration(async (event) => {
        if (!event.affectsConfiguration("kelik.cliPath") && !event.affectsConfiguration("kelik.useLanguageServer")) {
            return;
        }
        disableFallback();
        await stopClient();
        if (useLanguageServer())
            await startClient(context);
        else
            enableFallback(context);
    }));
    if (useLanguageServer()) {
        await startClient(context);
    }
    else {
        enableFallback(context);
    }
}
async function deactivate() {
    disableFallback();
    await stopClient();
}
