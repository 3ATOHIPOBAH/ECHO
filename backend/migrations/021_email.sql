CREATE TABLE email_codes (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 purpose TEXT NOT NULL,
 digest BLOB NOT NULL,
 issued INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id, purpose)
);
CREATE TABLE email_devices (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 fingerprint TEXT NOT NULL,
 seen INTEGER NOT NULL,
 PRIMARY KEY(user_id, fingerprint)
);
CREATE TABLE email_limits (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bucket INTEGER NOT NULL,
 sent INTEGER NOT NULL,
 PRIMARY KEY(user_id)
);
