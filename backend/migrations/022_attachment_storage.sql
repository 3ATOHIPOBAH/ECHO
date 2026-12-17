-- Keep legacy query and download authorization paths through writable views.
CREATE TABLE attachment_blobs (
    id INTEGER PRIMARY KEY,
    data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 5242880)
);
CREATE INDEX attachment_size ON attachment_blobs(length(data));

CREATE TABLE room_files (
    message_id INTEGER PRIMARY KEY REFERENCES room_messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    blob_id INTEGER NOT NULL REFERENCES attachment_blobs(id)
);
CREATE INDEX room_blob_refs ON room_files(blob_id);

ALTER TABLE room_attachments RENAME TO old_room_attachments;
CREATE VIEW room_attachments AS
SELECT f.message_id, f.name, b.data FROM room_files f JOIN attachment_blobs b ON b.id=f.blob_id;

CREATE TRIGGER add_room_file INSTEAD OF INSERT ON room_attachments BEGIN
    INSERT INTO attachment_blobs(data)
    SELECT NEW.data WHERE NOT EXISTS (
        SELECT 1 FROM attachment_blobs WHERE length(data)=length(NEW.data) AND data=NEW.data
    );
    INSERT INTO room_files(message_id,name,blob_id)
    VALUES(NEW.message_id, NEW.name, (
        SELECT id FROM attachment_blobs WHERE length(data)=length(NEW.data) AND data=NEW.data
    ));
END;
CREATE TRIGGER remove_room_file INSTEAD OF DELETE ON room_attachments BEGIN
    DELETE FROM room_files WHERE message_id=OLD.message_id;
END;
INSERT INTO room_attachments SELECT message_id,name,data FROM old_room_attachments;
DROP TABLE old_room_attachments;

CREATE TABLE direct_files (
    message_id INTEGER PRIMARY KEY REFERENCES direct_messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    blob_id INTEGER NOT NULL REFERENCES attachment_blobs(id)
);
CREATE INDEX direct_blob_refs ON direct_files(blob_id);

ALTER TABLE direct_attachments RENAME TO old_direct_attachments;
CREATE VIEW direct_attachments AS
SELECT f.message_id, f.name, b.data FROM direct_files f JOIN attachment_blobs b ON b.id=f.blob_id;

CREATE TRIGGER add_direct_file INSTEAD OF INSERT ON direct_attachments BEGIN
    INSERT INTO attachment_blobs(data)
    SELECT NEW.data WHERE NOT EXISTS (
        SELECT 1 FROM attachment_blobs WHERE length(data)=length(NEW.data) AND data=NEW.data
    );
    INSERT INTO direct_files(message_id,name,blob_id)
    VALUES(NEW.message_id, NEW.name, (
        SELECT id FROM attachment_blobs WHERE length(data)=length(NEW.data) AND data=NEW.data
    ));
END;
CREATE TRIGGER remove_direct_file INSTEAD OF DELETE ON direct_attachments BEGIN
    DELETE FROM direct_files WHERE message_id=OLD.message_id;
END;
INSERT INTO direct_attachments SELECT message_id,name,data FROM old_direct_attachments;
DROP TABLE old_direct_attachments;

CREATE TRIGGER cleanup_room_file AFTER DELETE ON room_files BEGIN
    DELETE FROM attachment_blobs WHERE id=OLD.blob_id
        AND NOT EXISTS (SELECT 1 FROM room_files WHERE blob_id=OLD.blob_id)
        AND NOT EXISTS (SELECT 1 FROM direct_files WHERE blob_id=OLD.blob_id);
END;

CREATE TRIGGER cleanup_direct_file AFTER DELETE ON direct_files BEGIN
    DELETE FROM attachment_blobs WHERE id=OLD.blob_id
        AND NOT EXISTS (SELECT 1 FROM room_files WHERE blob_id=OLD.blob_id)
        AND NOT EXISTS (SELECT 1 FROM direct_files WHERE blob_id=OLD.blob_id);
END;
