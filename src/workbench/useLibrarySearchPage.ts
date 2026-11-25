import { useLayoutEffect, useRef, useState } from 'react';
import type { NoteCursor, NoteListFilter, NotePage } from '../domain/organization';
import type { WorkspaceStore } from '../state/workspace';
import { mergeLibraryPage } from './useLibraryBranch';

type SearchPage = { page: NotePage | null; loading: boolean; error: string | null };
const empty: SearchPage = { page: null, loading: false, error: null };

export function useLibrarySearchPage(store: WorkspaceStore, filter: NoteListFilter, suspended: boolean) {
  const { projectId, view, favoritesOnly = false, query } = filter;
  const [result, setResult] = useState<SearchPage>(empty);
  const read = useRef<(cursor: NoteCursor | null) => void>(() => {});

  useLayoutEffect(() => {
    if (suspended && query) return;
    setResult(empty);
    if (projectId === undefined || !query) return;
    const scope = { projectId, view, favoritesOnly, query };
    let request = 0;
    let invalidated = false;
    const start = (cursor: NoteCursor | null, delay = 0) => {
      const id = ++request;
      setResult(prior => ({ page: cursor ? prior.page : null, loading: true, error: null }));
      return setTimeout(() => {
        void store.getState().listDocuments(scope, cursor).then(
          next => {
            if (id === request) setResult(prior => ({ page: mergeLibraryPage(prior.page, next, cursor), loading: false, error: null }));
          },
          () => {
            if (id === request) setResult(prior => ({ ...prior, loading: false, error: '文档搜索失败，请重试。' }));
          },
        );
      }, delay);
    };
    let timer = start(null, 180);
    read.current = cursor => { clearTimeout(timer); timer = start(cursor); };
    const unsubscribe = store.subscribe((state, previous) => {
      if (invalidated) return;
      if (state.projectId !== projectId || state.view !== view ||
          state.favoritesOnly !== favoritesOnly || state.closing) {
        clearTimeout(timer);
        ++request;
        invalidated = true;
        read.current = () => {};
      } else if (previous.loading && !state.loading && !state.listError) {
        clearTimeout(timer);
        timer = start(null, 180);
      }
    });
    return () => {
      clearTimeout(timer);
      ++request;
      read.current = () => {};
      unsubscribe();
    };
  }, [store, projectId, view, favoritesOnly, query, suspended]);

  const cursor = result.page?.nextCursor ?? null;
  return {
    notes: result.page?.items ?? [],
    nextCursor: cursor,
    loading: result.loading && !result.page,
    loadingMore: result.loading && !!result.page,
    listError: result.error,
    more: () => { if (!suspended && !result.loading) read.current(cursor); },
  };
}
