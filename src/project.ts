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

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Diagnostic } from "./diagnostics.js";
import { error, spanAt } from "./diagnostics.js";
import { parseBudget, parseRequestBudget } from "./proof.js";
import { isLiveUrlAllowed, type LiveProjectConfig } from "./live/model.js";
import { isLiveApiUrlAllowed } from "./live/api-runtime.js";
import { isSupabaseSecretKey } from "./data/schema.js";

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
  forms: { web3formsKey?: string } | null;
  /**
   * Supabase connection (spec 3.7): project URL + anon (public)
   * key. The anon key is safe to commit — row-level security is
   * the boundary; the service_role secret key must never appear
   * here or in source (KL3030).
   */
  supabase: { url: string; anonKey: string } | null;
  /**
   * Generated-API connection for MySQL/PostgreSQL backends
   * (spec 3.8): the public base URL of the deployed Kelik API.
   * Database credentials live only in the API's environment and
   * must never appear here or in source.
   */
  sql: { apiUrl: string } | null;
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

const PROJECT_FILE = "kelik.json";

function defaultProject(dir: string): KelikProject {
  const resolved = path.resolve(dir);
  const name = path.basename(resolved) || "kelik-project";
  const mainEntry = path.join(resolved, "main.kelik");
  const indexEntry = path.join(resolved, "index.kelik");
  const entry = existsSync(mainEntry)
    ? "main.kelik"
    : existsSync(indexEntry)
      ? "index.kelik"
      : "main.kelik";
  return {
    name,
    entry,
    outDir: "dist",
    target: null,
    plugins: [],
    budget: null,
    requestBudget: null,
    data: null,
    layouts: {},
    tokens: {},
    styles: null,
    pages: [],
    forms: null,
    supabase: null,
    sql: null,
    live: null,
    components: {},
    registry: null,
    admin: false,
    adminBackend: null,
    blog: null,
    theme: null,
    extensions: {},
    database: null,
  };
}

function describeType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  return `a ${typeof value}`;
}

export function loadProject(dir: string): {
  project: KelikProject;
  diagnostics: Diagnostic[];
} {
  const defaults = defaultProject(dir);
  const filePath = path.join(dir, PROJECT_FILE);

  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return { project: defaults, diagnostics: [] };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      project: defaults,
      diagnostics: [
        error("KL4001", `Cannot read ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
      ],
    };
  }

  return parseProjectJson(raw, dir);
}

/**
 * Parse kelik.json content already in memory (spec 3.11: the live
 * admin backend reads the project from the GitHub repo, not disk).
 * `dir` only seeds defaults (project name / entry file).
 */
export function parseProjectJson(raw: string, dir = "."): {
  project: KelikProject;
  diagnostics: Diagnostic[];
} {
  const defaults = defaultProject(dir);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      project: defaults,
      diagnostics: [
        error("KL4001", `Invalid JSON in ${PROJECT_FILE}: ${message}`, spanAt(1, 1)),
      ],
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      project: defaults,
      diagnostics: [
        error(
          "KL4002",
          `${PROJECT_FILE} must contain a JSON object, found ${describeType(parsed)}`,
          spanAt(1, 1),
        ),
      ],
    };
  }

  const record = parsed as Record<string, unknown>;
  const project: KelikProject = { ...defaults };
  const diagnostics: Diagnostic[] = [];

  for (const field of ["name", "entry", "outDir"] as const) {
    const value = record[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.trim() === "") {
      diagnostics.push(
        error(
          "KL4002",
          `"${field}" in ${PROJECT_FILE} must be a non-empty string, found ${describeType(value)}`,
          spanAt(1, 1),
        ),
      );
      continue;
    }
    project[field] = value.trim();
  }

  const target = record.target;
  if (target !== undefined) {
    if (target === "canvas" || target === "html") {
      project.target = target;
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"target" in ${PROJECT_FILE} must be "canvas" or "html", found ${describeType(target)}`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const plugins = record.plugins;
  if (plugins !== undefined) {
    if (
      Array.isArray(plugins) &&
      plugins.every((p) => typeof p === "string" && p.trim() !== "")
    ) {
      project.plugins = plugins.map((p) => (p as string).trim());
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"plugins" in ${PROJECT_FILE} must be an array of non-empty strings, found ${describeType(plugins)}`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const budget = record.budget;
  if (budget !== undefined) {
    const parsed =
      typeof budget === "string"
        ? parseBudget(budget)
        : typeof budget === "number" && budget > 0
          ? Math.round(budget)
          : null;
    if (parsed === null) {
      diagnostics.push(
        error(
          "KL4002",
          `"budget" in ${PROJECT_FILE} must be a size such as "20KB" (or a byte count), found ${describeType(budget)}`,
          spanAt(1, 1),
        ),
      );
    } else {
      project.budget = parsed;
    }
  }

  const requestBudget = record.requestBudget;
  if (requestBudget !== undefined) {
    const parsed =
      typeof requestBudget === "string"
        ? parseRequestBudget(requestBudget)
        : typeof requestBudget === "number" && Number.isInteger(requestBudget) && requestBudget >= 0
          ? requestBudget
          : null;
    if (parsed === null) {
      diagnostics.push(
        error(
          "KL4002",
          `"requestBudget" in ${PROJECT_FILE} must be a whole number of external requests such as 3, found ${describeType(requestBudget)}`,
          spanAt(1, 1),
        ),
      );
    } else {
      project.requestBudget = parsed;
    }
  }

  const data = record.data;
  if (data !== undefined) {
    project.data = parseProjectData(data, diagnostics);
  }

  const layouts = record.layouts;
  if (layouts !== undefined) {
    if (
      layouts !== null &&
      typeof layouts === "object" &&
      !Array.isArray(layouts) &&
      Object.values(layouts as Record<string, unknown>).every(
        (v) => typeof v === "string" && v.trim() !== "",
      )
    ) {
      project.layouts = Object.fromEntries(
        Object.entries(layouts as Record<string, string>).map(([k, v]) => [k, v.trim()]),
      );
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"layouts" in ${PROJECT_FILE} must be an object mapping layout names to file paths`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const tokens = record.tokens;
  if (tokens !== undefined) {
    if (
      tokens !== null &&
      typeof tokens === "object" &&
      !Array.isArray(tokens) &&
      Object.values(tokens as Record<string, unknown>).every((v) => typeof v === "string")
    ) {
      project.tokens = { ...(tokens as Record<string, string>) };
    } else {
      diagnostics.push(
        error(
          "KL4002",
          `"tokens" in ${PROJECT_FILE} must be an object mapping token names to string values`,
          spanAt(1, 1),
        ),
      );
    }
  }

  const styles = record.styles;
  if (styles !== undefined) {
    if (typeof styles === "string" && styles.trim() !== "") {
      project.styles = styles.trim();
    } else {
      diagnostics.push(
        error("KL4002", `"styles" in ${PROJECT_FILE} must be a path to a styles file such as "styles.kelik"`, spanAt(1, 1)),
      );
    }
  }

  const pages = record.pages;
  if (pages !== undefined) {
    const parsedPages = parseProjectPages(pages, diagnostics);
    if (parsedPages !== null) project.pages = parsedPages;
  }

  const forms = record.forms;
  if (forms !== undefined) {
    if (forms !== null && typeof forms === "object" && !Array.isArray(forms)) {
      const formsRecord = forms as Record<string, unknown>;
      const key = formsRecord.web3formsKey;
      if (key === undefined || (typeof key === "string" && key.trim() !== "")) {
        project.forms = key === undefined ? {} : { web3formsKey: (key as string).trim() };
      } else {
        diagnostics.push(
          error("KL4002", `"forms.web3formsKey" in ${PROJECT_FILE} must be a non-empty string`, spanAt(1, 1)),
        );
      }
    } else {
      diagnostics.push(
        error("KL4002", `"forms" in ${PROJECT_FILE} must be an object`, spanAt(1, 1)),
      );
    }
  }

  const supabase = record.supabase;
  if (supabase !== undefined) {
    if (supabase !== null && typeof supabase === "object" && !Array.isArray(supabase)) {
      const sb = supabase as Record<string, unknown>;
      const url = sb.url;
      const anonKey = sb.anonKey;
      if (
        typeof url === "string" && url.trim() !== "" &&
        typeof anonKey === "string" && anonKey.trim() !== "" &&
        isSupabaseSecretKey(anonKey)
      ) {
        // kelik.json is committed and its anonKey is compiled
        // into pages: a service_role key here would publish full
        // database access. Refuse it like source-level KL3030.
        diagnostics.push(
          error("KL3140", `"supabase.anonKey" in ${PROJECT_FILE} is a Supabase secret (service-role) key — it bypasses row-level security and would be published with the page. Use the anon/public key, and rotate the secret key in the Supabase dashboard now.`, spanAt(1, 1)),
        );
      } else if (
        typeof url === "string" && url.trim() !== "" &&
        typeof anonKey === "string" && anonKey.trim() !== ""
      ) {
        project.supabase = { url: url.trim().replace(/\/+$/, ""), anonKey: anonKey.trim() };
      } else {
        diagnostics.push(
          error("KL4002", `"supabase" in ${PROJECT_FILE} needs non-empty "url" and "anonKey" strings (the anon/public key — never the service_role secret)`, spanAt(1, 1)),
        );
      }
    } else {
      diagnostics.push(
        error("KL4002", `"supabase" in ${PROJECT_FILE} must be an object { url, anonKey }`, spanAt(1, 1)),
      );
    }
  }

  const sql = record.sql;
  if (sql !== undefined) {
    if (sql !== null && typeof sql === "object" && !Array.isArray(sql)) {
      const sq = sql as Record<string, unknown>;
      const apiUrl = sq.apiUrl;
      // Only apiUrl may live here: any other key (password,
      // apiSecret, database_url, …) is refused rather than
      // silently kept in a committed/published-adjacent file.
      const secretKey = Object.keys(sq).find((k) => k !== "apiUrl");
      if (secretKey) {
        diagnostics.push(error("KL3140", `\"sql.${secretKey}\" in ${PROJECT_FILE} is a secret — remove it. Only the public sql.apiUrl belongs in kelik.json; database credentials live in the API environment.`, spanAt(1, 1)));
      } else if (typeof apiUrl === "string" && isLiveApiUrlAllowed(apiUrl.trim())) {
        project.sql = { apiUrl: apiUrl.trim().replace(/\/+$/, "") };
      } else {
        diagnostics.push(
          error("KL4002", `"sql" in ${PROJECT_FILE} needs a public https "apiUrl" (http only for localhost; the generated API's public base URL — never a database connection string)`, spanAt(1, 1)),
        );
      }
    } else {
      diagnostics.push(
        error("KL4002", `"sql" in ${PROJECT_FILE} must be an object { apiUrl }`, spanAt(1, 1)),
      );
    }
  }

  const live = record.live;
  if (live !== undefined) {
    if (live !== null && typeof live === "object" && !Array.isArray(live)) {
      const lv = live as Record<string, unknown>;
      const backend = lv.backend;
      const str = (key: string): string | undefined =>
        typeof lv[key] === "string" && (lv[key] as string).trim() !== "" ? (lv[key] as string).trim() : undefined;
      if (
        backend !== "supabase" &&
        backend !== "github" &&
        backend !== "mysql" &&
        backend !== "postgres" &&
        backend !== "local"
      ) {
        diagnostics.push(
          error("KL4002", `"live.backend" in ${PROJECT_FILE} must be "supabase", "github", "mysql", "postgres" or "local"`, spanAt(1, 1)),
        );
      } else {
        const repo = str("repo");
        const url = str("url");
        const readUrl = str("readUrl");
        let valid = true;
        if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
          diagnostics.push(
            error("KL4002", `"live.repo" in ${PROJECT_FILE} must be "owner/repo"`, spanAt(1, 1)),
          );
          valid = false;
        }
        const liveAnon = str("anonKey");
        if (liveAnon !== undefined && isSupabaseSecretKey(liveAnon)) {
          diagnostics.push(
            error("KL3140", `"live.anonKey" in ${PROJECT_FILE} is a Supabase secret (service-role) key — it bypasses row-level security and would be published with the page. Use the anon/public key, and rotate the secret key in the Supabase dashboard now.`, spanAt(1, 1)),
          );
          valid = false;
        }
        for (const [key, value] of [["url", url], ["readUrl", readUrl]] as const) {
          if (value !== undefined && !isLiveUrlAllowed(value)) {
            diagnostics.push(
              error("KL4002", `"live.${key}" in ${PROJECT_FILE} must be an https URL (http is allowed only for localhost)`, spanAt(1, 1)),
            );
            valid = false;
          }
        }
        if (valid) {
          project.live = {
            backend,
            ...(repo ? { repo } : {}),
            ...(str("branch") ? { branch: str("branch") } : {}),
            ...(url ? { url: url.replace(/\/+$/, "") } : {}),
            ...(str("anonKey") ? { anonKey: str("anonKey") } : {}),
            ...(readUrl ? { readUrl: readUrl.replace(/\/+$/, "") } : {}),
          };
        }
      }
    } else {
      diagnostics.push(
        error("KL4002", `"live" in ${PROJECT_FILE} must be an object { backend: "supabase" | "github" | "mysql" | "postgres" | "local", ... }`, spanAt(1, 1)),
      );
    }
  }

  const database = record.database;
  if (database !== undefined) {
    const parsedDatabase = parseProjectDatabase(database, diagnostics);
    if (parsedDatabase !== null) project.database = parsedDatabase;
  }

  const components = record.components;
  if (components !== undefined) {
    const parsedComponents = parseProjectComponents(components, diagnostics);
    if (parsedComponents !== null) project.components = parsedComponents;
  }

  const registry = record.registry;
  if (registry !== undefined) {
    if (typeof registry === "string" && registry.trim() !== "") {
      project.registry = registry.trim();
    } else {
      diagnostics.push(
        error("KL4002", `"registry" in ${PROJECT_FILE} must be a non-empty registry index URL string`, spanAt(1, 1)),
      );
    }
  }

  const admin = record.admin;
  if (admin !== undefined) {
    if (typeof admin === "boolean") {
      project.admin = admin;
    } else {
      diagnostics.push(
        error("KL4002", `"admin" in ${PROJECT_FILE} must be true or false`, spanAt(1, 1)),
      );
    }
  }

  const adminBackend = record.adminBackend;
  if (adminBackend !== undefined) {
    if (
      adminBackend !== null &&
      typeof adminBackend === "object" &&
      !Array.isArray(adminBackend)
    ) {
      const backend = adminBackend as Record<string, unknown>;
      const type = backend.type;
      if (type === "github") {
        const owner = backend.owner;
        const repo = backend.repo;
        const branch = backend.branch;
        if (
          typeof owner === "string" && owner.trim() !== "" &&
          typeof repo === "string" && repo.trim() !== ""
        ) {
          project.adminBackend = {
            type: "github",
            owner: owner.trim(),
            repo: repo.trim(),
            branch: typeof branch === "string" && branch.trim() !== "" ? branch.trim() : "main",
            apiUrl: typeof backend.apiUrl === "string" ? backend.apiUrl.trim() : undefined,
          };
        } else {
          diagnostics.push(
            error("KL4002", `"adminBackend" github needs "owner" and "repo" strings`, spanAt(1, 1)),
          );
        }
      } else if (type === "supabase") {
        diagnostics.push(
          error("KL4002", `"adminBackend" type "supabase" is not available yet — use "github"`, spanAt(1, 1)),
        );
      } else {
        diagnostics.push(
          error("KL4002", `"adminBackend" type must be "github"`, spanAt(1, 1)),
        );
      }
    } else {
      diagnostics.push(
        error("KL4002", `"adminBackend" in ${PROJECT_FILE} must be an object { type: "github", owner, repo }`, spanAt(1, 1)),
      );
    }
  }

  const blog = record.blog;
  if (blog !== undefined) {
    project.blog = parseProjectBlog(blog, diagnostics);
  }

  const theme = record.theme;
  if (theme !== undefined) {
    project.theme = parseProjectTheme(theme, diagnostics);
  }

  const extensions = record.extensions;
  if (extensions !== undefined) {
    const parsedExtensions = parseProjectExtensions(extensions, diagnostics);
    if (parsedExtensions !== null) project.extensions = parsedExtensions;
  }

  return { project, diagnostics };
}

function parseProjectBlog(blog: unknown, diagnostics: Diagnostic[]): ProjectBlog | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL3130", message, spanAt(1, 1)));
    return null;
  };
  if (blog === null || typeof blog !== "object" || Array.isArray(blog)) {
    return fail(`"blog" in ${PROJECT_FILE} must be an object { title, description?, path?, author?, siteUrl? } (spec 3.13)`);
  }
  const record = blog as Record<string, unknown>;
  const title = record.title;
  if (typeof title !== "string" || title.trim() === "") {
    return fail(`"blog.title" in ${PROJECT_FILE} must be a non-empty string such as "News & tips"`);
  }
  const str = (key: string): string | undefined | null => {
    const value = record[key];
    if (value === undefined) return undefined;
    if (typeof value !== "string" || value.trim() === "") return null;
    return value.trim();
  };
  const description = str("description");
  const pathValue = str("path");
  const author = str("author");
  const siteUrl = str("siteUrl");
  if (description === null || pathValue === null || author === null || siteUrl === null) {
    return fail(`"blog" optional fields in ${PROJECT_FILE} (description, path, author, siteUrl) must be non-empty strings when present`);
  }
  const rawBlogPath = (pathValue ?? "blog/").replace(/^\/+/, "");
  const blogPath = rawBlogPath.endsWith("/") ? `${rawBlogPath.slice(0, -1)}.html` : rawBlogPath.includes(".") ? rawBlogPath : `${rawBlogPath}.html`;
  if (!/^[a-z0-9][a-z0-9\-/]*\.html$/i.test(blogPath) || blogPath.includes("..")) {
    return fail(`"blog.path" in ${PROJECT_FILE} must be a clean relative path such as "blog/" (the old "blog.html" spelling is still accepted and published clean)`);
  }
  if (siteUrl !== undefined && !/^https:\/\/[^\s"<>]+$/i.test(siteUrl)) {
    return fail(`"blog.siteUrl" in ${PROJECT_FILE} must be an absolute https URL such as "https://example.co.uk"`);
  }
  return {
    title: title.trim(),
    ...(description ? { description } : {}),
    path: blogPath,
    ...(author ? { author } : {}),
    ...(siteUrl ? { siteUrl: siteUrl.replace(/\/+$/, "") } : {}),
  };
}

function parseProjectTheme(theme: unknown, diagnostics: Diagnostic[]): ProjectTheme | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL4002", message, spanAt(1, 1)));
    return null;
  };
  if (theme === null || typeof theme !== "object" || Array.isArray(theme)) {
    return fail(`"theme" in ${PROJECT_FILE} must be an object { id, name } written by Kelik Studio (spec 3.13)`);
  }
  const record = theme as Record<string, unknown>;
  const id = record.id;
  const name = record.name;
  if (typeof id !== "string" || id.trim() === "" || typeof name !== "string" || name.trim() === "") {
    return fail(`"theme" in ${PROJECT_FILE} needs non-empty string "id" and "name"`);
  }
  const appliedAt = record.appliedAt;
  if (appliedAt !== undefined && typeof appliedAt !== "string") {
    return fail(`"theme.appliedAt" in ${PROJECT_FILE} must be an ISO timestamp string when present`);
  }
  return {
    id: id.trim(),
    name: name.trim(),
    ...(appliedAt ? { appliedAt } : {}),
  };
}

function parseProjectExtensions(
  extensions: unknown,
  diagnostics: Diagnostic[],
): Record<string, ProjectExtension> | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL4002", message, spanAt(1, 1)));
    return null;
  };
  if (extensions === null || typeof extensions !== "object" || Array.isArray(extensions)) {
    return fail(`"extensions" in ${PROJECT_FILE} must be an object mapping extension names to {version, settings} records (spec 3.13)`);
  }
  const out: Record<string, ProjectExtension> = {};
  for (const [name, value] of Object.entries(extensions as Record<string, unknown>)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return fail(`"extensions.${name}" in ${PROJECT_FILE} must be an object {version, settings}`);
    }
    const entry = value as Record<string, unknown>;
    const version = entry.version;
    if (typeof version !== "string" || version.trim() === "") {
      return fail(`"extensions.${name}" in ${PROJECT_FILE} needs a non-empty string "version"`);
    }
    const settings: Record<string, string> = {};
    const rawSettings = entry.settings;
    if (rawSettings !== undefined) {
      if (rawSettings === null || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
        return fail(`"extensions.${name}.settings" in ${PROJECT_FILE} must be an object mapping setting names to string values`);
      }
      for (const [key, settingValue] of Object.entries(rawSettings as Record<string, unknown>)) {
        if (typeof settingValue !== "string") {
          return fail(`"extensions.${name}.settings.${key}" in ${PROJECT_FILE} must be a string`);
        }
        settings[key] = settingValue;
      }
    }
    out[name] = { version: version.trim(), settings };
  }
  return out;
}

function parseProjectDatabase(
  database: unknown,
  diagnostics: Diagnostic[],
): ProjectDatabase | null {
  const fail = (code: string, message: string): null => {
    diagnostics.push(error(code, message, spanAt(1, 1)));
    return null;
  };
  if (database === null || typeof database !== "object" || Array.isArray(database)) {
    return fail("KL4002", `"database" in ${PROJECT_FILE} must be an object { backend, ... } (spec 3.14)`);
  }
  const entry = database as Record<string, unknown>;
  // A secret in kelik.json is a hard error (KL3140): the file is
  // committed and published-adjacent; passwords live server-side.
  for (const key of ["password", "serviceKey", "service_role", "token", "secret"]) {
    if (key in entry) {
      return fail(
        "KL3140",
        `"database.${key}" in ${PROJECT_FILE} is a secret — remove it. Database passwords live only in the Studio credential store or the API environment, never in kelik.json.`,
      );
    }
  }
  const backend = entry.backend;
  if (
    backend !== "github" &&
    backend !== "supabase" &&
    backend !== "mysql" &&
    backend !== "postgres" &&
    backend !== "local"
  ) {
    return fail("KL4002", `"database.backend" in ${PROJECT_FILE} must be "github", "supabase", "mysql", "postgres" or "local"`);
  }
  const str = (key: string): string | undefined =>
    typeof entry[key] === "string" && (entry[key] as string).trim() !== ""
      ? (entry[key] as string).trim()
      : undefined;
  const out: ProjectDatabase = { backend };
  if (backend === "mysql" || backend === "postgres") {
    const prefix = str("tablePrefix") ?? "kelik_";
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(prefix)) {
      return fail("KL3141", `"database.tablePrefix" in ${PROJECT_FILE} may only contain letters, numbers and underscores (max 32 characters, starting with a letter or underscore)`);
    }
    out.tablePrefix = prefix;
    out.host = str("host") ?? "localhost";
    out.database = str("database");
    out.username = str("username");
    const port = entry.port;
    if (port !== undefined) {
      if (!Number.isInteger(port) || (port as number) < 1 || (port as number) > 65535) {
        return fail("KL4002", `"database.port" in ${PROJECT_FILE} must be a port number between 1 and 65535`);
      }
      out.port = port as number;
    }
    if (entry.ssl !== undefined) {
      if (typeof entry.ssl !== "boolean") {
        return fail("KL4002", `"database.ssl" in ${PROJECT_FILE} must be true or false`);
      }
      out.ssl = entry.ssl;
    }
  }
  if (backend === "github") {
    const repo = str("repo");
    if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      return fail("KL4002", `"database.repo" in ${PROJECT_FILE} must be "owner/repo"`);
    }
    out.repo = repo;
  }
  if (backend === "supabase") {
    const url = str("url");
    if (url !== undefined && !isLiveUrlAllowed(url)) {
      return fail("KL4002", `"database.url" in ${PROJECT_FILE} must be an https URL`);
    }
    out.url = url?.replace(/\/+$/, "");
  }
  out.installedAt = str("installedAt");
  out.lastSync = str("lastSync");
  return out;
}

function parseProjectComponents(
  components: unknown,
  diagnostics: Diagnostic[],
): Record<string, ProjectComponent> | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL4002", message, spanAt(1, 1)));
    return null;
  };
  if (components === null || typeof components !== "object" || Array.isArray(components)) {
    return fail(`"components" in ${PROJECT_FILE} must be an object mapping component names to {version, component, file} records (written by kelik add)`);
  }
  const out: Record<string, ProjectComponent> = {};
  for (const [name, value] of Object.entries(components as Record<string, unknown>)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return fail(`"components.${name}" in ${PROJECT_FILE} must be an object {version, component, file}`);
    }
    const entry = value as Record<string, unknown>;
    const version = entry.version;
    const component = entry.component;
    const file = entry.file;
    const registry = entry.registry;
    if (
      typeof version !== "string" || version.trim() === "" ||
      typeof component !== "string" || component.trim() === "" ||
      typeof file !== "string" || file.trim() === ""
    ) {
      return fail(`"components.${name}" in ${PROJECT_FILE} needs non-empty string "version", "component" and "file"`);
    }
    if (registry !== undefined && (typeof registry !== "string" || registry.trim() === "")) {
      return fail(`"components.${name}.registry" in ${PROJECT_FILE} must be a non-empty string when present`);
    }
    out[name] = {
      version: version.trim(),
      component: component.trim(),
      file: file.trim(),
      ...(registry === undefined ? {} : { registry: (registry as string).trim() }),
    };
  }
  return out;
}

function parseProjectPages(pages: unknown, diagnostics: Diagnostic[]): ProjectPageEntry[] | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL4002", message, spanAt(1, 1)));
    return null;
  };
  if (!Array.isArray(pages)) {
    return fail(`"pages" in ${PROJECT_FILE} must be an array of {file, path, label} objects`);
  }
  const out: ProjectPageEntry[] = [];
  for (const [index, entry] of pages.entries()) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      return fail(`"pages[${index}]" in ${PROJECT_FILE} must be an object with file, path and label`);
    }
    const record = entry as Record<string, unknown>;
    const file = record.file;
    const pathValue = record.path;
    const label = record.label;
    if (
      typeof file !== "string" || file.trim() === "" ||
      typeof pathValue !== "string" || pathValue.trim() === "" ||
      typeof label !== "string" || label.trim() === ""
    ) {
      return fail(`"pages[${index}]" in ${PROJECT_FILE} needs non-empty string "file", "path" and "label"`);
    }
    const nav = record.nav;
    if (nav !== undefined && typeof nav !== "boolean") {
      return fail(`"pages[${index}].nav" in ${PROJECT_FILE} must be true or false`);
    }
    out.push({
      file: file.trim(),
      path: pathValue.trim(),
      label: label.trim(),
      ...(nav === undefined ? {} : { nav }),
    });
  }
  return out;
}

function parseProjectData(data: unknown, diagnostics: Diagnostic[]): ProjectData | null {
  const fail = (message: string): null => {
    diagnostics.push(error("KL4002", message, spanAt(1, 1)));
    return null;
  };
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return fail(`"data" in ${PROJECT_FILE} must be an object, found ${describeType(data)}`);
  }
  const record = data as Record<string, unknown>;
  if (typeof record.repo !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(record.repo)) {
    return fail(`"data.repo" in ${PROJECT_FILE} must be "owner/repo", found ${describeType(record.repo)}`);
  }
  const tables: Record<string, ProjectDataTable> = {};
  if (record.tables !== undefined) {
    if (record.tables === null || typeof record.tables !== "object" || Array.isArray(record.tables)) {
      return fail(`"data.tables" in ${PROJECT_FILE} must be an object, found ${describeType(record.tables)}`);
    }
    for (const [name, value] of Object.entries(record.tables as Record<string, unknown>)) {
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return fail(`"data.tables.${name}" in ${PROJECT_FILE} must be an object, found ${describeType(value)}`);
      }
      const table = value as Record<string, unknown>;
      const out: ProjectDataTable = {};
      if (table.visibility !== undefined) {
        if (table.visibility === "public" || table.visibility === "private") {
          out.visibility = table.visibility;
        } else {
          return fail(`"data.tables.${name}.visibility" in ${PROJECT_FILE} must be "public" or "private"`);
        }
      }
      if (table.submit !== undefined) {
        if (table.submit === "direct" || table.submit === "pr" || table.submit === "queue") {
          out.submit = table.submit;
        } else {
          return fail(`"data.tables.${name}.submit" in ${PROJECT_FILE} must be "direct", "pr" or "queue"`);
        }
      }
      tables[name] = out;
    }
  }
  return { repo: record.repo, tables };
}

/**
 * Repository visibility by "owner/repo" from the project data
 * connection — the map the compiler's KL3033 check consumes.
 */
export function projectDataRepos(project: KelikProject): Record<string, "public" | "private"> {
  const repos: Record<string, "public" | "private"> = {};
  if (project.data === null) return repos;
  for (const table of Object.values(project.data.tables)) {
    if (table.visibility !== undefined) repos[project.data.repo] = table.visibility;
  }
  return repos;
}

/**
 * Merge a Kelik Data connection into kelik.json (creating the file
 * when absent), preserving every other field. Never writes secrets:
 * `data` carries only the repository and per-table settings.
 */
export function writeProjectData(dir: string, data: ProjectData): void {
  const filePath = path.join(dir, PROJECT_FILE);
  let record: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      record = parsed as Record<string, unknown>;
    }
  } catch {
    /* absent or unreadable: start from an empty object */
  }
  if (typeof record.name !== "string") record.name = path.basename(path.resolve(dir)) || "kelik-project";
  if (typeof record.entry !== "string") record.entry = defaultProject(dir).entry;
  record.data = data;
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

/**
 * Merge a Supabase connection into kelik.json (spec 3.7). The anon
 * key is public by design (RLS is the boundary); the service_role
 * secret key must never be written here.
 */
export function writeProjectSupabase(dir: string, supabase: { url: string; anonKey: string }): void {
  const filePath = path.join(dir, PROJECT_FILE);
  let record: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      record = parsed as Record<string, unknown>;
    }
  } catch {
    /* absent or unreadable: start from an empty object */
  }
  if (typeof record.name !== "string") record.name = path.basename(path.resolve(dir)) || "kelik-project";
  if (typeof record.entry !== "string") record.entry = defaultProject(dir).entry;
  record.supabase = { url: supabase.url.replace(/\/+$/, ""), anonKey: supabase.anonKey };
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

/**
 * Merge a generated-API connection into kelik.json (spec 3.8).
 * Only the public API base URL is stored; database credentials
 * live solely in the API's environment.
 */
export function writeProjectSql(dir: string, sql: { apiUrl: string }): void {
  const filePath = path.join(dir, PROJECT_FILE);
  let record: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      record = parsed as Record<string, unknown>;
    }
  } catch {
    /* absent or unreadable: start from an empty object */
  }
  if (typeof record.name !== "string") record.name = path.basename(path.resolve(dir)) || "kelik-project";
  if (typeof record.entry !== "string") record.entry = defaultProject(dir).entry;
  record.sql = { apiUrl: sql.apiUrl.replace(/\/+$/, "") };
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

/**
 * Record an installed registry component in kelik.json (spec
 * 3.10), creating the file when absent and preserving every other
 * field. Returns the previously recorded version for the same
 * slug, or null when the component is newly installed.
 */
export function writeProjectComponent(
  dir: string,
  name: string,
  entry: ProjectComponent,
): { previousVersion: string | null } {
  const filePath = path.join(dir, PROJECT_FILE);
  let record: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      record = parsed as Record<string, unknown>;
    }
  } catch {
    /* absent or unreadable: start from an empty object */
  }
  if (typeof record.name !== "string") record.name = path.basename(path.resolve(dir)) || "kelik-project";
  if (typeof record.entry !== "string") record.entry = defaultProject(dir).entry;
  const existing =
    record.components !== null &&
    typeof record.components === "object" &&
    !Array.isArray(record.components)
      ? (record.components as Record<string, unknown>)
      : {};
  const previous = existing[name];
  const previousVersion =
    previous !== null &&
    typeof previous === "object" &&
    !Array.isArray(previous) &&
    typeof (previous as Record<string, unknown>).version === "string"
      ? ((previous as Record<string, unknown>).version as string)
      : null;
  existing[name] = entry;
  record.components = existing;
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return { previousVersion };
}
