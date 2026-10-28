-- Additive typed references: legacy noteId retains its original meaning.
CREATE TRIGGER application_object_identity BEFORE UPDATE ON application_operations
WHEN json_extract(NEW.metadata,'$.object') IS NOT json_extract(OLD.metadata,'$.object')
BEGIN SELECT RAISE(ABORT,'application_object_immutable'); END;
