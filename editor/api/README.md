# Kelik live admin API

The backend for a live site's `/admin/` panel. The panel itself is
static UI shipped in the site's `dist/admin/`; this API holds the
secrets and does the editing, building and publishing.

## Deploy (Vercel)

1. Copy this `editor/api/` folder into its own repo (or your site
   repo as a second Vercel project).
2. Create a **fine-grained GitHub token**: GitHub → Settings →
   Developer settings → Fine-grained tokens → only the site repo,
   Contents: Read and write. Nothing else.
3. Generate admin credentials:
   `node gen-credentials.mjs "owner" "a strong password"` — add the
   printed TOTP key to the owner's authenticator app.
4. In Vercel, set the environment variables printed by the script
   plus `KELIK_GITHUB_TOKEN`, `KELIK_GITHUB_OWNER`,
   `KELIK_GITHUB_REPO`, `KELIK_GITHUB_BRANCH`, `KELIK_SITE_ID`
   (the `name` in the site's kelik.json).
5. Deploy. Point the site's `adminBackend.apiUrl` in kelik.json at
   this API's origin (e.g. `https://admin-api.example.com`), then
   `kelik build` / publish once so `dist/admin/config.json` picks
   it up.
6. Connect the site repo to your host's auto-deploy (Vercel:
   import the repo, output directory `dist`). Publishes commit
   sources + `dist/`; the host redeploys automatically.

## How publishing works

Edit → the API builds with the real Kelik compiler → `kelik
verify` must pass → one commit (sources + dist + history meta) →
host redeploys. A failed verify commits nothing; the live site is
untouched and the owner sees the plain-language reason.

## Security notes

- Secrets live only in this API's environment. The static panel
  and the site files contain none.
- Login needs password + TOTP; publish needs a fresh step-up.
- The GitHub token can only touch the one site repo.
- Static hosting alone cannot run a live admin safely — this
  backend is required. See docs/EDITOR-SECURITY.md.
