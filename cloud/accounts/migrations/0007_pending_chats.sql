-- Central chat learning (Zain, 3.20.51): with explicit
-- opt-in consent (separate from signals consent, OFF by
-- default — no row means off), masked chat rows wait here
-- for the Thursday training run, then are deleted. Hard
-- TTL: delete_after = created_at + 14 days; expired rows
-- are purged even if a Thursday run fails. Only derived
-- masked examples/aggregates (labelled intent/outcome)
-- remain in the trainer dataset after deletion.
-- Never stored: passwords, OTPs, cards, emails, phones
-- (masked server-side before insert), secrets, images or
-- camera frames (rejected at the endpoint).
-- Separate consent table (not a learning_consent column)
-- so the worker can CREATE IF NOT EXISTS it before this
-- migration is applied without an ALTER conflict, and so
-- signals consent can never silently expand to chats.
CREATE TABLE IF NOT EXISTS pending_chat_consent (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  enabled INTEGER NOT NULL DEFAULT 0,
  consent_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_chats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  masked_text TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  intent TEXT NOT NULL DEFAULT 'unknown_noise',
  outcome TEXT NOT NULL DEFAULT ''
    CHECK (outcome IN ('','ok','corrected','failed','unknown')),
  created_at TEXT NOT NULL,
  delete_after TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_chats_delete_after
  ON pending_chats(delete_after);
CREATE INDEX IF NOT EXISTS idx_pending_chats_user_created
  ON pending_chats(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pending_chats_created
  ON pending_chats(created_at);
