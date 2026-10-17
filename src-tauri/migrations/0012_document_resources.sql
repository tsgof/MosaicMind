-- Resource identity is the immutable operation id, NOT the material id or storage id.
-- A single INSERT and this trigger form a real SQLite transaction. Files finish first.
CREATE TABLE document_resource_operations (
  id TEXT PRIMARY KEY NOT NULL,
  note_id TEXT NOT NULL REFERENCES notes(id), project_id TEXT,
  storage_id TEXT NOT NULL, name TEXT NOT NULL, sha256 TEXT NOT NULL,
  mime TEXT NOT NULL, kind TEXT NOT NULL, size INTEGER NOT NULL CHECK(size > 0 AND size <= 8388608),
  asset_id TEXT REFERENCES asset_records(id),
  CHECK(length(id)=36 AND length(storage_id)=36 AND length(sha256)=64)
);
CREATE INDEX document_resources_note ON document_resource_operations(note_id);
CREATE TRIGGER document_resource_validate BEFORE INSERT ON document_resource_operations BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM notes n WHERE n.id=NEW.note_id AND n.deleted_at IS NULL
    AND n.project_id IS NEW.project_id AND json_extract(n.content_json,'$.format')='markdown')
    THEN RAISE(ABORT,'资源目标文档已失效、项目变化或不可编辑') END;
  SELECT CASE WHEN NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id AND deleted_at IS NULL)
    THEN RAISE(ABORT,'资源目标项目已失效') END;
  SELECT CASE WHEN EXISTS(SELECT 1 FROM asset_records WHERE sha256=NEW.sha256 AND
    (deleted_at IS NOT NULL OR source NOT LIKE 'mosaicmind-asset://%' OR size_bytes != NEW.size))
    THEN RAISE(ABORT,'同内容旧素材无法安全复用，请先检查素材记录') END;
END;
CREATE TRIGGER document_resource_commit AFTER INSERT ON document_resource_operations BEGIN
  INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes,project_id)
    SELECT NEW.id,NEW.name,'mosaicmind-asset://' || NEW.storage_id,NEW.sha256,NEW.mime,NEW.kind,NEW.size,NEW.project_id
    WHERE NOT EXISTS(SELECT 1 FROM asset_records WHERE sha256=NEW.sha256);
  UPDATE document_resource_operations SET asset_id=(SELECT id FROM asset_records WHERE sha256=NEW.sha256) WHERE id=NEW.id;
  INSERT INTO asset_attachments(id,asset_id,note_id)
    VALUES(NEW.id,(SELECT id FROM asset_records WHERE sha256=NEW.sha256),NEW.note_id)
    ON CONFLICT(asset_id,note_id) DO NOTHING;
END;
-- Associations and files outlive undo, later edits, soft deletion and old note_versions.
-- This stage deliberately has no garbage collection or receipt pruning.
