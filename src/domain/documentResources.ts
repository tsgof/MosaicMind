import type { MarkdownMediaMime } from './markdownMedia';
import { z } from 'zod';

export const RESOURCE_LIMITS = { files: 16, fileBytes: 8 * 1024 * 1024, batchBytes: 32 * 1024 * 1024 } as const;
export const preparedResourceSchema = z.object({
  storageId: z.string().uuid(), source: z.string(), name: z.string().min(1).max(1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), mime: z.string(),
  kind: z.enum(['image', 'text', 'markdown', 'pdf', 'attachment']), size: z.number().int().positive().max(RESOURCE_LIMITS.fileBytes),
  dimensions: z.object({ width: z.number().positive(), height: z.number().positive() }).nullable(),
});
export type PreparedResource = z.infer<typeof preparedResourceSchema>;
export interface ResourceRequest { id: string; noteId: string; projectId: string | null; file: PreparedResource }
export interface ResourceReceipt { id: string; noteId: string; assetId: string; name: string; image: boolean; mediaMime?: MarkdownMediaMime }
export interface ResourceBackend {
  commitResource(request: ResourceRequest): Promise<ResourceReceipt>;
  inspectResource(request: ResourceRequest): Promise<ResourceReceipt | null>;
}
