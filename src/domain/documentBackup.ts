import { z } from 'zod';
import type { ExportTarget } from '../services/markdownExportSource';

export const backupSummarySchema = z.object({
  id: z.string().uuid(), phase: z.string(), format: z.string(), createdAt: z.string().datetime(),
  notes: z.number().int().nonnegative(), history: z.number().int().nonnegative(), resources: z.number().int().nonnegative(),
  trash: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), records: z.number().int().nonnegative(),
  external: z.number().int().nonnegative(), legacy: z.boolean(), packageHash: z.string(),
  mapping: z.record(z.string(), z.record(z.string(), z.string())), result: z.unknown(),
}).strict();
export type BackupSummary = z.infer<typeof backupSummarySchema>;
export interface RestoreResult { id: string; phase: string; result?: { notes?: number; committed?: boolean; mapping?: Record<string, Record<string, string>> }; error?: string }
export interface DocumentBackupPort {
  begin(id: string, mode: 'create' | 'restore'): Promise<BackupSummary | null>;
  record(id: string, index: number): Promise<{ raw: string; key: string; noteId: string }>;
  check(id: string, index: number, targets: readonly ExportTarget[]): Promise<void>;
  finish(id: string): Promise<BackupSummary>;
  confirm(id: string): Promise<RestoreResult>;
  inspect(): Promise<RestoreResult[]>;
  cancel(id: string): Promise<void>;
  release(id: string): Promise<void>;
}
export const BACKUP_SCOPE = '包含已提交的 Markdown/旧富文本、回收站、最小项目/工作区容器、文件夹层级、收藏、已用标签、文档链接关系、当前保留的全部历史与其受管资源。';
export const BACKUP_EXCLUSIONS = '不包含独立思维导图（请分别导出 .mosaicmap）、未提交草稿、已删除的历史、AI/图谱/画布、API Key、凭据、应用设置、外部/相邻文件、原环境操作收据或待执行请求。此备份不是完整工作区镜像；哈希仅证明完整性，不证明来源可信。';
