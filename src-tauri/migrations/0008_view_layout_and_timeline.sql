CREATE TABLE IF NOT EXISTS mindmap_node_layouts (
  entity_id TEXT PRIMARY KEY NOT NULL REFERENCES entities(id),
  x REAL NOT NULL,
  y REAL NOT NULL,
  layout_state TEXT NOT NULL DEFAULT 'auto' CHECK(layout_state IN ('auto','manual','locked')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS mindmap_layout_state ON mindmap_node_layouts(layout_state,entity_id);

CREATE TRIGGER IF NOT EXISTS explorer_apply_mindmap_layout AFTER INSERT ON explorer_operations
WHEN NEW.operation_type='save_mindmap_layout'
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.after_json,'$.layouts') l
    LEFT JOIN entities e ON e.id=json_extract(l.value,'$.entityId') AND e.project_id IS NEW.project_id AND e.deleted_at IS NULL
    LEFT JOIN mindmap_node_layouts m ON m.entity_id=e.id
    WHERE e.id IS NULL OR (m.entity_id IS NULL AND json_extract(l.value,'$.revision') != 1) OR (m.entity_id IS NOT NULL AND m.revision != json_extract(l.value,'$.revision')) OR
      (json_extract(NEW.after_json,'$.mode')='auto' AND m.layout_state IN ('manual','locked'))
  ) THEN RAISE(ABORT,'explorer_mindmap_layout_conflict') END;
  INSERT INTO mindmap_node_layouts(entity_id,x,y,layout_state)
  SELECT json_extract(value,'$.entityId'),json_extract(value,'$.x'),json_extract(value,'$.y'),json_extract(value,'$.layoutState')
  FROM json_each(NEW.after_json,'$.layouts') WHERE true
  ON CONFLICT(entity_id) DO UPDATE SET x=excluded.x,y=excluded.y,layout_state=excluded.layout_state,revision=mindmap_node_layouts.revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');
END;

CREATE TRIGGER IF NOT EXISTS explorer_apply_event_date AFTER INSERT ON explorer_operations
WHEN NEW.operation_type='update_event_date'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM timeline_events WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL
  ) THEN RAISE(ABORT,'explorer_revision_conflict') END;
  UPDATE timeline_events SET occurred_at=json_extract(NEW.after_json,'$.occurredAt'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision');
END;

CREATE TRIGGER IF NOT EXISTS explorer_delete_canvas_records AFTER INSERT ON explorer_operations
WHEN NEW.operation_type IN ('delete_canvas_node','delete_canvas_edge','restore_canvas_node','restore_canvas_edge')
BEGIN
  SELECT CASE WHEN NEW.operation_type='delete_canvas_node' AND NOT EXISTS (
    SELECT 1 FROM canvas_nodes n JOIN canvases c ON c.id=n.canvas_id
    WHERE n.id=json_extract(NEW.after_json,'$.id') AND n.canvas_id=json_extract(NEW.after_json,'$.canvasId') AND n.revision=json_extract(NEW.after_json,'$.expectedRevision') AND n.deleted_at IS NULL AND c.project_id IS NEW.project_id
  ) THEN RAISE(ABORT,'explorer_canvas_conflict') END;
  UPDATE canvas_nodes SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND NEW.operation_type='delete_canvas_node';
  UPDATE canvas_edges SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE canvas_id=json_extract(NEW.after_json,'$.canvasId') AND deleted_at IS NULL AND NEW.operation_type='delete_canvas_node' AND
    (source_node_id=json_extract(NEW.after_json,'$.id') OR target_node_id=json_extract(NEW.after_json,'$.id'));
  UPDATE canvas_edges SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND NEW.operation_type='delete_canvas_edge';
  SELECT CASE WHEN NEW.operation_type='restore_canvas_node' AND NOT EXISTS (
    SELECT 1 FROM canvas_nodes n JOIN canvases c ON c.id=n.canvas_id
    WHERE n.id=json_extract(NEW.after_json,'$.id') AND n.canvas_id=json_extract(NEW.after_json,'$.canvasId') AND n.revision=json_extract(NEW.after_json,'$.expectedRevision') AND n.deleted_at IS NOT NULL AND c.project_id IS NEW.project_id
  ) THEN RAISE(ABORT,'explorer_canvas_conflict') END;
  UPDATE canvas_nodes SET deleted_at=NULL,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NOT NULL AND NEW.operation_type='restore_canvas_node';
  UPDATE canvas_edges SET deleted_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND deleted_at IS NOT NULL AND NEW.operation_type='restore_canvas_edge';
END;
