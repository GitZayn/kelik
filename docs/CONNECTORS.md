# Kelik Connectors

Connect Gmail, Google Calendar, Google Drive, YouTube and Facebook
so Kelik can work inside them with the user's permission
(Settings → Connectors, or say "connect gmail").

## Honest state

- The framework, UI, scopes, OAuth URL building, code exchange,
  token storage (this PC only, redacted, never in backups) and
  disconnect are built and tested (`src/agent/connectors.ts`,
  `tests/connectors.test.ts`).
- One-tap OAuth needs Kelik's own registered provider apps:
  a Google Cloud OAuth client (with Google verification for
  Gmail/Drive restricted scopes) and a Facebook app (with Meta
  app review for Page permissions). Set
  `KELIK_GOOGLE_CLIENT_ID` (+ secret) / `KELIK_FACEBOOK_CLIENT_ID`
  once registered and Connect starts the real sign-in flow.
- Until then Connect is an honest placeholder: it says one-tap
  connect is not switched on yet and offers the browser fallback —
  open the service in Kelik Browser, the user logs in themselves,
  Kelik helps on the page. Kelik never asks for or types passwords.

## Scopes (read-first, minimal)

Gmail read + send/compose, Calendar read + events, Drive read +
drive.file, YouTube read + force-ssl, Facebook public_profile +
Page list/read/manage-posts. Write actions (send email, post)
still need the user's say-so per action.
