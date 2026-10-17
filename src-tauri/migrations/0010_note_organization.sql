-- Organization is independent of the content revision, history and operation receipts.
-- Existing notes have no row: NULL folder / favorite=0 are the upgrade defaults.
CREATE TABLE note_organization (
  note_id TEXT PRIMARY KEY NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  folder_id TEXT REFERENCES folders(id) ON DELETE RESTRICT,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1))
);
CREATE INDEX note_organization_folder ON note_organization(folder_id,note_id);
CREATE INDEX note_organization_favorite ON note_organization(favorite,note_id);
CREATE INDEX notes_project_page ON notes(project_id,deleted_at,updated_at DESC,id ASC);
CREATE INDEX notes_page ON notes(deleted_at,updated_at DESC,id ASC);
CREATE INDEX folders_scope ON folders(project_id,deleted_at,parent_id,name COLLATE NOCASE,id);

CREATE TRIGGER note_organization_insert_scope BEFORE INSERT ON note_organization BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM notes WHERE id=NEW.note_id)
    OR (NEW.folder_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM folders f JOIN notes n ON n.id=NEW.note_id
      WHERE f.id=NEW.folder_id AND f.deleted_at IS NULL AND f.project_id IS n.project_id))
    THEN RAISE(ABORT,'note_folder_scope') END;
END;
CREATE TRIGGER note_organization_update_scope BEFORE UPDATE ON note_organization BEGIN
  SELECT CASE WHEN NEW.note_id != OLD.note_id OR (NEW.folder_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM folders f JOIN notes n ON n.id=NEW.note_id
    WHERE f.id=NEW.folder_id AND f.deleted_at IS NULL AND f.project_id IS n.project_id))
    THEN RAISE(ABORT,'note_folder_scope') END;
END;
CREATE TRIGGER note_project_organization_scope BEFORE UPDATE OF project_id ON notes
WHEN NEW.project_id IS NOT OLD.project_id AND EXISTS(
  SELECT 1 FROM note_organization o JOIN folders f ON f.id=o.folder_id
  WHERE o.note_id=OLD.id AND f.project_id IS NOT NEW.project_id)
BEGIN SELECT RAISE(ABORT,'note_folder_scope'); END;

-- Do not rewrite existing folders (including pre-existing hierarchies or duplicate names).
CREATE TRIGGER folder_name_insert BEFORE INSERT ON folders BEGIN
  SELECT CASE WHEN length(trim(NEW.name)) NOT BETWEEN 1 AND 200 OR NEW.name != trim(NEW.name)
    THEN RAISE(ABORT,'folder_invalid_name') END;
  SELECT CASE WHEN NEW.deleted_at IS NULL AND EXISTS(SELECT 1 FROM folders
    WHERE id != NEW.id AND project_id IS NEW.project_id AND parent_id IS NEW.parent_id AND deleted_at IS NULL
      AND name = NEW.name COLLATE NOCASE)
    THEN RAISE(ABORT,'folder_duplicate_name') END;
END;
CREATE TRIGGER folder_name_update BEFORE UPDATE OF name ON folders WHEN NEW.name != OLD.name BEGIN
  SELECT CASE WHEN length(trim(NEW.name)) NOT BETWEEN 1 AND 200 OR NEW.name != trim(NEW.name)
    THEN RAISE(ABORT,'folder_invalid_name') END;
  SELECT CASE WHEN NEW.deleted_at IS NULL AND EXISTS(SELECT 1 FROM folders
    WHERE id != NEW.id AND project_id IS NEW.project_id AND parent_id IS NEW.parent_id
      AND deleted_at IS NULL AND name = NEW.name COLLATE NOCASE)
    THEN RAISE(ABORT,'folder_duplicate_name') END;
END;
CREATE TRIGGER folder_protect_scope BEFORE UPDATE OF project_id ON folders
WHEN NEW.project_id IS NOT OLD.project_id AND EXISTS(SELECT 1 FROM note_organization WHERE folder_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'note_folder_scope'); END;
CREATE TRIGGER folder_delete_guard BEFORE UPDATE OF deleted_at ON folders
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM folders WHERE parent_id=OLD.id AND deleted_at IS NULL)
    OR EXISTS(SELECT 1 FROM asset_records WHERE folder_id=OLD.id)
    THEN RAISE(ABORT,'folder_has_children_or_assets') END;
END;
CREATE TRIGGER folder_unclassify_notes AFTER UPDATE OF deleted_at ON folders
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL BEGIN
  UPDATE note_organization SET folder_id=NULL WHERE folder_id=OLD.id;
END;
