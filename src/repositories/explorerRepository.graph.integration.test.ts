import initSqlJs from 'sql.js';
import { expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { ExplorerRepository } from './explorerRepository';
import { SqlJsClient, wasmPath } from './sqliteNoteRepository.fixtures';
import { SqliteNoteRepository } from './sqliteNoteRepository';

const migrations = import.meta.glob<string>('../../src-tauri/migrations/*.sql', {
  query: '?raw', import: 'default', eager: true,
});

it('projects active link IDs without treating them as visible evidence records', async () => {
  const sqlite = await initSqlJs({ locateFile: () => wasmPath });
  const db = new sqlite.Database();
  try {
    db.run('PRAGMA foreign_keys=ON');
    for (const path of Object.keys(migrations).sort()) db.run(migrations[path]!);
    const sql = new SqlJsClient(db);
    const repository = new ExplorerRepository(sql);
    const projectId = null;
    const root = await repository.createEntity({ projectId, name: 'Root', kind: 'concept' });
    const leaf = await repository.createEntity({ projectId, name: 'Leaf', kind: 'concept' });
    const other = await repository.createEntity({ projectId, name: 'Other', kind: 'concept' });
    const note = await new SqliteNoteRepository(sql).create({ projectId, title: 'Note', content: markdownContent('source') });
    const related = await repository.createRelation({ projectId, sourceEntityId: root.id, targetEntityId: leaf.id, kind: 'related', confirmation: 'confirmed' });
    const unlinked = await repository.createRelation({ projectId, sourceEntityId: root.id, targetEntityId: other.id, kind: 'related', confirmation: 'confirmed' });
    for (const id of ['visible', 'deleted-evidence', 'deleted-link']) {
      await sql.execute("INSERT INTO evidence(id,project_id,source_type,source_id,quote) VALUES($1,NULL,'note',$2,'quote')", [id, note.id]);
      await sql.execute('INSERT INTO relation_evidence_links(relation_id,evidence_id) VALUES($1,$2)', [related.id, id]);
    }
    const deletedAt = new Date().toISOString();
    await sql.execute("UPDATE evidence SET deleted_at=$1 WHERE id='deleted-evidence'", [deletedAt]);
    await sql.execute("UPDATE relation_evidence_links SET deleted_at=$1 WHERE relation_id=$2 AND evidence_id='deleted-link'", [deletedAt, related.id]);

    const neighborhood = await repository.listNeighborhood(projectId, root.id);
    const relations = await repository.listEntityRelations(projectId, root.id);
    const source = await repository.listKnowledgeForSource(projectId, 'note', note.id);
    for (const projection of [neighborhood.relations, relations, source.relations]) {
      const ids = projection.find(item => item.id === related.id)?.evidenceIds ?? [];
      expect([...ids].sort()).toEqual(['deleted-evidence', 'visible']);
    }
    expect(relations.find(item => item.id === unlinked.id)?.evidenceIds).toEqual([]);
    expect(source.relations.map(item => item.id)).toEqual([related.id]);
    expect(neighborhood.evidence.map(item => item.id)).toEqual(['visible']);
    expect((await repository.getRelation(projectId, related.id)).evidenceIds).toEqual(['visible']);
  } finally {
    db.close();
  }
});
