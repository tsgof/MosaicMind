import initSqlJs, { type Database } from 'sql.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { CoreRepository } from './coreRepository';
import { ExplorerRepository } from './explorerRepository';
import { SqlJsClient, wasmPath } from './sqliteNoteRepository.fixtures';
import { SqliteNoteRepository } from './sqliteNoteRepository';

const migrations = import.meta.glob<string>('../../src-tauri/migrations/*.sql', {
  query: '?raw', import: 'default', eager: true,
});
const at = (day: number) => `2026-01-${String(day).padStart(2, '0')}T12:00:00.000Z`;

describe('timeline event pages on migrated SQLite', () => {
  let db: Database, sql: SqlJsClient, repository: ExplorerRepository;
  let projectId: string, otherProjectId: string;

  beforeEach(async () => {
    const sqlite = await initSqlJs({ locateFile: () => wasmPath });
    db = new sqlite.Database();
    db.run('PRAGMA foreign_keys=ON');
    for (const path of Object.keys(migrations).sort()) db.run(migrations[path]!);
    sql = new SqlJsClient(db);
    repository = new ExplorerRepository(sql);
    const core = new CoreRepository(sql);
    const workspace = await core.createWorkspace('Timeline fixture');
    projectId = (await core.createProject({ workspaceId: workspace.id, name: 'A' })).id;
    otherProjectId = (await core.createProject({ workspaceId: workspace.id, name: 'B' })).id;
  });

  afterEach(() => db.close());

  it('loads a page in two reads without mixing links, projects, or cursor boundaries', async () => {
    const entity = await repository.createEntity({ projectId, name: 'Entity', kind: 'concept' });
    const note = await new SqliteNoteRepository(sql).create({ projectId, title: 'Note', content: markdownContent('source') });
    const entityLink = { sourceType: 'entity', sourceId: entity.id } as const;
    const noteLink = { sourceType: 'note', sourceId: note.id } as const;
    const first = await repository.createTimelineEvent({ projectId, title: 'First', occurredAt: at(2), sourceLinks: [noteLink, entityLink] });
    const second = await repository.createTimelineEvent({ projectId, title: 'Second', occurredAt: at(3), sourceLinks: [entityLink, noteLink] });
    const third = await repository.createTimelineEvent({ projectId, title: 'Third', occurredAt: at(4) });
    const last = await repository.createTimelineEvent({ projectId, title: 'Last', occurredAt: at(5), sourceLinks: [noteLink] });
    await repository.createTimelineEvent({ projectId: otherProjectId, title: 'Other', occurredAt: at(3) });
    await sql.execute("UPDATE timeline_event_links SET deleted_at=$1 WHERE event_id=$2 AND source_type='entity'", [at(6), second.id]);

    const reads = vi.spyOn(sql, 'select');
    const page = await repository.listTimelineEvents(projectId, { limit: 3 });
    expect(page).toEqual({ events: [
      { ...first, sourceLinks: [entityLink, noteLink] }, { ...second, sourceLinks: [noteLink] }, third,
    ], nextCursor: '3' });
    expect(reads).toHaveBeenCalledTimes(2);
    expect(await repository.listTimelineEvents(projectId, { limit: 3, cursor: page.nextCursor })).toEqual({ events: [last], nextCursor: null });
    expect(await repository.listTimelineEvents(projectId, { entityId: entity.id, from: at(2), to: at(3) })).toEqual({ events: [first], nextCursor: null });
    expect(await repository.getTimelineEvent(projectId, second.id)).toEqual(page.events[1]);

    reads.mockClear();
    expect(await repository.listTimelineEvents(projectId, { from: at(6) })).toEqual({ events: [], nextCursor: null });
    expect(reads).toHaveBeenCalledTimes(1);
  });
});
