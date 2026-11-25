import { useCallback, useEffect, useState } from 'react';
import type { ExplorerHistoryEntry, HistoryScopeType } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';

export type ExplorerHistoryPort = Pick<ExplorerRepository, 'listHistory' | 'applyHistory'>;

export function useExplorerHistory(repository: ExplorerHistoryPort, projectId: string | null | undefined, scopeType: HistoryScopeType, scopeId: string | null) {
  const [undoEntries, setUndoEntries] = useState<ExplorerHistoryEntry[]>([]);
  const [redoEntries, setRedoEntries] = useState<ExplorerHistoryEntry[]>([]);
  const refresh = useCallback(async () => {
    if (projectId === undefined || (scopeType === 'canvas' && !scopeId)) { setUndoEntries([]); setRedoEntries([]); return; }
    // tauri-sql serializes access to the WebView database connection. Keeping
    // the two reads ordered avoids competing IPC requests while a view is
    // being mounted or unmounted (notably during the mind-map switch).
    const undo = await repository.listHistory(projectId, scopeType, scopeId, 'undo');
    const redo = await repository.listHistory(projectId, scopeType, scopeId, 'redo');
    setUndoEntries(undo);
    setRedoEntries(redo);
  }, [repository, projectId, scopeType, scopeId]);
  useEffect(() => {
    // Let a newly mounted WebView finish its first paint before issuing the
    // history IPC reads. This keeps view switching responsive on WebView2,
    // where an immediate tauri-sql call can starve the first DOM probe.
    const timer = window.setTimeout(() => {
      void refresh().catch(() => { setUndoEntries([]); setRedoEntries([]); });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  const apply = useCallback(async (direction: 'undo' | 'redo') => {
    if (projectId === undefined || (scopeType === 'canvas' && !scopeId)) return null;
    const result = await repository.applyHistory(projectId, scopeType, scopeId, direction);
    await refresh();
    return result;
  }, [repository, projectId, scopeType, scopeId, refresh]);
  return { undoEntries, redoEntries, refresh, apply };
}
