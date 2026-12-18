# Kelik API

Create a key in Kelik **Settings → Kelik API keys**. The key is shown
once; only a one-way hash (scrypt + salt) is saved on your computer in
`~/.kelik/api-keys.json`. Revoke a key in Settings any time — it stops
working immediately.

The API runs on your own computer while Kelik is open
(`http://127.0.0.1:<port>` — the port Kelik shows/serves locally).

## Chat

```bash
curl -X POST http://127.0.0.1:PORT/v1/chat \
  -H "Authorization: Bearer kelik_live_..." \
  -H "Content-Type: application/json" \
  -d '{"text":"hello Kelik"}'
```

## Tasks

Needs a key with **Task access**.

```bash
curl -X POST http://127.0.0.1:PORT/v1/tasks \
  -H "Authorization: Bearer kelik_live_..." \
  -H "Content-Type: application/json" \
  -d '{"text":"meri disk mein kitni jagah khali hai"}'
```

Response: `{ ok, scope, reply, chatId, needsPermission, permission, verified }`.
Pass `chatId` back to continue the same chat.

## Permission rule

Guarded actions (delete, payment, install, publish, logins…) return
`needsPermission: true` and wait for your approval inside Kelik. An
API key can never approve a guarded action itself.
