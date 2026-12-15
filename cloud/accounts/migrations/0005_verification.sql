-- Email verification code on register. Existing users
-- default verified (1); new signups are set 0 until the
-- emailed 6-digit code is entered. Codes are hashed.
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS verification_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT,
  expires_at TEXT,
  attempts INTEGER,
  created_at TEXT
);
