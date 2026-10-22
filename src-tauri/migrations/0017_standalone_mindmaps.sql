CREATE TABLE mindmap_documents (
 id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id), title TEXT NOT NULL,
 root_topic_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0),
 snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
);
CREATE INDEX mindmap_project_updated ON mindmap_documents(project_id, deleted_at, updated_at DESC, id);
CREATE TABLE mindmap_topics (
 map_id TEXT NOT NULL REFERENCES mindmap_documents(id), id TEXT NOT NULL, parent_id TEXT,
 role TEXT NOT NULL, order_key INTEGER NOT NULL CHECK(order_key >= 0), data_json TEXT NOT NULL,
 PRIMARY KEY(map_id,id), FOREIGN KEY(map_id,parent_id) REFERENCES mindmap_topics(map_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE mindmap_relationships (
 map_id TEXT NOT NULL REFERENCES mindmap_documents(id), id TEXT NOT NULL,
 source_id TEXT NOT NULL, target_id TEXT NOT NULL, data_json TEXT NOT NULL,
 PRIMARY KEY(map_id,id),
 FOREIGN KEY(map_id,source_id) REFERENCES mindmap_topics(map_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(map_id,target_id) REFERENCES mindmap_topics(map_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE mindmap_operations (
 operation_id TEXT PRIMARY KEY, map_id TEXT NOT NULL, request_hash TEXT NOT NULL,
 receipt_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE mindmap_versions (
 map_id TEXT NOT NULL REFERENCES mindmap_documents(id), revision INTEGER NOT NULL,
 snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(map_id,revision)
);
CREATE TABLE mindmap_checkpoints (
 session_id TEXT PRIMARY KEY, generation INTEGER NOT NULL, record_json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE mindmap_view_states (
 map_id TEXT PRIMARY KEY REFERENCES mindmap_documents(id), state_json TEXT NOT NULL
);
CREATE TABLE mindmap_recent (
 map_id TEXT PRIMARY KEY REFERENCES mindmap_documents(id), opened_at TEXT NOT NULL
);
