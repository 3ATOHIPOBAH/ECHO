ALTER TABLE users ADD COLUMN nickname_color TEXT;
ALTER TABLE room_messages ADD COLUMN reply_to INTEGER REFERENCES room_messages(id) ON DELETE SET NULL;
