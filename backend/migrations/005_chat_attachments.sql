CREATE TABLE room_attachments (
    message_id INTEGER PRIMARY KEY REFERENCES room_messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 5242880)
);