import { createContext } from 'react';
import type {
  ExplorerEntity,
  ExplorerRelation,
  ExplorerTimelineEvent,
  NodeLayoutState,
  ViewKind,
} from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { ViewWorkspaceStore } from '../state/viewWorkspace';
export interface KnowledgeViewsProps {
  view: ViewKind;
  projectId: string | null | undefined;
  repository: ExplorerRepository;
  store: ViewWorkspaceStore;
  onEntitySelect(entity: ExplorerEntity): void;
  onRelationSelect(relation: ExplorerRelation): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
  onCreateNote?(): Promise<{ id: string } | null>;
}
export interface MindMapNodeData extends Record<string, unknown> {
  entity: ExplorerEntity;
  onChoose(entity: ExplorerEntity): void;
  onCreateChild(entity: ExplorerEntity): void;
  onCreateSibling(entity: ExplorerEntity): void;
  onRename(entity: ExplorerEntity, name: string): void;
  onDelete(entity: ExplorerEntity): void;
  editing: boolean;
  onEditing(id: string | null): void;
  layoutState: NodeLayoutState;
  revision: number;
}
export const structureModeContext = createContext<{ active: boolean; setActive(active: boolean): void }>({
  active: false,
  setActive: () => {},
});
