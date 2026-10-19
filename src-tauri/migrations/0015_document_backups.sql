-- T12 receipts are independent of executable note operations and T11 save compaction.
CREATE TABLE document_backup_restores (
  operation_id TEXT PRIMARY KEY NOT NULL,
  request_hash TEXT NOT NULL,
  package_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Explicit portable authorization; never impersonates a source resource/recovery operation.
CREATE TABLE document_backup_resources (
  id TEXT NOT NULL,
  note_id TEXT NOT NULL REFERENCES notes(id),
  asset_id TEXT NOT NULL REFERENCES asset_records(id),
  name TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL,
  mime TEXT NOT NULL, kind TEXT NOT NULL,
  restore_operation_id TEXT NOT NULL REFERENCES document_backup_restores(operation_id),
  owned_asset INTEGER NOT NULL DEFAULT 0 CHECK(owned_asset IN(0,1)),
  PRIMARY KEY(id,note_id)
);
CREATE INDEX document_backup_resources_asset ON document_backup_resources(asset_id);
CREATE TABLE document_backup_provenance (
  restore_operation_id TEXT NOT NULL REFERENCES document_backup_restores(operation_id),
  version_id TEXT NOT NULL REFERENCES note_versions(id) ON DELETE CASCADE,
  source_json TEXT NOT NULL CHECK(json_valid(source_json)),
  PRIMARY KEY(restore_operation_id,version_id)
);
-- Extend the existing explicit T10 copy operation to resources whose authority is a T12
-- restore receipt. The origin identity and real attachment are still required.
DROP TRIGGER note_operation_recovery_copy;
CREATE TRIGGER note_operation_recovery_copy AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='recovery_copy'
BEGIN
  SELECT CASE WHEN json_extract(NEW.request_json,'$.projectId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM projects WHERE id=json_extract(NEW.request_json,'$.projectId') AND deleted_at IS NULL)
    THEN RAISE(ABORT,'recovery_project_unavailable') END;
  SELECT CASE WHEN json_array_length(NEW.request_json,'$.resources')>4096 OR EXISTS(
    SELECT 1 FROM json_each(NEW.request_json,'$.resources') r WHERE NOT EXISTS(
      SELECT 1 FROM document_resource_operations o JOIN asset_records a ON a.id=o.asset_id
      JOIN asset_attachments x ON x.asset_id=a.id AND x.note_id=json_extract(NEW.request_json,'$.originId')
      JOIN notes n ON n.id=x.note_id
      WHERE o.id=r.value AND n.project_id IS json_extract(NEW.request_json,'$.projectId')
      AND n.created_at=json_extract(NEW.request_json,'$.originCreatedAt')
      AND (o.note_id=n.id OR EXISTS(SELECT 1 FROM note_operations prior
        WHERE json_extract(prior.request_json,'$.kind')='recovery_copy'
        AND json_extract(prior.request_json,'$.id')=n.id
        AND EXISTS(SELECT 1 FROM json_each(prior.request_json,'$.resources') p WHERE p.value=o.id))))
    AND NOT EXISTS(
      SELECT 1 FROM document_backup_resources b JOIN document_backup_restores receipt ON receipt.operation_id=b.restore_operation_id
      JOIN asset_records a ON a.id=b.asset_id
      JOIN asset_attachments x ON x.asset_id=a.id AND x.note_id=json_extract(NEW.request_json,'$.originId')
      JOIN notes n ON n.id=x.note_id
      WHERE b.id=r.value AND n.project_id IS json_extract(NEW.request_json,'$.projectId')
        AND n.created_at=json_extract(NEW.request_json,'$.originCreatedAt')
        AND (b.note_id=n.id OR EXISTS(SELECT 1 FROM note_operations prior
          WHERE json_extract(prior.request_json,'$.kind')='recovery_copy' AND json_extract(prior.request_json,'$.id')=n.id
          AND EXISTS(SELECT 1 FROM json_each(prior.request_json,'$.resources') p WHERE p.value=b.id)))))
    THEN RAISE(ABORT,'recovery_resource_unavailable') END;
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
    VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),
      json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),
      strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  INSERT INTO asset_attachments(id,asset_id,note_id)
    SELECT json_extract(NEW.request_json,'$.id') || ':' || resource.asset_id,resource.asset_id,json_extract(NEW.request_json,'$.id')
    FROM (SELECT id,asset_id FROM document_resource_operations UNION ALL SELECT id,asset_id FROM document_backup_resources) resource
    WHERE resource.id IN (SELECT value FROM json_each(NEW.request_json,'$.resources')) GROUP BY resource.asset_id;
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,
    'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,
    'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes
    WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
