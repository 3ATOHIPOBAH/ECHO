ALTER TABLE users ADD COLUMN presence TEXT NOT NULL DEFAULT 'online';
ALTER TABLE users ADD COLUMN heartbeat INTEGER NOT NULL DEFAULT 0;
ALTER TABLE room_messages ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE room_messages ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
CREATE TABLE direct_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL, created_at TEXT NOT NULL, ai_reply TEXT,
 reply_to INTEGER REFERENCES direct_messages(id) ON DELETE SET NULL,
 edited INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
 seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX dm_history ON direct_messages(room_id,id);
CREATE INDEX dm_unread ON direct_messages(recipient,seen,user_id);
CREATE TABLE direct_attachments (
 message_id INTEGER PRIMARY KEY REFERENCES direct_messages(id) ON DELETE CASCADE,
 name TEXT NOT NULL, data BLOB NOT NULL
);
CREATE TABLE chat_reactions (
 scope TEXT NOT NULL, message_id INTEGER NOT NULL,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 emoji TEXT NOT NULL, PRIMARY KEY(scope,message_id,user_id,emoji)
);
CREATE TABLE chat_typing (
 scope TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL, PRIMARY KEY(scope,user_id)
);
CREATE TABLE admin_events (
 actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
