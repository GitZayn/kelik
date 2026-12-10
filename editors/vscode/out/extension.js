"use strict";
/**
 * Kelik VS Code extension — minimal by design.
 *
 * On open/save of a .kelik file it runs `kelik check <file> --json`
 * (CLI path from the `kelik.cliPath` setting, default "kelik") and
 * publishes the compiler's structured diagnostics in the editor.
 * Syntax highlighting comes from the TextMate grammar generated
 * from grammar.json (scripts/gen-textmate.mjs); this file is only
 * the diagnostics bridge.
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
let collection;
let output;
let warnedMissingCli = false;
function cliPath() {
    return vscode.workspace.getConfiguration("kelik").get("cliPath") || "kelik";
}
function toVscodeDiagnostic(d) {
    const range = new vscode.Range(Math.max(0, d.line - 1), Math.max(0, d.column - 1), Math.max(0, d.endLine - 1), Math.max(0, d.endColumn - 1));
    const message = d.fix ? `${d.message} (fix: ${d.fix.description})` : d.message;
    const diagnostic = new vscode.Diagnostic(range, message, d.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
    diagnostic.code = d.code;
    diagnostic.source = "kelik";
    return diagnostic;
}
function checkDocument(document) {
    if (document.languageId !== "kelik" || document.uri.scheme !== "file")
        return;
    const file = document.uri.fsPath;
    (0, node_child_process_1.execFile)(cliPath(), ["check", file, "--json"], { timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
        if (error && !stdout) {
            // CLI missing or failed to run: say so once, keep the editor quiet.
            output.appendLine(`kelik check failed to run: ${error.message}`);
            if (!warnedMissingCli) {
                warnedMissingCli = true;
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
        collection.set(document.uri, parsed.map(toVscodeDiagnostic));
    });
}
function activate(context) {
    collection = vscode.languages.createDiagnosticCollection("kelik");
    output = vscode.window.createOutputChannel("Kelik");
    context.subscriptions.push(collection, output);
    for (const document of vscode.workspace.textDocuments)
        checkDocument(document);
    context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(checkDocument), vscode.workspace.onDidSaveTextDocument(checkDocument), vscode.workspace.onDidCloseTextDocument((document) => collection.delete(document.uri)));
}
function deactivate() {
    collection?.dispose();
}
