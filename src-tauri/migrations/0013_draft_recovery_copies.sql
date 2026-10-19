-- Only explicit recovery copies use this operation. The recovered body stays in the private
-- journal until the user saves. Empty document + resource authorization + receipt are atomic.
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
        AND EXISTS(SELECT 1 FROM json_each(prior.request_json,'$.resources') p WHERE p.value=o.id)))))
    THEN RAISE(ABORT,'recovery_resource_unavailable') END;
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
    VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),
      json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),
      strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  INSERT INTO asset_attachments(id,asset_id,note_id)
    SELECT json_extract(NEW.request_json,'$.id') || ':' || o.asset_id,o.asset_id,json_extract(NEW.request_json,'$.id')
    FROM document_resource_operations o WHERE o.id IN (SELECT value FROM json_each(NEW.request_json,'$.resources'))
    GROUP BY o.asset_id;
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,
    'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,
    'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes
    WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
