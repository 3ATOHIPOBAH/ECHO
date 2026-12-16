ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN banner TEXT;
ALTER TABLE users ADD COLUMN frame TEXT NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN early INTEGER NOT NULL DEFAULT 0;
UPDATE users SET early=1;
ALTER TABLE room_messages ADD COLUMN poll TEXT;
ALTER TABLE direct_messages ADD COLUMN poll TEXT;
CREATE TABLE poll_votes (
 scope TEXT NOT NULL, message_id INTEGER NOT NULL,
 voter TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 choice INTEGER NOT NULL, PRIMARY KEY(scope,message_id,voter)
);
CREATE TRIGGER clean_room_votes AFTER DELETE ON room_messages BEGIN
 DELETE FROM poll_votes WHERE scope=OLD.room_id AND message_id=OLD.id;
END;
CREATE TRIGGER clean_dm_votes AFTER DELETE ON direct_messages BEGIN
 DELETE FROM poll_votes WHERE scope=OLD.room_id AND message_id=OLD.id;
END;
