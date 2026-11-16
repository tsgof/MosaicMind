import { z } from 'zod';
import type { ExportTarget } from '../services/markdownExportSource';

export const backupSummarySchema = z.object({
  id: z.string().uuid(), phase: z.string(), format: z.string(), createdAt: z.string().datetime(),
  whiteboards: z.number().int().nonnegative().optional(), whiteboardHistory: z.number().int().nonnegative().optional(),
  bookmarks: z.number().int().nonnegative().optional(),
  mindmaps: z.number().int().nonnegative().default(0), mindmapHistory: z.number().int().nonnegative().default(0), backgrounds: z.number().int().nonnegative().default(0),
  notes: z.number().int().nonnegative(), history: z.number().int().nonnegative(), resources: z.number().int().nonnegative(),
  trash: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), records: z.number().int().nonnegative(),
  external: z.number().int().nonnegative(), legacy: z.boolean(), packageHash: z.string(),
  mapping: z.record(z.string(), z.record(z.string(), z.string())), result: z.unknown(),
}).strict();
export type BackupSummary = z.infer<typeof backupSummarySchema>;
export const restoreResultSchema = z.object({
  id: z.uuid(), phase: z.enum(['restored', 'uncommitted', 'unknown']), error: z.string().optional(),
  result: z.object({
    operationId: z.uuid(), packageHash: z.string().regex(/^[a-f0-9]{64}$/),
    notes: z.number().int().nonnegative(), history: z.number().int().nonnegative(), resources: z.number().int().nonnegative(),
    whiteboards: z.number().int().nonnegative().optional(), whiteboardHistory: z.number().int().nonnegative().optional(),
    bookmarks: z.number().int().nonnegative().optional(),
    mindmaps: z.number().int().nonnegative().optional(), mindmapHistory: z.number().int().nonnegative().optional(),
    mapping: z.record(z.string(), z.record(z.string(), z.uuid())), committed: z.literal(true),
  }).strict().nullable().optional(),
}).strict();
// Ports may provide a minimal receipt in memory; the native boundary validates the full original receipt.
export interface RestoreResult { id: string; phase: string; result?: { notes?: number; committed?: boolean; mapping?: Record<string, Record<string, string>> } | null | undefined; error?: string | undefined }
export interface DocumentBackupPort {
  readonly formatVersion?: number;
  begin(id: string, mode: 'create' | 'restore'): Promise<BackupSummary | null>;
  record(id: string, index: number): Promise<{ raw: string; key: string; noteId: string }>;
  check(id: string, index: number, targets: readonly ExportTarget[]): Promise<void>;
  finish(id: string): Promise<BackupSummary>;
  confirm(id: string): Promise<RestoreResult>;
  inspect(): Promise<RestoreResult[]>;
  cancel(id: string): Promise<void>;
  release(id: string): Promise<void>;
}
export const BACKUP_SCOPE = 'v5 还包含文档书签（含草稿位置快照与引用片段，不备份完整草稿会话）；恢复后按原片段重新校验位置，无法核验的书签显示失效。v4 还包含已保存图示白板、全部保留版本和受管图片；v3 范围包含已提交的独立思维导图（主题、关系、折叠、样式、嵌入背景）、Markdown/旧富文本、回收站、最小项目/工作区容器、文件夹层级、收藏、已用标签、文档链接关系、数据库当前保留的全部历史与其受管资源。导图通常保留最近 20 个已提交版本；更早被清理的版本无法找回。';
export const BACKUP_EXCLUSIONS = '不包含图示白板、笔记或导图未提交草稿（含正在输入、保存失败、冲突或恢复待确认的内容）、会话撤销栈、导图视图/最近记录、已删除的历史、AI/图谱/画布、API Key、凭据、应用设置、外部/相邻文件、原环境操作收据或待执行请求。此备份不是完整工作区镜像；哈希仅证明完整性，不证明来源可信。';
