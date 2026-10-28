-- Audit/identity metadata contains no body. Recovery is explicitly authorised local task input,
-- separate from diagnostics; completed/cancelled tasks release it, identities are never evicted.
CREATE TABLE application_operations (
  operation_id TEXT PRIMARY KEY NOT NULL,
  metadata TEXT NOT NULL CHECK(json_valid(metadata)),
  recovery TEXT CHECK(recovery IS NULL OR json_valid(recovery))
);
CREATE TRIGGER application_operation_admission BEFORE INSERT ON application_operations
WHEN NOT EXISTS(SELECT 1 FROM application_operations WHERE operation_id=NEW.operation_id)
BEGIN
  SELECT CASE WHEN (SELECT count(*) FROM application_operations)>=4096
    THEN RAISE(ABORT,'application_identity_budget') END;
  SELECT CASE WHEN NEW.recovery IS NOT NULL AND (
    (SELECT count(*) FROM application_operations WHERE recovery IS NOT NULL)>=256 OR
    coalesce((SELECT sum(length(CAST(recovery AS BLOB))) FROM application_operations),0)+length(CAST(NEW.recovery AS BLOB))>8388608)
    THEN RAISE(ABORT,'application_recovery_budget') END;
END;
CREATE TRIGGER application_operation_update BEFORE UPDATE ON application_operations
BEGIN
  SELECT CASE WHEN NEW.operation_id<>OLD.operation_id OR
    json_extract(NEW.metadata,'$.principalId')<>json_extract(OLD.metadata,'$.principalId') OR
    json_extract(NEW.metadata,'$.fingerprint')<>json_extract(OLD.metadata,'$.fingerprint') OR
    json_extract(NEW.metadata,'$.projectId') IS NOT json_extract(OLD.metadata,'$.projectId') OR
    json_extract(NEW.metadata,'$.noteId') IS NOT json_extract(OLD.metadata,'$.noteId') OR
    json_extract(NEW.metadata,'$.command')<>json_extract(OLD.metadata,'$.command')
    THEN RAISE(ABORT,'application_identity_immutable') END;
  SELECT CASE WHEN NEW.recovery IS NOT NULL AND (
    (SELECT count(*) FROM application_operations WHERE recovery IS NOT NULL AND operation_id<>OLD.operation_id)>=256 OR
    coalesce((SELECT sum(length(CAST(recovery AS BLOB))) FROM application_operations WHERE operation_id<>OLD.operation_id),0)+length(CAST(NEW.recovery AS BLOB))>8388608)
    THEN RAISE(ABORT,'application_recovery_budget') END;
END;
CREATE TRIGGER application_operation_no_delete BEFORE DELETE ON application_operations
BEGIN SELECT RAISE(ABORT,'application_identity_protected'); END;
