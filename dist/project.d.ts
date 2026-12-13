/**
 * Project file support: an optional `kelik.json` in the project
 * directory. A missing file is fine — sensible defaults apply and
 * no diagnostic is produced.
 *
 *   {
 *     "name": "my-site",
 *     "entry": "main.kelik",
 *     "outDir": "dist"
 *   }
 */
import type { Diagnostic } from "./diagnostics.js";
import { type LiveProjectConfig } from "./live/model.js";
export interface KelikProject {
    name: string;
    entry: string;
    outDir: string;
    /**
     * Project code generation target, or null when kelik.json does not
     * set one (the page's HEAD TARGET, then the spec-2.0 "html"
     * default, applies). A set project target overrides HEAD TARGET.
     */
    target: "canvas" | "html" | null;
    /** Plugin module paths, relative to the project directory. */
    plugins: string[];
    /** Default page-weight budget in bytes ("budget": "20KB"), if set. */
    budget: number | null;
    /** Default external-request budget ("requestBudget": 3), if set (spec 3.10). */
    requestBudget: number | null;
    /**
     * Kelik Data connection (spec 3.3), written by `kelik db create`.
     * Carries NO secrets — the repository and per-table visibility /
     * submit mode only. Visibility recorded here is the repository
     * as it actually exists on GitHub and overrides the source REPO
     * prop for the KL3033 check.
     */
    data: ProjectData | null;
    /**
     * Layout files by name (spec 3.5), e.g. { "main": "layouts/main.kelik" }.
     * A LAYOUT "main" without an entry falls back to layouts/main.kelik.
     */
    layouts: Record<string, string>;
    /** Design tokens (spec 3.5): name → value, referenced as TOKEN "name". */
    tokens: Record<string, string>;
    /** Project class library file (spec 3.4), e.g. "styles.kelik"; null when absent. */
    styles: string | null;
    /** Project page list (spec 3.5) for multi-page builds + PAGES nav. */
    pages: ProjectPageEntry[];
    /** Form delivery config (spec 3.5). The Web3Forms key is public by design. */
    forms: {
        web3formsKey?: string;
    } | null;
    /**
     * Supabase connection (spec 3.7): project URL + anon (public)
     * key. The anon key is safe to commit — row-level security is
     * the boundary; the service_role secret key must never appear
     * here or in source (KL3030).
     */
    supabase: {
        url: string;
        anonKey: string;
    } | null;
    /**
     * Generated-API connection for MySQL/PostgreSQL backends
     * (spec 3.8): the public base URL of the deployed Kelik API.
     * Database credentials live only in the API's environment and
     * must never appear here or in source.
     */
    sql: {
        apiUrl: string;
    } | null;
    /**
     * Live-Data connection (spec 3.12): where LIVE BIND
     * collections are read from at runtime. Carries no secrets —
     * the Supabase anon key is public-safe (RLS is the boundary)
     * and the GitHub route reads a public repository.
     */
    live: LiveProjectConfig | null;
    /**
     * Installed registry components (spec 3.10), written by
     * `kelik add`: registry slug → install record. The component
     * source lives in the project's components/ directory; pages
     * instantiate it with USE "<component>".
     */
    components: Record<string, ProjectComponent>;
    /**
     * Component registry index URL (spec 3.10) used by `kelik add`
     * when no --registry flag is given. Null = the registry built
     * into the kelik package. Must be https (http only for
     * localhost, for tests).
     */
    registry: string | null;
    /**
     * Per-site admin panel (spec 3.11): when true, `kelik build`
     * emits the client admin panel into <outDir>/admin/. The panel
     * is UI only — it edits through a backend (localhost
     * `kelik editor`, or the live GitHub-backed API).
     */
    admin: boolean;
    /**
     * Live admin backend (spec 3.11). Carries NO secrets: the
     * GitHub token and admin password hash live only in the
     * backend's environment.
     */
    adminBackend: {
        type: "github";
        owner: string;
        repo: string;
        branch: string;
        /** Base URL of the deployed admin API (e.g. https://site.example/api). */
        apiUrl?: string;
    } | null;
    /**
     * Blog (spec 3.13, Studio Power Pack): when enabled, the build
     * generates a blog index page, one page per visible post and an
     * RSS feed from the typed post store (blog/posts.json). Draft
     * and scheduled posts never reach the output.
     */
    blog: ProjectBlog | null;
    /**
     * Applied Studio theme (spec 3.13): the preset id last applied
     * in Studio ("custom" for owner-picked colours) plus the
     * resolved palette, so the Themes gallery can show the current
     * look. The live colours themselves live in `tokens`.
     */
    theme: ProjectTheme | null;
    /**
     * Installed Studio extensions (spec 3.13): registry slug →
     * install record with owner settings. The component source
     * itself is recorded under `components` (spec 3.10); this
     * record adds the extension settings surface.
     */
    extensions: Record<string, ProjectExtension>;
    /**
     * Studio Database Choice (spec 3.14): the backend the owner
     * picked in Studio. Carries NO secrets — host, database name,
     * username and table prefix are identifiers; the password
     * lives only in the Studio credential store / API environment
     * (a "password" key here is KL3140).
     */
    database: ProjectDatabase | null;
}
export interface ProjectDatabase {
    backend: "github" | "supabase" | "mysql" | "postgres" | "local";
    /** SQL: database host (default "localhost"). */
    host?: string;
    /** SQL: port (3306 / 5432). */
    port?: number;
    /** SQL: database name. */
    database?: string;
    /** SQL: database username (an identifier, not a secret). */
    username?: string;
    /** SQL: table prefix, e.g. "kelik_". */
    tablePrefix?: string;
    /** SQL: TLS on the database connection. */
    ssl?: boolean;
    /** GitHub: "owner/repo". */
    repo?: string;
    /** Supabase project URL (the anon key stays in "supabase"). */
    url?: string;
    /** ISO timestamp of the last successful install/switch. */
    installedAt?: string;
    /** ISO timestamp of the last publish sync to this backend. */
    lastSync?: string;
}
export interface ProjectBlog {
    /** Blog index title, e.g. "News & tips". */
    title: string;
    /** Blog index description (meta + RSS channel description). */
    description?: string;
    /** Blog index path; published clean ("/blog/"). Default "blog/". */
    path: string;
    /** Default author name for posts without one. */
    author?: string;
    /** Absolute site origin for RSS/canonical links, e.g. "https://example.co.uk". */
    siteUrl?: string;
}
export interface ProjectTheme {
    /** Preset id, or "custom". */
    id: string;
    /** Display name at apply time. */
    name: string;
    /** ISO timestamp of the apply (recorded by Studio). */
    appliedAt?: string;
}
export interface ProjectExtension {
    /** Installed version, e.g. "1.0.0". */
    version: string;
    /** Owner settings: setting name → string value. */
    settings: Record<string, string>;
}
export interface ProjectComponent {
    /** Installed version, e.g. "1.0.0". */
    version: string;
    /** The COMPONENT name pages pass to USE, e.g. "Navbar". */
    component: string;
    /** Project-relative source path, e.g. "components/navbar.kelik". */
    file: string;
    /** Registry the component came from: "builtin" or an index URL. */
    registry?: string;
}
export interface ProjectPageEntry {
    file: string;
    path: string;
    label: string;
    /** Include in PAGES navigation (default true). Utility pages such
     * as a form "thanks" page set nav: false — still built, never
     * listed in the nav. */
    nav?: boolean;
}
export interface ProjectDataTable {
    visibility?: "public" | "private";
    submit?: "direct" | "pr" | "queue";
}
export interface ProjectData {
    repo: string;
    tables: Record<string, ProjectDataTable>;
}
export declare function loadProject(dir: string): {
    project: KelikProject;
    diagnostics: Diagnostic[];
};
/**
 * Parse kelik.json content already in memory (spec 3.11: the live
 * admin backend reads the project from the GitHub repo, not disk).
 * `dir` only seeds defaults (project name / entry file).
 */
export declare function parseProjectJson(raw: string, dir?: string): {
    project: KelikProject;
    diagnostics: Diagnostic[];
};
/**
 * Repository visibility by "owner/repo" from the project data
 * connection — the map the compiler's KL3033 check consumes.
 */
export declare function projectDataRepos(project: KelikProject): Record<string, "public" | "private">;
/**
 * Merge a Kelik Data connection into kelik.json (creating the file
 * when absent), preserving every other field. Never writes secrets:
 * `data` carries only the repository and per-table settings.
 */
export declare function writeProjectData(dir: string, data: ProjectData): void;
/**
 * Merge a Supabase connection into kelik.json (spec 3.7). The anon
 * key is public by design (RLS is the boundary); the service_role
 * secret key must never be written here.
 */
export declare function writeProjectSupabase(dir: string, supabase: {
    url: string;
    anonKey: string;
}): void;
/**
 * Merge a generated-API connection into kelik.json (spec 3.8).
 * Only the public API base URL is stored; database credentials
 * live solely in the API's environment.
 */
export declare function writeProjectSql(dir: string, sql: {
    apiUrl: string;
}): void;
/**
 * Record an installed registry component in kelik.json (spec
 * 3.10), creating the file when absent and preserving every other
 * field. Returns the previously recorded version for the same
 * slug, or null when the component is newly installed.
 */
export declare function writeProjectComponent(dir: string, name: string, entry: ProjectComponent): {
    previousVersion: string | null;
};
