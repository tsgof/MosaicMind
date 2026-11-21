-- Durable label only; never store an external path or establish an external binding.
CREATE TABLE markdown_open_origins (
  note_id TEXT PRIMARY KEY NOT NULL REFERENCES notes(id) ON DELETE CASCADE
);
CREATE TRIGGER markdown_open_origin_receipt AFTER UPDATE OF result_json ON note_operations
WHEN OLD.result_json IS NULL AND NEW.result_json IS NOT NULL
  AND json_extract(NEW.request_json,'$.kind')='import'
  AND json_extract(NEW.request_json,'$.source')='windows_open'
BEGIN
  INSERT INTO markdown_open_origins(note_id) VALUES(json_extract(NEW.result_json,'$.id'));
END;
