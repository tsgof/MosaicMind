-- Restore creates independent copies; it never deletes or overwrites current notes.
CREATE TRIGGER note_operation_restore AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json, '$.kind') = 'restore'
BEGIN
  INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at,deleted_at,revision)
  SELECT json_extract(value,'$.id'),json_extract(value,'$.title'),json_extract(value,'$.content'),json_extract(value,'$.plainText'),json_extract(value,'$.createdAt'),json_extract(value,'$.updatedAt'),json_extract(value,'$.deletedAt'),1
  FROM json_each(NEW.request_json,'$.notes');
  UPDATE note_operations SET result_json=CAST(json_array_length(NEW.request_json,'$.notes') AS TEXT) WHERE operation_id=NEW.operation_id;
END;
