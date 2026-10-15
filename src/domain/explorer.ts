import { z } from 'zod';
import type { Timestamps, SoftDeletable } from './core';

export const viewKinds = ['notes', 'mindmap', 'graph', 'timeline', 'canvas'] as const;
export type ViewKind = (typeof viewKinds)[number];
export const nodeLayoutStates = ['auto', 'manual', 'locked'] as const;
export type NodeLayoutState = (typeof nodeLayoutStates)[number];
export const sourceTypes = ['entity', 'relation', 'note', 'asset', 'event', 'evidence'] as const;
export type SourceType = (typeof sourceTypes)[number];
export const historyScopeTypes = ['project', 'canvas', 'mindmap', 'timeline'] as const;
export const historyScopeSchema = z.enum(historyScopeTypes);
export type HistoryScopeType = z.infer<typeof historyScopeSchema>;
export const confirmationStates = ['pending', 'confirmed', 'rejected', 'edited', 'undone'] as const;
export type ConfirmationState = (typeof confirmationStates)[number];
export interface EvidenceLocator { start: number; end: number; page?: number; timestampMs?: number; }
export const evidenceLocatorSchema = z.object({ start: z.number().int().nonnegative(), end: z.number().int().positive(), page: z.number().int().positive().optional(), timestampMs: z.number().int().nonnegative().optional() }).strict();

export const canvasViewportSchema = z.object({ x: z.number().finite(), y: z.number().finite(), zoom: z.number().finite().min(0.1).max(8) }).strict();
export type CanvasViewport = z.infer<typeof canvasViewportSchema>;
export const selectionStateSchema = z.object({ entityIds: z.array(z.string().uuid()), relationIds: z.array(z.string().uuid()), assetIds: z.array(z.string().uuid()), eventIds: z.array(z.string().uuid()) }).strict();
export type SelectionState = z.infer<typeof selectionStateSchema>;
export const graphFiltersSchema = z.object({ entityKinds: z.array(z.string().trim().min(1).max(100)).max(50), relationKinds: z.array(z.string().trim().min(1).max(100)).max(50), minConfidence: z.number().min(0).max(1).nullable(), confirmation: z.array(z.enum(confirmationStates)).max(5), sourceTypes: z.array(z.string().trim().min(1).max(40)).max(10) }).strict();
export type GraphFilters = z.infer<typeof graphFiltersSchema>;
export const canvasSourceSchema = z.object({ sourceType: z.enum(['entity', 'relation', 'note', 'asset', 'event']), sourceId: z.string().uuid() }).strict();
export type CanvasSource = z.infer<typeof canvasSourceSchema>;
export type TimelineSource = { sourceType: 'entity' | 'note' | 'asset' | 'evidence'; sourceId: string };

export interface ExplorerEntity extends Timestamps, SoftDeletable { id: string; projectId: string | null; name: string; kind: string; description: string | null; aliases: string[]; revision: number; }
export interface ExplorerEvidence extends Timestamps, SoftDeletable { id: string; projectId: string | null; sourceType: 'note' | 'asset'; sourceId: string; sourceAssetId: string | null; quote: string; locator: EvidenceLocator | null; }
export interface ExplorerRelation extends Timestamps, SoftDeletable { id: string; projectId: string | null; sourceEntityId: string; targetEntityId: string; kind: string; confidence: number | null; hierarchy: boolean; aiInferred: boolean; confirmation: ConfirmationState; evidenceIds: string[]; revision: number; }
export interface ExplorerTimelineEvent extends Timestamps, SoftDeletable { id: string; projectId: string | null; title: string; eventType: string; occurredAt: string; description: string | null; sourceLinks: TimelineSource[]; revision: number; }
export interface ExplorerCanvas extends Timestamps, SoftDeletable { id: string; projectId: string | null; name: string; viewport: CanvasViewport; revision: number; }
export interface ExplorerCanvasNode extends Timestamps, SoftDeletable { id: string; canvasId: string; nodeType: string; source: CanvasSource; dataJson: string; x: number; y: number; width: number; height: number; collapsed: boolean; color: string | null; groupId: string | null; zIndex: number; layoutState: NodeLayoutState; revision: number; }
export interface ExplorerCanvasEdge extends Timestamps, SoftDeletable { id: string; canvasId: string; sourceNodeId: string; targetNodeId: string; relationId: string | null; edgeKind: 'relation' | 'freeform'; label: string | null; }
export interface ExplorerSource { sourceType: 'entity' | 'relation' | 'note' | 'asset' | 'event' | 'evidence'; sourceId: string; title: string; subtitle: string; }
export interface MindmapNodeLayout { entityId: string; x: number; y: number; layoutState: NodeLayoutState; revision: number; }
export interface MindmapNodeLayoutInput { entityId: string; x: number; y: number; layoutState: NodeLayoutState; revision: number; }

export interface NeighborhoodPage { entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[]; nextCursor: string | null; nextRelationCursor: string | null; depth: 1 | 2; }
export const explorerHistoryEntrySchema = z.object({
  sequence: z.number().int().positive(), operationId: z.string().uuid(), projectId: z.string().uuid().nullable(),
  scopeType: historyScopeSchema, scopeId: z.string().nullable(), operationType: z.string().min(1).max(100),
  before: z.record(z.string(), z.unknown()), after: z.record(z.string(), z.unknown()), undone: z.boolean(), createdAt: z.string().datetime({ offset: true }),
}).strict();
export type ExplorerHistoryEntry = z.infer<typeof explorerHistoryEntrySchema>;
export interface LayoutMove { nodeId: string; from: { x: number; y: number }; to: { x: number; y: number }; }
export interface LayoutPreview { movedNodes: LayoutMove[]; addedEdges: string[]; conflicts: string[]; algorithm: string; }

export const entityInputSchema = z.object({ projectId: z.string().uuid().nullable(), name: z.string().trim().min(1).max(200), kind: z.string().trim().min(1).max(100), description: z.string().max(2000).nullable().optional(), aliases: z.array(z.string().trim().min(1).max(200)).max(50).optional(), evidenceIds: z.array(z.string().uuid()).max(100).optional() }).strict();
export type EntityInput = z.infer<typeof entityInputSchema>;
export const relationInputSchema = z.object({ projectId: z.string().uuid().nullable(), sourceEntityId: z.string().uuid(), targetEntityId: z.string().uuid(), kind: z.string().trim().min(1).max(100), confidence: z.number().min(0).max(1).nullable().optional(), hierarchy: z.boolean().optional(), aiInferred: z.boolean().optional(), confirmation: z.enum(confirmationStates).optional(), evidenceIds: z.array(z.string().trim().min(1).max(200)).max(100).optional() }).strict();
export type RelationInput = z.infer<typeof relationInputSchema>;
export const eventInputSchema = z.object({ projectId: z.string().uuid().nullable(), title: z.string().trim().min(1).max(200), eventType: z.string().trim().min(1).max(100).optional(), occurredAt: z.string().datetime({ offset: true }), description: z.string().max(2000).nullable().optional(), sourceLinks: z.array(z.object({ sourceType: z.enum(['entity', 'note', 'asset', 'evidence']), sourceId: z.string().trim().min(1).max(200) }).strict()).max(50).optional() }).strict();
export type EventInput = z.infer<typeof eventInputSchema>;
export const canvasInputSchema = z.object({ projectId: z.string().uuid().nullable(), name: z.string().trim().min(1).max(200), viewport: canvasViewportSchema.optional() }).strict();
export type CanvasInput = z.infer<typeof canvasInputSchema>;
export const canvasNodeInputSchema = z.object({ canvasId: z.string().uuid(), nodeType: z.string().trim().min(1).max(40), source: canvasSourceSchema, dataJson: z.string().max(100_000), x: z.number().finite(), y: z.number().finite(), width: z.number().finite().positive().max(4000).optional(), height: z.number().finite().positive().max(4000).optional(), collapsed: z.boolean().optional(), color: z.string().max(32).nullable().optional(), groupId: z.string().uuid().nullable().optional(), zIndex: z.number().int().optional(), layoutState: z.enum(nodeLayoutStates).optional() }).strict();
export type CanvasNodeInput = z.infer<typeof canvasNodeInputSchema>;
export const nodeLayoutSchema = z.object({ id: z.string().uuid(), x: z.number().finite(), y: z.number().finite(), width: z.number().finite().positive().max(4000), height: z.number().finite().positive().max(4000), collapsed: z.boolean(), color: z.string().max(32).nullable(), groupId: z.string().uuid().nullable(), zIndex: z.number().int(), layoutState: z.enum(nodeLayoutStates), revision: z.number().int().positive() }).strict();
export type NodeLayoutInput = z.infer<typeof nodeLayoutSchema>;
export const canvasEdgeInputSchema = z.object({ canvasId: z.string().uuid(), sourceNodeId: z.string().uuid(), targetNodeId: z.string().uuid(), relationId: z.string().uuid().nullable().optional(), label: z.string().max(200).nullable().optional() }).strict();
export type CanvasEdgeInput = z.infer<typeof canvasEdgeInputSchema>;
