/**
 * Kelik Studio — localhost server (spec 3.11, docs/EDITOR.md).
 *
 * `kelik editor [dir]` starts the unified Kelik Studio on
 * http://localhost:4317 (127.0.0.1 only by default):
 *
 * - If `dir` is a Kelik project (kelik.json inside), Studio opens
 *   that one site.
 * - Otherwise `dir` is a workspace: every subfolder with a
 *   kelik.json is a site, and new sites are created as folders.
 *
 * The server serves the Studio UI (editor/ui/), the JSON API
 * (api.ts over LocalStores), sandboxed page previews and preview
 * assets. Security headers on every response; admin pages carry a
 * strict CSP (no inline scripts — the UI is external files only),
 * frame-ancestors 'none' and noindex. Request bodies are capped
 * (JSON 256 KB, uploads 8 MB + slack). Static file serving is
 * confined to the UI directory and project asset folders.
 */
import { type Server } from "node:http";
export interface StudioServerOptions {
    port?: number;
    host?: string;
}
export interface StudioServer {
    server: Server;
    url: string;
    close(): Promise<void>;
}
export declare function startStudioServer(rootDir: string, options?: StudioServerOptions): Promise<StudioServer>;
