CREATE TABLE annual_badges (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL
);
CREATE TABLE annual_badge_palette (
    slot INTEGER PRIMARY KEY CHECK (slot = 1),
    year INTEGER NOT NULL,
    color TEXT NOT NULL
);
