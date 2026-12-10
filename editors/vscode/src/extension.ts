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

import * as vscode from "vscode";
import { execFile } from "node:child_process";

interface KelikDiagnosticJson {
  severity: "error" | "warning";
  code: string;
  message: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  fix?: { description: string };
}

let collection: vscode.DiagnosticCollection;
let output: vscode.OutputChannel;
let warnedMissingCli = false;

function cliPath(): string {
  return vscode.workspace.getConfiguration("kelik").get<string>("cliPath") || "kelik";
}

function toVscodeDiagnostic(d: KelikDiagnosticJson): vscode.Diagnostic {
  const range = new vscode.Range(
    Math.max(0, d.line - 1),
    Math.max(0, d.column - 1),
    Math.max(0, d.endLine - 1),
    Math.max(0, d.endColumn - 1),
  );
  const message = d.fix ? `${d.message} (fix: ${d.fix.description})` : d.message;
  const diagnostic = new vscode.Diagnostic(
    range,
    message,
    d.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
  );
  diagnostic.code = d.code;
  diagnostic.source = "kelik";
  return diagnostic;
}

function checkDocument(document: vscode.TextDocument): void {
  if (document.languageId !== "kelik" || document.uri.scheme !== "file") return;
  const file = document.uri.fsPath;
  execFile(
    cliPath(),
    ["check", file, "--json"],
    { timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
    (error, stdout) => {
      if (error && !stdout) {
        // CLI missing or failed to run: say so once, keep the editor quiet.
        output.appendLine(`kelik check failed to run: ${error.message}`);
        if (!warnedMissingCli) {
          warnedMissingCli = true;
          void vscode.window.showWarningMessage(
            `Kelik: could not run "${cliPath()} check". Install the Kelik CLI (npm install -g kelik) or set kelik.cliPath.`,
          );
        }
        return;
      }
      let parsed: KelikDiagnosticJson[] = [];
      try {
        parsed = JSON.parse(stdout) as KelikDiagnosticJson[];
      } catch {
        output.appendLine(`kelik check returned unparseable output for ${file}`);
        return;
      }
      collection.set(document.uri, parsed.map(toVscodeDiagnostic));
    },
  );
}

export function activate(context: vscode.ExtensionContext): void {
  collection = vscode.languages.createDiagnosticCollection("kelik");
  output = vscode.window.createOutputChannel("Kelik");
  context.subscriptions.push(collection, output);

  for (const document of vscode.workspace.textDocuments) checkDocument(document);
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(checkDocument),
    vscode.workspace.onDidSaveTextDocument(checkDocument),
    vscode.workspace.onDidCloseTextDocument((document) => collection.delete(document.uri)),
  );
}

export function deactivate(): void {
  collection?.dispose();
}
