// Pending chat learning backend tests.
// Run: node --test tests/pending-chats.test.mjs
// Real SQL: D1 is mocked over node:sqlite and the actual
// migration files (0001, 0002, 0007) are applied, so the
// migration itself is exercised. No live D1 is touched.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { handle, maskChatText, sha256 } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const migration = (name) =>
  readFileSync(join(here, "..", "migrations", name), "utf8");
const ADMIN = "test-admin-token-0123456789abcdef";
const USER_TOKEN = "test-user-session-token";

async function makeEnv() {
  const db = new DatabaseSync(":memory:");
  db.exec(migration("0001_init.sql"));
  db.exec(migration("0002_learning.sql"));
  db.exec(migration("0007_pending_chats.sql"));
  db.prepare(
    "INSERT INTO users (id, email, display_name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("user-1", "user@example.com", "Test", "x", "y", new Date().toISOString());
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(await sha256(USER_TOKEN), "user-1",
      new Date(Date.now() + 86400000).toISOString());
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async run() {
          const r = db.prepare(sql).run(...args);
          return { meta: { changes: Number(r.changes) } };
        },
      };
    },
  };
  return { env: { DB, LEARNING_ADMIN_TOKEN: ADMIN }, db };
}

async function call(env, method, path, { token, admin, body } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (admin) headers.authorization = `Bearer ${admin}`;
  const res = await handle(new Request("https://accounts.test" + path, {
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env);
  return { status: res.status, json: await res.json() };
}
const asUser = (env, method, path, body) =>
  call(env, method, path, { token: USER_TOKEN, body });
const asAdmin = (env, method, path, body) =>
  call(env, method, path, { admin: ADMIN, body });
const pendingCount = (db) =>
  db.prepare("SELECT COUNT(*) AS n FROM pending_chats").get().n;

test("masking: secrets/PII masked, small numbers survive", () => {
  const masked = maskChatText(
    "mera password hunter2 hai, email a@b.com, phone +92 315 3289571, " +
    "otp is 482913, card 4111 1111 1111 1111 cvv 123, pin code 9876");
  for (const secret of ["hunter2", "a@b.com", "3289571", "482913",
      "4111", "9876"])
    assert.ok(!masked.includes(secret), `leaked ${secret}: ${masked}`);
  assert.match(masked, /password \[masked\]/);
  assert.match(masked, /\[email\]/);
  assert.match(masked, /\[phone\]/);
  assert.match(masked, /\[card\]/);
  assert.equal(maskChatText("why 232cr trending, 2+2, price 250"),
    "why 232cr trending, 2+2, price 250");
  assert.ok(!maskChatText("open https://x.example/reset?token=abc123")
    .includes("abc123"));
});

test("consent default OFF; signals consent does not enable chats", async () => {
  const { env, db } = await makeEnv();
  let r = await asUser(env, "GET", "/learning/status");
  assert.equal(r.status, 200);
  assert.equal(r.json.chatEnabled, false);
  assert.equal(r.json.pendingChats, 0);

  r = await asUser(env, "POST", "/learning/chats",
    { chats: [{ role: "user", text: "open browser", intent: "open_browser" }] });
  assert.equal(r.status, 403);
  assert.equal(pendingCount(db), 0);

  // Old signals opt-in must not silently expand to chats.
  r = await asUser(env, "POST", "/learning/consent", { enabled: true });
  assert.equal(r.json.enabled, true);
  assert.equal(r.json.chatEnabled, false);
  r = await asUser(env, "POST", "/learning/chats",
    { chats: [{ role: "user", text: "open browser", intent: "open_browser" }] });
  assert.equal(r.status, 403);
  assert.equal(pendingCount(db), 0);

  // No auth at all.
  r = await call(env, "POST", "/learning/chats",
    { body: { chats: [{ text: "hi" }] } });
  assert.equal(r.status, 401);
});

test("opt-in upload: server re-masks, rejects image/base64 rows", async () => {
  const { env, db } = await makeEnv();
  let r = await asUser(env, "PUT", "/learning/consent", { chatEnabled: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.chatEnabled, true);

  r = await asUser(env, "POST", "/learning/chats", { chats: [
    { role: "user", text: "browser kholo", intent: "open_browser", outcome: "ok" },
    { role: "user", text: "mera password hunter2 hai", intent: "bogus_intent" },
    { role: "user", text: "ye photo dekho", imageBase64: "iVBORw0KGgo=" },
    { role: "assistant", text: "A".repeat(200) + "==", intent: "conversation_chat" },
    { role: "system", text: "bad role" },
  ] });
  assert.equal(r.status, 200);
  assert.equal(r.json.accepted, 2);
  assert.equal(r.json.rejected, 3);
  assert.equal(pendingCount(db), 2);

  const rows = db.prepare(
    "SELECT masked_text, intent, created_at, delete_after FROM pending_chats ORDER BY created_at, masked_text").all();
  const secretRow = rows.find((x) => x.masked_text.includes("password"));
  assert.ok(secretRow && !secretRow.masked_text.includes("hunter2"));
  assert.equal(secretRow.intent, "unknown_noise"); // invalid label coerced
  const ttlDays = (Date.parse(secretRow.delete_after)
    - Date.parse(secretRow.created_at)) / 86400000;
  assert.equal(ttlDays, 14);

  // Top-level image payload and oversized batch rejected whole.
  r = await asUser(env, "POST", "/learning/chats",
    { imageBase64: "iVBORw0KGgo=", chats: [{ text: "hi there" }] });
  assert.equal(r.status, 400);
  r = await asUser(env, "POST", "/learning/chats",
    { chats: Array.from({ length: 51 }, () => ({ text: "hello kelik" })) });
  assert.equal(r.status, 400);
  assert.equal(pendingCount(db), 2);
});

test("admin export/delete-exported: token-gated, no identity", async () => {
  const { env, db } = await makeEnv();
  await asUser(env, "POST", "/learning/consent", { chatEnabled: true });
  await asUser(env, "POST", "/learning/chats", { chats: [
    { role: "user", text: "song chalao", intent: "play_music", outcome: "corrected" },
    { role: "assistant", text: "Playing it now", intent: "play_music", outcome: "ok" },
  ] });

  let r = await call(env, "GET", "/admin/learning/export");
  assert.equal(r.status, 401);
  r = await call(env, "GET", "/admin/learning/export", { admin: "wrong-token-0123456789" });
  assert.equal(r.status, 401);

  r = await asAdmin(env, "GET", "/admin/learning/export");
  assert.equal(r.status, 200);
  assert.equal(r.json.count, 2);
  for (const chat of r.json.chats) {
    assert.ok(chat.id && chat.maskedText && chat.intent);
    assert.equal(chat.user_id, undefined);
    assert.equal(chat.userId, undefined);
    assert.equal(chat.email, undefined);
  }
  const [first, second] = r.json.chats;

  r = await call(env, "POST", "/admin/learning/delete-exported",
    { body: { ids: [first.id] } });
  assert.equal(r.status, 401);
  assert.equal(pendingCount(db), 2);

  r = await asAdmin(env, "POST", "/admin/learning/delete-exported",
    { ids: [first.id, "no-such-id"] });
  assert.equal(r.json.deleted, 1);
  assert.equal(pendingCount(db), 1);

  r = await asAdmin(env, "GET", "/admin/learning/export");
  assert.deepEqual(r.json.chats.map((c) => c.id), [second.id]);
});

test("delete mine + consent off deletes pending", async () => {
  const { env, db } = await makeEnv();
  await asUser(env, "POST", "/learning/consent", { chatEnabled: true });
  await asUser(env, "POST", "/learning/chats",
    { chats: [{ text: "website banao", intent: "create_website" }] });

  let r = await asUser(env, "DELETE", "/learning/chats");
  assert.equal(r.json.deleted, 1);
  r = await asUser(env, "DELETE", "/learning/chats");
  assert.equal(r.json.deleted, 0);

  await asUser(env, "POST", "/learning/chats",
    { chats: [{ text: "website banao", intent: "create_website" }] });
  assert.equal(pendingCount(db), 1);
  r = await asUser(env, "PUT", "/learning/consent", { chatEnabled: false });
  assert.equal(r.json.chatEnabled, false);
  assert.equal(r.json.deletedPending, 1);
  assert.equal(pendingCount(db), 0);
  r = await asUser(env, "POST", "/learning/chats",
    { chats: [{ text: "website banao" }] });
  assert.equal(r.status, 403);
});

test("TTL: expired rows purged, old queued chat rejected", async () => {
  const { env, db } = await makeEnv();
  await asUser(env, "POST", "/learning/consent", { chatEnabled: true });

  // Chat from 20 days ago: already past the 14-day TTL.
  let r = await asUser(env, "POST", "/learning/chats", { chats: [{
    text: "purani baat", intent: "conversation_chat",
    createdAt: new Date(Date.now() - 20 * 86400000).toISOString(),
  }] });
  assert.equal(r.json.accepted, 0);
  assert.equal(r.json.rejected, 1);

  // Row that expired while waiting (Thursday run failed).
  const past = new Date(Date.now() - 86400000).toISOString();
  db.prepare(
    "INSERT INTO pending_chats (id, user_id, masked_text, role, intent, outcome, created_at, delete_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("expired-1", "user-1", "old masked", "user",
      "conversation_chat", "", past, past);
  await asUser(env, "POST", "/learning/chats",
    { chats: [{ text: "fresh baat", intent: "conversation_chat" }] });

  r = await asAdmin(env, "GET", "/admin/learning/export");
  assert.equal(r.json.count, 1); // expired never exported
  assert.equal(r.json.chats[0].maskedText, "fresh baat");

  db.prepare(
    "INSERT INTO pending_chats (id, user_id, masked_text, role, intent, outcome, created_at, delete_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("expired-2", "user-1", "old masked", "user",
      "conversation_chat", "", past, past);
  r = await asAdmin(env, "POST", "/admin/learning/purge-expired", {});
  assert.equal(r.json.deleted, 1);
});
