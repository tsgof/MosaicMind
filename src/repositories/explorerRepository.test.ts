import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { createRequire } from 'node:module';
import notes from '../../src-tauri/migrations/0001_notes.sql?raw';
import operations from '../../src-tauri/migrations/0002_note_operations.sql?raw';
import restore from '../../src-tauri/migrations/0003_backup_restore.sql?raw';
import core from '../../src-tauri/migrations/0004_core_entities.sql?raw';
import library from '../../src-tauri/migrations/0005_library.sql?raw';
import ai from '../../src-tauri/migrations/0006_ai_pipeline.sql?raw';
import explorer from '../../src-tauri/migrations/0007_multi_view_exploration.sql?raw';
import viewLayouts from '../../src-tauri/migrations/0008_view_layout_and_timeline.sql?raw';
import explorerHistory from '../../src-tauri/migrations/0009_explorer_history.sql?raw';
import { CoreRepository } from './coreRepository';
import { ExplorerRepository } from './explorerRepository';
import type { SqlClient } from './sqliteNoteRepository';

const require = createRequire(import.meta.url);

class SqlJsClient implements SqlClient {
  constructor(private readonly db: Database) {}
  async select<T>(sql: string, values: unknown[] = []): Promise<T> {
    const statement = this.db.prepare(sql);
    try { statement.bind(values as SqlValue[]); const rows: Record<string, unknown>[] = []; while (statement.step()) rows.push(statement.getAsObject()); return rows as T; }
    finally { statement.free(); }
  }
  async execute(sql: string, values: unknown[] = []): Promise<{ rowsAffected: number }> {
    const statement = this.db.prepare(sql);
    try { statement.bind(values as SqlValue[]); statement.step(); }
    finally { statement.free(); }
    return { rowsAffected: this.db.getRowsModified() };
  }
}

describe('multi-view explorer repository', () => {
  let db: Database;
  let sql: SqlJsClient;
  let repository: ExplorerRepository;
  let projectId: string;
  let otherProjectId: string;
  let migrateExplorer: () => void;

  beforeEach(async () => {
    const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') });
    db = new SQL.Database();
    db.run('PRAGMA foreign_keys=ON');
    for (const migration of [notes, operations, restore, core, library, ai]) db.run(migration);
    sql = new SqlJsClient(db);
    const coreRepository = new CoreRepository(sql);
    const workspace = await coreRepository.createWorkspace('Explorer tests');
    projectId = (await coreRepository.createProject({ workspaceId: workspace.id, name: 'Project A' })).id;
    otherProjectId = (await coreRepository.createProject({ workspaceId: workspace.id, name: 'Project B' })).id;
    migrateExplorer = () => { db.run(explorer); db.run(viewLayouts); db.run(explorerHistory); repository = new ExplorerRepository(sql); };
  });
  afterEach(() => db.close());

  it('migrates the shared model and preserves source links from AI projection rows', async () => {
    const assetId = crypto.randomUUID();
    await sql.execute('INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes) VALUES($1,$2,$3,$4,$5,$6,$7)', [assetId, 'source.txt', 'stored/source.txt', 'a'.repeat(64), 'text/plain', 'text', 11]);
    const entityId = crypto.randomUUID();
    const relationId = crypto.randomUUID();
    const relationRun = crypto.randomUUID();
    await sql.execute("INSERT INTO ai_analysis_runs(id,asset_id,status,state_json,revision) VALUES($1,$2,'completed','{}',1)", [relationRun, assetId]);
    await sql.execute('INSERT INTO entities(id,project_id,name,kind,ai_run_id,aliases_json) VALUES($1,$2,$3,$4,$5,$6)', [entityId, projectId, 'Mira', '人物', relationRun, '[]']);
    await sql.execute('INSERT INTO entities(id,project_id,name,kind,ai_run_id,aliases_json) VALUES($1,$2,$3,$4,$5,$6)', [crypto.randomUUID(), projectId, 'Harbor', '地点', relationRun, '[]']);
    const endId = (await sql.select<unknown[]>('SELECT id FROM entities WHERE name=$1', ['Harbor']))[0] as { id: string };
    await sql.execute("INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,confidence,ai_run_id,source_asset_id,source_locator,evidence_text,ai_inferred,user_confirmation) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,'confirmed')", [relationId, projectId, entityId, endId.id, '位于', 0.92, relationRun, assetId, JSON.stringify({ start: 0, end: 7 }), 'Mira 在 Harbor']);
    const evidenceId = crypto.randomUUID();
    await sql.execute("INSERT INTO evidence(id,project_id,source_type,source_id,quote,locator,ai_run_id,source_asset_id) VALUES($1,$2,'asset',$3,$4,$5,$6,$7)", [evidenceId, projectId, relationId, 'Mira 在 Harbor', JSON.stringify({ start: 0, end: 7 }), relationRun, assetId]);
    const entityEvidenceId = crypto.randomUUID();
    await sql.execute("INSERT INTO evidence(id,project_id,source_type,source_id,quote,locator,ai_run_id,source_asset_id) VALUES($1,$2,'asset',$3,$4,$5,$6,$7)", [entityEvidenceId, projectId, entityId, 'Mira', JSON.stringify({ start: 0, end: 4 }), relationRun, assetId]);
    migrateExplorer();
    const entity = await repository.getEntity(projectId, entityId);
    const page = await repository.listNeighborhood(projectId, entity.id, 1);
    expect(page.entities.map(item => item.id)).toContain(endId.id);
    expect(page.relations[0]).toMatchObject({ id: relationId, kind: '位于', confidence: 0.92, aiInferred: true, confirmation: 'confirmed', evidenceIds: [evidenceId] });
    expect(page.evidence).toEqual(expect.arrayContaining([expect.objectContaining({ id: evidenceId, sourceAssetId: assetId, quote: 'Mira 在 Harbor', locator: { start: 0, end: 7 } }), expect.objectContaining({ id: entityEvidenceId, quote: 'Mira' })]));
  });

  it('shares one project entity across neighborhood and entity APIs with project isolation and filters', async () => {
    migrateExplorer();
    const root = await repository.createEntity({ projectId, name: 'Root', kind: '概念' });
    const child = await repository.createEntity({ projectId, name: 'Child', kind: '人物' });
    await repository.createEntity({ projectId: otherProjectId, name: 'Foreign', kind: '人物' });
    await repository.createRelation({ projectId, sourceEntityId: root.id, targetEntityId: child.id, kind: '包含', confidence: 0.8, hierarchy: true });
    const entities = await repository.listEntities(projectId);
    const neighborhood = await repository.listNeighborhood(projectId, root.id, 1, { entityKinds: [], relationKinds: [], minConfidence: 0.75, confirmation: ['confirmed'], sourceTypes: [] });
    expect(entities.filter(item => item.id === root.id)).toHaveLength(1);
    expect(neighborhood.entities.map(item => item.id)).toEqual(expect.arrayContaining([root.id, child.id]));
    expect(neighborhood.relations).toHaveLength(1);
    expect((await repository.listNeighborhood(otherProjectId, root.id)).entities).toEqual([]);
    await expect(repository.createRelation({ projectId, sourceEntityId: root.id, targetEntityId: crypto.randomUUID(), kind: '非法' })).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('projects the same entity, relation and evidence into all five view data paths', async () => {
    migrateExplorer();
    const source = await repository.createEntity({ projectId, name: 'Shared source', kind: '人物' });
    const target = await repository.createEntity({ projectId, name: 'Shared target', kind: '地点' });
    const relation = await repository.createRelation({ projectId, sourceEntityId: source.id, targetEntityId: target.id, kind: '位于', confidence: 0.9, hierarchy: true });
    const assetId = crypto.randomUUID();
    const noteId = crypto.randomUUID();
    const evidenceId = crypto.randomUUID();
    const noteEvidenceId = crypto.randomUUID();
    await sql.execute('INSERT INTO asset_records(id,project_id,original_file_name,source,sha256,mime_type,kind,size_bytes) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [assetId, projectId, 'shared-source.txt', 'stored/shared-source.txt', 'b'.repeat(64), 'text/plain', 'text', 12]);
    await sql.execute("INSERT INTO notes(id,project_id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,'Shared note','{}','Source note',$3,$3)", [noteId, projectId, new Date().toISOString()]);
    await sql.execute("INSERT INTO evidence(id,project_id,source_type,source_id,quote,locator,source_asset_id) VALUES($1,$2,'asset',$3,'Shared quote',$4,$5)", [evidenceId, projectId, relation.id, JSON.stringify({ start: 2, end: 14, page: 1 }), assetId]);
    await sql.execute("INSERT INTO evidence(id,project_id,source_type,source_id,quote,locator) VALUES($1,$2,'note',$3,'Shared note quote',$4)", [noteEvidenceId, projectId, noteId, JSON.stringify({ start: 0, end: 10 })]);
    await sql.execute('INSERT INTO relation_evidence_links(relation_id,evidence_id) VALUES($1,$2)', [relation.id, evidenceId]);
    await sql.execute('INSERT INTO entity_evidence_links(entity_id,evidence_id) VALUES($1,$2)', [source.id, evidenceId]);
    await sql.execute('INSERT INTO entity_evidence_links(entity_id,evidence_id) VALUES($1,$2)', [source.id, noteEvidenceId]);
    const event = await repository.createTimelineEvent({ projectId, title: 'Shared event', occurredAt: new Date().toISOString(), sourceLinks: [{ sourceType: 'entity', sourceId: source.id }, { sourceType: 'note', sourceId: noteId }, { sourceType: 'asset', sourceId: assetId }, { sourceType: 'evidence', sourceId: evidenceId }] });
    const canvas = await repository.createCanvas({ projectId, name: 'Shared views' });
    for (const [sourceType, sourceId] of [['entity', source.id], ['relation', relation.id], ['note', noteId], ['asset', assetId], ['event', event.id]] as const) {
      await repository.createCanvasNode({ canvasId: canvas.id, nodeType: sourceType, source: { sourceType, sourceId }, dataJson: '{}', x: 0, y: 0 }, projectId);
    }
    await repository.saveMindmapLayouts(projectId, [{ entityId: source.id, x: 10, y: 20, layoutState: 'manual', revision: 1 }], 'manual');

    const graph = await repository.listNeighborhood(projectId, source.id, 1);
    const noteProjection = await repository.listKnowledgeForSource(projectId, 'note', noteId);
    const assetProjection = await repository.listKnowledgeForSource(projectId, 'asset', assetId);
    const mindmapLayout = await repository.listMindmapLayouts(projectId, [source.id]);
    const timeline = await repository.listTimelineEvents(projectId, { entityId: source.id });
    const canvasNodes = await repository.listCanvasNodes(canvas.id);
    expect(graph.entities.map(item => item.id)).toContain(source.id);
    expect(graph.relations.map(item => item.id)).toContain(relation.id);
    expect(graph.evidence.map(item => item.id)).toContain(evidenceId);
    expect(noteProjection.entities.map(item => item.id)).toContain(source.id);
    expect(noteProjection.evidence.map(item => item.id)).toContain(noteEvidenceId);
    expect(assetProjection.relations.map(item => item.id)).toContain(relation.id);
    expect(mindmapLayout[0]).toMatchObject({ entityId: source.id, x: 10, y: 20 });
    expect(timeline.events[0]?.sourceLinks).toEqual(expect.arrayContaining([{ sourceType: 'entity', sourceId: source.id }, { sourceType: 'evidence', sourceId: evidenceId }]));
    expect(canvasNodes.map(item => item.source)).toEqual(expect.arrayContaining([{ sourceType: 'entity', sourceId: source.id }, { sourceType: 'relation', sourceId: relation.id }, { sourceType: 'event', sourceId: event.id }]));
    expect(new Set(graph.entities.map(item => item.id)).size).toBe(graph.entities.length);
  });

  it('keeps event and canvas nodes traceable to actual project sources', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Event host', kind: '人物' });
    const event = await repository.createTimelineEvent({ projectId, title: 'Arrival', occurredAt: new Date().toISOString(), sourceLinks: [{ sourceType: 'entity', sourceId: entity.id }] });
    expect(event.sourceLinks).toEqual([{ sourceType: 'entity', sourceId: entity.id }]);
    await sql.execute("INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at,project_id) VALUES($1,'Note','{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\"}]}','Body',$2,$2,$3)", [crypto.randomUUID(), new Date().toISOString(), projectId]);
    const note = (await sql.select<unknown[]>('SELECT id FROM notes WHERE project_id=$1', [projectId]))[0] as { id: string };
    const canvas = await repository.createCanvas({ projectId, name: 'Board' });
    const entityNode = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: entity.id }, dataJson: '{}', x: 10, y: 20 }, projectId);
    await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'note', source: { sourceType: 'note', sourceId: note.id }, dataJson: '{}', x: 300, y: 20 }, projectId);
    expect((await repository.listCanvasNodes(canvas.id)).map(node => node.source)).toEqual(expect.arrayContaining([{ sourceType: 'entity', sourceId: entity.id }, { sourceType: 'note', sourceId: note.id }]));
    const edge = await repository.createCanvasEdge({ canvasId: canvas.id, sourceNodeId: entityNode.id, targetNodeId: (await repository.listCanvasNodes(canvas.id))[1]!.id }, projectId);
    expect(edge.edgeKind).toBe('freeform');
    await repository.deleteCanvasNode(canvas.id, projectId, entityNode.id, entityNode.revision);
    expect(await repository.listCanvasNodes(canvas.id)).toHaveLength(1);
    const restored = await repository.restoreCanvasNode(canvas.id, projectId, entityNode.id, entityNode.revision + 1);
    expect(restored).toMatchObject({ id: entityNode.id, source: { sourceType: 'entity', sourceId: entity.id }, revision: entityNode.revision + 2 });
    await repository.deleteCanvasEdge(canvas.id, projectId, edge.id);
    expect(await repository.listCanvasEdges(canvas.id)).toHaveLength(0);
    await repository.restoreCanvasEdge(canvas.id, projectId, edge.id);
    expect(await repository.listCanvasEdges(canvas.id)).toHaveLength(1);
    await expect(repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: crypto.randomUUID() }, dataJson: '{}', x: 0, y: 0 }, projectId)).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('persists viewport and node layout with optimistic revisions and rejects stale or protected layouts', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Placed', kind: '概念' });
    const canvas = await repository.createCanvas({ projectId, name: 'Layout' });
    const node = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: entity.id }, dataJson: '{}', x: 0, y: 0 }, projectId);
    const layout = { id: node.id, x: 140, y: 80, width: node.width, height: node.height, collapsed: false, color: null, groupId: null, zIndex: 1, layoutState: 'manual' as const, revision: node.revision };
    const saved = await repository.saveCanvasLayout(canvas.id, projectId, canvas.revision, { x: 12, y: 18, zoom: 1.25 }, [layout], 'manual');
    expect(saved).toMatchObject({ revision: 2, viewport: { x: 12, y: 18, zoom: 1.25 } });
    expect((await repository.listCanvasNodes(canvas.id))[0]).toMatchObject({ x: 140, y: 80, layoutState: 'manual', revision: 2 });
    await expect(repository.saveCanvasLayout(canvas.id, projectId, canvas.revision, { x: 0, y: 0, zoom: 1 }, [layout], 'manual')).rejects.toMatchObject({ code: 'conflict' });
    const latest = (await repository.listCanvasNodes(canvas.id))[0]!;
    await expect(repository.saveCanvasLayout(canvas.id, projectId, saved.revision, { x: 0, y: 0, zoom: 1 }, [{ ...layout, revision: latest.revision, x: 500 }], 'auto')).rejects.toMatchObject({ code: 'conflict' });
    expect((await repository.listCanvasNodes(canvas.id))[0]).toMatchObject({ x: 140, layoutState: 'manual' });
    const reopenedCanvas = await repository.listCanvases(projectId);
    const reopenedNodes = await repository.listCanvasNodes(canvas.id);
    expect(reopenedCanvas.find(item => item.id === canvas.id)).toMatchObject({ viewport: { x: 12, y: 18, zoom: 1.25 } });
    expect(reopenedNodes[0]).toMatchObject({ x: 140, y: 80, width: node.width, height: node.height, layoutState: 'manual' });
  });

  it('persists mindmap positions and protects manually placed nodes from automatic layouts', async () => {
    migrateExplorer();
    const root = await repository.createEntity({ projectId, name: 'Root', kind: '概念' });
    const child = await repository.createEntity({ projectId, name: 'Child', kind: '概念' });
    const initial = await repository.saveMindmapLayouts(projectId, [{ entityId: root.id, x: 12, y: 24, layoutState: 'auto', revision: 1 }], 'auto');
    expect(initial).toMatchObject([{ entityId: root.id, x: 12, y: 24, layoutState: 'auto', revision: 1 }]);
    const manual = await repository.saveMindmapLayouts(projectId, [{ entityId: root.id, x: 88, y: 40, layoutState: 'manual', revision: 1 }], 'manual');
    expect(manual[0]).toMatchObject({ x: 88, layoutState: 'manual', revision: 2 });
    await expect(repository.saveMindmapLayouts(projectId, [{ entityId: root.id, x: 200, y: 200, layoutState: 'auto', revision: 2 }], 'auto')).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.listMindmapLayouts(projectId, [root.id, child.id])).toHaveLength(1);
  });

  it('updates timeline dates with revisions and lists source records for traceable canvas nodes', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Timeline subject', kind: '人物' });
    const event = await repository.createTimelineEvent({ projectId, title: 'Arrival', occurredAt: '2025-01-01T00:00:00.000Z', sourceLinks: [{ sourceType: 'entity', sourceId: entity.id }] });
    const moved = await repository.updateTimelineEventDate(projectId, event.id, '2025-02-01T00:00:00.000Z', event.revision);
    expect(moved).toMatchObject({ occurredAt: '2025-02-01T00:00:00.000Z', revision: event.revision + 1 });
    await expect(repository.updateTimelineEventDate(projectId, event.id, '2025-03-01T00:00:00.000Z', event.revision)).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.listCanvasSources(projectId)).toEqual(expect.arrayContaining([expect.objectContaining({ sourceType: 'entity', sourceId: entity.id, title: 'Timeline subject' }), expect.objectContaining({ sourceType: 'event', sourceId: event.id })]));
  });

  it('keeps graph queries bounded for a 1,000 entity and 5,000 relation project', async () => {
    migrateExplorer();
    const entityIds = Array.from({ length: 1000 }, () => crypto.randomUUID());
    const insertEntity = db.prepare('INSERT INTO entities(id,project_id,name,kind,aliases_json) VALUES(?,?,?, ?,\'[]\')');
    const insertRelation = db.prepare("INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,confidence,user_confirmation,hierarchy,ai_inferred) VALUES(?,?,?,?, 'link',0.75,'confirmed',0,1)");
    db.run('BEGIN');
    try {
      entityIds.forEach((id, index) => { insertEntity.run([id, projectId, `Entity ${index}`, '概念']); });
      for (let index = 0; index < 5000; index += 1) {
        const source = entityIds[Math.floor(index / 5)]!;
        const target = entityIds[(index + 1) % entityIds.length]!;
        insertRelation.run([crypto.randomUUID(), projectId, source, target]);
      }
      db.run('COMMIT');
    } catch (error) { db.run('ROLLBACK'); throw error; }
    finally { insertEntity.free(); insertRelation.free(); }
    const startedAt = performance.now();
    const page = await repository.listNeighborhood(projectId, entityIds[0]!, 1);
    const elapsedMs = performance.now() - startedAt;
    expect(page.depth).toBe(1);
    expect(page.entities.length).toBeLessThanOrEqual(100);
    expect(page.relations.length).toBeLessThanOrEqual(300);
    expect(elapsedMs).toBeLessThan(5000);
  });

  it('pages high-degree focus relations without returning unbounded graph nodes', async () => {
    migrateExplorer();
    const focusId = crypto.randomUUID();
    await sql.execute("INSERT INTO entities(id,project_id,name,kind,aliases_json) VALUES($1,$2,'Hub','概念','[]')", [focusId, projectId]);
    const insertEntity = db.prepare("INSERT INTO entities(id,project_id,name,kind,aliases_json) VALUES(?,?,?,'概念','[]')");
    const insertRelation = db.prepare("INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,user_confirmation,hierarchy,ai_inferred) VALUES(?,?,?,?,'连接','confirmed',0,0)");
    const targets = Array.from({ length: 240 }, () => crypto.randomUUID());
    db.run('BEGIN');
    try {
      targets.forEach((id, index) => insertEntity.run([id, projectId, `Hub target ${index}`]));
      targets.forEach(id => insertRelation.run([crypto.randomUUID(), projectId, focusId, id]));
      db.run('COMMIT');
    } catch (error) { db.run('ROLLBACK'); throw error; }
    finally { insertEntity.free(); insertRelation.free(); }
    const first = await repository.listNeighborhood(projectId, focusId, 1);
    expect(first.entities.length).toBeLessThanOrEqual(100);
    expect(first.relations.length).toBeGreaterThan(0);
    expect(first.nextRelationCursor).not.toBeNull();
    const second = await repository.listNeighborhood(projectId, focusId, 1, undefined, { relationCursor: first.nextRelationCursor, entityIds: first.entities.map(item => item.id) });
    expect(second.relations.every(item => !first.relations.some(previous => previous.id === item.id))).toBe(true);
    expect(second.entities.length).toBeLessThanOrEqual(100);
    expect(second.relations.every(relation => second.entities.some(item => item.id === relation.sourceEntityId) && second.entities.some(item => item.id === relation.targetEntityId))).toBe(true);
  });

  it('pages depth-two relations in SQL without truncating the reachable neighborhood', async () => {
    migrateExplorer();
    const focusId = crypto.randomUUID();
    const bridgeIds = Array.from({ length: 3 }, () => crypto.randomUUID());
    const leafIds = Array.from({ length: 6 }, () => crypto.randomUUID());
    await sql.execute("INSERT INTO entities(id,project_id,name,kind,aliases_json) VALUES($1,$2,'Depth two root','概念','[]')", [focusId, projectId]);
    const insertEntity = db.prepare("INSERT INTO entities(id,project_id,name,kind,aliases_json) VALUES(?,?,?,'概念','[]')");
    const insertRelation = db.prepare("INSERT INTO relations(id,project_id,source_entity_id,target_entity_id,kind,user_confirmation,hierarchy,ai_inferred) VALUES(?,?,?,?,'连接','confirmed',0,0)");
    const relationIds = new Set<string>();
    db.run('BEGIN');
    try {
      bridgeIds.forEach((id, index) => insertEntity.run([id, projectId, `Bridge ${index}`]));
      leafIds.forEach((id, index) => insertEntity.run([id, projectId, `Leaf ${index}`]));
      bridgeIds.forEach(id => { const relationId = crypto.randomUUID(); relationIds.add(relationId); insertRelation.run([relationId, projectId, focusId, id]); });
      bridgeIds.forEach((id, index) => leafIds.slice(index * 2, index * 2 + 2).forEach(leafId => { const relationId = crypto.randomUUID(); relationIds.add(relationId); insertRelation.run([relationId, projectId, id, leafId]); }));
      db.run('COMMIT');
    } catch (error) { db.run('ROLLBACK'); throw error; }
    finally { insertEntity.free(); insertRelation.free(); }

    const pages = [];
    let cursor: string | null = null;
    do {
      const page = await repository.listNeighborhood(projectId, focusId, 2, undefined, { limit: 6, relationLimit: 2, relationCursor: cursor });
      pages.push(page);
      cursor = page.nextRelationCursor;
    } while (cursor);

    const loadedIds = pages.flatMap(page => page.relations.map(relation => relation.id));
    expect(loadedIds).toHaveLength(relationIds.size);
    expect(new Set(loadedIds).size).toBe(relationIds.size);
    expect(pages.every(page => page.relations.length <= 2 && page.depth === 2)).toBe(true);
    const bridgeSet = new Set<string>(bridgeIds);
    expect(pages.flatMap(page => page.relations).every(relation => relation.sourceEntityId === focusId || relation.targetEntityId === focusId || bridgeSet.has(relation.sourceEntityId) || bridgeSet.has(relation.targetEntityId))).toBe(true);
  });

  it('persists committed history and restores an entity after repository recreation', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Undo me', kind: '概念' });
    const stored = await repository.listHistory(projectId, 'project', projectId);
    expect(stored[0]).toMatchObject({ operationType: 'create_entity', undone: false, after: expect.objectContaining({ id: entity.id }) });
    repository = new ExplorerRepository(sql);
    await repository.applyHistory(projectId, 'project', projectId, 'undo');
    expect(await repository.listEntities(projectId, 'Undo me')).toEqual([]);
    expect((await repository.listHistory(projectId, 'project', projectId, 'redo'))[0]?.operationType).toBe('create_entity');
    await repository.applyHistory(projectId, 'project', projectId, 'redo');
    expect(await repository.listEntities(projectId, 'Undo me')).toHaveLength(1);
  });

  it('restores a committed timeline date through persistent history', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Timeline history', kind: '人物' });
    const event = await repository.createTimelineEvent({ projectId, title: 'Date history', occurredAt: '2025-01-01T00:00:00.000Z', sourceLinks: [{ sourceType: 'entity', sourceId: entity.id }] });
    await repository.updateTimelineEventDate(projectId, event.id, '2025-02-01T00:00:00.000Z', event.revision);
    await repository.applyHistory(projectId, 'timeline', projectId, 'undo');
    expect((await repository.getTimelineEvent(projectId, event.id)).occurredAt).toBe('2025-01-01T00:00:00.000Z');
    await repository.applyHistory(projectId, 'timeline', projectId, 'redo');
    expect((await repository.getTimelineEvent(projectId, event.id)).occurredAt).toBe('2025-02-01T00:00:00.000Z');
  });

  it('undoes timeline date changes and event creation across a persisted history chain', async () => {
    migrateExplorer();
    const event = await repository.createTimelineEvent({ projectId, title: 'Timeline chain', occurredAt: '2025-01-01T00:00:00.000Z' });
    await repository.updateTimelineEventDate(projectId, event.id, '2025-02-01T00:00:00.000Z', event.revision);
    await repository.updateTimelineEventDate(projectId, event.id, '2025-03-01T00:00:00.000Z', 2);
    repository = new ExplorerRepository(sql);

    await repository.applyHistory(projectId, 'timeline', projectId, 'undo');
    await repository.applyHistory(projectId, 'timeline', projectId, 'undo');
    expect((await repository.getTimelineEvent(projectId, event.id)).occurredAt).toBe('2025-01-01T00:00:00.000Z');
    await repository.applyHistory(projectId, 'timeline', projectId, 'undo');
    await expect(repository.getTimelineEvent(projectId, event.id)).rejects.toMatchObject({ code: 'not_found' });
    await repository.applyHistory(projectId, 'timeline', projectId, 'redo');
    await repository.applyHistory(projectId, 'timeline', projectId, 'redo');
    await repository.applyHistory(projectId, 'timeline', projectId, 'redo');
    expect((await repository.getTimelineEvent(projectId, event.id)).occurredAt).toBe('2025-03-01T00:00:00.000Z');
  });

  it('restores a committed canvas move after a fresh repository is created', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Canvas history', kind: '概念' });
    const canvas = await repository.createCanvas({ projectId, name: 'History board' });
    const node = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: entity.id }, dataJson: '{}', x: 0, y: 0 }, projectId);
    const groupId = crypto.randomUUID();
    await repository.saveCanvasLayout(canvas.id, projectId, canvas.revision, { x: 5, y: 6, zoom: 1 }, [{ id: node.id, x: 100, y: 80, width: node.width, height: node.height, collapsed: false, color: null, groupId, zIndex: 0, layoutState: 'manual', revision: node.revision }], 'manual');
    repository = new ExplorerRepository(sql);
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'undo');
    expect((await repository.listCanvasNodes(canvas.id))[0]).toMatchObject({ x: 0, y: 0, groupId: null });
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'redo');
    expect((await repository.listCanvasNodes(canvas.id))[0]).toMatchObject({ x: 100, y: 80, groupId });
  });

  it('undoes consecutive canvas moves in order without treating prior undo as a conflict', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Two moves', kind: '概念' });
    const canvas = await repository.createCanvas({ projectId, name: 'Two moves board' });
    const node = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: entity.id }, dataJson: '{}', x: 0, y: 0 }, projectId);
    const first = await repository.saveCanvasLayout(canvas.id, projectId, canvas.revision, { x: 0, y: 0, zoom: 1 }, [{ id: node.id, x: 100, y: 0, width: node.width, height: node.height, collapsed: false, color: null, groupId: null, zIndex: 0, layoutState: 'manual', revision: node.revision }], 'manual');
    const currentNode = (await repository.listCanvasNodes(canvas.id))[0]!;
    await repository.saveCanvasLayout(canvas.id, projectId, first.revision, { x: 0, y: 0, zoom: 1 }, [{ id: currentNode.id, x: 200, y: 0, width: currentNode.width, height: currentNode.height, collapsed: false, color: null, groupId: null, zIndex: 0, layoutState: 'manual', revision: currentNode.revision }], 'manual');
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'undo');
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'undo');
    expect((await repository.listCanvasNodes(canvas.id))[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('restores a committed mindmap layout after a fresh repository is created', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Mindmap history', kind: '概念' });
    await repository.saveMindmapLayouts(projectId, [{ entityId: entity.id, x: 0, y: 0, layoutState: 'auto', revision: 1 }], 'auto');
    await repository.saveMindmapLayouts(projectId, [{ entityId: entity.id, x: 90, y: 70, layoutState: 'manual', revision: 1 }], 'manual');
    repository = new ExplorerRepository(sql);
    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    expect((await repository.listMindmapLayouts(projectId, [entity.id]))[0]).toMatchObject({ x: 0, y: 0 });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    expect(await repository.listMindmapLayouts(projectId, [entity.id])).toEqual([]);
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    expect((await repository.listMindmapLayouts(projectId, [entity.id]))[0]).toMatchObject({ x: 0, y: 0 });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    expect((await repository.listMindmapLayouts(projectId, [entity.id]))[0]).toMatchObject({ x: 90, y: 70 });
  });

  it('rejects mindmap layout history when another writer changed the layout revision', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Concurrent layout', kind: '概念' });
    await repository.saveMindmapLayouts(projectId, [{ entityId: entity.id, x: 0, y: 0, layoutState: 'auto', revision: 1 }], 'auto');
    await repository.saveMindmapLayouts(projectId, [{ entityId: entity.id, x: 90, y: 70, layoutState: 'manual', revision: 1 }], 'manual');
    await sql.execute('UPDATE mindmap_node_layouts SET x=$1,revision=revision+1 WHERE entity_id=$2', [999, entity.id]);

    await expect(repository.applyHistory(projectId, 'mindmap', projectId, 'undo')).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.listMindmapLayouts(projectId, [entity.id])).toMatchObject([{ x: 999, y: 70 }]);
    expect((await repository.listHistory(projectId, 'mindmap', projectId))[0]).toMatchObject({ operationType: 'save_mindmap_layout', undone: false });
  });

  it('rejects reusing an operation ID in a different history scope', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Scoped operation', kind: '概念' }, crypto.randomUUID(), 'project');
    const operationId = (await repository.listHistory(projectId, 'project', projectId))[0]!.operationId;
    await expect(repository.createEntity({ projectId, name: entity.name, kind: entity.kind }, operationId as `${string}-${string}-${string}-${string}-${string}`, 'mindmap')).rejects.toMatchObject({ code: 'invalid_input' });
    expect(await repository.listHistory(projectId, 'mindmap', projectId)).toEqual([]);
  });

  it('deletes and restores pending relations together with their entity', async () => {
    migrateExplorer();
    const source = await repository.createEntity({ projectId, name: 'Delete source', kind: '概念' });
    const target = await repository.createEntity({ projectId, name: 'Delete target', kind: '概念' });
    const relation = await repository.createRelation({ projectId, sourceEntityId: source.id, targetEntityId: target.id, kind: 'candidate', confirmation: 'pending' });
    await repository.deleteEntity(projectId, source.id, source.revision);
    expect((await sql.select<unknown[]>('SELECT deleted_at FROM relations WHERE id=$1', [relation.id]))[0]).toMatchObject({ deleted_at: expect.any(String) });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    expect(await repository.getEntity(projectId, source.id)).toMatchObject({ name: source.name });
    expect(await repository.getRelation(projectId, relation.id)).toMatchObject({ confirmation: 'pending' });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    await expect(repository.getEntity(projectId, source.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repository.getRelation(projectId, relation.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('retains a canvas node source identity after the referenced entity is deleted', async () => {
    migrateExplorer();
    const entity = await repository.createEntity({ projectId, name: 'Canvas source', kind: '概念' });
    const canvas = await repository.createCanvas({ projectId, name: 'Source status' });
    const node = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: entity.id }, dataJson: '{}', x: 12, y: 24 }, projectId);
    await repository.deleteEntity(projectId, entity.id, entity.revision);
    expect(await repository.listCanvasNodes(canvas.id)).toMatchObject([{ id: node.id, source: { sourceType: 'entity', sourceId: entity.id }, x: 12, y: 24 }]);
    expect(await repository.listCanvasSources(projectId)).not.toContainEqual(expect.objectContaining({ sourceType: 'entity', sourceId: entity.id }));
  });

  it('undoes and redoes mindmap node creation together with its hierarchy relation', async () => {
    migrateExplorer();
    const root = await repository.createEntity({ projectId, name: 'Mindmap root', kind: '概念' });
    const created = await repository.createMindmapNode(projectId, root.id, 'Child');
    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    await expect(repository.getEntity(projectId, created.entity.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repository.getRelation(projectId, created.relation.id)).rejects.toMatchObject({ code: 'not_found' });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    expect(await repository.getEntity(projectId, created.entity.id)).toMatchObject({ name: 'Child' });
    expect(await repository.getRelation(projectId, created.relation.id)).toMatchObject({ hierarchy: true });
  });

  it('undoes a mindmap rename before undoing and redoing node creation', async () => {
    migrateExplorer();
    const root = await repository.createEntity({ projectId, name: 'Rename root', kind: '概念' });
    const created = await repository.createMindmapNode(projectId, root.id, 'Original child');
    await repository.renameEntity(projectId, created.entity.id, 'Renamed child', created.entity.revision);
    repository = new ExplorerRepository(sql);

    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    expect(await repository.getEntity(projectId, created.entity.id)).toMatchObject({ name: 'Original child' });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'undo');
    await expect(repository.getEntity(projectId, created.entity.id)).rejects.toMatchObject({ code: 'not_found' });
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    await repository.applyHistory(projectId, 'mindmap', projectId, 'redo');
    expect(await repository.getEntity(projectId, created.entity.id)).toMatchObject({ name: 'Renamed child' });
  });

  it('undoes and redoes canvas node deletion with its incident edge', async () => {
    migrateExplorer();
    const [left, right] = await Promise.all([
      repository.createEntity({ projectId, name: 'Left', kind: '概念' }),
      repository.createEntity({ projectId, name: 'Right', kind: '概念' }),
    ]);
    const canvas = await repository.createCanvas({ projectId, name: 'Delete history' });
    const leftNode = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: left.id }, dataJson: '{}', x: 0, y: 0 }, projectId);
    const rightNode = await repository.createCanvasNode({ canvasId: canvas.id, nodeType: 'entity', source: { sourceType: 'entity', sourceId: right.id }, dataJson: '{}', x: 100, y: 0 }, projectId);
    const edge = await repository.createCanvasEdge({ canvasId: canvas.id, sourceNodeId: leftNode.id, targetNodeId: rightNode.id }, projectId);
    await repository.deleteCanvasNode(canvas.id, projectId, leftNode.id, leftNode.revision);
    repository = new ExplorerRepository(sql);
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'undo');
    expect(await repository.listCanvasNodes(canvas.id)).toHaveLength(2);
    expect((await repository.listCanvasEdges(canvas.id)).map(item => item.id)).toContain(edge.id);
    await repository.applyHistory(projectId, 'canvas', canvas.id, 'redo');
    expect(await repository.listCanvasNodes(canvas.id)).toHaveLength(1);
    expect(await repository.listCanvasEdges(canvas.id)).toHaveLength(0);
  });

  it('restores a deleted graph relation and rejects undo after a conflicting write', async () => {
    migrateExplorer();
    const source = await repository.createEntity({ projectId, name: 'Relation source', kind: '概念' });
    const target = await repository.createEntity({ projectId, name: 'Relation target', kind: '概念' });
    const relation = await repository.createRelation({ projectId, sourceEntityId: source.id, targetEntityId: target.id, kind: 'connects' });
    await repository.deleteRelation(projectId, relation.id, relation.revision);
    await repository.applyHistory(projectId, 'project', projectId, 'undo');
    expect(await repository.getRelation(projectId, relation.id)).toMatchObject({ kind: 'connects' });
    await repository.applyHistory(projectId, 'project', projectId, 'redo');
    await expect(repository.getRelation(projectId, relation.id)).rejects.toMatchObject({ code: 'not_found' });
    await repository.applyHistory(projectId, 'project', projectId, 'undo');
    await repository.applyHistory(projectId, 'project', projectId, 'undo');
    await expect(repository.getRelation(projectId, relation.id)).rejects.toMatchObject({ code: 'not_found' });
    await repository.applyHistory(projectId, 'project', projectId, 'redo');
    expect(await repository.getRelation(projectId, relation.id)).toMatchObject({ kind: 'connects' });

    const conflicted = await repository.createEntity({ projectId, name: 'Concurrent', kind: '概念' });
    await sql.execute('UPDATE entities SET name=$1,revision=revision+1 WHERE id=$2', ['Changed elsewhere', conflicted.id]);
    await expect(repository.applyHistory(projectId, 'project', projectId, 'undo')).rejects.toMatchObject({ code: 'conflict' });
    expect(await repository.getEntity(projectId, conflicted.id)).toMatchObject({ name: 'Changed elsewhere' });
  });

  it('drops the persisted redo branch after a new committed command', async () => {
    migrateExplorer();
    const first = await repository.createEntity({ projectId, name: 'First', kind: '概念' });
    await repository.createEntity({ projectId, name: 'Second', kind: '概念' });
    await repository.applyHistory(projectId, 'project', projectId, 'undo');
    expect(await repository.listHistory(projectId, 'project', projectId, 'redo')).toHaveLength(1);
    await repository.createEntity({ projectId, name: 'Third', kind: '概念' });
    expect(await repository.listHistory(projectId, 'project', projectId, 'redo')).toEqual([]);
    expect((await repository.listEntities(projectId)).map(item => item.id)).toContain(first.id);
  });
});
