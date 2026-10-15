import { z } from 'zod';

export const idSchema = z.string().uuid();
export const timestampSchema = z.string().datetime({ offset: true });

export interface Timestamps {
  createdAt: string;
  updatedAt: string;
}

export interface SoftDeletable {
  deletedAt: string | null;
}

export interface Workspace extends Timestamps, SoftDeletable {
  id: string;
  name: string;
  rootPath: string | null;
}
export interface Project extends Timestamps, SoftDeletable {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
}
export interface NoteEntity extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  title: string;
  contentJson: string;
  plainText: string;
}
export interface Asset extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  path: string;
  mimeType: string | null;
  sha256: string | null;
}
export interface Folder extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  parentId: string | null;
  name: string;
}
export interface Tag extends Timestamps, SoftDeletable {
  id: string;
  name: string;
  color: string | null;
}
export interface KnowledgeEntity extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  name: string;
  kind: string;
  description: string | null;
  revision: number;
}
export interface Relation extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  sourceEntityId: string;
  targetEntityId: string;
  kind: string;
  confidence: number | null;
  aiInferred: boolean;
  userConfirmation: 'pending' | 'confirmed' | 'rejected' | 'edited' | 'undone';
  hierarchy: boolean;
  revision: number;
}
export interface Evidence extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  sourceType: string;
  sourceId: string;
  quote: string;
  locator: string | null;
}
export interface TimelineEvent extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  title: string;
  eventType: string;
  occurredAt: string;
  description: string | null;
  revision: number;
}
export interface Canvas extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  name: string;
  viewportJson: string;
}
export interface CanvasNode extends Timestamps, SoftDeletable {
  id: string;
  canvasId: string;
  nodeType: string;
  dataJson: string;
  sourceType: 'entity' | 'relation' | 'note' | 'asset' | 'event' | null;
  sourceId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  collapsed: boolean;
  color: string | null;
  groupId: string | null;
  zIndex: number;
  layoutState: 'auto' | 'manual' | 'locked';
  revision: number;
}
export interface CanvasEdge extends Timestamps, SoftDeletable {
  id: string;
  canvasId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string | null;
  relationId: string | null;
  edgeKind: 'relation' | 'freeform';
}
export interface ReviewCard extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  prompt: string;
  answer: string;
  dueAt: string | null;
  intervalDays: number;
}
export interface DiagnosticItem extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  severity: string;
  title: string;
  details: string | null;
  resolvedAt: string | null;
}
export interface GenerationJob extends Timestamps, SoftDeletable {
  id: string;
  projectId: string | null;
  kind: string;
  status: string;
  inputJson: string;
  outputJson: string | null;
}
export interface AIUsageRecord extends Timestamps, SoftDeletable {
  id: string;
  generationJobId: string | null;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: number | null;
}
export interface AppSetting extends Timestamps, SoftDeletable {
  key: string;
  valueJson: string;
}

export const nameSchema = z.string().trim().min(1).max(200);
export const projectInputSchema = z
  .object({
    workspaceId: idSchema,
    name: nameSchema,
    description: z.string().max(2_000).nullable().optional(),
  })
  .strict();
export type ProjectInput = z.infer<typeof projectInputSchema>;

export const appSettingInputSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[a-zA-Z0-9_.:-]+$/),
    value: z.unknown(),
  })
  .strict();
