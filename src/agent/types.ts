/** Kelik AI agent framework — shared types (3.20.27).
 * Deterministic, model-agnostic: any AI model/agent drives these
 * tools; Kelik supplies memory, verification and safe execution. */
export type AgentFiles = Record<string, string>;
export interface Finding { severity: "error"|"warning"|"info"; code: string; message: string; file?: string; line?: number; fix?: string; }
export function hashText(s: string): string {
  let h1 = 0x811c9dc5, h2 = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = ((h2 * 33) ^ c) >>> 0; }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
export function languageOf(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return ({ kelik:"kelik", html:"html", htm:"html", css:"css", js:"javascript", mjs:"javascript", ts:"typescript", tsx:"typescript", jsx:"javascript", php:"php", sql:"sql", json:"json", md:"markdown" } as Record<string,string>)[ext] ?? "text";
}
export function lineOf(text: string, index: number): number { return text.slice(0, index).split("\n").length; }
