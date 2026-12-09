CREATE INDEX room_messages_ai_by_user ON room_messages(user_id) WHERE ai_reply IS NOT NULL;
