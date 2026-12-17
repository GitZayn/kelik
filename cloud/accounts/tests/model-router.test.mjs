// Free online model router tests (mocked Workers AI).
// Run: node --test tests/model-router.test.mjs
// No live Cloudflare account, deploy or neuron pool is used.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  handle, sha256, chatModelChain,
  FREE_CHAT_MODELS, FREE_VISION_MODELS,
} from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const migration = (name) =>
  readFileSync(join(here, "..", "migrations", name), "utf8");
const USER_TOKEN = "test-user-session-token";

async function makeEnv(aiRun) {
  const db = new DatabaseSync(":memory:");
  db.exec(migration("0001_init.sql"));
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
  return { env: { DB, AI: { run: aiRun } }, db };
}

async function call(env, path, body, token = USER_TOKEN) {
  const res = await handle(new Request("https://accounts.test" + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  }), env);
  return { status: res.status, json: await res.json() };
}

test("router: normal chat GLM first, hard chat Gemma first", () => {
  assert.equal(chatModelChain("hello dost, baat karo")[0],
    "@cf/zai-org/glm-4.7-flash");
  assert.equal(chatModelChain("website ke liye step by step plan banao")[0],
    "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(chatModelChain("x".repeat(300))[0],
    "@cf/google/gemma-4-26b-a4b-it");
  for (const chain of Object.values(FREE_CHAT_MODELS))
    assert.equal(chain.at(-1), "@cf/ibm-granite/granite-4.0-h-micro");
  assert.equal(FREE_VISION_MODELS[0], "@cf/google/gemma-4-26b-a4b-it");
});

test("router: no paid-only or pool-draining models in free chains", () => {
  const all = [...FREE_CHAT_MODELS.standard, ...FREE_CHAT_MODELS.hard,
    ...FREE_VISION_MODELS].join(" ");
  for (const banned of ["deepseek", "glm-5", "kimi", "qwen",
      "llama-3.1-8b", "nemotron-3-120b"])
    assert.ok(!all.includes(banned), `free chain must not contain ${banned}`);
});

test("chat: first model failure falls through to next free model", async () => {
  const seen = [];
  const { env } = await makeEnv(async (model) => {
    seen.push(model);
    if (seen.length === 1) throw new Error("model unavailable");
    return { response: "Theek hai dost, baat karte hain." };
  });
  const r = await call(env, "/chat", { message: "hello dost, baat karo" });
  assert.equal(r.status, 200);
  assert.match(r.json.answer, /baat karte hain/);
  assert.deepEqual(seen, FREE_CHAT_MODELS.standard.slice(0, 2));
  // User never sees the provider/model name.
  assert.equal(r.json.model, "Kelik");
});

test("chat: empty answers fall through; all fail = honest basic chat", async () => {
  const seen = [];
  const { env } = await makeEnv(async (model) => {
    seen.push(model);
    return { response: "" };
  });
  const r = await call(env, "/chat", { message: "hello dost, baat karo" });
  assert.equal(r.status, 200);
  assert.ok(r.json.answer.length > 0);
  assert.deepEqual(seen, FREE_CHAT_MODELS.standard);
});

test("chat: daily cap used up = basic chat, no model call", async () => {
  let calls = 0;
  const { env, db } = await makeEnv(async () => {
    calls++;
    return { response: "should not happen" };
  });
  db.exec("CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT, day TEXT, kind TEXT, count INTEGER, PRIMARY KEY(user_id, day, kind))");
  db.prepare("INSERT INTO ai_usage VALUES (?,?,?,?)")
    .run("user-1", new Date().toISOString().slice(0, 10), "chat", 100);
  const r = await call(env, "/chat", { message: "hello dost, baat karo" });
  assert.equal(r.status, 200);
  assert.ok(r.json.answer.length > 0);
  assert.equal(calls, 0);
});

test("vision: Gemma 4 first, failure falls to next vision model", async () => {
  const seen = [];
  const { env } = await makeEnv(async (model) => {
    seen.push(model);
    if (seen.length === 1) throw new Error("busy");
    return { response: "Ek tasveer hai. Text in the image: No text in the image." };
  });
  const r = await call(env, "/vision/describe", {
    imageBase64: "iVBORw0KGgo=", mimeType: "image/png",
    question: "ye kya hai?",
  });
  assert.equal(r.status, 200);
  assert.match(r.json.answer, /tasveer/);
  assert.deepEqual(seen, FREE_VISION_MODELS.slice(0, 2));
});
