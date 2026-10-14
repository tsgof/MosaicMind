-- Materials and durable note relationships. All mutable rows use soft deletion.
CREATE TABLE IF NOT EXISTS asset_records (
  id TEXT PRIMARY KEY NOT NULL, original_file_name TEXT NOT NULL, source TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), sha256 TEXT NOT NULL,
  mime_type TEXT NOT NULL, kind TEXT NOT NULL, processing_status TEXT NOT NULL DEFAULT 'unprocessed',
  processing_error TEXT, project_id TEXT REFERENCES projects(id), domain TEXT, ai_analysis_status TEXT NOT NULL DEFAULT 'not_started',
  folder_id TEXT REFERENCES folders(id), favorite INTEGER NOT NULL DEFAULT 0, note_id TEXT REFERENCES notes(id), size_bytes INTEGER NOT NULL DEFAULT 0, deleted_at TEXT,
  UNIQUE(sha256)
);
CREATE INDEX IF NOT EXISTS asset_records_status ON asset_records(processing_status, imported_at DESC);
CREATE TABLE IF NOT EXISTS asset_attachments (id TEXT PRIMARY KEY NOT NULL, asset_id TEXT NOT NULL REFERENCES asset_records(id), note_id TEXT NOT NULL REFERENCES notes(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(asset_id,note_id));
CREATE TABLE IF NOT EXISTS note_versions (id TEXT PRIMARY KEY NOT NULL, note_id TEXT NOT NULL REFERENCES notes(id), revision INTEGER NOT NULL, title TEXT NOT NULL, content_json TEXT NOT NULL CHECK(json_valid(content_json)), plain_text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(note_id,revision));
CREATE TABLE IF NOT EXISTS note_links (id TEXT PRIMARY KEY NOT NULL, source_note_id TEXT NOT NULL REFERENCES notes(id), target_note_id TEXT NOT NULL REFERENCES notes(id), label TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), UNIQUE(source_note_id,target_note_id));
CREATE TABLE IF NOT EXISTS note_tags (note_id TEXT NOT NULL REFERENCES notes(id), tag_id TEXT NOT NULL REFERENCES tags(id), PRIMARY KEY(note_id,tag_id));
CREATE TABLE IF NOT EXISTS inbox_items (id TEXT PRIMARY KEY NOT NULL, asset_id TEXT NOT NULL REFERENCES asset_records(id), received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), dismissed_at TEXT);
CREATE TRIGGER IF NOT EXISTS note_versions_on_create AFTER INSERT ON notes BEGIN INSERT OR IGNORE INTO note_versions(id,note_id,revision,title,content_json,plain_text) VALUES(lower(hex(randomblob(16))),NEW.id,NEW.revision,NEW.title,NEW.content_json,NEW.plain_text); END;
CREATE TRIGGER IF NOT EXISTS note_versions_on_update AFTER UPDATE OF title,content_json,plain_text,revision ON notes WHEN NEW.revision != OLD.revision BEGIN INSERT OR IGNORE INTO note_versions(id,note_id,revision,title,content_json,plain_text) VALUES(lower(hex(randomblob(16))),NEW.id,NEW.revision,NEW.title,NEW.content_json,NEW.plain_text); END;
