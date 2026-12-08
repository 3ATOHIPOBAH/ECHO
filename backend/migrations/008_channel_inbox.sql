CREATE TABLE channel_reads (
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_message_id INTEGER NOT NULL,
    PRIMARY KEY (room_id, user_id)
);

INSERT INTO channel_reads (room_id, user_id, last_message_id)
SELECT p.room_id, p.user_id, coalesce(max(m.id), 0)
FROM participants p JOIN rooms r ON r.id = p.room_id
LEFT JOIN room_messages m ON m.room_id = p.room_id
WHERE r.is_permanent = 1
GROUP BY p.room_id, p.user_id;

CREATE TABLE channel_mentions (
    message_id INTEGER NOT NULL REFERENCES room_messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (message_id, user_id)
);
