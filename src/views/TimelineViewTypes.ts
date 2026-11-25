import type { ExplorerEntity, ExplorerTimelineEvent } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

import type { ExplorerHistoryPort } from '../state/useExplorerHistory';

export type TimelineQueryPort = Pick<ExplorerRepository, 'listTimelineEvents' | 'listEntities' | 'listCanvasSources'>;
export type TimelineRepositoryPort = TimelineQueryPort & ExplorerHistoryPort & Pick<ExplorerRepository,
  'createTimelineEvent' | 'updateTimelineEventDate' | 'getEvidence'
>;

export interface TimelineViewProps {
  projectId: string | null | undefined;
  repository: TimelineRepositoryPort;
  onEntitySelect(entity: ExplorerEntity): void;
  onOpenNote?(noteId: string): void;
  onSelectAsset?(assetId: string): void;
  onEventSelect?(event: ExplorerTimelineEvent): void;
}
