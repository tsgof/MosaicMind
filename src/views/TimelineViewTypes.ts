import type { ExplorerEntity, ExplorerTimelineEvent } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

export interface TimelineViewProps {
  projectId: string | null | undefined;
  repository: ExplorerRepository;
  onEntitySelect(entity: ExplorerEntity): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
}
