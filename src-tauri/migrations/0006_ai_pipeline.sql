-- A single operation INSERT and its trigger form one transaction with Tauri's pooled SQL client.
CREATE TABLE ai_analysis_runs (
 id TEXT PRIMARY KEY NOT NULL, asset_id TEXT NOT NULL REFERENCES asset_records(id),
 status TEXT NOT NULL CHECK(status IN ('processing','needs_review','partial','failed','completed')),
 state_json TEXT NOT NULL CHECK(json_valid(state_json)), revision INTEGER NOT NULL CHECK(revision>0),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX ai_one_running_asset ON ai_analysis_runs(asset_id) WHERE status='processing';
CREATE TABLE ai_review_items (
 id TEXT PRIMARY KEY NOT NULL, run_id TEXT NOT NULL REFERENCES ai_analysis_runs(id),
 item_type TEXT NOT NULL CHECK(item_type IN ('summary','entity','relation','merge')),
 item_json TEXT NOT NULL CHECK(json_valid(item_json)),
 status TEXT NOT NULL CHECK(status IN ('pending','confirmed','rejected','edited','undone')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
ALTER TABLE entities ADD COLUMN ai_run_id TEXT REFERENCES ai_analysis_runs(id);
ALTER TABLE entities ADD COLUMN aliases_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(aliases_json));
ALTER TABLE relations ADD COLUMN ai_run_id TEXT REFERENCES ai_analysis_runs(id);
ALTER TABLE relations ADD COLUMN source_asset_id TEXT REFERENCES asset_records(id);
ALTER TABLE relations ADD COLUMN source_locator TEXT CHECK(source_locator IS NULL OR json_valid(source_locator));
ALTER TABLE relations ADD COLUMN evidence_text TEXT;
ALTER TABLE relations ADD COLUMN ai_inferred INTEGER NOT NULL DEFAULT 0 CHECK(ai_inferred IN (0,1));
ALTER TABLE relations ADD COLUMN user_confirmation TEXT NOT NULL DEFAULT 'pending' CHECK(user_confirmation IN ('pending','confirmed','rejected','edited','undone'));
ALTER TABLE evidence ADD COLUMN ai_run_id TEXT REFERENCES ai_analysis_runs(id);
ALTER TABLE evidence ADD COLUMN source_asset_id TEXT REFERENCES asset_records(id);
CREATE TABLE search_index (
 id TEXT PRIMARY KEY NOT NULL, run_id TEXT NOT NULL REFERENCES ai_analysis_runs(id),
 object_type TEXT NOT NULL CHECK(object_type IN ('entity','relation','asset')),
 object_id TEXT NOT NULL, content TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX ai_review_status ON ai_review_items(status,run_id);
CREATE INDEX ai_relation_source ON relations(source_asset_id,deleted_at);
CREATE TABLE ai_operations (
 operation_id TEXT PRIMARY KEY NOT NULL, request_json TEXT NOT NULL CHECK(json_valid(request_json)),
 result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER ai_apply_operation AFTER INSERT ON ai_operations
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM asset_records WHERE id=json_extract(NEW.request_json,'$.state.assetId') AND sha256=json_extract(NEW.request_json,'$.state.assetHash') AND project_id IS json_extract(NEW.request_json,'$.state.projectId') AND deleted_at IS NULL) THEN RAISE(ABORT,'ai_asset_changed') END;
 SELECT CASE WHEN json_extract(NEW.request_json,'$.state.revision') != json_extract(NEW.request_json,'$.expectedRevision')+1 THEN RAISE(ABORT,'ai_revision_conflict') END;
 SELECT CASE WHEN json_extract(NEW.request_json,'$.expectedRevision')>0 AND NOT EXISTS(SELECT 1 FROM ai_analysis_runs WHERE id=json_extract(NEW.request_json,'$.state.id') AND revision=json_extract(NEW.request_json,'$.expectedRevision') AND asset_id=json_extract(NEW.request_json,'$.state.assetId')) THEN RAISE(ABORT,'ai_revision_conflict') END;
 INSERT INTO ai_analysis_runs(id,asset_id,status,state_json,revision)
 SELECT json_extract(NEW.request_json,'$.state.id'),json_extract(NEW.request_json,'$.state.assetId'),json_extract(NEW.request_json,'$.state.status'),json_extract(NEW.request_json,'$.state'),json_extract(NEW.request_json,'$.state.revision') WHERE json_extract(NEW.request_json,'$.expectedRevision')=0;
 UPDATE ai_analysis_runs SET status=json_extract(NEW.request_json,'$.state.status'),state_json=json_extract(NEW.request_json,'$.state'),revision=json_extract(NEW.request_json,'$.state.revision'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=json_extract(NEW.request_json,'$.state.id') AND json_extract(NEW.request_json,'$.expectedRevision')>0;
 -- Do not strand relations belonging to another analysis when undoing or merging an entity.
 SELECT CASE WHEN EXISTS(SELECT 1 FROM entities e JOIN relations r ON (r.source_entity_id=e.id OR r.target_entity_id=e.id) WHERE e.ai_run_id=json_extract(NEW.request_json,'$.state.id') AND r.ai_run_id IS NOT e.ai_run_id AND r.deleted_at IS NULL AND e.id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(NEW.request_json,'$.projection.entities'))) THEN RAISE(ABORT,'ai_entity_in_use') END;
 UPDATE relations SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),user_confirmation='undone',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE ai_run_id=json_extract(NEW.request_json,'$.state.id');
 UPDATE entities SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE ai_run_id=json_extract(NEW.request_json,'$.state.id');
 UPDATE evidence SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE ai_run_id=json_extract(NEW.request_json,'$.state.id');
 DELETE FROM search_index WHERE run_id=json_extract(NEW.request_json,'$.state.id');
 INSERT INTO entities(id,project_id,name,kind,description,ai_run_id,aliases_json)
 SELECT json_extract(value,'$.id'),json_extract(NEW.request_json,'$.state.projectId'),json_extract(value,'$.name'),json_extract(value,'$.kind'),json_extract(value,'$.description'),json_extract(NEW.request_json,'$.state.id'),json_extract(value,'$.aliases') FROM json_each(NEW.request_json,'$.projection.entities') WHERE 1
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,kind=excluded.kind,description=excluded.description,aliases_json=excluded.aliases_json,deleted_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE entities.ai_run_id=excluded.ai_run_id;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.request_json,'$.projection.relations') p WHERE NOT EXISTS(SELECT 1 FROM entities e WHERE e.id=json_extract(p.value,'$.sourceEntityId') AND e.deleted_at IS NULL AND e.project_id IS json_extract(NEW.request_json,'$.state.projectId')) OR NOT EXISTS(SELECT 1 FROM entities e WHERE e.id=json_extract(p.value,'$.targetEntityId') AND e.deleted_at IS NULL AND e.project_id IS json_extract(NEW.request_json,'$.state.projectId'))) THEN RAISE(ABORT,'ai_missing_endpoint') END;
 INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,confidence,ai_run_id,source_asset_id,source_locator,evidence_text,ai_inferred,user_confirmation)
 SELECT json_extract(value,'$.id'),json_extract(NEW.request_json,'$.state.projectId'),json_extract(value,'$.sourceEntityId'),json_extract(value,'$.targetEntityId'),json_extract(value,'$.relationType'),json_extract(value,'$.confidence'),json_extract(NEW.request_json,'$.state.id'),json_extract(value,'$.sourceAssetId'),json_extract(value,'$.sourceLocator'),json_extract(value,'$.evidenceText'),json_extract(value,'$.aiInferred'),'confirmed' FROM json_each(NEW.request_json,'$.projection.relations') WHERE 1
 ON CONFLICT(id) DO UPDATE SET source_entity_id=excluded.source_entity_id,target_entity_id=excluded.target_entity_id,kind=excluded.kind,confidence=excluded.confidence,source_locator=excluded.source_locator,evidence_text=excluded.evidence_text,ai_inferred=excluded.ai_inferred,user_confirmation='confirmed',deleted_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE relations.ai_run_id=excluded.ai_run_id;
 INSERT INTO evidence(id,project_id,source_type,source_id,quote,locator,ai_run_id,source_asset_id)
 SELECT json_extract(value,'$.id'),json_extract(NEW.request_json,'$.state.projectId'),'asset',json_extract(value,'$.sourceId'),json_extract(value,'$.quote'),json_extract(value,'$.locator'),json_extract(NEW.request_json,'$.state.id'),json_extract(NEW.request_json,'$.state.assetId') FROM json_each(NEW.request_json,'$.projection.evidence') WHERE 1
 ON CONFLICT(id) DO UPDATE SET source_id=excluded.source_id,quote=excluded.quote,locator=excluded.locator,deleted_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE evidence.ai_run_id=excluded.ai_run_id;
 INSERT INTO search_index(id,run_id,object_type,object_id,content) SELECT json_extract(value,'$.id'),json_extract(NEW.request_json,'$.state.id'),json_extract(value,'$.type'),json_extract(value,'$.objectId'),json_extract(value,'$.content') FROM json_each(NEW.request_json,'$.projection.search');
 DELETE FROM ai_review_items WHERE run_id=json_extract(NEW.request_json,'$.state.id');
 INSERT INTO ai_review_items(id,run_id,item_type,item_json,status) SELECT json_extract(value,'$.id'),json_extract(NEW.request_json,'$.state.id'),json_extract(value,'$.type'),json_extract(value,'$.payload'),json_extract(value,'$.status') FROM json_each(NEW.request_json,'$.state.items');
 UPDATE asset_records SET ai_analysis_status=CASE WHEN json_extract(NEW.request_json,'$.state.status')='processing' THEN 'processing' WHEN json_extract(NEW.request_json,'$.state.status')='failed' THEN 'failed' ELSE 'completed' END,processing_status=CASE WHEN json_extract(NEW.request_json,'$.state.status')='processing' THEN 'processing' WHEN json_extract(NEW.request_json,'$.state.status')='failed' THEN 'failed' WHEN json_extract(NEW.request_json,'$.state.status')='completed' THEN 'extracted' ELSE 'needs_review' END,processing_error=json_extract(NEW.request_json,'$.state.error') WHERE id=json_extract(NEW.request_json,'$.state.assetId');
 UPDATE ai_operations SET result_json=json_extract(NEW.request_json,'$.state') WHERE operation_id=NEW.operation_id;
END;
