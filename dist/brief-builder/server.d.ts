/**
 * Brief Builder localhost server (spec 3.11): serves the Create
 * Website wizard and its small API on 127.0.0.1 only.
 *
 *   GET  /                        wizard (standalone or Studio-embedded)
 *   GET  /api/meta                packs, tones, sections manifest
 *   POST /api/progress            shared progress model for a draft
 *   POST /api/contrast            brand contrast assessment (live)
 *   POST /api/validate            plain-language brief validation
 *   POST /api/generate            full pipeline → site + summary
 *   GET  /preview/<slug>/<file>   generated site preview (dist/)
 *
 * Security: binds loopback only; request bodies are size-capped;
 * preview paths are resolved inside the project's dist folder
 * (no traversal); photos are magic-byte checked in the pipeline
 * and re-encoded by the asset pipeline when sharp is present.
 * Nothing here needs the terminal after the one `kelik brief`
 * command.
 */
import { type Server } from "node:http";
export interface BriefServerOptions {
    port?: number;
    /** Parent directory generated projects are created under. */
    outBase?: string;
}
export declare function createBriefServer(options?: BriefServerOptions): Server;
export declare function startBriefServer(options?: BriefServerOptions): Promise<{
    server: Server;
    port: number;
    url: string;
}>;
