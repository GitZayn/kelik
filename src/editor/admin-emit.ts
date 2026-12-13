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

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { KelikProject } from "../project.js";

export function editorUiDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url)); // dist/editor
  const candidates = [
    path.resolve(here, "..", "..", "editor", "ui"),
    path.resolve(here, "..", "editor", "ui"),
    path.resolve(process.cwd(), "editor", "ui"),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return candidates[0] as string;
}

export interface AdminConfig {
  mode: "site";
  siteId: string;
  siteName: string;
  /** Backend API base ("" = same origin). */
  apiBase: string;
}

/** Files for <outDir>/admin/ (path → contents), empty when admin is off. */
export function adminFiles(project: KelikProject): Record<string, string> {
  if (!project.admin) return {};
  const ui = editorUiDir();
  const files: Record<string, string> = {};
  for (const name of ["index.html", "admin.css", "admin.js", "site-tools.js", "parity-remaining.js", "header-footer-builder-ui.js", "live-api.js"]) {
    const file = path.join(ui, name);
    if (existsSync(file)) files[`admin/${name}`] = readFileSync(file, "utf8");
  }
  const config: AdminConfig = {
    mode: "site",
    siteId: project.name,
    siteName: project.name,
    apiBase: project.adminBackend?.apiUrl ?? "",
  };
  files["admin/config.json"] = `${JSON.stringify(config, null, 2)}\n`;
  return files;
}

const STATIC_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https:; frame-ancestors 'self'; base-uri 'self'; form-action 'self' https:";

const STATIC_HEADERS: [string, string][] = [
  ["Content-Security-Policy", STATIC_CSP],
  ["Strict-Transport-Security", "max-age=31536000; includeSubDomains"],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
];

// connect-src https: (plus localhost http) is required by the
// Live API screen, which talks directly from the browser to the
// owner's generated database API; style-src 'unsafe-inline'
// covers that shared screen's injected stylesheet. Scripts stay
// 'self' only and the panel still cannot be framed.
const ADMIN_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

/**
 * Host security files for a publish. `existing` lists dist-relative
 * paths the project already provides (a project vercel.json is
 * never overwritten).
 */
export function staticHostFiles(
  project: KelikProject,
  securityContact: string | null,
  existing: Set<string>,
): Record<string, string> {
  const files: Record<string, string> = {};
  const headerLines = STATIC_HEADERS.map(([k, v]) => `  ${k}: ${v}`).join("\n");
  files["_headers"] =
    `/*\n${headerLines}\n` +
    (project.admin
      ? `/admin/*\n  Content-Security-Policy: ${ADMIN_CSP}\n  X-Robots-Tag: noindex, nofollow\n`
      : "");
  if (!existing.has("vercel.json")) {
    files["vercel.json"] = `${JSON.stringify(
      {
        // Clean URLs publish as directory indexes (/about/);
        // trailingSlash keeps Vercel from redirecting /about/
        // to /about, which would break the pages' relative
        // ../ asset and link rebasing on nested pages.
        cleanUrls: true,
        trailingSlash: true,
        headers: [
          {
            source: "/(.*)",
            headers: STATIC_HEADERS.map(([key, value]) => ({ key, value })),
          },
          ...(project.admin
            ? [
                {
                  source: "/admin/(.*)",
                  headers: [
                    { key: "Content-Security-Policy", value: ADMIN_CSP },
                    { key: "X-Robots-Tag", value: "noindex, nofollow" },
                  ],
                },
              ]
            : []),
        ],
      },
      null,
      2,
    )}\n`;
  }
  const contact = securityContact && securityContact.includes("@") ? `mailto:${securityContact}` : null;
  files[".well-known/security.txt"] =
    `# Security contact for ${project.name}\n` +
    (contact ? `Contact: ${contact}\n` : "Contact: mailto:security@example.com\n") +
    `Expires: ${new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00.000Z\n` +
    "Preferred-Languages: en\n";
  return files;
}
