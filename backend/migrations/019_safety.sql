ALTER TABLE sessions ADD COLUMN last_active INTEGER;
CREATE TABLE blocks (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(owner,target), CHECK(owner<>target)
);
CREATE TABLE reports (
 id INTEGER PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL,
 scope TEXT NOT NULL, message_id INTEGER NOT NULL, excerpt TEXT,
 reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decision TEXT, reviewer TEXT, reviewed_at TEXT
);
CREATE UNIQUE INDEX one_open_report ON reports(actor,target,scope,message_id) WHERE decision IS NULL;
ALTER TABLE admin_events ADD COLUMN note TEXT;
CREATE INDEX report_queue ON reports(decision,id);
