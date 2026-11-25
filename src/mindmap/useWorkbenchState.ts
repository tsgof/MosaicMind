import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { markdownSettings } from '../editor/markdownSettings';
import { type CanvasControls } from './Canvas';
import { type ExportSnapshot } from './ExportPreview';
import { MindmapClipboard, SystemMindmapClipboard, type ClipboardPastePlan } from './clipboard';
import { desktopClipboard } from './desktopClipboard';
import { type MindmapDocument } from './domain';
import { type Artifact, type ExportFormat } from './export';
import { textTarget } from './keyboard';
import './mindmap.css';
import type { MapList, MapSummary } from './repository';
import { type MindmapWorkbenchProps } from './workbenchTypes';
export function useWorkbenchState({
  workspace,
  projectId,
  visible = false,
}: Pick<MindmapWorkbenchProps, 'workspace' | 'projectId' | 'visible'>) {
  const mapSearch = useStore(workspace.search.store);
  const searchReturn = useRef<HTMLElement | null>(null);
  const searchSelection = useRef<[number | null, number | null, 'forward' | 'backward' | 'none' | null] | null>(null);
  const previousSearch = useRef(mapSearch);
  useEffect(() => {
    const old = previousSearch.current;
    previousSearch.current = mapSearch;
    if (
      !old.open ||
      mapSearch.open ||
      workspace.get()?.sessionId !== old.sessionId ||
      workspace.store.getState().closing
    )
      return;
    // Never steal focus from an unrelated editing control or a modal.
    if (document.querySelector('dialog[open]')) return;
    const target = searchReturn.current;
    if (
      textTarget(document.activeElement) &&
      document.activeElement !== target &&
      !document.activeElement?.closest('.map-search')
    )
      return;
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
      const range = searchSelection.current;
      if (
        range && range[0] !== null && range[1] !== null &&
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.selectionStart !== null
      )
        target.setSelectionRange(range[0], range[1], range[2] ?? undefined);
    }
  }, [mapSearch, workspace]);
  const state = useStore(workspace.store),
    s = state.activeId ? state.sessions[state.activeId] : undefined,
    d = s?.document;
  const [query, setQuery] = useState(''),
    [trash, setTrash] = useState(false),
    [recent, setRecent] = useState(false),
    [offset, setOffset] = useState(0),
    [list, setList] = useState<MapList>({ items: [], more: false }),
    [loading, setLoading] = useState(false),
    [listError, setListError] = useState(''),
    [folded, setFolded] = useState(() => innerWidth < 1050);
  const [relationSource, setRelationSource] = useState<string | null>(null),
    [deleteTarget, setDeleteTarget] = useState<{
      mapId: string;
      sessionId: string;
      version: number;
      ids: string[];
      promote: boolean;
      count: number;
      relationships: number;
    } | null>(null),
    [trashTarget, setTrashTarget] = useState<MapSummary | null>(null);
  const [rename, setRename] = useState<{ id: string; text: string } | null>(null),
    [importing, setImporting] = useState<{
      document: MindmapDocument;
      name: string;
      projectId: string | null;
      projectName: string;
    } | null>(null),
    [exporting, setExporting] = useState<{
      id: string;
      exchange: object | null;
      artifact: Artifact | null;
      format: ExportFormat;
      path: string | null;
      phase: string;
      previews: string[];
      summary: string;
      warnings: string[];
    } | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [menu, setMenu] = useState<{ x: number; y: number } | null>(null),
    [layoutTime, setLayoutTime] = useState(''),
    [shortcutHelp, setShortcutHelp] = useState(false),
    [pastePreview, setPastePreview] = useState<ClipboardPastePlan | null>(null),
    [clipboardBusy, setClipboardBusy] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mosaicmap');
  const [exportPreview, setExportPreview] = useState<ExportSnapshot | null>(null);
  const [canvas, setCanvas] = useState<CanvasControls | null>(null),
    clipboard = useRef(new MindmapClipboard()),
    systemClipboard = useRef(new SystemMindmapClipboard(desktopClipboard)),
    clipboardRunning = useRef(false),
    clipboardSequence = useRef<object>({}),
    compositionEpoch = useRef(0),
    composing = useRef(false),
    busy = useRef(false),
    searchRef = useRef<HTMLInputElement>(null),
    focusSearch = useRef(false),
    nameRef = useRef<HTMLInputElement>(null),
    menuReturnRef = useRef<HTMLElement | null>(null);
  const setControls = useCallback((value: CanvasControls | null) => setCanvas(value), []),
    onLayout = useCallback((value: string) => setLayoutTime(value), []);
  useEffect(() => {
    if (!folded && focusSearch.current) {
      focusSearch.current = false;
      searchRef.current?.focus();
    }
  }, [folded]);
  const previousActive = useRef(state.activeId);
  useEffect(() => {
    const current = workspace.get();
    if (!visible || !current || current.edit || !workspace.canEdit() || document.querySelector('dialog[open]')) return;
    // Entry is a fallback; navigation may already have selected a specific topic.
    if (!current.view.selection.length) workspace.select([current.document.rootId]);
    workspace.mode(true);
    if (markdownSettings.getState().value.tabMovesFocus)
      void markdownSettings.getState().change({ tabMovesFocus: false });
    const selector = current.view.outline ? '[role="tree"]' : '.map-canvas';
    document.querySelector<HTMLElement>(`.map-host:not([hidden]) ${selector}`)?.focus({ preventScroll: true });
  }, [visible, state.activeId, workspace]);
  useEffect(() => {
    const previous = previousActive.current;
    previousActive.current = state.activeId;
    if (previous && !state.activeId)
      requestAnimationFrame(() => {
        if (document.querySelector('dialog[open]')) return;
        document.querySelector<HTMLElement>('.map-empty button')?.focus({ preventScroll: true });
      });
  }, [state.activeId]);
  useEffect(() => {
    const narrow = matchMedia('(max-width: 1050px)');
    const resize = () => {
      if (!narrow.matches) return;
      setFolded(true);
      workspace.view({ inspector: false });
    };
    narrow.addEventListener('change', resize);
    return () => narrow.removeEventListener('change', resize);
  }, [workspace]);
  useEffect(() => {
    workspace.blockers.set(
      'file-task',
      async () => !exportPreview && !exporting && !busy.current && !clipboardRunning.current && !pastePreview,
    );
    return () => {
      workspace.blockers.delete('file-task');
    };
  }, [workspace, exporting, pastePreview, exportPreview]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setListError('');
    void workspace.repository
      .list(projectId, query, trash, offset, recent)
      .then((result) => {
        if (alive) setList(result);
      })
      .catch((e) => {
        if (alive) setListError(String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [workspace, projectId, query, trash, offset, recent, state.listVersion]);
  useEffect(() => {
    setOffset(0);
  }, [projectId, query, trash, recent]);
  useEffect(() => {
    setRelationSource(null);
    setMenu(null);
  }, [state.activeId]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (
        Object.values(workspace.store.getState().sessions).some((s) => s.phase !== 'saved' || s.edit || s.pending) ||
        exporting ||
        exportPreview ||
        clipboardRunning.current ||
        pastePreview
      ) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [workspace, exporting, pastePreview, exportPreview]);
  useEffect(() => {
    clipboardSequence.current = {};
    setPastePreview(null);
    return () => {
      clipboardSequence.current = {};
    };
  }, [state.activeId]);
  const runClipboard = async (label: string, operation: (current: () => boolean) => Promise<void>) => {
    if (clipboardRunning.current) return;
    clipboardRunning.current = true;
    const sequence = {};
    clipboardSequence.current = sequence;
    const current = () => sequence === clipboardSequence.current;
    setClipboardBusy(label);
    setError('');
    try {
      await operation(current);
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : String(e));
    } finally {
      clipboardRunning.current = false;
      setClipboardBusy(null);
    }
  };
  const runAsync = async (operation: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      await operation();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  };
  const selectedIds = new Set(s?.view.selection);
  const selected = d?.topics.filter((t) => selectedIds.has(t.id)) ?? [],
    first = selected[0],
    writable = !!s && !s.deletedAt && !s.composing && !state.closing && !s.edit;

  return {
    mapSearch,
    searchReturn,
    searchSelection,
    previousSearch,
    state,
    s,
    d,
    query,
    setQuery,
    trash,
    setTrash,
    recent,
    setRecent,
    offset,
    setOffset,
    list,
    setList,
    loading,
    setLoading,
    listError,
    setListError,
    folded,
    setFolded,
    relationSource,
    setRelationSource,
    deleteTarget,
    setDeleteTarget,
    trashTarget,
    setTrashTarget,
    rename,
    setRename,
    importing,
    setImporting,
    exporting,
    setExporting,
    error,
    setError,
    notice,
    setNotice,
    menu,
    setMenu,
    layoutTime,
    setLayoutTime,
    shortcutHelp,
    setShortcutHelp,
    pastePreview,
    setPastePreview,
    clipboardBusy,
    setClipboardBusy,
    exportFormat,
    setExportFormat,
    exportPreview,
    setExportPreview,
    canvas,
    setCanvas,
    clipboard,
    systemClipboard,
    clipboardRunning,
    clipboardSequence,
    compositionEpoch,
    composing,
    busy,
    searchRef,
    focusSearch,
    nameRef,
    menuReturnRef,
    setControls,
    onLayout,
    previousActive,
    runClipboard,
    runAsync,
    selectedIds,
    selected,
    first,
    writable,
  };
}
