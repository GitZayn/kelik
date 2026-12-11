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

import * as vscode from "vscode";
import { execFile, spawn } from "node:child_process";
import {
  LanguageClient,
  TransportKind,
  type LanguageClientOptions,
  type ServerOptions,
} from "vscode-languageclient/node";

let client: LanguageClient | undefined;
let output: vscode.OutputChannel;
let fallback: FallbackSupport | undefined;

function config(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("kelik");
}

function cliPath(): string {
  return config().get<string>("cliPath") || "kelik";
}

function useLanguageServer(): boolean {
  return config().get<boolean>("useLanguageServer") ?? true;
}

/* ------------------------------------------------------------------ */
/* Language server client                                              */
/* ------------------------------------------------------------------ */

async function startClient(context: vscode.ExtensionContext): Promise<void> {
  const serverOptions: ServerOptions = {
    command: cliPath(),
    args: ["lsp"],
    transport: TransportKind.stdio,
  };
  const clientOptions: LanguageClientOptions = {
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
  client = new LanguageClient("kelik", "Kelik Language Server", serverOptions, clientOptions);
  try {
    await client.start();
    output.appendLine(`Kelik language server started (${cliPath()} lsp).`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    output.appendLine(`Kelik language server failed to start: ${message}`);
    client = undefined;
    void vscode.window.showWarningMessage(
      `Kelik: could not start "${cliPath()} lsp". Install the Kelik CLI (npm install -g kelik) or set kelik.cliPath. Falling back to check-on-save diagnostics.`,
    );
    enableFallback(context);
  }
}

async function stopClient(): Promise<void> {
  if (client === undefined) return;
  const stopping = client;
  client = undefined;
  await stopping.stop();
}

/* ------------------------------------------------------------------ */
/* Fallback: CLI check diagnostics + fmt formatting                    */
/* ------------------------------------------------------------------ */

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

class FallbackSupport implements vscode.Disposable {
  private collection: vscode.DiagnosticCollection;
  private disposables: vscode.Disposable[] = [];
  private warnedMissingCli = false;

  constructor() {
    this.collection = vscode.languages.createDiagnosticCollection("kelik");
    this.disposables.push(
      this.collection,
      vscode.workspace.onDidOpenTextDocument((doc) => this.check(doc)),
      vscode.workspace.onDidSaveTextDocument((doc) => this.check(doc)),
      vscode.workspace.onDidCloseTextDocument((doc) => this.collection.delete(doc.uri)),
      vscode.languages.registerDocumentFormattingEditProvider("kelik", {
        provideDocumentFormattingEdits: (document) => this.format(document),
      }),
    );
    for (const document of vscode.workspace.textDocuments) this.check(document);
  }

  dispose(): void {
    for (const disposable of this.disposables) disposable.dispose();
  }

  private check(document: vscode.TextDocument): void {
    if (document.languageId !== "kelik" || document.uri.scheme !== "file") return;
    const file = document.uri.fsPath;
    execFile(
      cliPath(),
      ["check", file, "--json"],
      { timeout: 15000, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error && !stdout) {
          output.appendLine(`kelik check failed to run: ${error.message}`);
          if (!this.warnedMissingCli) {
            this.warnedMissingCli = true;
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
        this.collection.set(document.uri, parsed.map(toVscodeDiagnostic));
      },
    );
  }

  private format(document: vscode.TextDocument): Promise<vscode.TextEdit[]> {
    return new Promise((resolve) => {
      const proc = spawn(cliPath(), ["fmt", "-"], { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      proc.stdout.setEncoding("utf8");
      proc.stdout.on("data", (chunk: string) => {
        stdout += chunk;
      });
      proc.on("error", () => resolve([]));
      proc.on("close", () => {
        if (stdout === "" || stdout === document.getText()) {
          resolve([]);
          return;
        }
        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(document.getText().length),
        );
        resolve([vscode.TextEdit.replace(fullRange, stdout)]);
      });
      proc.stdin.end(document.getText());
    });
  }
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

function enableFallback(context: vscode.ExtensionContext): void {
  if (fallback !== undefined) return;
  fallback = new FallbackSupport();
  context.subscriptions.push(fallback);
}

function disableFallback(): void {
  fallback?.dispose();
  fallback = undefined;
}

/* ------------------------------------------------------------------ */
/* Activation                                                          */
/* ------------------------------------------------------------------ */

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  output = vscode.window.createOutputChannel("Kelik");
  context.subscriptions.push(output);

  context.subscriptions.push(
    vscode.commands.registerCommand("kelik.restartServer", async () => {
      disableFallback();
      await stopClient();
      if (useLanguageServer()) {
        await startClient(context);
        void vscode.window.showInformationMessage("Kelik language server restarted.");
      } else {
        enableFallback(context);
        void vscode.window.showInformationMessage(
          "Kelik language server is disabled (kelik.useLanguageServer); using check-on-save diagnostics.",
        );
      }
    }),
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (!event.affectsConfiguration("kelik.cliPath") && !event.affectsConfiguration("kelik.useLanguageServer")) {
        return;
      }
      disableFallback();
      await stopClient();
      if (useLanguageServer()) await startClient(context);
      else enableFallback(context);
    }),
  );

  if (useLanguageServer()) {
    await startClient(context);
  } else {
    enableFallback(context);
  }
}

export async function deactivate(): Promise<void> {
  disableFallback();
  await stopClient();
}
