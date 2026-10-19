-- Additive: no old content, history or receipts are rewritten or pruned during upgrade.
ALTER TABLE note_versions ADD COLUMN content_hash TEXT;
ALTER TABLE note_versions ADD COLUMN snapshot_hash TEXT;
ALTER TABLE note_versions ADD COLUMN hash_state TEXT NOT NULL DEFAULT 'pending-v1';
ALTER TABLE note_versions ADD COLUMN reason TEXT NOT NULL DEFAULT 'legacy/external';
ALTER TABLE note_versions ADD COLUMN operation_id TEXT;
ALTER TABLE note_versions ADD COLUMN protected_until TEXT;
ALTER TABLE note_versions ADD COLUMN restored_from TEXT;
CREATE TABLE note_history_state(note_id TEXT PRIMARY KEY REFERENCES notes(id), epoch INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0);
INSERT INTO note_history_state(note_id) SELECT id FROM notes;
CREATE TRIGGER history_epoch_insert AFTER INSERT ON note_versions BEGIN
  INSERT INTO note_history_state(note_id,epoch) VALUES(NEW.note_id,1) ON CONFLICT(note_id) DO UPDATE SET epoch=epoch+1;
END;
CREATE TRIGGER history_epoch_delete AFTER DELETE ON note_versions BEGIN
  UPDATE note_history_state SET epoch=epoch+1,removed=removed+1 WHERE note_id=OLD.note_id;
END;
CREATE TRIGGER history_epoch_update AFTER UPDATE OF note_id,revision,title,content_json,plain_text,created_at,protected_until ON note_versions BEGIN
  UPDATE note_history_state SET epoch=epoch+1 WHERE note_id=NEW.note_id;
END;
CREATE INDEX history_paging ON note_versions(note_id,revision DESC);
CREATE TABLE note_operation_acknowledgements(operation_id TEXT PRIMARY KEY REFERENCES note_operations(operation_id), acknowledged_at TEXT NOT NULL);
CREATE TABLE note_operation_tombstones(operation_id TEXT PRIMARY KEY NOT NULL, request_hash TEXT NOT NULL, hash_version INTEGER NOT NULL CHECK(hash_version=1), expired_at TEXT NOT NULL);
CREATE TRIGGER note_operation_expired BEFORE INSERT ON note_operations
WHEN EXISTS(SELECT 1 FROM note_operation_tombstones WHERE operation_id=NEW.operation_id)
BEGIN SELECT RAISE(ABORT,'note_operation_expired'); END;
-- Restoration remains a save. Validate the fixed identity AND exact selected bytes before the
-- existing save trigger runs; neither latest revision nor content hash can authorize replacement.
CREATE TRIGGER note_history_restore_guard BEFORE INSERT ON note_operations
WHEN json_type(NEW.request_json,'$.historyRestore') IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM note_operations WHERE operation_id=NEW.operation_id)
  AND NOT EXISTS(SELECT 1 FROM note_operation_tombstones WHERE operation_id=NEW.operation_id)
BEGIN
  SELECT CASE WHEN json_extract(NEW.request_json,'$.kind')!='save' OR NOT EXISTS(
    SELECT 1 FROM notes n JOIN note_versions v ON v.note_id=n.id
    WHERE n.id=json_extract(NEW.request_json,'$.id') AND n.deleted_at IS NULL
      AND n.revision=json_extract(NEW.request_json,'$.revision')
      AND n.created_at=json_extract(NEW.request_json,'$.historyRestore.createdAt')
      AND n.project_id IS json_extract(NEW.request_json,'$.historyRestore.projectId')
      AND EXISTS(SELECT 1 FROM note_versions current WHERE current.note_id=n.id AND current.revision=n.revision AND current.title=n.title AND current.content_json=n.content_json AND current.plain_text=n.plain_text)
      AND v.id=json_extract(NEW.request_json,'$.historyRestore.versionId')
      AND v.revision=json_extract(NEW.request_json,'$.historyRestore.revision')
      AND v.content_json=json_extract(NEW.request_json,'$.historyRestore.raw')
      AND v.title=json_extract(NEW.request_json,'$.title')
      AND json_extract(v.content_json,'$.format')='markdown' AND json_extract(v.content_json,'$.schemaVersion')=1
      AND json_extract(n.content_json,'$.format')='markdown' AND json_extract(n.content_json,'$.schemaVersion')=1
      AND json_extract(v.content_json,'$.source')=json_extract(json_extract(NEW.request_json,'$.content'),'$.source')
      AND json_extract(v.content_json,'$.textFormat.encoding')=json_extract(json_extract(NEW.request_json,'$.content'),'$.textFormat.encoding')
      AND json_extract(v.content_json,'$.textFormat.bom')=json_extract(json_extract(NEW.request_json,'$.content'),'$.textFormat.bom')
      AND json_extract(v.content_json,'$.textFormat.eol')=json_extract(json_extract(NEW.request_json,'$.content'),'$.textFormat.eol'))
    THEN RAISE(ABORT,'note_revision_conflict') END;
END;
-- One INSERT is the entire transaction, including existing note operation triggers. Old T10
-- requests keep byte-for-byte request_json semantics; metadata is outside that request.
CREATE TABLE note_commit_envelopes(operation_id TEXT PRIMARY KEY, request_json TEXT NOT NULL, content_hash TEXT, snapshot_hash TEXT);
CREATE TRIGGER note_commit_envelope AFTER INSERT ON note_commit_envelopes BEGIN
  INSERT INTO note_operations(operation_id,request_json) VALUES(NEW.operation_id,NEW.request_json) ON CONFLICT(operation_id) DO NOTHING;
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM note_operations WHERE operation_id=NEW.operation_id AND request_json=NEW.request_json AND result_json IS NOT NULL)
    THEN RAISE(ABORT,'note_request_mismatch') END;
  UPDATE note_versions SET content_hash=NEW.content_hash,snapshot_hash=NEW.snapshot_hash,hash_state='verified-v1',
    reason=CASE WHEN json_type(NEW.request_json,'$.historyRestore') IS NOT NULL THEN 'history_restore' ELSE json_extract(NEW.request_json,'$.kind') END,
    operation_id=NEW.operation_id,restored_from=json_extract(NEW.request_json,'$.historyRestore.versionId')
    WHERE NEW.content_hash IS NOT NULL AND operation_id IS NULL
      AND note_id=json_extract(NEW.request_json,'$.id')
      AND revision=(SELECT json_extract(result_json,'$.revision') FROM note_operations WHERE operation_id=NEW.operation_id)
      AND content_json=json_extract(NEW.request_json,'$.content') AND title=json_extract(NEW.request_json,'$.title');
  UPDATE note_versions SET protected_until=max(coalesce(protected_until,''),strftime('%Y-%m-%dT%H:%M:%fZ','now','+30 days'))
    WHERE json_type(NEW.request_json,'$.historyRestore') IS NOT NULL AND note_id=json_extract(NEW.request_json,'$.id')
      AND (revision IN (json_extract(NEW.request_json,'$.revision'),json_extract(NEW.request_json,'$.revision')+1)
        OR id=json_extract(NEW.request_json,'$.historyRestore.versionId'));
  DELETE FROM note_commit_envelopes WHERE operation_id=NEW.operation_id;
END;
