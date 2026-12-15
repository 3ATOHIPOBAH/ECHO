CREATE TABLE channel_wallpapers (
    room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    image BLOB NOT NULL CHECK(length(image) BETWEEN 1 AND 460800)
);

CREATE TRIGGER remove_closed_channel_wallpaper AFTER UPDATE OF is_active ON rooms
WHEN NEW.is_active = 0
BEGIN
    DELETE FROM channel_wallpapers WHERE room_id = NEW.id;
END;
