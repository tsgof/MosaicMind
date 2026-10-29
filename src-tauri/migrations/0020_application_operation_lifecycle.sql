-- Lossless permanent identity tier. Existing metadata/receipts and recovery remain intact.
ALTER TABLE application_operations ADD COLUMN result_pack TEXT;
ALTER TABLE application_operations ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1));
CREATE INDEX application_operations_owner ON application_operations(json_extract(metadata,'$.principalId'),json_extract(metadata,'$.projectId'),operation_id);
CREATE INDEX application_operations_active ON application_operations(archived,operation_id);
CREATE TABLE application_operation_capacity (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), active INTEGER NOT NULL, archived INTEGER NOT NULL,
  metadata_bytes INTEGER NOT NULL, recovery_count INTEGER NOT NULL, recovery_bytes INTEGER NOT NULL
);
INSERT INTO application_operation_capacity SELECT 1,count(*),0,coalesce(sum(length(CAST(metadata AS BLOB))),0),
 count(recovery),coalesce(sum(length(CAST(recovery AS BLOB))),0) FROM application_operations;
DROP TRIGGER application_operation_admission;
CREATE TRIGGER application_operation_admission BEFORE INSERT ON application_operations
WHEN NOT EXISTS(SELECT 1 FROM application_operations WHERE operation_id=NEW.operation_id)
BEGIN
 SELECT CASE WHEN NEW.archived<>0 OR NEW.result_pack IS NOT NULL THEN RAISE(ABORT,'application_archive_invalid') END;
 SELECT CASE WHEN (SELECT active FROM application_operation_capacity)>=4096 THEN RAISE(ABORT,'application_identity_budget') END;
 SELECT CASE WHEN NEW.recovery IS NOT NULL AND ((SELECT recovery_count FROM application_operation_capacity)>=256 OR
 (SELECT recovery_bytes FROM application_operation_capacity)+length(CAST(NEW.recovery AS BLOB))>8388608)
 THEN RAISE(ABORT,'application_recovery_budget') END;
END;
DROP TRIGGER application_operation_update;
CREATE TRIGGER application_operation_update BEFORE UPDATE ON application_operations BEGIN
 SELECT CASE WHEN NEW.operation_id<>OLD.operation_id OR
 json_extract(NEW.metadata,'$.principalId')<>json_extract(OLD.metadata,'$.principalId') OR
 json_extract(NEW.metadata,'$.fingerprint')<>json_extract(OLD.metadata,'$.fingerprint') OR
 json_extract(NEW.metadata,'$.projectId') IS NOT json_extract(OLD.metadata,'$.projectId') OR
 json_extract(NEW.metadata,'$.noteId') IS NOT json_extract(OLD.metadata,'$.noteId') OR
 json_extract(NEW.metadata,'$.command')<>json_extract(OLD.metadata,'$.command') OR
 json_extract(NEW.metadata,'$.correlationId') IS NOT json_extract(OLD.metadata,'$.correlationId')
 THEN RAISE(ABORT,'application_identity_immutable') END;
 SELECT CASE WHEN NEW.recovery IS NOT NULL AND (
 (SELECT recovery_count FROM application_operation_capacity)-(OLD.recovery IS NOT NULL)>=256 OR
 (SELECT recovery_bytes FROM application_operation_capacity)-coalesce(length(CAST(OLD.recovery AS BLOB)),0)+length(CAST(NEW.recovery AS BLOB))>8388608)
 THEN RAISE(ABORT,'application_recovery_budget') END;
END;
CREATE TRIGGER application_operation_archive_guard BEFORE UPDATE ON application_operations
WHEN (OLD.archived=1 AND (NEW.archived<>1 OR NEW.metadata<>OLD.metadata OR NEW.recovery IS NOT OLD.recovery OR NEW.result_pack IS NOT OLD.result_pack)) OR
 (NEW.archived=0 AND NEW.result_pack IS NOT NULL) OR
 (OLD.archived=0 AND NEW.archived=1 AND (NEW.recovery IS NOT NULL OR OLD.recovery IS NOT NULL OR json_extract(NEW.metadata,'$.phase')<>'settled' OR (NEW.result_pack IS NULL AND NEW.metadata<>OLD.metadata) OR json_extract(OLD.metadata,'$.phase')<>'settled' OR json_extract(OLD.metadata,'$.result.state') IS NULL OR json_extract(OLD.metadata,'$.result.state') IN('unknown','awaiting_user') OR json_extract(NEW.metadata,'$.result.state') IS NOT json_extract(OLD.metadata,'$.result.state') OR json_extract(NEW.metadata,'$.result.noteId') IS NOT json_extract(OLD.metadata,'$.result.noteId')))
BEGIN SELECT RAISE(ABORT,'application_archive_protected'); END;
CREATE TRIGGER application_operation_capacity_insert AFTER INSERT ON application_operations BEGIN
 UPDATE application_operation_capacity SET active=active+1,metadata_bytes=metadata_bytes+length(CAST(NEW.metadata AS BLOB)),
 recovery_count=recovery_count+(NEW.recovery IS NOT NULL),recovery_bytes=recovery_bytes+coalesce(length(CAST(NEW.recovery AS BLOB)),0) WHERE singleton=1;
END;
CREATE TRIGGER application_operation_capacity_update AFTER UPDATE ON application_operations BEGIN
 UPDATE application_operation_capacity SET active=active+OLD.archived-NEW.archived,archived=archived+NEW.archived-OLD.archived,
 metadata_bytes=metadata_bytes+length(CAST(NEW.metadata AS BLOB))-length(CAST(OLD.metadata AS BLOB))+coalesce(length(CAST(NEW.result_pack AS BLOB)),0)-coalesce(length(CAST(OLD.result_pack AS BLOB)),0),
 recovery_count=recovery_count+(NEW.recovery IS NOT NULL)-(OLD.recovery IS NOT NULL),
 recovery_bytes=recovery_bytes+coalesce(length(CAST(NEW.recovery AS BLOB)),0)-coalesce(length(CAST(OLD.recovery AS BLOB)),0) WHERE singleton=1;
END;

-- Human labels are display metadata, never proof of client or authority.
CREATE TABLE application_principals(principal_id TEXT PRIMARY KEY NOT NULL,label TEXT NOT NULL,created_at TEXT,last_used_at TEXT);
INSERT INTO application_principals(principal_id,label) SELECT DISTINCT json_extract(metadata,'$.principalId'),'恢复主体' FROM application_operations;

CREATE INDEX application_operations_terminal ON application_operations(json_extract(metadata,'$.principalId'),json_extract(metadata,'$.projectId'),archived,json_extract(metadata,'$.phase'),operation_id);
-- A conservative library epoch invalidates offset pages after any map mutation.
CREATE TABLE mindmap_list_epoch(singleton INTEGER PRIMARY KEY CHECK(singleton=1),version INTEGER NOT NULL);
INSERT INTO mindmap_list_epoch VALUES(1,0);
CREATE TRIGGER mindmap_list_insert AFTER INSERT ON mindmap_documents BEGIN UPDATE mindmap_list_epoch SET version=version+1 WHERE singleton=1; END;
CREATE TRIGGER mindmap_list_update AFTER UPDATE ON mindmap_documents BEGIN UPDATE mindmap_list_epoch SET version=version+1 WHERE singleton=1; END;
CREATE TRIGGER mindmap_list_delete AFTER DELETE ON mindmap_documents BEGIN UPDATE mindmap_list_epoch SET version=version+1 WHERE singleton=1; END;
