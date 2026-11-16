import Database from '@tauri-apps/plugin-sql';
import { NativeNavigationRepository } from './navigationRepository';
import { SqliteNoteRepository } from './sqliteNoteRepository';
import { DocumentBackupRepository } from './backupRepository';
import type { BackupService } from '../BackupPanel';
import { createDocumentBackup } from '../services/documentBackup';
import { LibraryRepository } from './libraryRepository';
import { AIRepository } from './aiRepository';
import { CoreRepository } from './coreRepository';
import { ExplorerRepository } from './explorerRepository';

export async function openRepository(): Promise<SqliteNoteRepository & { navigation: NativeNavigationRepository }> {
  const database = await Database.load('sqlite:mosaicmind.db');
  // Journal changes are outside a transaction; WAL improves crash recovery and read/write concurrency.
  await database.execute('PRAGMA journal_mode = WAL');
  await database.execute('PRAGMA busy_timeout = 5000');
  return Object.assign(new SqliteNoteRepository(database), { navigation: new NativeNavigationRepository() });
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
  const service = createDocumentBackup(new DocumentBackupRepository());
  await service.getState().inspect();
  return service;
}
