ALTER TABLE rooms ADD COLUMN ai_last_request_at INTEGER;
ALTER TABLE room_messages ADD COLUMN ai_reply TEXT;
