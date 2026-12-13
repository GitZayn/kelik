# Studio parity lock — localhost ≡ hosted

**Rule (Zain, 2026-12-13): the localhost Studio and the hosted Studio
are the same product. Same screens, same navigation order, groups and
labels, same features, same look. A change made in one MUST be made
in the other in the same change. Neither may ship ahead of the
other.**

## The two surfaces

| | Localhost (editor) | Hosted |
|---|---|---|
| Entry | `kelik editor` → http://localhost:4317 | kelik-studio.vercel.app |
| Shell | `editor/ui/index.html` + `editor/ui/admin.js` + `editor/ui/admin.css` | `studio/index.html` + `studio/app.js` + `studio/admin-shell.js` + `studio/studio.css` |
| Extra screens | `editor/ui/parity-remaining.js`, `editor/ui/site-tools.js` | `studio/parity-screens.js`, `studio/parity-remaining.js`, `studio/site-tools.js` |
| Shared verbatim | `header-footer-builder-ui.js` + `live-api.js` (byte-identical in both — keep them so) | same |
| State | Server API (`src/editor/api.ts`), website's own database/files | Browser storage + `studio/lib/` engine build, database connect |
| Build | Served from `editor/ui/` by `src/editor/server.ts` | `scripts/build-studio.mjs` → `studio/dist/` (deployable) |

The implementations differ because the state layer differs (server
API vs browser). The **user-visible product must not**: navigation,
screen names, feature set and visual design are one.

## Canonical navigation

One order, one set of groups and labels, both Studios:

- Dashboard · My Sites · Create Website
- **Content:** Edit · Builder · Posts · Content types · Pages ·
  Media · Comments · Form Inbox
- **Appearance:** Theme presets · Installed themes · Site editor ·
  Customizer / Global Styles · Menus · Widgets · Sections library ·
  Links · Head & Footer
- **Commerce:** Shop · Booking
- **System:** Publish · Extensions · Database · Live API · Users ·
  Export / Import · Admin · Site settings · Account & badge ·
  Forms · SEO · Data tables · Site health · Diagnostics · QA ·
  Deploy plan · Source

Every screen exists on both sides with the same label and order
(the hosted-born Forms/SEO/Data tables/Site health/Diagnostics/QA/
Deploy plan/Source screens run in the editor on the same pure
models, server-side via `/parity/tools`). A nav entry must always
open a real screen — no dead buttons, no placeholder screens.

## The guard

`tests/studio-ui-parity-lock.test.ts` enforces this lock:

1. Every canonical nav label appears in BOTH Studios' navigation.
2. `header-footer-builder-ui.js` and `live-api.js` are byte-identical in both.
3. `studio/dist/` copies match `studio/` sources (a stale hosted
   build is a parity break — rebuild with `scripts/build-studio.mjs`).
4. `scripts/build-studio.mjs` ships every hosted UI file.

If the guard fails, the change is not done — fix the other Studio in
the same change, then re-run the guard.

## Known gaps (honest list — shrink it, never hide it)

Recorded in the guard test as `KNOWN_GAPS` with reasons. Anything
listed there is a defect to close, not a design choice. Currently
empty on both sides — keep it that way.
