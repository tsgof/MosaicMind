CREATE TABLE notes (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL CHECK(length(title) <= 200),
    content_json TEXT NOT NULL CHECK(json_valid(content_json)),
    plain_text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0)
);
CREATE INDEX notes_updated_at ON notes(updated_at DESC);
CREATE INDEX notes_deleted_at ON notes(deleted_at);
