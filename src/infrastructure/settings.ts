import { appSettingInputSchema } from '../domain/core';
import { AppError } from './errors';
import type { SqlClient } from '../repositories/sqliteNoteRepository';

export const settingsJsonByteLimit = 1_000_000;

export class SettingsStore {
  constructor(private readonly db: SqlClient) {}

  async get<T>(key: string): Promise<T | null> {
    const validatedKey = appSettingInputSchema.shape.key.parse(key);
    const rows = await this.db.select<{ value_json: string }[]>(
      'SELECT value_json FROM app_settings WHERE key=$1 AND deleted_at IS NULL',
      [validatedKey],
    );
    if (!rows[0]) return null;
    try {
      return JSON.parse(rows[0].value_json) as T;
    } catch (error) {
      throw new AppError('storage', '设置数据无法读取。', error);
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    const input = appSettingInputSchema.parse({ key, value });
    let valueJson: string | undefined;
    try {
      valueJson = JSON.stringify(input.value);
    } catch (error) {
      throw new AppError('invalid_input', '设置值必须是可序列化的 JSON 数据。', error);
    }
    if (valueJson === undefined || new TextEncoder().encode(valueJson).byteLength > settingsJsonByteLimit) {
      throw new AppError('invalid_input', '设置值无效或超过 1 MB 限制。');
    }
    await this.db.execute(
      "INSERT INTO app_settings(key,value_json) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),deleted_at=NULL",
      [input.key, valueJson],
    );
  }
}
