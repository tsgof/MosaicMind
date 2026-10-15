-- Shared data extensions for multi-view knowledge exploration.
-- Existing canvas rows may have NULL source fields for backwards compatibility;
-- new repository writes always require a validated source binding.
ALTER TABLE relations ADD COLUMN hierarchy INTEGER NOT NULL DEFAULT 0 CHECK(hierarchy IN (0,1));
ALTER TABLE entities ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
ALTER TABLE relations ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
ALTER TABLE timeline_events ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
ALTER TABLE timeline_events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'event' CHECK(length(event_type) BETWEEN 1 AND 100);
DROP TRIGGER note_operation_create;
CREATE TRIGGER note_operation_create AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='create'
BEGIN
  INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at)
  VALUES(json_extract(NEW.request_json,'$.id'),json_extract(NEW.request_json,'$.projectId'),json_extract(NEW.request_json,'$.title'),json_extract(NEW.request_json,'$.content'),json_extract(NEW.request_json,'$.text'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
DROP TRIGGER note_operation_save;
CREATE TRIGGER note_operation_save AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='save'
BEGIN
  UPDATE notes SET title=json_extract(NEW.request_json,'$.title'),content_json=json_extract(NEW.request_json,'$.content'),plain_text=json_extract(NEW.request_json,'$.text'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1
  WHERE id=json_extract(NEW.request_json,'$.id') AND revision=json_extract(NEW.request_json,'$.revision') AND deleted_at IS NULL;
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'note_revision_conflict') END;
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
DROP TRIGGER note_operation_delete;
CREATE TRIGGER note_operation_delete AFTER INSERT ON note_operations
WHEN json_extract(NEW.request_json,'$.kind')='delete'
BEGIN
  UPDATE notes SET deleted_at=CASE WHEN json_extract(NEW.request_json,'$.deleted') THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1
  WHERE id=json_extract(NEW.request_json,'$.id') AND revision=json_extract(NEW.request_json,'$.revision');
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'note_revision_conflict') END;
  UPDATE note_operations SET result_json=(SELECT json_object('id',id,'project_id',project_id,'title',title,'excerpt',substr(plain_text,1,100),'content_json',content_json,'plain_text',plain_text,'created_at',created_at,'updated_at',updated_at,'deleted_at',deleted_at,'revision',revision) FROM notes WHERE id=json_extract(NEW.request_json,'$.id')) WHERE operation_id=NEW.operation_id;
END;
CREATE TABLE IF NOT EXISTS entity_evidence_links (
  entity_id TEXT NOT NULL REFERENCES entities(id),
  evidence_id TEXT NOT NULL REFERENCES evidence(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,
  PRIMARY KEY(entity_id,evidence_id)
);
CREATE TABLE IF NOT EXISTS relation_evidence_links (
  relation_id TEXT NOT NULL REFERENCES relations(id),
  evidence_id TEXT NOT NULL REFERENCES evidence(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,
  PRIMARY KEY(relation_id,evidence_id)
);
CREATE TABLE IF NOT EXISTS timeline_event_links (
  event_id TEXT NOT NULL REFERENCES timeline_events(id),
  source_type TEXT NOT NULL CHECK(source_type IN ('entity','note','asset','evidence')),
  source_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,
  PRIMARY KEY(event_id,source_type,source_id)
);
ALTER TABLE canvas_nodes ADD COLUMN source_type TEXT CHECK(source_type IS NULL OR source_type IN ('entity','relation','note','asset','event'));
ALTER TABLE canvas_nodes ADD COLUMN source_id TEXT;
ALTER TABLE canvas_nodes ADD COLUMN width REAL NOT NULL DEFAULT 220 CHECK(width > 0 AND width <= 4000);
ALTER TABLE canvas_nodes ADD COLUMN height REAL NOT NULL DEFAULT 96 CHECK(height > 0 AND height <= 4000);
ALTER TABLE canvas_nodes ADD COLUMN collapsed INTEGER NOT NULL DEFAULT 0 CHECK(collapsed IN (0,1));
ALTER TABLE canvas_nodes ADD COLUMN color TEXT;
ALTER TABLE canvas_nodes ADD COLUMN group_id TEXT;
ALTER TABLE canvas_nodes ADD COLUMN z_index INTEGER NOT NULL DEFAULT 0;
ALTER TABLE canvas_nodes ADD COLUMN layout_state TEXT NOT NULL DEFAULT 'auto' CHECK(layout_state IN ('auto','manual','locked'));
ALTER TABLE canvas_nodes ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
ALTER TABLE canvas_edges ADD COLUMN relation_id TEXT REFERENCES relations(id);
ALTER TABLE canvas_edges ADD COLUMN edge_kind TEXT NOT NULL DEFAULT 'relation' CHECK(edge_kind IN ('relation','freeform'));
ALTER TABLE canvases ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0);
CREATE TABLE IF NOT EXISTS explorer_operations (
  operation_id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT REFERENCES projects(id),
  operation_type TEXT NOT NULL,
  before_json TEXT NOT NULL CHECK(json_valid(before_json)),
  after_json TEXT NOT NULL CHECK(json_valid(after_json)),
  undone INTEGER NOT NULL DEFAULT 0 CHECK(undone IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO entity_evidence_links(entity_id,evidence_id)
SELECT v.source_id,v.id FROM evidence v JOIN entities e ON e.id=v.source_id AND e.ai_run_id=v.ai_run_id
WHERE v.deleted_at IS NULL AND e.deleted_at IS NULL;
INSERT INTO relation_evidence_links(relation_id,evidence_id)
SELECT r.id,v.id FROM evidence v JOIN relations r ON r.id=v.source_id AND r.ai_run_id=v.ai_run_id
WHERE v.deleted_at IS NULL AND r.deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS relations_project_endpoints ON relations(project_id,source_entity_id,target_entity_id,deleted_at);
CREATE INDEX IF NOT EXISTS relations_neighborhood_source ON relations(source_entity_id,deleted_at);
CREATE INDEX IF NOT EXISTS relations_neighborhood_target ON relations(target_entity_id,deleted_at);
CREATE INDEX IF NOT EXISTS entity_evidence_entity ON entity_evidence_links(entity_id,deleted_at);
CREATE INDEX IF NOT EXISTS relation_evidence_relation ON relation_evidence_links(relation_id,deleted_at);
CREATE INDEX IF NOT EXISTS timeline_event_links_source ON timeline_event_links(source_type,source_id,deleted_at);
CREATE INDEX IF NOT EXISTS canvas_nodes_source ON canvas_nodes(source_type,source_id,deleted_at);
CREATE INDEX IF NOT EXISTS canvas_nodes_layout ON canvas_nodes(canvas_id,layout_state,deleted_at);
CREATE INDEX IF NOT EXISTS explorer_operations_project ON explorer_operations(project_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS explorer_apply_operation AFTER INSERT ON explorer_operations
BEGIN
  SELECT CASE WHEN NEW.operation_type='create_canvas' AND EXISTS(SELECT 1 FROM canvases WHERE id=json_extract(NEW.after_json,'$.id')) THEN RAISE(ABORT,'explorer_id_exists') END;
  INSERT INTO canvases(id,project_id,name,viewport_json)
  SELECT json_extract(NEW.after_json,'$.id'),NEW.project_id,json_extract(NEW.after_json,'$.name'),json_extract(NEW.after_json,'$.viewport')
  WHERE NEW.operation_type='create_canvas';

  SELECT CASE WHEN NEW.operation_type='save_canvas_layout' AND NOT EXISTS(
    SELECT 1 FROM canvases WHERE id=json_extract(NEW.after_json,'$.canvasId') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL
  ) THEN RAISE(ABORT,'explorer_canvas_conflict') END;
  SELECT CASE WHEN NEW.operation_type='save_canvas_layout' AND EXISTS(
    SELECT 1 FROM json_each(NEW.after_json,'$.layouts') l LEFT JOIN canvas_nodes n ON n.id=json_extract(l.value,'$.id') AND n.canvas_id=json_extract(NEW.after_json,'$.canvasId')
    WHERE n.id IS NULL OR n.revision != json_extract(l.value,'$.revision') OR
      (json_extract(NEW.after_json,'$.mode')='auto' AND n.layout_state!='auto')
  ) THEN RAISE(ABORT,'explorer_layout_conflict') END;
  UPDATE canvases SET viewport_json=json_extract(NEW.after_json,'$.viewport'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.canvasId') AND NEW.operation_type='save_canvas_layout';
  UPDATE canvas_nodes SET
    x=(SELECT json_extract(l.value,'$.x') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    y=(SELECT json_extract(l.value,'$.y') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    width=(SELECT json_extract(l.value,'$.width') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    height=(SELECT json_extract(l.value,'$.height') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    collapsed=(SELECT json_extract(l.value,'$.collapsed') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    color=(SELECT json_extract(l.value,'$.color') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    group_id=(SELECT json_extract(l.value,'$.groupId') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    z_index=(SELECT json_extract(l.value,'$.zIndex') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    layout_state=(SELECT json_extract(l.value,'$.layoutState') FROM json_each(NEW.after_json,'$.layouts') l WHERE json_extract(l.value,'$.id')=canvas_nodes.id),
    revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE canvas_id=json_extract(NEW.after_json,'$.canvasId') AND id IN (SELECT json_extract(l.value,'$.id') FROM json_each(NEW.after_json,'$.layouts') l) AND NEW.operation_type='save_canvas_layout';

  SELECT CASE WHEN NEW.operation_type='create_entity' AND EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.id')) THEN RAISE(ABORT,'explorer_id_exists') END;
  SELECT CASE WHEN NEW.operation_type='create_entity' AND (SELECT count(*) FROM evidence WHERE id IN (SELECT value FROM json_each(NEW.after_json,'$.evidenceIds')) AND project_id IS NEW.project_id AND deleted_at IS NULL) != json_array_length(NEW.after_json,'$.evidenceIds') THEN RAISE(ABORT,'explorer_evidence_missing') END;
  SELECT CASE WHEN NEW.operation_type='create_mindmap_node' AND NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.parentEntityId') AND project_id IS NEW.project_id AND deleted_at IS NULL) THEN RAISE(ABORT,'explorer_endpoint_missing') END;
  INSERT INTO entities(id,project_id,name,kind,description,aliases_json)
  SELECT json_extract(NEW.after_json,'$.id'),NEW.project_id,json_extract(NEW.after_json,'$.name'),json_extract(NEW.after_json,'$.kind'),json_extract(NEW.after_json,'$.description'),json_extract(NEW.after_json,'$.aliases')
  WHERE NEW.operation_type IN ('create_entity','create_mindmap_node');
  INSERT INTO entity_evidence_links(entity_id,evidence_id)
  SELECT json_extract(NEW.after_json,'$.id'),value FROM json_each(NEW.after_json,'$.evidenceIds') WHERE NEW.operation_type='create_entity';
  INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,confidence,ai_inferred,user_confirmation,hierarchy)
  SELECT json_extract(NEW.after_json,'$.relationId'),NEW.project_id,json_extract(NEW.after_json,'$.parentEntityId'),json_extract(NEW.after_json,'$.id'),json_extract(NEW.after_json,'$.relationKind'),NULL,0,'confirmed',json_extract(NEW.after_json,'$.hierarchy')
  WHERE NEW.operation_type='create_mindmap_node';

  SELECT CASE WHEN NEW.operation_type='rename_entity' AND NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL) THEN RAISE(ABORT,'explorer_revision_conflict') END;
  UPDATE entities SET name=json_extract(NEW.after_json,'$.name'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL AND NEW.operation_type='rename_entity';
  SELECT CASE WHEN NEW.operation_type='delete_entity' AND NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL) THEN RAISE(ABORT,'explorer_revision_conflict') END;
  UPDATE relations SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE project_id IS NEW.project_id AND deleted_at IS NULL AND (source_entity_id=json_extract(NEW.after_json,'$.id') OR target_entity_id=json_extract(NEW.after_json,'$.id')) AND NEW.operation_type='delete_entity';
  UPDATE entities SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
  WHERE id=json_extract(NEW.after_json,'$.id') AND project_id IS NEW.project_id AND revision=json_extract(NEW.after_json,'$.expectedRevision') AND deleted_at IS NULL AND NEW.operation_type='delete_entity';

  SELECT CASE WHEN NEW.operation_type='create_relation' AND (
    NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.sourceEntityId') AND project_id IS NEW.project_id AND deleted_at IS NULL) OR
    NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.targetEntityId') AND project_id IS NEW.project_id AND deleted_at IS NULL)) THEN RAISE(ABORT,'explorer_endpoint_missing') END;
  SELECT CASE WHEN NEW.operation_type='create_relation' AND (SELECT count(*) FROM evidence WHERE id IN (SELECT value FROM json_each(NEW.after_json,'$.evidenceIds')) AND project_id IS NEW.project_id AND deleted_at IS NULL) != json_array_length(NEW.after_json,'$.evidenceIds') THEN RAISE(ABORT,'explorer_evidence_missing') END;
  INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,confidence,ai_inferred,user_confirmation,hierarchy)
  SELECT json_extract(NEW.after_json,'$.id'),NEW.project_id,json_extract(NEW.after_json,'$.sourceEntityId'),json_extract(NEW.after_json,'$.targetEntityId'),json_extract(NEW.after_json,'$.kind'),json_extract(NEW.after_json,'$.confidence'),json_extract(NEW.after_json,'$.aiInferred'),json_extract(NEW.after_json,'$.confirmation'),json_extract(NEW.after_json,'$.hierarchy')
  WHERE NEW.operation_type='create_relation';
  INSERT INTO relation_evidence_links(relation_id,evidence_id)
  SELECT json_extract(NEW.after_json,'$.id'),value FROM json_each(NEW.after_json,'$.evidenceIds') WHERE NEW.operation_type='create_relation';

  SELECT CASE WHEN NEW.operation_type='create_event' AND EXISTS(SELECT 1 FROM timeline_events WHERE id=json_extract(NEW.after_json,'$.id')) THEN RAISE(ABORT,'explorer_id_exists') END;
  INSERT INTO timeline_events(id,project_id,title,event_type,occurred_at,description)
  SELECT json_extract(NEW.after_json,'$.id'),NEW.project_id,json_extract(NEW.after_json,'$.title'),json_extract(NEW.after_json,'$.eventType'),json_extract(NEW.after_json,'$.occurredAt'),json_extract(NEW.after_json,'$.description')
  WHERE NEW.operation_type='create_event';
  INSERT INTO timeline_event_links(event_id,source_type,source_id)
  SELECT json_extract(NEW.after_json,'$.id'),json_extract(value,'$.sourceType'),json_extract(value,'$.sourceId') FROM json_each(NEW.after_json,'$.sourceLinks') WHERE NEW.operation_type='create_event';

  SELECT CASE WHEN NEW.operation_type='create_event' AND EXISTS(
    SELECT 1 FROM json_each(NEW.after_json,'$.sourceLinks') l WHERE CASE json_extract(l.value,'$.sourceType')
      WHEN 'entity' THEN NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(l.value,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
      WHEN 'note' THEN NOT EXISTS(SELECT 1 FROM notes WHERE id=json_extract(l.value,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
      WHEN 'asset' THEN NOT EXISTS(SELECT 1 FROM asset_records WHERE id=json_extract(l.value,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
      WHEN 'evidence' THEN NOT EXISTS(SELECT 1 FROM evidence WHERE id=json_extract(l.value,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
      ELSE 1 END) THEN RAISE(ABORT,'explorer_source_missing') END;

  SELECT CASE WHEN NEW.operation_type='create_canvas_node' AND NOT EXISTS(SELECT 1 FROM canvases WHERE id=json_extract(NEW.after_json,'$.canvasId') AND project_id IS NEW.project_id AND deleted_at IS NULL) THEN RAISE(ABORT,'explorer_canvas_missing') END;
  SELECT CASE WHEN NEW.operation_type='create_canvas_node' AND EXISTS(SELECT 1 FROM canvas_nodes WHERE id=json_extract(NEW.after_json,'$.id')) THEN RAISE(ABORT,'explorer_id_exists') END;
  SELECT CASE WHEN NEW.operation_type='create_canvas_node' AND CASE json_extract(NEW.after_json,'$.sourceType')
    WHEN 'entity' THEN NOT EXISTS(SELECT 1 FROM entities WHERE id=json_extract(NEW.after_json,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
    WHEN 'note' THEN NOT EXISTS(SELECT 1 FROM notes WHERE id=json_extract(NEW.after_json,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
    WHEN 'asset' THEN NOT EXISTS(SELECT 1 FROM asset_records WHERE id=json_extract(NEW.after_json,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
    WHEN 'event' THEN NOT EXISTS(SELECT 1 FROM timeline_events WHERE id=json_extract(NEW.after_json,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
    WHEN 'relation' THEN NOT EXISTS(SELECT 1 FROM relations WHERE id=json_extract(NEW.after_json,'$.sourceId') AND project_id IS NEW.project_id AND deleted_at IS NULL)
    ELSE 1 END THEN RAISE(ABORT,'explorer_source_missing') END;
  INSERT INTO canvas_nodes(id,canvas_id,node_type,data_json,source_type,source_id,x,y,width,height,collapsed,color,group_id,z_index,layout_state)
  SELECT json_extract(NEW.after_json,'$.id'),json_extract(NEW.after_json,'$.canvasId'),json_extract(NEW.after_json,'$.nodeType'),json_extract(NEW.after_json,'$.dataJson'),json_extract(NEW.after_json,'$.sourceType'),json_extract(NEW.after_json,'$.sourceId'),json_extract(NEW.after_json,'$.x'),json_extract(NEW.after_json,'$.y'),json_extract(NEW.after_json,'$.width'),json_extract(NEW.after_json,'$.height'),json_extract(NEW.after_json,'$.collapsed'),json_extract(NEW.after_json,'$.color'),json_extract(NEW.after_json,'$.groupId'),json_extract(NEW.after_json,'$.zIndex'),json_extract(NEW.after_json,'$.layoutState')
  WHERE NEW.operation_type='create_canvas_node';

  SELECT CASE WHEN NEW.operation_type='create_canvas_edge' AND (
    NOT EXISTS(SELECT 1 FROM canvases WHERE id=json_extract(NEW.after_json,'$.canvasId') AND project_id IS NEW.project_id AND deleted_at IS NULL) OR
    NOT EXISTS(SELECT 1 FROM canvas_nodes WHERE id=json_extract(NEW.after_json,'$.sourceNodeId') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND deleted_at IS NULL) OR
    NOT EXISTS(SELECT 1 FROM canvas_nodes WHERE id=json_extract(NEW.after_json,'$.targetNodeId') AND canvas_id=json_extract(NEW.after_json,'$.canvasId') AND deleted_at IS NULL)) THEN RAISE(ABORT,'explorer_canvas_endpoint_missing') END;
  SELECT CASE WHEN NEW.operation_type='create_canvas_edge' AND json_extract(NEW.after_json,'$.relationId') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM relations r JOIN canvas_nodes s ON s.id=json_extract(NEW.after_json,'$.sourceNodeId') JOIN canvas_nodes t ON t.id=json_extract(NEW.after_json,'$.targetNodeId')
    WHERE r.id=json_extract(NEW.after_json,'$.relationId') AND r.project_id IS NEW.project_id AND r.deleted_at IS NULL AND s.source_type='entity' AND t.source_type='entity' AND s.source_id=r.source_entity_id AND t.source_id=r.target_entity_id
  ) THEN RAISE(ABORT,'explorer_relation_mismatch') END;
  INSERT INTO canvas_edges(id,canvas_id,source_node_id,target_node_id,relation_id,edge_kind,label)
  SELECT json_extract(NEW.after_json,'$.id'),json_extract(NEW.after_json,'$.canvasId'),json_extract(NEW.after_json,'$.sourceNodeId'),json_extract(NEW.after_json,'$.targetNodeId'),json_extract(NEW.after_json,'$.relationId'),CASE WHEN json_extract(NEW.after_json,'$.relationId') IS NULL THEN 'freeform' ELSE 'relation' END,json_extract(NEW.after_json,'$.label')
  WHERE NEW.operation_type='create_canvas_edge';
END;
