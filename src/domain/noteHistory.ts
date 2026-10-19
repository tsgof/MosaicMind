import { z } from 'zod';
import type { NoteContent } from './noteContent';

export const historyRestoreSchema = z
  .object({
    versionId: z.string().min(1).max(64),
    revision: z.number().int().positive(),
    createdAt: z.string(),
    projectId: z.string().uuid().nullable(),
    raw: z.string().max(4_000_000),
  })
  .strict();
export type HistoryRestore = z.infer<typeof historyRestoreSchema>;
export interface HistoryCursor {
  noteId: string;
  epoch: number;
  before: number;
}
export interface HistoryItem {
  id: string;
  noteId: string;
  revision: number;
  title: string;
  createdAt: string;
  reason: string;
  format: string;
  bytes: number;
  contentHash: string | null;
  snapshotHash: string | null;
  hashState: string;
  protectedUntil: string | null;
  restoredFrom: string | null;
  group: string;
}
export interface HistoryRange {
  epoch: number;
  count: number;
  bytes: number;
  oldest: number | null;
  newest: number | null;
  removed: number;
}
export interface HistoryPage {
  items: HistoryItem[];
  next: HistoryCursor | null;
  range: HistoryRange;
}
export interface HistoryDetail extends HistoryItem {
  raw: string;
  content: NoteContent | null;
  issue: string | null;
}
export interface HistoryBackend {
  historyPage(noteId: string, cursor?: HistoryCursor | null, limit?: number): Promise<HistoryPage>;
  historyDetail(noteId: string, versionId: string): Promise<HistoryDetail>;
}
export interface HistoryMaintenance {
  deleted: number;
  compacted: number;
  range: HistoryRange;
  protected: number;
  overBudget: boolean;
  receipts: number;
  receiptBytes: number;
  tombstones: number;
  unacknowledged: number;
  otherReceipts: number;
  databaseBytes: number | null;
  walBytes: number | null;
  blocked: string | null;
  dependentOrInvalidSkipped: number;
  unverified: number;
}
