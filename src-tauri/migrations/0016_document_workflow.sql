-- Additive workspace operations. Receipts retain the exact snapshot, including unsaved text.
CREATE TABLE document_recent(note_id TEXT PRIMARY KEY REFERENCES notes(id), opened_at TEXT NOT NULL);
CREATE TABLE document_copy_intents(operation_id TEXT PRIMARY KEY, request_json TEXT NOT NULL CHECK(json_valid(request_json)));
CREATE TABLE document_copies(
  operation_id TEXT PRIMARY KEY, note_id TEXT NOT NULL UNIQUE REFERENCES notes(id),
  origin_id TEXT NOT NULL REFERENCES notes(id), conversion INTEGER NOT NULL CHECK(conversion IN(0,1))
);
-- Durable grants are independent of compactable note operation receipts.
CREATE TABLE document_copy_resources(
  id TEXT NOT NULL, note_id TEXT NOT NULL REFERENCES notes(id), asset_id TEXT NOT NULL REFERENCES asset_records(id),
  name TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, mime TEXT NOT NULL, kind TEXT NOT NULL,
  PRIMARY KEY(id,note_id)
);
CREATE VIEW document_resource_bindings AS
  SELECT o.id,x.note_id,o.asset_id,o.name,o.sha256,o.size,o.mime,o.kind
  FROM document_resource_operations o JOIN asset_attachments x ON x.asset_id=o.asset_id
  WHERE o.note_id=x.note_id OR EXISTS(SELECT 1 FROM note_operations r
    WHERE json_extract(r.request_json,'$.kind')='recovery_copy' AND json_extract(r.request_json,'$.id')=x.note_id
      AND EXISTS(SELECT 1 FROM json_each(r.request_json,'$.resources') k WHERE k.value=o.id))
  UNION SELECT b.id,x.note_id,b.asset_id,b.name,b.sha256,b.size,b.mime,b.kind
  FROM document_backup_resources b JOIN document_backup_restores r ON r.operation_id=b.restore_operation_id
  JOIN asset_attachments x ON x.asset_id=b.asset_id
  WHERE b.note_id=x.note_id OR EXISTS(SELECT 1 FROM note_operations r
    WHERE json_extract(r.request_json,'$.kind')='recovery_copy' AND json_extract(r.request_json,'$.id')=x.note_id
      AND EXISTS(SELECT 1 FROM json_each(r.request_json,'$.resources') k WHERE k.value=b.id))
  UNION SELECT c.id,c.note_id,c.asset_id,c.name,c.sha256,c.size,c.mime,c.kind
  FROM document_copy_resources c JOIN asset_attachments x ON x.asset_id=c.asset_id AND x.note_id=c.note_id;
CREATE TRIGGER note_operation_workspace_copy AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='workspace_copy'
BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM notes n WHERE n.id=json_extract(NEW.request_json,'$.originId')
    AND n.created_at=json_extract(NEW.request_json,'$.originCreatedAt') AND n.deleted_at IS NULL
    AND n.project_id IS json_extract(NEW.request_json,'$.projectId')) THEN RAISE(ABORT,'copy_origin_unavailable') END;
  SELECT CASE WHEN json_extract(NEW.request_json,'$.projectId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM projects WHERE id=json_extract(NEW.request_json,'$.projectId') AND deleted_at IS NULL)
    THEN RAISE(ABORT,'copy_target_unavailable') END;
  SELECT CASE WHEN json_extract(NEW.request_json,'$.folderId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM folders WHERE id=json_extract(NEW.request_json,'$.folderId')
      AND project_id IS json_extract(NEW.request_json,'$.projectId') AND deleted_at IS NULL)
    THEN RAISE(ABORT,'copy_target_unavailable') END;
  SELECT CASE WHEN json_array_length(NEW.request_json,'$.resources')>4096 OR EXISTS(
    SELECT 1 FROM json_each(NEW.request_json,'$.resources') r WHERE NOT EXISTS(
      SELECT 1 FROM document_resource_bindings b JOIN asset_records a ON a.id=b.asset_id
      WHERE b.id=r.value AND b.note_id=json_extract(NEW.request_json,'$.originId') AND a.deleted_at IS NULL
        AND a.project_id IS json_extract(NEW.request_json,'$.projectId')))
    THEN RAISE(ABORT,'copy_resource_unavailable') END;
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
    VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),
      json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),
      strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  INSERT INTO note_organization(note_id,folder_id,favorite)
    VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.folderId'),0);
  INSERT INTO document_copies(operation_id,note_id,origin_id,conversion)
    VALUES(NEW.operation_id,json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.originId'),json_extract(NEW.request_json,'$.conversion'));
  INSERT INTO asset_attachments(id,asset_id,note_id)
    SELECT json_extract(NEW.request_json,'$.id')||':'||x.asset_id,x.asset_id,json_extract(NEW.request_json,'$.id')
      FROM asset_attachments x JOIN asset_records a ON a.id=x.asset_id
      WHERE x.note_id=json_extract(NEW.request_json,'$.originId') AND a.deleted_at IS NULL
        AND a.project_id IS json_extract(NEW.request_json,'$.projectId');
  INSERT INTO document_copy_resources(id,note_id,asset_id,name,sha256,size,mime,kind)
    SELECT b.id,json_extract(NEW.request_json,'$.id'),b.asset_id,b.name,b.sha256,b.size,b.mime,b.kind
      FROM document_resource_bindings b JOIN asset_records a ON a.id=b.asset_id
      WHERE b.note_id=json_extract(NEW.request_json,'$.originId') AND a.deleted_at IS NULL
        AND a.project_id IS json_extract(NEW.request_json,'$.projectId');
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,
    'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,
    'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes
    WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;

-- Keep the old recovery intent byte protocol, extending authority to durable copy grants.
DROP TRIGGER note_operation_recovery_copy;
CREATE TRIGGER note_operation_recovery_copy AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='recovery_copy'
BEGIN
  SELECT CASE WHEN json_extract(NEW.request_json,'$.projectId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM projects WHERE id=json_extract(NEW.request_json,'$.projectId') AND deleted_at IS NULL)
    THEN RAISE(ABORT,'recovery_project_unavailable') END;
  SELECT CASE WHEN json_array_length(NEW.request_json,'$.resources')>4096 OR EXISTS(
    SELECT 1 FROM json_each(NEW.request_json,'$.resources') r WHERE NOT EXISTS(
      SELECT 1 FROM document_resource_bindings b JOIN notes n ON n.id=b.note_id
      WHERE b.id=r.value AND n.id=json_extract(NEW.request_json,'$.originId')
        AND n.created_at=json_extract(NEW.request_json,'$.originCreatedAt')
        AND n.project_id IS json_extract(NEW.request_json,'$.projectId')))
    THEN RAISE(ABORT,'recovery_resource_unavailable') END;
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
    VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),
      json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),
      strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  INSERT INTO asset_attachments(id,asset_id,note_id)
    SELECT json_extract(NEW.request_json,'$.id')||':'||b.asset_id,b.asset_id,json_extract(NEW.request_json,'$.id')
    FROM document_resource_bindings b WHERE b.note_id=json_extract(NEW.request_json,'$.originId')
      AND b.id IN(SELECT value FROM json_each(NEW.request_json,'$.resources')) GROUP BY b.asset_id;
  INSERT INTO document_copy_resources(id,note_id,asset_id,name,sha256,size,mime,kind)
    SELECT b.id,json_extract(NEW.request_json,'$.id'),b.asset_id,b.name,b.sha256,b.size,b.mime,b.kind
    FROM document_resource_bindings b WHERE b.note_id=json_extract(NEW.request_json,'$.originId')
      AND b.id IN(SELECT value FROM json_each(NEW.request_json,'$.resources'));
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,
    'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,
    'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes
    WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
