CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT, day TEXT, kind TEXT, count INTEGER, PRIMARY KEY(user_id, day, kind));
