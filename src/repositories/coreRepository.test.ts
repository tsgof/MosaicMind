import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database as MemoryDatabase } from 'sql.js';
import { createRequire } from 'node:module';
import notesMigration from '../../src-tauri/migrations/0001_notes.sql?raw';
import operationsMigration from '../../src-tauri/migrations/0002_note_operations.sql?raw';
import restoreMigration from '../../src-tauri/migrations/0003_backup_restore.sql?raw';
import coreMigration from '../../src-tauri/migrations/0004_core_entities.sql?raw';
import { CoreRepository } from './coreRepository';
import { SettingsStore } from '../infrastructure/settings';
import type { SqlClient } from './sqliteNoteRepository';
import { createMarkdownSettings } from '../editor/markdownSettings';
import { defaultBackdrop } from '../editor/markdownBackdrop';

const require = createRequire(import.meta.url);

class SqlJsClient implements SqlClient {
  constructor(private readonly db: MemoryDatabase) {}
  private params(values: unknown[]) {
    return values.map((value) => {
      if (value === null || typeof value === 'string' || typeof value === 'number') return value;
      throw new Error('Unsupported SQL test parameter');
    });
  }
  async select<T>(sql: string, values: unknown[] = []): Promise<T> {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(this.params(values));
      const rows: Record<string, unknown>[] = [];
      while (statement.step()) rows.push(statement.getAsObject());
      return rows as T;
    } finally {
      statement.free();
    }
  }
  async execute(sql: string, values: unknown[] = []): Promise<{ rowsAffected: number }> {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(this.params(values));
      statement.step();
    } finally {
      statement.free();
    }
    return { rowsAffected: this.db.getRowsModified() };
  }
}

describe('core SQLite repositories', () => {
  let db: MemoryDatabase;
  let client: SqlJsClient;
  let repository: CoreRepository;

  beforeEach(async () => {
    const SQL = await initSqlJs({
      locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm'),
    });
    db = new SQL.Database();
    db.run(notesMigration);
    db.run(operationsMigration);
    db.run(restoreMigration);
    db.run(coreMigration);
    client = new SqlJsClient(db);
    repository = new CoreRepository(client);
  });
  afterEach(() => db.close());

  it('creates SQLite-backed workspace and project records with timestamps and soft delete', async () => {
    const workspace = await repository.createWorkspace('Writing room');
    expect(await repository.listWorkspaces()).toMatchObject([{ id: workspace.id, name: 'Writing room' }]);
    expect(workspace).toMatchObject({
      name: 'Writing room',
      rootPath: null,
      deletedAt: null,
    });
    expect(Date.parse(workspace.createdAt)).not.toBeNaN();
    expect(workspace.updatedAt).toBe(workspace.createdAt);
    const project = await repository.createProject({
      workspaceId: workspace.id,
      name: 'Novel',
      description: null,
    });
    expect(await repository.listProjects(workspace.id)).toHaveLength(1);
    const deleted = await repository.setProjectDeleted(project.id, true, project.updatedAt);
    expect(deleted.deletedAt).not.toBeNull();
    expect(await repository.listProjects(workspace.id)).toEqual([]);
    await expect(repository.setProjectDeleted(project.id, false, project.updatedAt)).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('validates IDs and project input before SQL execution', async () => {
    const workspace = await repository.createWorkspace('Workspace');
    await expect(repository.createProject({ workspaceId: 'not-an-id', name: 'x' })).rejects.toThrow();
    await expect(repository.createProject({ workspaceId: workspace.id, name: '   ' })).rejects.toThrow();
    await expect(repository.listProjects('invalid')).rejects.toThrow();
    expect(await repository.listProjects(workspace.id)).toEqual([]);
  });

  it('stores only JSON-serializable, bounded settings in SQLite', async () => {
    const settings = new SettingsStore(client);
    await settings.set('ui.theme', { theme: 'dark' });
    expect(await settings.get<{ theme: string }>('ui.theme')).toEqual({
      theme: 'dark',
    });
    await expect(settings.set('../unsafe', 'x')).rejects.toThrow();
    await expect(settings.set('ui.invalid', undefined)).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });

  it('reopens image background, effects and recent colors from a real SQLite database snapshot', async () => {
    const first = createMarkdownSettings(async () => new SettingsStore(client));
    await first.getState().load();
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
    await first.getState().change({ backdrop: { ...defaultBackdrop, kind: 'image', image, name: '本地.png', blur: 37, tint: 62, fit: 'contain' },
      readingPlate: { tone: 'dark', opacity: 73 }, textHalo: { tone: 'auto', radius: 8, opacity: 65 }, recentColors: ['#157b66'], textColor: '#bd1234' });
    const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') });
    const reopenedDb = new SQL.Database(db.export());
    try {
      const reopened = createMarkdownSettings(async () => new SettingsStore(new SqlJsClient(reopenedDb)));
      await reopened.getState().load();
      expect(reopened.getState().value).toEqual(first.getState().value);
      expect(reopened.getState().status).toBe('saved');
    } finally { reopenedDb.close(); }
  });

  it('migrates every application table with timestamp columns', () => {
    const tables = db
      .exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0]!
      .values.map((row) => String(row[0]));
    for (const table of tables) {
      const columns = db.exec(`PRAGMA table_info("${table}")`)[0]!.values.map((row) => String(row[1]));
      expect(columns, `${table} has created_at`).toContain('created_at');
      expect(columns, `${table} has updated_at`).toContain('updated_at');
    }
  });
});
