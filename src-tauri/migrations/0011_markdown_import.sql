-- A single note operation atomically creates content, index, history, organization and receipt.
-- Existing create/save/delete triggers and all historical receipts retain their exact semantics.
CREATE TRIGGER note_operation_import AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='import'
BEGIN
  SELECT CASE WHEN json_extract(NEW.request_json,'$.projectId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM projects WHERE id=json_extract(NEW.request_json,'$.projectId') AND deleted_at IS NULL)
    THEN RAISE(ABORT,'import_target_unavailable') END;
  SELECT CASE WHEN json_extract(NEW.request_json,'$.folderId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM folders WHERE id=json_extract(NEW.request_json,'$.folderId') AND deleted_at IS NULL
      AND project_id IS json_extract(NEW.request_json,'$.projectId'))
    THEN RAISE(ABORT,'import_target_unavailable') END;
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
  VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),
    json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),
    strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  INSERT INTO note_organization(note_id,folder_id,favorite)
  VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.folderId'),0);
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,
    'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,
    'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision)
    FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
