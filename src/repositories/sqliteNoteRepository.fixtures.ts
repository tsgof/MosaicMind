import { type Database as MemoryDatabase } from 'sql.js';
import { createRequire } from 'node:module';
import { type SqlClient } from './sqliteNoteRepository';

export const require = createRequire(import.meta.url);

export const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');

export class SqlJsClient implements SqlClient {
  constructor(private readonly db: MemoryDatabase) {}

  private params(values: unknown[]): (string | number | null)[] {
    return values.map(value => {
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
    } finally { statement.free(); }
  }

  async execute(sql: string, values: unknown[] = []): Promise<{ rowsAffected: number }> {
    const statement = this.db.prepare(sql);
    try { statement.bind(this.params(values)); statement.step(); }
    finally { statement.free(); }
    return { rowsAffected: this.db.getRowsModified() };
  }
}

export class LegacySqlJsClient extends SqlJsClient {
  override execute(sql: string, values?: unknown[]) {
    return sql.startsWith('INSERT INTO note_commit_envelopes')
      ? super.execute('INSERT INTO note_operations(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING', values?.slice(0,2))
      : super.execute(sql,values);
  }
}
