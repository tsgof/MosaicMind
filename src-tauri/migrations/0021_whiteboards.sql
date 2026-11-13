CREATE TABLE whiteboard_documents (
 id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id), title TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0), snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX whiteboard_project_updated ON whiteboard_documents(project_id,deleted_at,updated_at DESC,id);
CREATE TABLE whiteboard_versions(document_id TEXT NOT NULL REFERENCES whiteboard_documents(id), revision INTEGER NOT NULL, snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(document_id,revision));
CREATE TABLE whiteboard_operations(operation_id TEXT PRIMARY KEY, document_id TEXT NOT NULL, request_hash TEXT NOT NULL, receipt_json TEXT NOT NULL);
CREATE TABLE whiteboard_checkpoints(session_id TEXT PRIMARY KEY, generation INTEGER NOT NULL, record_json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE whiteboard_tasks(operation_id TEXT PRIMARY KEY, record_json TEXT NOT NULL CHECK(json_valid(record_json)));
CREATE TABLE whiteboard_resources(
 id TEXT NOT NULL, document_id TEXT NOT NULL REFERENCES whiteboard_documents(id), asset_id TEXT NOT NULL REFERENCES asset_records(id),
 name TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, mime TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind='image'),
 PRIMARY KEY(id,document_id)
);
ALTER TABLE whiteboard_resources ADD COLUMN storage_id TEXT;
-- Keep existing note grants byte-for-byte in a separate view; extend the shared
-- image reader to recognize explicitly attached whiteboard resources as well.
CREATE VIEW whiteboard_resource_bindings AS SELECT id,document_id AS note_id,asset_id,name,sha256,size,mime,kind FROM whiteboard_resources;
