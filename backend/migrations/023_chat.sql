ALTER TABLE users ADD COLUMN custom_status TEXT NOT NULL DEFAULT '';
ALTER TABLE room_messages ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE direct_messages ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
CREATE INDEX room_pins ON room_messages(room_id,id) WHERE pinned=1 AND deleted=0;
CREATE INDEX direct_pins ON direct_messages(room_id,id) WHERE pinned=1 AND deleted=0;
