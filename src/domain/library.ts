import { z } from 'zod';
import type { NoteContent } from './noteContent';

export const processingStatuses = ['unprocessed', 'processing', 'extracted', 'needs_review', 'failed', 'ignored'] as const;
export type ProcessingStatus = (typeof processingStatuses)[number];
export const processingStatusLabels: Record<ProcessingStatus, string> = {
  unprocessed: '未处理', processing: '处理中', extracted: '已提取', needs_review: '需确认', failed: '失败', ignored: '已忽略',
};
export const aiAnalysisStatuses = ['not_started', 'queued', 'processing', 'completed', 'failed', 'skipped'] as const;
export type AIAnalysisStatus = (typeof aiAnalysisStatuses)[number];
export type AssetKind = 'markdown' | 'text' | 'pdf' | 'image' | 'audio' | 'url' | 'attachment';

export interface Asset {
  id: string; originalFileName: string; source: string; importedAt: string; sha256: string;
  mimeType: string; kind: AssetKind; processingStatus: ProcessingStatus; processingError: string | null;
  projectId: string | null; domain: string | null; aiAnalysisStatus: AIAnalysisStatus;
  folderId: string | null; favorite: boolean; noteId: string | null; sizeBytes: number;
  deletedAt: string | null;
}
export interface AssetAttachment { id: string; assetId: string; noteId: string; createdAt: string; }
export interface Folder { id: string; name: string; parentId: string | null; projectId: string | null; deletedAt: string | null; }
export interface Tag { id: string; name: string; color: string | null; }
export interface NoteTag { noteId: string; tagId: string; }
export interface Link { id: string; sourceNoteId: string; targetNoteId: string; label: string | null; createdAt: string; }
export interface NoteVersion { id: string; noteId: string; revision: number; title: string; content: NoteContent; plainText: string; createdAt: string; }

export const assetInputSchema = z.object({
  originalFileName: z.string().trim().min(1).max(512), source: z.string().trim().min(1).max(4096),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i), mimeType: z.string().trim().min(1).max(200),
  kind: z.enum(['markdown', 'text', 'pdf', 'image', 'audio', 'url', 'attachment']), sizeBytes: z.number().int().nonnegative(),
  projectId: z.string().uuid().nullable().optional(), domain: z.string().max(200).nullable().optional(),
}).strict();

export function assetKindForMime(mime: string, name = ''): AssetKind | null {
  const value = mime.toLowerCase();
  if (value === 'text/markdown' || /\.md(?:own)?$/i.test(name)) return 'markdown';
  if (value === 'text/plain' || /\.txt$/i.test(name)) return 'text';
  if (value === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (value.startsWith('image/') || /\.(?:png|jpe?g)$/i.test(name)) return 'image';
  if (value.startsWith('audio/')) return 'audio';
  if (value === 'text/uri-list' || /^https?:\/\//i.test(name)) return 'url';
  return null;
}

export function normalizeWikiLinks(markdown: string): string[] {
  return [...markdown.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)].map(match => match[1]!.trim()).filter(Boolean);
}

export function backlinksFor(noteId: string, links: readonly Link[]): Link[] {
  return links.filter(link => link.targetNoteId === noteId);
}
