-- Central learning dataset (Zee Developers Cloudflare, D1).
-- Only consented correction/outcome signals — never private
-- chat content, replies, results or screen notes.
CREATE TABLE IF NOT EXISTS learning_consent (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  enabled INTEGER NOT NULL DEFAULT 0,
  consent_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS learning_signals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('correction','outcome')),
  text TEXT NOT NULL,
  meant TEXT NOT NULL DEFAULT '',
  intent TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 1,
  model_version TEXT NOT NULL DEFAULT '',
  dedupe_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, dedupe_hash)
);
CREATE INDEX IF NOT EXISTS idx_learning_signals_created ON learning_signals(created_at);
CREATE INDEX IF NOT EXISTS idx_learning_signals_intent ON learning_signals(intent);
-- Online model registry: artifact itself lives in R2 (MODELS
-- binding); D1 keeps the manifest + evaluation proof. Only a
-- candidate that beats the shipped model becomes 'shipped'.
CREATE TABLE IF NOT EXISTS model_releases (
  version TEXT PRIMARY KEY,
  artifact_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  metrics_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidate','shipped','rejected')),
  created_at TEXT NOT NULL,
  shipped_at TEXT
);
CREATE TABLE IF NOT EXISTS training_runs (
  id TEXT PRIMARY KEY,
  signals_used INTEGER NOT NULL DEFAULT 0,
  baseline_json TEXT NOT NULL DEFAULT '{}',
  candidate_json TEXT NOT NULL DEFAULT '{}',
  decision TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
