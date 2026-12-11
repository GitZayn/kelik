/**
 * Kelik Client Editor — per-site admin emission + static host
 * security files (spec 3.11).
 *
 * When a project sets `"admin": true`, every publish/build writes
 * the site's own admin panel into <outDir>/admin/: the Studio UI
 * in single-site mode plus a config.json naming the backend API.
 * The panel is UI only — it contains no secrets and no source
 * files; all editing goes through the backend (localhost
 * `kelik editor` or the live GitHub-backed API).
 *
 * Publishes also emit host security config for the static site:
 * `_headers` (Netlify/Cloudflare Pages), a `vercel.json` headers
 * block (only when the project has none of its own), and
 * `.well-known/security.txt`. The CSP allows the inline style/
 * script Kelik's compiled pages use for interactions; everything
 * else is locked to 'self' (docs/EDITOR-SECURITY.md §7).
 */
import type { KelikProject } from "../project.js";
export declare function editorUiDir(): string;
export interface AdminConfig {
    mode: "site";
    siteId: string;
    siteName: string;
    /** Backend API base ("" = same origin). */
    apiBase: string;
}
/** Files for <outDir>/admin/ (path → contents), empty when admin is off. */
export declare function adminFiles(project: KelikProject): Record<string, string>;
/**
 * Host security files for a publish. `existing` lists dist-relative
 * paths the project already provides (a project vercel.json is
 * never overwritten).
 */
export declare function staticHostFiles(project: KelikProject, securityContact: string | null, existing: Set<string>): Record<string, string>;
