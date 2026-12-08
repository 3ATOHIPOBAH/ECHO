CREATE TABLE discovery_badges (
    slot INTEGER PRIMARY KEY CHECK (slot = 1),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    label TEXT NOT NULL
);
