-- Robot-lesson sync is its own opt-in, separate from signals
-- (learning_consent) and chats (pending_chat_consent).
CREATE TABLE IF NOT EXISTS robot_learning_consent (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  enabled INTEGER NOT NULL DEFAULT 0,
  consent_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
