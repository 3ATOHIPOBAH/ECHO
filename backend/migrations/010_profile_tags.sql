ALTER TABLE users ADD COLUMN tag_text TEXT CHECK (tag_text IS NULL OR length(tag_text) BETWEEN 1 AND 20);
ALTER TABLE users ADD COLUMN tag_color TEXT;
