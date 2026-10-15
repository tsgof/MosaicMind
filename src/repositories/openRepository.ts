import Database from '@tauri-apps/plugin-sql';
import { SqliteNoteRepository } from './sqliteNoteRepository';
import { BackupRepository } from './backupRepository';
import { invoke } from '@tauri-apps/api/core';
import type { BackupService } from '../BackupPanel';
import { decodeBackup } from '../domain/backup';
import { LibraryRepository } from './libraryRepository';
import { AIRepository } from './aiRepository';
import { CoreRepository } from './coreRepository';
import { ExplorerRepository } from './explorerRepository';

export async function openRepository(): Promise<SqliteNoteRepository> {
  const database = await Database.load('sqlite:mosaicmind.db');
  // Journal changes are outside a transaction; WAL improves crash recovery and read/write concurrency.
  await database.execute('PRAGMA journal_mode = WAL');
  await database.execute('PRAGMA busy_timeout = 5000');
  return new SqliteNoteRepository(database);
}

export async function openLibraryRepository(): Promise<LibraryRepository> {
  const database = await Database.load('sqlite:mosaicmind.db');
  return new LibraryRepository(database);
}

export async function openAIRepository(): Promise<AIRepository> {
  const database = await Database.load('sqlite:mosaicmind.db');
  return new AIRepository(database);
}

export async function openCoreRepository(): Promise<CoreRepository> {
  const database = await Database.load('sqlite:mosaicmind.db');
  return new CoreRepository(database);
}

export async function openExplorerRepository(): Promise<ExplorerRepository> {
  const database = await Database.load('sqlite:mosaicmind.db');
  return new ExplorerRepository(database);
}

export async function openBackupService(): Promise<BackupService> {
  const database = await Database.load('sqlite:mosaicmind.db');
  const backups = new BackupRepository(database);
  return {
    export: async () => {
      const contents = await backups.export();
      await decodeBackup(contents);
      return invoke<string>('write_local_backup', { contents });
    },
    restore: (file, operationId) => backups.restore(file, operationId),
  };
}
