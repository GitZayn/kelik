-- Forgot password: 6-digit reset code by email, hashed at
-- rest, 15 min expiry, 5 attempts, 60s resend cooldown.
-- Worker also creates this table if missing (ensureAuthTables).
CREATE TABLE IF NOT EXISTS reset_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT,
  expires_at TEXT,
  attempts INTEGER,
  created_at TEXT
);
