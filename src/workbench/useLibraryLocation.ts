import { useLayoutEffect, useRef, useState } from 'react';
import type { NoteCursor, NotePage } from '../domain/organization';
import type { WorkspaceStore } from '../state/workspace';
import { LibraryLocationError, locateLibraryDocument, type LibraryLocation } from './libraryLocation';
import { mergeLibraryPage } from './useLibraryBranch';

type Destination = { projectId: string | null; noteId: string };

export function useLibraryLocation(store: WorkspaceStore, treeMode: boolean, searchQuery: string, exitSearch: () => void) {
  const [location, setLocation] = useState<LibraryLocation | null>(null);
  const [page, setPage] = useState<NotePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [branchError, setBranchError] = useState(false);
  const generation = useRef(0);
  const locating = useRef(false);
  const destination = useRef<Destination | null>(null);
  const clear = () => {
    ++generation.current;
    destination.current = null;
    locating.current = false;
    setLocation(null);
    setPage(null);
    setLoading(false);
    setError('');
    setBranchError(false);
  };
  useLayoutEffect(() => {
    const counter = generation;
    const unsubscribe = store.subscribe((state, previous) => {
      if (
        state.projectId !== previous.projectId ||
        state.view !== previous.view ||
        state.favoritesOnly !== previous.favoritesOnly || state.closing
      )
        clear();
    });
    return () => {
      ++counter.current;
      unsubscribe();
    };
  }, [store]);

  useLayoutEffect(() => {
    if (locating.current) {
      ++generation.current;
      locating.current = false;
      destination.current = null;
      setLoading(false);
    }
    setError('');
  }, [searchQuery]);

  const readBranch = async (target: LibraryLocation, cursor: NoteCursor | null, request: number) => {
    setBranchError(false);
    try {
      const next = await store
        .getState()
        .listDocuments({ query: '', view: 'notes', projectId: target.projectId, folderId: target.folderId }, cursor);
      if (request !== generation.current) return;
      setPage((prior) => mergeLibraryPage(prior, next, cursor));
    } catch {
      if (request === generation.current) setBranchError(true);
    } finally {
      if (request === generation.current) setLoading(false);
    }
  };

  const locate = async (target: Destination) => {
    const state = store.getState();
    if (state.projectId !== target.projectId || state.view !== 'notes' || state.session?.composing || state.closing)
      return;
    const request = ++generation.current;
    destination.current = target;
    locating.current = true;
    setLocation(null);
    setPage(null);
    setError('');
    setBranchError(false);
    setLoading(true);
    try {
      const found = await locateLibraryDocument(state, target.projectId, target.noteId);
      if (request !== generation.current) return;
      locating.current = false;
      exitSearch();
      setLocation(found);
      if (treeMode) setLoading(false);
      else await readBranch(found, null, request);
    } catch (cause) {
      if (request === generation.current) {
        locating.current = false;
        setError(cause instanceof LibraryLocationError ? cause.message : '定位失败，请重试。');
        setLoading(false);
      }
    }
  };
  return {
    location,
    page,
    loading,
    error,
    branchError,
    locate,
    clear,
    retry: () => {
      if (destination.current) void locate(destination.current);
    },
    more: () => {
      if (!location || loading || (page && !page.nextCursor)) return;
      setLoading(true);
      void readBranch(location, page?.nextCursor ?? null, generation.current);
    },
  };
}
