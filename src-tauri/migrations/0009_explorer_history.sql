ALTER TABLE explorer_operations ADD COLUMN history_scope_type TEXT;
ALTER TABLE explorer_operations ADD COLUMN history_scope_id TEXT;

CREATE TABLE explorer_history (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  operation_id TEXT NOT NULL UNIQUE REFERENCES explorer_operations(operation_id),
  project_id TEXT REFERENCES projects(id),
  scope_type TEXT NOT NULL CHECK(scope_type IN ('project','canvas','mindmap','timeline')),
  scope_id TEXT,
  operation_type TEXT NOT NULL,
  before_json TEXT NOT NULL CHECK(json_valid(before_json)),
  after_json TEXT NOT NULL CHECK(json_valid(after_json)),
  undone INTEGER NOT NULL DEFAULT 0 CHECK(undone IN (0,1)),
  apply_count INTEGER NOT NULL DEFAULT 0 CHECK(apply_count >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX explorer_history_scope ON explorer_history(project_id,scope_type,scope_id,sequence DESC);

CREATE TRIGGER explorer_capture_history AFTER INSERT ON explorer_operations
WHEN NEW.history_scope_type IS NOT NULL AND NEW.operation_type IN (
  'create_canvas','create_canvas_node','create_canvas_edge','delete_canvas_node','delete_canvas_edge','save_canvas_layout',
  'create_entity','create_mindmap_node','rename_entity','delete_entity','create_relation','delete_relation','save_mindmap_layout',
  'create_event','update_event_date'
)
BEGIN
  DELETE FROM explorer_history
  WHERE project_id IS NEW.project_id AND scope_type=NEW.history_scope_type AND scope_id IS NEW.history_scope_id AND undone=1;
  INSERT INTO explorer_history(operation_id,project_id,scope_type,scope_id,operation_type,before_json,after_json)
  VALUES(NEW.operation_id,NEW.project_id,NEW.history_scope_type,NEW.history_scope_id,NEW.operation_type,NEW.before_json,NEW.after_json);
END;

CREATE TRIGGER explorer_apply_history AFTER INSERT ON explorer_operations
WHEN NEW.operation_type='apply_history'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM explorer_history h
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId')
      AND h.project_id IS NEW.project_id
      AND h.scope_type=json_extract(NEW.after_json,'$.scopeType')
      AND h.scope_id IS json_extract(NEW.after_json,'$.scopeId')
      AND h.undone=CASE json_extract(NEW.after_json,'$.direction') WHEN 'undo' THEN 0 ELSE 1 END
      AND h.sequence=CASE json_extract(NEW.after_json,'$.direction')
        WHEN 'undo' THEN (SELECT MAX(top.sequence) FROM explorer_history top WHERE top.project_id IS h.project_id AND top.scope_type=h.scope_type AND top.scope_id IS h.scope_id AND top.undone=0)
        ELSE (SELECT MIN(top.sequence) FROM explorer_history top WHERE top.project_id IS h.project_id AND top.scope_type=h.scope_type AND top.scope_id IS h.scope_id AND top.undone=1) END
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;

  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN canvases c ON c.id=json_extract(h.after_json,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='create_canvas'
      AND (c.id IS NULL OR ((c.deleted_at IS NULL) != (json_extract(NEW.after_json,'$.direction')='undo')) OR c.name IS NOT json_extract(h.after_json,'$.name'))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN canvases c ON c.id=json_extract(h.after_json,'$.canvasId')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='save_canvas_layout'
      AND (c.id IS NULL OR c.deleted_at IS NOT NULL OR
        c.viewport_json IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN h.after_json ELSE h.before_json END,'$.viewport'))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h,json_each(h.after_json,'$.layouts') a
    LEFT JOIN json_each(h.before_json,'$.layouts') b ON json_extract(b.value,'$.id')=json_extract(a.value,'$.id')
    LEFT JOIN canvas_nodes n ON n.id=json_extract(a.value,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='save_canvas_layout'
      AND (n.id IS NULL OR n.deleted_at IS NOT NULL OR n.x IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.x')
        OR n.y IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.y')
        OR n.width IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.width')
        OR n.height IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.height')
        OR n.collapsed IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.collapsed')
        OR n.color IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.color')
        OR n.group_id IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.groupId')
        OR n.z_index IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.zIndex')
        OR n.layout_state IS NOT json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN a.value ELSE b.value END,'$.layoutState'))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN canvas_nodes n ON n.id=CASE WHEN h.operation_type='delete_canvas_node' THEN json_extract(h.before_json,'$.node.id') ELSE json_extract(h.after_json,'$.id') END
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type IN ('create_canvas_node','delete_canvas_node')
      AND (n.id IS NULL OR ((n.deleted_at IS NULL) != CASE WHEN h.operation_type='create_canvas_node' THEN json_extract(NEW.after_json,'$.direction')='undo' ELSE json_extract(NEW.after_json,'$.direction')='redo' END)
        OR n.x IS NOT CASE WHEN h.operation_type='create_canvas_node' THEN json_extract(h.after_json,'$.x') ELSE json_extract(h.before_json,'$.node.x') END
        OR n.y IS NOT CASE WHEN h.operation_type='create_canvas_node' THEN json_extract(h.after_json,'$.y') ELSE json_extract(h.before_json,'$.node.y') END
        OR n.source_id IS NOT CASE WHEN h.operation_type='create_canvas_node' THEN json_extract(h.after_json,'$.sourceId') ELSE json_extract(h.before_json,'$.node.source.sourceId') END
        OR n.group_id IS NOT CASE WHEN h.operation_type='create_canvas_node' THEN json_extract(h.after_json,'$.groupId') ELSE json_extract(h.before_json,'$.node.groupId') END)
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h,json_each(h.before_json,'$.edges') a LEFT JOIN canvas_edges e ON e.id=json_extract(a.value,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='delete_canvas_node'
      AND (e.id IS NULL OR ((e.deleted_at IS NULL) != (json_extract(NEW.after_json,'$.direction')='redo'))
        OR e.source_node_id IS NOT json_extract(a.value,'$.sourceNodeId') OR e.target_node_id IS NOT json_extract(a.value,'$.targetNodeId')
        OR e.relation_id IS NOT json_extract(a.value,'$.relationId'))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN canvas_edges e ON e.id=json_extract(h.after_json,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type IN ('create_canvas_edge','delete_canvas_edge')
      AND (e.id IS NULL OR ((e.deleted_at IS NULL) != CASE WHEN h.operation_type='create_canvas_edge' THEN json_extract(NEW.after_json,'$.direction')='undo' ELSE json_extract(NEW.after_json,'$.direction')='redo' END)
        OR e.source_node_id IS NOT CASE WHEN h.operation_type='create_canvas_edge' THEN json_extract(h.after_json,'$.sourceNodeId') ELSE json_extract(h.before_json,'$.sourceNodeId') END
        OR e.target_node_id IS NOT CASE WHEN h.operation_type='create_canvas_edge' THEN json_extract(h.after_json,'$.targetNodeId') ELSE json_extract(h.before_json,'$.targetNodeId') END
        OR e.relation_id IS NOT CASE WHEN h.operation_type='create_canvas_edge' THEN json_extract(h.after_json,'$.relationId') ELSE json_extract(h.before_json,'$.relationId') END)
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN entities e ON e.id=json_extract(h.after_json,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type IN ('create_entity','create_mindmap_node','rename_entity','delete_entity')
      AND (e.id IS NULL OR e.project_id IS NOT h.project_id OR
        ((e.deleted_at IS NULL) != CASE WHEN h.operation_type IN ('create_entity','create_mindmap_node') THEN json_extract(NEW.after_json,'$.direction')='undo' WHEN h.operation_type='delete_entity' THEN json_extract(NEW.after_json,'$.direction')='redo' ELSE 1 END) OR
        e.name IS NOT CASE WHEN h.operation_type='rename_entity' THEN json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN h.after_json ELSE h.before_json END,'$.name') WHEN h.operation_type='delete_entity' THEN json_extract(h.before_json,'$.entity.name') ELSE json_extract(h.after_json,'$.name') END OR
        (h.operation_type IN ('create_entity','create_mindmap_node','delete_entity') AND (e.kind IS NOT CASE WHEN h.operation_type='delete_entity' THEN json_extract(h.before_json,'$.entity.kind') ELSE json_extract(h.after_json,'$.kind') END OR
          e.description IS NOT CASE WHEN h.operation_type='delete_entity' THEN json_extract(h.before_json,'$.entity.description') ELSE json_extract(h.after_json,'$.description') END OR
          e.aliases_json IS NOT CASE WHEN h.operation_type='delete_entity' THEN json_extract(h.before_json,'$.entity.aliases') ELSE json_extract(h.after_json,'$.aliases') END)))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN relations r ON r.id=CASE WHEN h.operation_type='create_mindmap_node' THEN json_extract(h.after_json,'$.relationId') ELSE json_extract(h.after_json,'$.id') END
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type IN ('create_relation','create_mindmap_node','delete_relation')
      AND (r.id IS NULL OR r.project_id IS NOT h.project_id OR
        ((r.deleted_at IS NULL) != CASE WHEN h.operation_type IN ('create_relation','create_mindmap_node') THEN json_extract(NEW.after_json,'$.direction')='undo' ELSE json_extract(NEW.after_json,'$.direction')='redo' END) OR
        r.source_entity_id IS NOT CASE WHEN h.operation_type='create_mindmap_node' THEN json_extract(h.after_json,'$.parentEntityId') WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.sourceEntityId') ELSE json_extract(h.before_json,'$.sourceEntityId') END OR
        r.target_entity_id IS NOT CASE WHEN h.operation_type='create_mindmap_node' THEN json_extract(h.after_json,'$.id') WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.targetEntityId') ELSE json_extract(h.before_json,'$.targetEntityId') END OR
        r.kind IS NOT CASE WHEN h.operation_type='create_mindmap_node' THEN json_extract(h.after_json,'$.relationKind') WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.kind') ELSE json_extract(h.before_json,'$.kind') END OR
        r.hierarchy IS NOT CASE WHEN h.operation_type='create_mindmap_node' THEN json_extract(h.after_json,'$.hierarchy') WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.hierarchy') ELSE json_extract(h.before_json,'$.hierarchy') END OR
        r.confidence IS NOT CASE WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.confidence') WHEN h.operation_type='delete_relation' THEN json_extract(h.before_json,'$.confidence') ELSE NULL END OR
        r.ai_inferred IS NOT CASE WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.aiInferred') WHEN h.operation_type='delete_relation' THEN json_extract(h.before_json,'$.aiInferred') ELSE 0 END OR
        r.user_confirmation IS NOT CASE WHEN h.operation_type='create_mindmap_node' THEN 'confirmed' WHEN h.operation_type='create_relation' THEN json_extract(h.after_json,'$.confirmation') ELSE json_extract(h.before_json,'$.confirmation') END)
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h,json_each(h.before_json,'$.relations') rel LEFT JOIN relations r ON r.id=json_extract(rel.value,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='delete_entity'
      AND (r.id IS NULL OR ((r.deleted_at IS NULL) != (json_extract(NEW.after_json,'$.direction')='redo'))
        OR r.source_entity_id IS NOT json_extract(rel.value,'$.sourceEntityId') OR r.target_entity_id IS NOT json_extract(rel.value,'$.targetEntityId')
        OR r.kind IS NOT json_extract(rel.value,'$.kind') OR r.user_confirmation IS NOT json_extract(rel.value,'$.confirmation'))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h LEFT JOIN timeline_events e ON e.id=json_extract(h.after_json,'$.id')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type IN ('create_event','update_event_date')
      AND (e.id IS NULL OR ((e.deleted_at IS NULL) != CASE WHEN h.operation_type='create_event' THEN json_extract(NEW.after_json,'$.direction')='undo' ELSE 1 END) OR
        e.occurred_at IS NOT CASE WHEN h.operation_type='update_event_date' THEN json_extract(CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN h.after_json ELSE h.before_json END,CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN '$.occurredAt' ELSE '$.occurred_at' END) ELSE json_extract(h.after_json,'$.occurredAt') END OR
        (h.operation_type='create_event' AND (e.title IS NOT json_extract(h.after_json,'$.title') OR e.event_type IS NOT json_extract(h.after_json,'$.eventType') OR e.description IS NOT json_extract(h.after_json,'$.description'))))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM explorer_history h,json_each(h.after_json,'$.layouts') a
    LEFT JOIN json_each(h.before_json,'$.layouts') b ON json_extract(b.value,'$.entityId')=json_extract(a.value,'$.entityId')
    LEFT JOIN mindmap_node_layouts m ON m.entity_id=json_extract(a.value,'$.entityId')
    WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='save_mindmap_layout'
      AND ((json_extract(NEW.after_json,'$.direction')='undo' AND (m.entity_id IS NULL OR m.x IS NOT json_extract(a.value,'$.x') OR m.y IS NOT json_extract(a.value,'$.y') OR m.layout_state IS NOT json_extract(a.value,'$.layoutState')))
        OR (json_extract(NEW.after_json,'$.direction')='redo' AND ((b.value IS NULL AND m.entity_id IS NOT NULL) OR (b.value IS NOT NULL AND (m.entity_id IS NULL OR m.x IS NOT json_extract(b.value,'$.x') OR m.y IS NOT json_extract(b.value,'$.y') OR m.layout_state IS NOT json_extract(b.value,'$.layoutState'))))))
  ) THEN RAISE(ABORT,'explorer_history_conflict') END;

  UPDATE canvas_nodes SET deleted_at=CASE WHEN
      (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_canvas_node'
        AND json_extract(NEW.after_json,'$.direction')='undo'
      OR (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_canvas_node'
        AND json_extract(NEW.after_json,'$.direction')='redo'
    THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=(SELECT CASE WHEN operation_type='delete_canvas_node' THEN json_extract(before_json,'$.node.id') ELSE json_extract(after_json,'$.id') END FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_canvas_node','delete_canvas_node');
  SELECT CASE WHEN (SELECT changes())!=1 AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_canvas_node','delete_canvas_node') THEN RAISE(ABORT,'explorer_history_conflict') END;

  UPDATE canvas_edges SET deleted_at=CASE WHEN
      (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_canvas_edge'
        AND json_extract(NEW.after_json,'$.direction')='undo'
      OR (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_canvas_edge'
        AND json_extract(NEW.after_json,'$.direction')='redo'
      OR (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_canvas_node'
        AND json_extract(NEW.after_json,'$.direction')='redo'
    THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE (id=(SELECT json_extract(after_json,'$.id') FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
      AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_canvas_edge','delete_canvas_edge'))
    OR (canvas_id=(SELECT json_extract(after_json,'$.canvasId') FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
      AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_canvas_node'
      AND (source_node_id=(SELECT json_extract(before_json,'$.node.id') FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
        OR target_node_id=(SELECT json_extract(before_json,'$.node.id') FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))));
  UPDATE canvas_edges SET deleted_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.edges'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_canvas_node'
    AND json_extract(NEW.after_json,'$.direction')='undo';

  UPDATE canvases SET viewport_json=CASE WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))!='save_canvas_layout' THEN viewport_json
      WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.viewport')
      ELSE json_extract((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.viewport') END,
    deleted_at=CASE WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_canvas'
      AND json_extract(NEW.after_json,'$.direction')='undo' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_canvas' THEN NULL ELSE deleted_at END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=(SELECT CASE WHEN operation_type='save_canvas_layout' THEN json_extract(after_json,'$.canvasId') ELSE json_extract(after_json,'$.id') END FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_canvas','save_canvas_layout');

  UPDATE canvas_nodes SET
    x=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.x') ELSE json_extract(a.value,'$.x') END,
    y=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.y') ELSE json_extract(a.value,'$.y') END,
    width=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.width') ELSE json_extract(a.value,'$.width') END,
    height=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.height') ELSE json_extract(a.value,'$.height') END,
    collapsed=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.collapsed') ELSE json_extract(a.value,'$.collapsed') END,
    color=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.color') ELSE json_extract(a.value,'$.color') END,
    group_id=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.groupId') ELSE json_extract(a.value,'$.groupId') END,
    z_index=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.zIndex') ELSE json_extract(a.value,'$.zIndex') END,
    layout_state=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract(b.value,'$.layoutState') ELSE json_extract(a.value,'$.layoutState') END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM json_each((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts') a
  LEFT JOIN json_each((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts') b ON json_extract(b.value,'$.id')=json_extract(a.value,'$.id')
  WHERE canvas_nodes.id=json_extract(a.value,'$.id')
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='save_canvas_layout';

  UPDATE entities SET deleted_at=CASE WHEN
      (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_entity','create_mindmap_node','create_relation')
        AND json_extract(NEW.after_json,'$.direction')='undo'
      OR (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_entity'
        AND json_extract(NEW.after_json,'$.direction')='redo'
    THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,
    name=CASE WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='rename_entity'
      THEN CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.name') ELSE json_extract((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.name') END ELSE name END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=(SELECT CASE WHEN operation_type='delete_entity' THEN json_extract(after_json,'$.id') ELSE json_extract(after_json,'$.id') END FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_entity','create_mindmap_node','rename_entity','delete_entity');
  SELECT CASE WHEN (SELECT changes())!=1 AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_entity','create_mindmap_node','rename_entity','delete_entity') THEN RAISE(ABORT,'explorer_history_conflict') END;

  UPDATE relations SET deleted_at=CASE WHEN
      (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_relation','create_mindmap_node')
        AND json_extract(NEW.after_json,'$.direction')='undo'
      OR (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('delete_relation','delete_entity')
        AND json_extract(NEW.after_json,'$.direction')='redo'
    THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=(SELECT CASE WHEN operation_type='create_relation' THEN json_extract(after_json,'$.id') WHEN operation_type='create_mindmap_node' THEN json_extract(after_json,'$.relationId') WHEN operation_type='delete_relation' THEN json_extract(after_json,'$.id') ELSE NULL END FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_relation','create_mindmap_node','delete_relation');
  UPDATE relations SET deleted_at=CASE WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN NULL ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now') END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id IN (SELECT json_extract(value,'$.id') FROM json_each((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.relations'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='delete_entity';

  UPDATE timeline_events SET occurred_at=CASE WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))!='update_event_date' THEN occurred_at
      WHEN json_extract(NEW.after_json,'$.direction')='undo' THEN json_extract((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.occurred_at')
      ELSE json_extract((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.occurredAt') END,
    deleted_at=CASE WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_event'
      AND json_extract(NEW.after_json,'$.direction')='undo' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHEN (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='create_event' THEN NULL ELSE deleted_at END,
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=(SELECT json_extract(after_json,'$.id') FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))
    AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')) IN ('create_event','update_event_date');

  DELETE FROM mindmap_node_layouts WHERE entity_id IN (
    SELECT json_extract(value,'$.entityId') FROM json_each((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts')
  ) AND (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='save_mindmap_layout'
    AND json_extract(NEW.after_json,'$.direction')='undo'
    AND entity_id NOT IN (SELECT json_extract(value,'$.entityId') FROM json_each((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts'));
  INSERT INTO mindmap_node_layouts(entity_id,x,y,layout_state,revision)
  SELECT json_extract(value,'$.entityId'),json_extract(value,'$.x'),json_extract(value,'$.y'),json_extract(value,'$.layoutState'),1
  FROM json_each((SELECT after_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts')
  WHERE (SELECT operation_type FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId'))='save_mindmap_layout'
    AND json_extract(NEW.after_json,'$.direction')='redo'
    AND json_extract(value,'$.entityId') NOT IN (SELECT json_extract(b.value,'$.entityId') FROM json_each((SELECT before_json FROM explorer_history WHERE operation_id=json_extract(NEW.after_json,'$.commandId')),'$.layouts') b)
    AND NOT EXISTS(SELECT 1 FROM mindmap_node_layouts WHERE entity_id=json_extract(value,'$.entityId'));
  INSERT INTO mindmap_node_layouts(entity_id,x,y,layout_state,revision)
  SELECT json_extract(a.value,'$.entityId'),json_extract(a.value,'$.x'),json_extract(a.value,'$.y'),json_extract(a.value,'$.layoutState'),json_extract(a.value,'$.revision')+1+h.apply_count+1
  FROM explorer_history h,json_each(h.before_json,'$.layouts') a
  WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='save_mindmap_layout'
    AND json_extract(NEW.after_json,'$.direction')='undo' AND EXISTS(SELECT 1 FROM mindmap_node_layouts WHERE entity_id=json_extract(a.value,'$.entityId'))
  ON CONFLICT(entity_id) DO UPDATE SET x=excluded.x,y=excluded.y,layout_state=excluded.layout_state,revision=mindmap_node_layouts.revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');
  INSERT INTO mindmap_node_layouts(entity_id,x,y,layout_state,revision)
  SELECT json_extract(a.value,'$.entityId'),json_extract(a.value,'$.x'),json_extract(a.value,'$.y'),json_extract(a.value,'$.layoutState'),json_extract(a.value,'$.revision')+2+h.apply_count
  FROM explorer_history h,json_each(h.after_json,'$.layouts') a
  WHERE h.operation_id=json_extract(NEW.after_json,'$.commandId') AND h.operation_type='save_mindmap_layout'
    AND json_extract(NEW.after_json,'$.direction')='redo'
  ON CONFLICT(entity_id) DO UPDATE SET x=excluded.x,y=excluded.y,layout_state=excluded.layout_state,revision=mindmap_node_layouts.revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now');

  UPDATE explorer_history SET undone=CASE json_extract(NEW.after_json,'$.direction') WHEN 'undo' THEN 1 ELSE 0 END,
    apply_count=apply_count+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE operation_id=json_extract(NEW.after_json,'$.commandId');
END;

CREATE TRIGGER explorer_apply_relation_delete AFTER INSERT ON explorer_operations
WHEN NEW.operation_type='delete_relation'
BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM relations WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL) THEN RAISE(ABORT,'explorer_revision_conflict') END;
  UPDATE relations SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL;
END;

INSERT INTO explorer_history(operation_id,project_id,scope_type,scope_id,operation_type,before_json,after_json)
SELECT operation_id,project_id,
  CASE WHEN operation_type='create_canvas' OR operation_type LIKE '%canvas%' THEN 'canvas' WHEN operation_type LIKE '%event%' THEN 'timeline' WHEN operation_type IN ('create_mindmap_node','save_mindmap_layout','rename_entity','delete_entity') THEN 'mindmap' ELSE 'project' END,
  CASE WHEN operation_type='create_canvas' THEN json_extract(after_json,'$.id') WHEN operation_type LIKE '%canvas%' THEN json_extract(after_json,'$.canvasId') ELSE project_id END,
  operation_type,before_json,after_json
FROM explorer_operations
WHERE operation_type IN ('create_canvas','create_canvas_node','create_canvas_edge','delete_canvas_node','delete_canvas_edge','save_canvas_layout','create_entity','create_mindmap_node','rename_entity','delete_entity','create_relation','delete_relation','save_mindmap_layout','create_event','update_event_date')
ON CONFLICT(operation_id) DO NOTHING;
