import { useEffect, useState } from 'react';
import type { NoteCursor, NotePage } from '../domain/organization';
import type { WorkspaceStore } from '../state/workspace';

export function mergeLibraryPage(prior: NotePage | null, next: NotePage, cursor: NoteCursor | null): NotePage {
  const items = cursor ? (prior?.items ?? []) : [];
  const seen = new Set(items.map((note) => note.id));
  return { items: [...items, ...next.items.filter((note) => !seen.has(note.id))], nextCursor: next.nextCursor };
}

export function useLibraryBranch(
  store: WorkspaceStore,
  projectId: string | null,
  folderId: string | null,
  revision: number,
) {
  const [page, setPage] = useState<NotePage | null>(null);
  const [failure, setFailure] = useState<{ cursor: NoteCursor | null } | null>(null);
  const [settledRevision, setSettledRevision] = useState<number | null>(null);
  const [request, setRequest] = useState<{ cursor: NoteCursor | null } | null>(null);
  const refreshing = settledRevision !== revision;
  useEffect(() => {
    if (!refreshing && !request) return;
    const cursor = refreshing ? null : (request?.cursor ?? null);
    let current = true;
    void store
      .getState()
      .listDocuments({ query: '', view: 'notes', projectId, folderId }, cursor)
      .then(
        (next) => {
          if (current) {
            setFailure(null);
            setPage((prior) => mergeLibraryPage(prior, next, cursor));
          }
        },
        () => {
          if (current) setFailure({ cursor });
        },
      )
      .finally(() => {
        if (current) {
          setRequest(null);
          setSettledRevision(revision);
        }
      });
    return () => {
      current = false;
    };
  }, [store, projectId, folderId, request, refreshing, revision]);
  return {
    page,
    failure: failure !== null && !refreshing,
    loading: refreshing || request !== null,
    more: () => {
      if (refreshing || request) return;
      setFailure(null);
      setRequest({ cursor: failure ? failure.cursor : page?.nextCursor ?? null });
    },
  };
}
