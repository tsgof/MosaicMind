import { type Node } from '@xyflow/react';
import type {
  CanvasSource,
  CanvasViewport,
  ExplorerCanvasNode,
  ExplorerEntity,
  ExplorerRelation,
  ExplorerSource,
  ExplorerTimelineEvent,
} from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { ViewWorkspaceStore } from '../state/viewWorkspace';
import type { ExplorerHistoryPort } from '../state/useExplorerHistory';

export type CanvasRepositoryPort = ExplorerHistoryPort & Pick<ExplorerRepository,
  | 'listCanvases' | 'listCanvasSources' | 'listCanvasNodes' | 'listCanvasEdges'
  | 'createCanvas' | 'createCanvasNode' | 'createCanvasEdge' | 'deleteCanvasNode' | 'deleteCanvasEdge'
  | 'saveCanvasLayout' | 'createEntity' | 'getEntity' | 'getRelation' | 'getTimelineEvent' | 'listEntityRelations'
>;

export interface CanvasViewProps {
  projectId: string | null | undefined;
  repository: CanvasRepositoryPort;
  store: ViewWorkspaceStore;
  onEntitySelect(entity: ExplorerEntity): void;
  onRelationSelect?(relation: ExplorerRelation): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
  onCreateNote?(): Promise<{ id: string } | null>;
}
export interface CanvasNodeData extends Record<string, unknown> {
  source: CanvasSource;
  title: string;
  subtitle: string;
  label: string;
  revision: number;
  layoutState: 'auto' | 'manual' | 'locked';
  width: number;
  height: number;
  collapsed: boolean;
  color: string | null;
  groupId: string | null;
  zIndex: number;
}
export type CanvasFlowNode = Node<CanvasNodeData>;
export const initialViewport: CanvasViewport = { x: 0, y: 0, zoom: 1 };
export function invalidateLoadSequence(sequence: { current: number }, startedAt: number) {
  sequence.current = Math.max(sequence.current, startedAt) + 1;
}
export function asFlowNode(node: ExplorerCanvasNode, source: ExplorerSource | undefined): CanvasFlowNode {
  return {
    id: node.id,
    type: 'default',
    position: { x: node.x, y: node.y },
    width: node.width,
    height: node.height,
    selected: false,
    style: {
      width: node.width,
      minHeight: node.height,
      background: node.color ?? 'var(--panel)',
      borderColor: 'var(--border)',
      color: 'var(--text)',
      zIndex: node.zIndex,
    },
    data: {
      source: node.source,
      title: source?.title ?? '来源已删除',
      subtitle: source?.subtitle ?? node.source.sourceType,
      label: `${source?.title ?? '来源已删除'} · ${source?.subtitle ?? node.source.sourceType}`,
      revision: node.revision,
      layoutState: node.layoutState,
      width: node.width,
      height: node.height,
      collapsed: node.collapsed,
      color: node.color,
      groupId: node.groupId,
      zIndex: node.zIndex,
    },
  };
}
