ALTER TABLE rooms ADD COLUMN code_enabled INTEGER NOT NULL DEFAULT 1 CHECK (code_enabled IN (0, 1));
CREATE TABLE channel_links (
    room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    approval_required INTEGER NOT NULL CHECK (approval_required IN (0, 1))
);
CREATE TABLE channel_join_requests (
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL,
    PRIMARY KEY (room_id, user_id)
);

CREATE TABLE channel_notification_settings (
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK (mode IN ('all', 'mentions', 'off')),
    PRIMARY KEY (room_id, user_id)
);
