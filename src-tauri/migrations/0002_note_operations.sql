-- One INSERT and its triggers form one SQLite transaction, even with a pooled IPC client.
-- The receipt stores this operation's exact result; retries never read a newer note revision.
CREATE TABLE note_operations (
  operation_id TEXT PRIMARY KEY NOT NULL,
  request_json TEXT NOT NULL CHECK(json_valid(request_json)),
  result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json))
);
CREATE TRIGGER note_operation_create AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json, '$.kind') = 'create'
BEGIN
  INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at)
  VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  UPDATE note_operations SET result_json = (SELECT json_object('id', id, 'title', title, 'excerpt', substr(plain_text,1,100), 'content_json', content_json, 'plain_text', plain_text, 'created_at', created_at, 'updated_at', updated_at, 'deleted_at', deleted_at, 'revision', revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
CREATE TRIGGER note_operation_save AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json, '$.kind') = 'save'
BEGIN
  UPDATE notes SET title=json_extract(NEW.request_json,'$.title'),content_json=json_extract(NEW.request_json,'$.content'),plain_text=json_extract(NEW.request_json,'$.text'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1
  WHERE id=json_extract(NEW.request_json,'$.id') AND revision=json_extract(NEW.request_json,'$.revision') AND deleted_at IS NULL;
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT, 'note_revision_conflict') END;
  UPDATE note_operations SET result_json = (SELECT json_object('id', id, 'title', title, 'excerpt', substr(plain_text,1,100), 'content_json', content_json, 'plain_text', plain_text, 'created_at', created_at, 'updated_at', updated_at, 'deleted_at', deleted_at, 'revision', revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
CREATE TRIGGER note_operation_delete AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json, '$.kind') = 'delete'
BEGIN
  UPDATE notes SET deleted_at=CASE WHEN json_extract(NEW.request_json,'$.deleted') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1
  WHERE id=json_extract(NEW.request_json,'$.id') AND revision=json_extract(NEW.request_json,'$.revision');
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT, 'note_revision_conflict') END;
  UPDATE note_operations SET result_json = (SELECT json_object('id', id, 'title', title, 'excerpt', substr(plain_text,1,100), 'content_json', content_json, 'plain_text', plain_text, 'created_at', created_at, 'updated_at', updated_at, 'deleted_at', deleted_at, 'revision', revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;

