CREATE TABLE navigation_bookmarks (
 id TEXT PRIMARY KEY NOT NULL,
 note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
 version INTEGER NOT NULL CHECK(version > 0),
 record_json TEXT NOT NULL CHECK(json_valid(record_json))
);
CREATE INDEX navigation_bookmarks_note ON navigation_bookmarks(note_id);
CREATE TABLE navigation_bookmark_operations (
 operation_id TEXT PRIMARY KEY NOT NULL,
 request_json TEXT NOT NULL,
 receipt_json TEXT NOT NULL CHECK(json_valid(receipt_json))
);
