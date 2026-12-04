CREATE TABLE IF NOT EXISTS auth_users (
 id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL,
 name TEXT NOT NULL, given_name TEXT NOT NULL, picture TEXT NOT NULL, account_type TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, last_login_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_oauth (
 state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, nonce_hash TEXT NOT NULL,
 verifier TEXT NOT NULL, return_to TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES auth_users(id),
 token_hash TEXT NOT NULL UNIQUE, previous_hash TEXT, previous_until INTEGER,
 created_at INTEGER NOT NULL, rotated_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
 absolute_expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_previous ON auth_sessions(previous_hash);
CREATE TABLE IF NOT EXISTS auth_rate_limits (
 key_hash TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_audit (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action TEXT NOT NULL, created_at INTEGER NOT NULL
);
