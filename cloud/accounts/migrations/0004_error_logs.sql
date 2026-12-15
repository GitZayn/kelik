-- Central Kelik error log: redacted internal errors only.
-- No emails, tokens, prompts, chat content or images.
CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY,
  source TEXT,
  code TEXT,
  message TEXT,
  route TEXT,
  app_version TEXT,
  platform TEXT,
  fingerprint TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_error_logs_fingerprint ON error_logs(fingerprint);
