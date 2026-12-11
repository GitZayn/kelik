/**
 * Kelik live admin API — Vercel serverless entry (spec 3.11).
 *
 * Deploy this folder as its own Vercel project (or as /api inside
 * the site project). It holds ALL secrets in environment
 * variables; the static admin panel at /admin/ is UI only.
 *
 * Required environment variables (Vercel → Settings → Env):
 *   KELIK_GITHUB_TOKEN        fine-grained token, Contents RW on ONE repo
 *   KELIK_GITHUB_OWNER        repo owner
 *   KELIK_GITHUB_REPO         site repo name
 *   KELIK_GITHUB_BRANCH       usually "main"
 *   KELIK_ADMIN_USER          admin username
 *   KELIK_ADMIN_PASSWORD_HASH scrypt hash (generate: see README)
 *   KELIK_ADMIN_PASSWORD_SALT scrypt salt
 *   KELIK_ADMIN_TOTP_SECRET   base32 TOTP secret
 *   KELIK_SESSION_SECRET      32+ random bytes (hex)
 *   KELIK_SITE_ID             site id (matches kelik.json "name")
 *
 * Routing: vercel.json rewrites /api/* to this function. The
 * handler is the same EditorApi core the localhost server runs.
 */
import { EditorApi } from "kelik/dist/editor/api.js";
import { GitHubStore } from "kelik/dist/editor/github-store.js";

let apiPromise = null;

async function getApi() {
  if (!apiPromise) {
    apiPromise = (async () => {
      const store = new GitHubStore({
        owner: process.env.KELIK_GITHUB_OWNER,
        repo: process.env.KELIK_GITHUB_REPO,
        branch: process.env.KELIK_GITHUB_BRANCH || "main",
        token: process.env.KELIK_GITHUB_TOKEN,
      });
      await store.preload();
      const siteId = process.env.KELIK_SITE_ID || store.project().name;
      return new EditorApi({
        mode: "site",
        siteId,
        storeFor: (id) => (id === siteId ? store : null),
        listSites: () => [{ id: siteId, name: store.project().name }],
        authStore: store,
        sessionSecret: process.env.KELIK_SESSION_SECRET,
      });
    })();
  }
  return apiPromise;
}

export default async function handler(req, res) {
  const api = await getApi();
  const url = new URL(req.url, "https://placeholder.invalid");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  if (raw.length > 9 * 1024 * 1024) {
    res.status(413).json({ ok: false, error: "That request was too large." });
    return;
  }
  const isUpload = url.pathname.endsWith("/upload");
  let body;
  if (!isUpload && raw.length > 0) {
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      res.status(400).json({ ok: false, error: "The request was not understood." });
      return;
    }
  }
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  const response = await api.handle({
    method: req.method,
    path: url.pathname,
    headers,
    body,
    rawBody: isUpload ? raw : undefined,
    secure: true,
    host: req.headers.host || "",
  });
  for (const [k, v] of Object.entries(response.headers || {})) res.setHeader(k, v);
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  if (response.html !== undefined) {
    res.status(response.status).setHeader("content-type", "text/html; charset=utf-8").send(response.html);
  } else {
    res.status(response.status).json(response.json || { ok: true });
  }
}
