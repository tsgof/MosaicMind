import { MapSearch } from './MapSearch';
import { VersionHistoryPanel } from './VersionHistoryPanel';
import { browserStyleEnvironment } from './styles';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowDownUp,
  ChevronDown,
  Circle,
  Copy,
  Download,
  GitBranch,
  Link2,
  List,
  Maximize2,
  MessageSquare,
  Minus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { CommandMenu, type MenuEntry } from '../workbench/CommandMenu';
import { commandContext } from '../workbench/commands';
import type { WorkspaceStore } from '../state/workspace';
import { markdownSettings } from '../editor/markdownSettings';
import {
  descendants,
  importDocument,
  newDocument,
  applyCommand,
  uid,
  type MindmapDocument,
  type Relationship,
} from './domain';
import type { MapList, MapSummary } from './repository';
import { Canvas, type CanvasControls } from './Canvas';
import { Inspector } from './Inspector';
import { Outline } from './Outline';
import {
  protectedKey,
  shortcutTarget,
  textTarget,
  shortcuts,
  structureMove,
  outlineNavigation,
  canvasNavigation,
  type StructureAction,
} from './keyboard';
import { MindmapClipboard, SystemMindmapClipboard, type ClipboardPastePlan } from './clipboard';
import { desktopClipboard } from './desktopClipboard';
import { branchPreview } from './outlineText';
import type { MindmapWorkspace } from './workspace';
import './mindmap.css';
import { type Artifact, type ExportFormat, type GeneratedExport } from './export';
import { ExportPreview, type ExportSnapshot } from './ExportPreview';

const phaseLabels = {
  saved: '已保存在本机',
  dirty: '等待自动保存',
  saving: '正在保存',
  unknown: '保存结果未知 · 核实原请求',
  conflict: '版本冲突 · 草稿保留',
  error: '保存失败 · 草稿保留',
  recoveryHold: '恢复待确认 · 自动保存已暂停',
};
type Action =
  | 'undo'
  | 'redo'
  | 'child'
  | 'sibling'
  | 'free'
  | 'relationship'
  | 'collapse'
  | 'note'
  | 'edit'
  | 'delete'
  | 'promote'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'copyMarkdown'
  | 'copyInternal'
  | 'pasteInternal'
  | StructureAction;
export function MindmapWorkbench({
  workspace,
  noteStore,
  projectId,
  projectName,
  visible = false,
}: {
  workspace: MindmapWorkspace;
  noteStore: WorkspaceStore;
  projectId: string | null;
  projectName: string;
  visible?: boolean;
}) {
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
      if (range && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement))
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
    workspace.select([current.document.rootId]);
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
  const can = (action: Action): true | string => {
    if (!s || !d) return '请先打开导图';
    if (s.composing || composing.current) return '请先完成候选输入';
    if (clipboardRunning.current) return '正在读写系统剪贴板，请稍候';
    if (['copy', 'copyMarkdown', 'copyInternal'].includes(action))
      return selected.length && !s.edit ? true : '请先选择主题并确认文字';
    if (!writable) return s.composing ? '请先完成候选输入' : s.edit ? '请先确认当前主题文字' : '当前导图只读或正在关闭';
    if (action === 'undo') return s.history.length ? true : '没有可撤销操作';
    if (action === 'redo') return s.future.length ? true : '没有可重做操作';
    if (action === 'free') return true;
    if (!first && action !== 'paste') return '请先选择主题';
    if (action === 'paste') return selected.length === 1 ? true : '请选择一个粘贴父主题';
    if (action === 'pasteInternal')
      return selected.length === 1 ? clipboard.current.canPaste(s, first?.id) : '请选择一个粘贴父主题';
    if (['levelUp', 'levelDown', 'moveUp', 'moveDown'].includes(action))
      return structureMove(d, s.view.selection, action as StructureAction)
        ? true
        : '请选择可移动的连续同级分支；中心主题不能升降级或排序';
    if (['delete', 'promote', 'cut'].includes(action) && selected.some((t) => t.id === d.rootId))
      return '中心主题不能通过主题删除命令移除';
    return true;
  };
  const execute = (action: Action) => {
    const reason = can(action);
    if (reason !== true) {
      setNotice(reason);
      return;
    }
    if (!s || !d) return;
    if (action === 'undo' || action === 'redo') {
      workspace.history(action === 'redo');
      return;
    }
    if (action === 'copyInternal') {
      const branch = clipboard.current.copy(d, s.view.selection);
      setNotice(
        `已复制应用内分支（不写系统剪贴板）；${branch.omittedRelationships} 条跨分支关系不会迁移。请使用“粘贴应用内分支”。`,
      );
      return;
    }
    if (action === 'pasteInternal') {
      if (clipboard.current.paste(workspace, first!.id)) setNotice('已粘贴应用内分支，可在当前图撤销。');
      return;
    }
    if (action === 'copy' || action === 'copyMarkdown' || action === 'cut') {
      void runClipboard('正在写入系统剪贴板…', async (current) => {
        const branch = await systemClipboard.current.write(
          s,
          action === 'copyMarkdown' ? 'markdown' : 'plain',
          action === 'cut',
        );
        if (!current()) return;
        clipboard.current.copy(s.document, s.view.selection);
        const omitted = branch.omittedRelationships
          ? ` ${branch.omittedRelationships} 条跨分支关系在复制时不会迁移（同图移动会保留合法关系）。`
          : '';
        setNotice(
          (action === 'cut'
            ? '已标记剪切并写入系统文本；粘贴前源分支保留。同图粘贴一次移动；跨图需确认复制并保留源图。'
            : action === 'copyMarkdown'
              ? '已复制 Markdown 列表到系统剪贴板；匹配本次标记时仍可粘贴完整内部结构。'
              : '已复制缩进文本到系统剪贴板；匹配本次标记时保留分支样式和内部关系。') + omitted,
        );
      });
      return;
    }
    if (action === 'paste') {
      void runClipboard('正在读取系统剪贴板…', async (current) => {
        const plan = await systemClipboard.current.prepare(workspace, first!.id);
        if (!current() || composing.current) return;
        if (plan.kind === 'text' || plan.kind === 'crossCopy') setPastePreview(plan);
        else {
          plan.commit(workspace);
          setNotice(
            plan.kind === 'move'
              ? '已移动剪切分支；在当前图一次撤销恢复。'
              : `已粘贴完整分支；在当前图一次撤销。${plan.branch.omittedRelationships ? ` ${plan.branch.omittedRelationships} 条跨分支关系未复制。` : ''}`,
          );
        }
      });
      return;
    }
    if (['levelUp', 'levelDown', 'moveUp', 'moveDown'].includes(action)) {
      const command = structureMove(d, s.view.selection, action as StructureAction);
      if (command) workspace.command(command);
      return;
    }
    if (action === 'child' || action === 'sibling') {
      workspace.addRelative(action);
      return;
    }
    if (action === 'free') {
      const before = new Set(d.topics.map((t) => t.id));
      const cmd = {
        type: 'add' as const,
        parentId: null,
        position: {
          x: -(s.view.viewport.x - 200) / s.view.viewport.zoom,
          y: -(s.view.viewport.y - 200) / s.view.viewport.zoom,
        },
      };
      if (workspace.command(cmd)) {
        const topic = workspace.get()!.document.topics.find((t) => !before.has(t.id))!;
        workspace.select([topic.id]);
        workspace.beginEdit(topic.id);
      }
      return;
    }
    if (action === 'edit') {
      workspace.beginEdit(first!.id);
      return;
    }
    if (action === 'collapse') {
      workspace.command({ type: 'topics', ids: selected.map((t) => t.id), patch: { collapsed: !first!.collapsed } });
      return;
    }
    if (action === 'relationship') {
      setRelationSource(first!.id);
      return;
    }
    if (action === 'note') {
      workspace.view({ inspector: true });
      requestAnimationFrame(() => document.getElementById('map-note')?.focus());
      return;
    }
    const ids = selected.map((t) => t.id),
      deleted = action === 'promote' ? new Set(ids) : descendants(d, ids);
    setDeleteTarget({
      mapId: d.id,
      sessionId: s.sessionId,
      version: s.version,
      ids,
      promote: action === 'promote',
      count: deleted.size,
      relationships:
        d.relationships.length -
        applyCommand(d, { type: 'delete', ids, promote: action === 'promote' }).relationships.length,
    });
  };
  const selectTopic = (id: string, multiple: boolean) => {
    if (s?.endpointEdit) {
      workspace.previewEndpoint(id, s.endpointEdit);
      return;
    }
    if (relationSource && d) {
      const relationship: Relationship = {
        id: uid(),
        mapId: d.id,
        sourceId: relationSource,
        targetId: id,
        label: '',
        direction: 'forward',
        line: 'dashed',
        color: '#9a83af',
      };
      if (workspace.command({ type: 'relationship', relationship })) {
        setRelationSource(null);
        workspace.select([], relationship.id);
      }
      return;
    }
    if (s?.edit) {
      if (!workspace.finishEdit(true)) return;
    }
    const ids = workspace.get()?.view.selection ?? [];
    workspace.select(multiple ? (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]) : [id]);
  };
  const toggleStructureMode = () => {
    const enabled = !workspace.get()?.operationMode;
    if (enabled && markdownSettings.getState().value.tabMovesFocus)
      void markdownSettings.getState().change({ tabMovesFocus: false });
    workspace.mode(enabled);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // FileWorkbench also listens on window. Never let a blocked map shortcut
    // fall through and create/open/save/close an unrelated note.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && ['n', 'o', 's', 'w'].includes(e.key.toLowerCase()))
      e.stopPropagation();
    if (s && workspace.get()?.sessionId !== s.sessionId) return;
    if (
      protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, !!s?.composing || composing.current) ||
      !shortcutTarget(e.target)
    )
      return;
    if (e.key === 'Escape' && s?.endpointEdit) {
      e.preventDefault();
      e.stopPropagation();
      workspace.cancelEndpoint();
      return;
    }
    if (e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      setShortcutHelp(true);
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    let action: Action | null = null;
    if (ctrl && !e.altKey && (!e.shiftKey || key === 'z')) {
      if (key === 's') {
        e.preventDefault();
        e.stopPropagation();
        void workspace.save();
        return;
      }
      if (key === 'n') {
        e.preventDefault();
        e.stopPropagation();
        void runAsync(() => workspace.create(projectId));
        return;
      }
      if (key === 'o') {
        e.preventDefault();
        e.stopPropagation();
        if (folded) {
          focusSearch.current = true;
          setFolded(false);
        } else searchRef.current?.focus();
        return;
      }
      if (key === 'w') {
        e.preventDefault();
        e.stopPropagation();
        void workspace.close();
        return;
      }
      action =
        key === 'z'
          ? e.shiftKey
            ? 'redo'
            : 'undo'
          : key === 'y'
            ? 'redo'
            : key === 'c'
              ? 'copy'
              : key === 'x'
                ? 'cut'
                : key === 'v'
                  ? 'paste'
                  : null;
    }
    if (!ctrl && !e.altKey && e.key === 'Tab') {
      if (s?.operationMode && !markdownSettings.getState().value.tabMovesFocus) {
        e.preventDefault();
        e.stopPropagation();
        action = e.shiftKey ? 'levelUp' : s.view.outline ? 'levelDown' : 'child';
      } else return;
    }
    if (!ctrl && e.altKey && e.shiftKey) {
      action =
        (
          { ArrowLeft: 'levelUp', ArrowRight: 'levelDown', ArrowUp: 'moveUp', ArrowDown: 'moveDown' } as Record<
            string,
            StructureAction
          >
        )[e.key] ?? null;
    }
    if (!ctrl && !e.altKey && !e.shiftKey) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setRelationSource(null);
        setMenu(null);
        workspace.mode(false);
        return;
      }
      if (e.key === 'F2') action = 'edit';
      if (e.key === 'Delete') {
        if (s?.relationId) {
          e.preventDefault();
          workspace.command({ type: 'deleteRelationship', id: s.relationId });
          return;
        }
        action = 'delete';
      }
      if (e.key === 'Insert') action = 'child';
      if (e.key === 'Enter') action = 'sibling';
      if ((e.key.startsWith('Arrow') || (s?.view.outline && ['Home', 'End'].includes(e.key))) && d && s) {
        const navigation = s.view.outline
          ? outlineNavigation(d, s.view.selection, e.key, s.navigationCollapsed)
          : canvas?.mapId === d.id
            ? canvasNavigation(d, s.view.selection, e.key, canvas.positions)
            : null;
        e.preventDefault();
        e.stopPropagation();
        if (navigation) {
          if (navigation.fold) workspace.navigationFold(navigation.fold.id, navigation.fold.collapsed);
          workspace.select([navigation.id]);
        }
        return;
      }
    }

    if (action) {
      e.preventDefault();
      e.stopPropagation();
      execute(action);
    }
  };
  const button = (action: Action, label: string, icon: React.ReactNode, primary = false) => (
    <button
      type="button"
      className={primary ? 'map-primary' : ''}
      disabled={can(action) !== true}
      title={
        can(action) === true ? `${label}${shortcuts[action] ? ` · ${shortcuts[action]}` : ''}` : String(can(action))
      }
      aria-label={label}
      onClick={() => execute(action)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  const entries: MenuEntry[] = (
    [
      ['edit', '编辑主题'],
      ['child', '新增子主题'],
      ['sibling', '新增同级主题'],
      ['free', '新增自由主题'],
      ['relationship', '新建关系线'],
      ['collapse', '折叠 / 展开'],
      ['note', '编辑备注'],
      ['copy', '复制分支为缩进文本'],
      ['copyMarkdown', '复制分支为 Markdown 列表'],
      ['cut', '剪切分支'],
      ['paste', '粘贴系统剪贴板'],
      ['copyInternal', '复制分支（仅应用内）'],
      ['pasteInternal', '粘贴应用内分支（显式使用缓存）'],
      ['levelUp', '主题升级'],
      ['levelDown', '主题降级'],
      ['moveUp', '同级上移'],
      ['moveDown', '同级下移'],
      ['delete', '删除分支…'],
      ['promote', '删除本主题、提升子主题…'],
    ] as [Action, string][]
  ).map(([action, label]) => ({
    id: action,
    label,
    ...(shortcuts[action] ? { shortcut: shortcuts[action] } : {}),
    canExecute: () => can(action),
    execute: () => execute(action),
  }));
  const importFile = () =>
    runAsync(async () => {
      const value = await invoke<{ name: string; exchange: unknown } | null>('mindmap_pick_import');
      if (!value) return;
      const document = importDocument(value.exchange, projectId);
      setImporting({ document, name: value.name, projectId, projectName });
    });
  const stageExport = (job: NonNullable<typeof exporting>) =>
    runAsync(async () => {
      setExporting(job);
      try {
        const result = await invoke<{ path: string } | null>('mindmap_stage_export', {
          id: job.id,
          exchange: job.exchange,
          artifact: job.artifact,
        });
        if (!result) {
          setExporting(null);
          return;
        }
        setExporting({ ...job, path: result.path, phase: '完整校验通过，等待发布' });
      } catch (e) {
        setExporting({ ...job, phase: '暂存结果未确认，可用原快照重试' });
        throw e;
      }
    });
  const exportGenerated = (result: GeneratedExport) => {
    if (!exportPreview) return;
    setExportPreview(null);
    void stageExport({
      id: uid(),
      exchange: null,
      artifact: result.artifact,
      format: result.artifact.format,
      path: null,
      phase: '选择位置与暂存',
      previews: [],
      summary: result.summary,
      warnings: result.warnings,
    });
  };
  const focusSurface = () => {
    const current = workspace.get();
    if (!current || current.composing || document.querySelector('dialog[open]')) return;
    const selector = current.edit
      ? '[aria-label="编辑主题文字"]'
      : current.view.outline
        ? '[role="tree"]'
        : '.map-canvas';
    document.querySelector<HTMLElement>(`.map-workbench ${selector}`)?.focus({ preventScroll: true });
  };
  const finishOutlineEdit = (commit: boolean) => {
    if (workspace.finishEdit(commit)) requestAnimationFrame(focusSurface);
  };
  const startExport = () => {
    if (!s || s.composing || exporting || exportPreview) return;
    const snapshot = structuredClone(workspace.visible()!);
    if (exportFormat !== 'mosaicmap') {
      setExportPreview({
        document: snapshot,
        format: exportFormat,
        selection: [...s.view.selection],
        folds: { ...s.navigationCollapsed },
        theme: browserStyleEnvironment(),
      });
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.map-export-preview select')?.focus());
      return;
    }
    void stageExport({
      id: uid(),
      exchange: { format: 'mosaicmind-mindmap', formatVersion: 1, document: snapshot },
      artifact: null,
      format: 'mosaicmap',
      path: null,
      phase: '选择位置与暂存',
      previews: [],
      summary: '完整源文件：包含所有主题、折叠状态、关系及备注。',
      warnings: [],
    });
  };
  return (
    <section
      className="map-workbench"
      aria-label="独立思维导图工作台"
      onKeyDownCapture={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
        if (!s || (e.target as HTMLElement).closest('dialog,[role="dialog"]')) return;
        e.stopPropagation();
        if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, !!s.composing || composing.current)) return;
        e.preventDefault();
        if (!mapSearch.open) {
          const el = document.activeElement;
          searchReturn.current = el instanceof HTMLElement ? el : null;
          searchSelection.current =
            el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
              ? [el.selectionStart, el.selectionEnd, el.selectionDirection]
              : null;
          workspace.search.open();
        } else document.querySelector<HTMLInputElement>('[aria-label="图内搜索主题文字"]')?.focus();
      }}
      onKeyDown={onKey}
      onCompositionStartCapture={() => {
        compositionEpoch.current++;
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        const epoch = ++compositionEpoch.current;
        setTimeout(() => {
          if (compositionEpoch.current === epoch) composing.current = false;
        }, 0);
      }}
    >
      <header className="map-toolbar">
        <button
          type="button"
          disabled={!s || s.composing}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = document.activeElement;
            searchReturn.current =
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? el
                : document.querySelector<HTMLElement>('.map-canvas,[role="tree"]');
            searchSelection.current =
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? [el.selectionStart, el.selectionEnd, el.selectionDirection]
                : null;
            workspace.search.open();
          }}
        >
          图内搜索 (Ctrl+F)
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={folded ? '显示导图列表' : '隐藏导图列表'}
          onClick={() => setFolded((v) => !v)}
        >
          {folded ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
        <button
          type="button"
          className="map-document-title"
          title="重命名导图，名称与中心主题文字独立"
          disabled={!s || !!s.deletedAt || s.composing}
          onClick={() => s && setRename({ id: s.document.id, text: s.document.title })}
        >
          <GitBranch size={17} />
          <strong>{d?.title ?? '独立思维导图'}</strong>
          <ChevronDown size={12} />
        </button>
        <div className="map-toolbar-history">
          <button type="button" aria-label="导图版本历史" disabled={!s || s.composing || state.closing}
            onMouseDown={(e) => e.preventDefault()} onClick={() => void workspace.versions.open()}>历史</button>
          {button('undo', '撤销', <Undo2 size={16} />)}
          {button('redo', '重做', <Redo2 size={16} />)}
        </div>
        <div className="map-toolbar-main">
          {button('child', '子主题', <GitBranch size={16} />, true)}
          {button('sibling', '同级主题', <Plus size={16} />)}
          {button('free', '自由主题', <Circle size={15} />)}
          {button('relationship', '关系线', <Link2 size={16} />)}
          {button('collapse', '折叠 / 展开', <ArrowDownUp size={16} />)}
          {button('note', '备注', <MessageSquare size={16} />)}
        </div>
        {d && (
          <select
            aria-label="导图布局"
            disabled={!writable}
            value={d.layout}
            onChange={(e) =>
              workspace.command({ type: 'document', patch: { layout: e.target.value as MindmapDocument['layout'] } })
            }
          >
            <option value="bilateral">双向导图</option>
            <option value="right">右向逻辑树</option>
            <option value="free">自由布局</option>
          </select>
        )}
        <button
          type="button"
          disabled={!s || s.composing}
          aria-label={s?.view.outline ? '切换画布' : '切换大纲'}
          onClick={() => {
            if (s) {
              workspace.view({ outline: !s.view.outline });
              requestAnimationFrame(focusSurface);
            }
          }}
        >
          {s?.view.outline ? <GitBranch size={16} /> : <List size={16} />}
          <span>{s?.view.outline ? '画布' : '大纲'}</span>
        </button>
        <button
          type="button"
          className="icon-button"
          id="map-more-actions"
          aria-label="导图更多操作"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          aria-controls={menu ? 'map-command-popup' : undefined}
          onClick={(e) => {
            menuReturnRef.current = e.currentTarget;
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: Math.max(8, Math.min(r.right - 290, innerWidth - 300)), y: r.bottom + 4 });
          }}
        >
          <MoreHorizontal size={18} />
        </button>
        <div className="map-toolbar-files">
          <select
            aria-label="导出格式"
            value={exportFormat}
            disabled={!!exporting || !!exportPreview}
            title="图形格式先预览范围与版式；MosaicMap 始终保存完整源文件"
            onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
          >
            <option value="mosaicmap">MosaicMap 源文件</option>
            <option value="png">PNG 图片</option>
            <option value="jpeg">JPEG 图片</option>
            <option value="webp">WebP 图片</option>
            <option value="svg">SVG 矢量图</option>
            <option value="pdf">PDF 文档</option>
          </select>
          <button type="button" aria-label="导入" onClick={() => void importFile()}>
            <Upload size={15} />
            <span>导入</span>
          </button>
          <button
            type="button"
            aria-label="导出"
            disabled={!s || s.composing || !!exporting || !!exportPreview}
            onClick={() => void startExport()}
          >
            <Download size={15} />
            <span>导出</span>
          </button>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={!s}
          aria-label={s?.view.inspector ? '关闭导图属性栏' : '显示导图属性栏'}
          onClick={() => s && workspace.view({ inspector: !s.view.inspector })}
        >
          {s?.view.inspector ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
        </button>
      </header>
      <VersionHistoryPanel workspace={workspace} />
      {exportPreview && (
        <ExportPreview
          snapshot={exportPreview}
          onExport={exportGenerated}
          onClose={() => {
            setExportPreview(null);
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>('.map-toolbar [aria-label="导出"]')?.focus(),
            );
          }}
        />
      )}
      <div className="map-body" data-list={!folded} data-inspector={!!s?.view.inspector}>
        {!folded && (
          <aside className="map-library" aria-label="项目导图列表">
            <div className="map-library-heading">
              <span>独立导图</span>
              <button
                type="button"
                className="icon-button"
                aria-label="新建独立导图"
                disabled={busy.current || !!s?.composing}
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={17} />
              </button>
            </div>
            <p className="map-project-name" title={projectName}>
              {projectName}
            </p>
            <label className="search-field">
              <Search size={14} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="搜索导图"
                placeholder="搜索导图名称…"
              />
            </label>
            <div className="map-library-tabs">
              <button
                type="button"
                className={!trash && !recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(false);
                }}
              >
                全部
              </button>
              <button
                type="button"
                className={recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(true);
                }}
              >
                最近
              </button>
              <button
                type="button"
                className={trash ? 'active' : ''}
                onClick={() => {
                  setTrash(true);
                  setRecent(false);
                }}
              >
                <Trash2 size={13} />
                回收站
              </button>
            </div>
            {recent && (
              <button
                type="button"
                className="map-small-action"
                onClick={() =>
                  void runAsync(async () => {
                    await workspace.repository.clearRecent(projectId);
                    workspace.store.setState({ listVersion: state.listVersion + 1 });
                  })
                }
              >
                清空最近记录（保留导图）
              </button>
            )}
            {loading && <p role="status">读取列表…</p>}
            {listError && <p role="alert">{listError}</p>}
            <div className="map-library-items">
              {list.items.map((item) => (
                <div key={item.id} className={`map-library-row ${state.activeId === item.id ? 'active' : ''}`}>
                  <button type="button" onClick={() => void workspace.open(item.id)}>
                    <GitBranch size={15} />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {new Date(item.updatedAt).toLocaleDateString('zh-CN')} · v{item.revision}
                        {state.sessions[item.id]?.phase !== 'saved' && state.sessions[item.id] ? ' · 有草稿' : ''}
                      </small>
                    </span>
                  </button>
                  {trash ? (
                    <button
                      type="button"
                      className="map-small-action"
                      onClick={() => void runAsync(() => workspace.recycle(item.id, item.revision, true))}
                    >
                      恢复
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-button map-row-trash"
                      title={`删除 ${item.title}`}
                      aria-label={`删除导图 ${item.title}`}
                      onClick={() => setTrashTarget(structuredClone(item))}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!loading && !list.items.length && (
              <p className="muted-copy">{trash ? '回收站为空' : '当前范围暂无导图'}</p>
            )}
            <div className="map-pagination">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((n) => Math.max(0, n - 40))}
              >
                上一页
              </button>
              <span>{offset / 40 + 1}</span>
              <button type="button" disabled={!list.more || loading} onClick={() => setOffset((n) => n + 40)}>
                下一页
              </button>
            </div>
          </aside>
        )}
        <div className="map-stage">
          {mapSearch.open && s?.sessionId === mapSearch.sessionId && (
            <MapSearch key={s.sessionId} workspace={workspace} />
          )}
          {clipboardBusy && (
            <div className="map-message" role="status">
              {clipboardBusy}
            </div>
          )}
          {(error || state.error || s?.error) && (
            <div className="map-message" role="alert">
              {error || state.error || s?.error}
              <button
                type="button"
                aria-label="关闭导图错误提示"
                onClick={() => {
                  setError('');
                  workspace.store.setState({ error: null });
                }}
              >
                ×
              </button>
            </div>
          )}
          {notice && (
            <div className="map-message map-notice" role="status">
              {notice}
              <button type="button" aria-label="关闭导图操作提示" onClick={() => setNotice('')}>
                ×
              </button>
            </div>
          )}
          {state.recovered.length > 0 && (
            <div className="map-recovery-list" role="status">
              {state.recovered.length} 张导图有待处理恢复草稿。
              {state.recovered.map((id) => (
                <button type="button" key={id} onClick={() => void workspace.open(id)}>
                  {state.sessions[id]?.document.title}
                </button>
              ))}
            </div>
          )}
          {s && ['unknown', 'conflict', 'recoveryHold', 'error'].includes(s.phase) && (
            <div className="map-save-warning" role="status">
              <span>{phaseLabels[s.phase]}</span>
              {s.phase === 'unknown' || s.phase === 'error' ? (
                <button type="button" onClick={() => void workspace.save()}>
                  核实并重试原请求
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={s.phase === 'conflict'}
                    onClick={() => void runAsync(() => workspace.recover(d!.id, false))}
                  >
                    核实并恢复原图
                  </button>
                  <button type="button" onClick={() => void runAsync(() => workspace.recover(d!.id, true))}>
                    恢复为安全副本
                  </button>
                  <details>
                    <summary>查看基线 / 当前草稿差异</summary>
                    <p>
                      原基线 revision {s.revision} · 基线 {s.baseline.topics.length} 主题 /{' '}
                      {s.baseline.relationships.length} 关系 · 草稿 {d!.topics.length} 主题 / {d!.relationships.length}{' '}
                      关系
                    </p>
                    <pre>{JSON.stringify({ baseline: s.baseline, draft: workspace.visible() }, null, 2)}</pre>
                  </details>
                </>
              )}
            </div>
          )}
          {relationSource && (
            <div className="map-mode-banner">
              从“{d?.topics.find((t) => t.id === relationSource)?.text}”建立关系，请选择终点。
              <button type="button" onClick={() => setRelationSource(null)}>
                取消（Esc）
              </button>
            </div>
          )}
          {s?.deletedAt && (
            <div className="map-mode-banner">
              回收站导图，只读。
              <button type="button" onClick={() => void runAsync(() => workspace.recycle(d!.id, s.revision, true))}>
                恢复导图
              </button>
            </div>
          )}
          {d && s ? (
            <>
              <div className="map-content" hidden={s.view.outline}>
                <Canvas
                  key={s.sessionId}
                  workspace={workspace}
                  session={s}
                  relationshipSource={relationSource}
                  onTopic={selectTopic}
                  context={(x, y) => {
                    menuReturnRef.current = document.querySelector('.map-canvas');
                    setMenu({ x: Math.min(x, innerWidth - 300), y: Math.min(y, innerHeight - 150) });
                  }}
                  controls={setControls}
                  onLayout={onLayout}
                />
              </div>
              {s.view.outline && (
                <div className="map-content" data-map-keys tabIndex={0}>
                  <Outline document={d} workspace={workspace} />
                  {s.edit && (
                    <div className="map-outline-editor">
                      <label>
                        编辑主题文字
                        <input
                          autoFocus
                          aria-label="编辑主题文字"
                          key={s.edit.topicId}
                          value={s.edit.text}
                          maxLength={4096}
                          onChange={(e) => workspace.input(e.target.value)}
                          onCompositionStart={() => workspace.composition(true)}
                          onCompositionEnd={() => {
                            const epoch = compositionEpoch.current;
                            setTimeout(() => {
                              if (
                                compositionEpoch.current === epoch &&
                                workspace.get()?.sessionId === s.sessionId &&
                                workspace.get()?.edit?.topicId === s.edit?.topicId
                              )
                                workspace.composition(false);
                            }, 0);
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.repeat && e.key === 'Enter' && !s.composing && !e.nativeEvent.isComposing)
                              e.preventDefault();
                            if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, s.composing)) return;
                            if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
                              e.preventDefault();
                              workspace.addRelative('sibling', true);
                            }
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              finishOutlineEdit(false);
                            }
                          }}
                        />
                      </label>
                      <button type="button" disabled={s.composing} onClick={() => finishOutlineEdit(true)}>
                        确认
                      </button>
                      <button type="button" disabled={s.composing} onClick={() => finishOutlineEdit(false)}>
                        取消
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="map-empty">
              <GitBranch size={36} />
              <h2>独立思维导图</h2>
              <p>
                从一个中心主题开始，组织自己的想法。
                <br />
                无需创建或绑定笔记。
              </p>
              <button
                type="button"
                className="primary-button"
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={16} />
                新建未命名导图
              </button>
              <button type="button" onClick={() => void importFile()}>
                导入 .mosaicmap…
              </button>
              <button
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    let example = newDocument(projectId);
                    example.title = '项目规划示例';
                    example.topics[0]!.text = '项目规划';
                    for (const text of ['目标与范围', '设计与实现', '验证与交付']) {
                      example = applyCommand(example, { type: 'add', parentId: example.rootId });
                      example.topics.at(-1)!.text = text;
                    }
                    await workspace.create(projectId, example);
                  })
                }
              >
                使用项目规划示例（4 个主题）
              </button>
            </div>
          )}
        </div>
        {s?.view.inspector && d && (
          <aside className="map-inspector" aria-label="导图属性">
            <div className="map-inspector-heading">
              <span>{s.relationId ? '关系' : selected.length ? '主题' : '导图'}属性</span>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭属性"
                onClick={() => workspace.view({ inspector: false })}
              >
                <X size={16} />
              </button>
            </div>
            <fieldset disabled={!!s.deletedAt || state.closing}>
              <Inspector key={s.sessionId} workspace={workspace} document={d} />
              <label>
                <input
                  type="checkbox"
                  checked={selected.length > 0 && selected.every((t) => t.locked)}
                  onChange={(e) =>
                    workspace.command({
                      type: 'lock',
                      ids: selected.map((t) => t.id),
                      locked: e.target.checked,
                      positions: canvas?.positions ?? [],
                    })
                  }
                  disabled={!selected.length}
                />
                锁定所选主题位置
              </label>
            </fieldset>
            <div className="map-inspector-footer">
              <button
                type="button"
                disabled={!s || s.composing}
                onClick={() => void runAsync(() => workspace.create(projectId, workspace.visible()!))}
              >
                <Copy size={14} />
                工作区副本
              </button>
              <button type="button" disabled={s.composing} onClick={() => void workspace.close()}>
                关闭导图
              </button>
            </div>
          </aside>
        )}
      </div>
      <footer className="map-status">
        <span role="status" data-map-save={s?.phase ?? 'none'}>
          {s ? phaseLabels[s.phase] : '独立导图 · 本机工作区'}
        </span>
        {d && (
          <>
            <span>
              {d.topics.length} 主题 · {d.relationships.length} 关系
            </span>
            <button
              type="button"
              aria-pressed={Boolean(s?.operationMode)}
              title="结构编辑模式：Tab 新增子主题、Shift+Tab 升级（大纲中为降级 / 升级）；主题输入中 Tab 新增子主题；Esc 退出模式"
              onClick={() => {
                const enabling = !workspace.get()?.operationMode;
                toggleStructureMode();
                if (enabling) focusSurface();
              }}
            >
              结构编辑 · {s?.operationMode ? '开' : '关'}
            </button>
            <button type="button" title="快捷键帮助 · F1" onClick={() => setShortcutHelp(true)}>
              快捷键帮助 · F1
            </button>
            <div className="map-view-controls">
              <button type="button" aria-label="缩小导图" onClick={() => canvas?.zoom(-0.1)}>
                <Minus size={14} />
              </button>
              <span>{Math.round((s?.view.viewport.zoom ?? 1) * 100)}%</span>
              <button type="button" aria-label="放大导图" onClick={() => canvas?.zoom(0.1)}>
                <Plus size={14} />
              </button>
              <button type="button" title="适应全图" aria-label="适应全图" onClick={() => canvas?.fit()}>
                <Maximize2 size={14} />
              </button>
              <button type="button" title="定位中心主题" aria-label="定位中心主题" onClick={() => canvas?.center()}>
                <Circle size={14} />
              </button>
            </div>
          </>
        )}
        {layoutTime && (
          <span className="map-layout-time" title="最近一次布局总耗时与 Worker 耗时">
            {layoutTime}
          </span>
        )}
      </footer>
      {menu && (
        <div
          id="map-command-popup"
          className="map-command-menu"
          style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 8}px)` }}
        >
          <CommandMenu
            entries={[
              ...entries,
              'separator',
              {
                id: 'new-map',
                label: '新建独立导图',
                canExecute: () => (s?.composing ? '请先完成候选输入' : true),
                execute: () => runAsync(() => workspace.create(projectId)),
              },
              {
                id: 'import-map',
                label: '导入 .mosaicmap…',
                canExecute: () => (s?.composing ? '请先完成候选输入' : true),
                execute: importFile,
              },
              {
                id: 'export-map',
                label: '导出 .mosaicmap…',
                canExecute: () => (s && !s.composing && !exporting ? true : '当前不可导出'),
                execute: startExport,
              },
              {
                id: 'save-map',
                label: '保存 / 核实原请求 · Ctrl+S',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => workspace.save(),
              },
              {
                id: 'structure-mode',
                label: s?.operationMode ? '退出结构编辑模式' : '进入结构编辑模式（Tab 建主题）',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: toggleStructureMode,
              },
              {
                id: 'copy-map',
                label: '创建工作区副本',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => runAsync(() => workspace.create(projectId, workspace.visible()!)),
              },
              {
                id: 'close-map',
                label: '关闭导图（保留数据）',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => workspace.close(),
              },
            ]}
            context={commandContext(noteStore, 'knowledge')}
            close={(restore = true) => {
              setMenu(null);
              if (restore)
                requestAnimationFrame(() => {
                  if (document.querySelector('dialog[open]')) return;
                  if (workspace.get()?.edit) focusSurface();
                  else if (menuReturnRef.current?.isConnected) menuReturnRef.current.focus({ preventScroll: true });
                  else focusSurface();
                });
            }}
            labelledBy="map-more-actions"
          />
        </div>
      )}
      {pastePreview && (
        <WorkspaceDialog
          title={pastePreview.kind === 'crossCopy' ? '跨图剪切将作为复制' : '从缩进文本生成主题树'}
          close={() => setPastePreview(null)}
        >
          <p>
            将 {pastePreview.branch.topics.length} 个主题、{pastePreview.branch.roots.length} 个根分支追加到“
            {pastePreview.snapshot.topics.find((t) => t.id === pastePreview.parentId)?.text || '空主题'}
            ”。确认前不修改导图；确认后在目标图一次撤销。
          </p>
          {pastePreview.kind === 'crossCopy' ? (
            <p>
              源图保留完整分支，不自动删除，无需在源图撤销。目标粘贴或保存失败时源图仍可用；目标图未确认保存的草稿继续由原恢复协议保护。
            </p>
          ) : (
            <p>
              每级 1 个 Tab 或 2 个空格；整份文本不能混用两者，首行须为第 0 级，不能跳级。空行忽略（本次{' '}
              {pastePreview.blankLines} 行）。最多 256 KiB、1000 主题、32 层。
            </p>
          )}
          {pastePreview.branch.omittedRelationships > 0 && (
            <p>{pastePreview.branch.omittedRelationships} 条跨分支关系无法复制；内部关系与样式保留。</p>
          )}
          <details>
            <summary>多行主题与格式规则</summary>
            <p>
              普通文本每个非空行是一个主题；以双引号开头时须为 JSON 字符串，使用 \n、\t 和 \\ 表示主题内换行、Tab
              和反斜线。Markdown 列表符号按普通文字处理，不自动解析 Markdown。
            </p>
          </details>
          <pre className="map-clipboard-preview">{branchPreview(pastePreview.branch)}</pre>
          {(pastePreview.branch.topics.length > 80 || pastePreview.branch.topics.some((t) => t.text.length > 200)) && (
            <p>预览最多显示前 80 个主题、每主题前 200 字符；确认会导入全部 {pastePreview.branch.topics.length} 个。</p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setPastePreview(null)}>
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  if (composing.current) return;
                  pastePreview.commit(workspace);
                  setPastePreview(null);
                  setNotice(
                    pastePreview.kind === 'crossCopy'
                      ? '已跨图复制，源分支保留；仅目标图新增一个撤销单元。'
                      : '已从系统文本生成主题树，可在当前图一次撤销。',
                  );
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              确认粘贴 {pastePreview.branch.topics.length} 个主题
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {shortcutHelp && (
        <WorkspaceDialog title="导图与大纲快捷键" close={() => setShortcutHelp(false)}>
          <p>仅在画布或大纲主体获得焦点时生效；文本、按钮、菜单、对话框和中文候选输入优先。</p>
          <dl className="map-shortcut-list">
            {[
              [
                '方向键',
                '画布：左右按实际位置选择父/子；上下选择同侧同级。中心上下停留，自由根之间可上下导航。折叠分支不进入隐藏后代，可用菜单展开。',
              ],
              [
                '大纲方向键',
                '上下按可见行；右键先展开再进入子级；左键先折叠再返回父级；Home/End 到首尾。方向键折叠仅影响会话视图，不产生内容修订，下次内容修改后恢复文档折叠状态。',
              ],
              [
                '无选中 / 多选',
                '无选中先定位中心；多选从当前树顺序的首个可见选中项导航并收为单选。结构操作支持连续同级顶层分支；其他组合禁用。',
              ],
              ['Insert / Enter / F2', '新增子主题 / 新增同级 / 编辑主题'],
              ['Alt+Shift+← / →', '升级到父主题后面 / 降级为前一同级的子主题；中心和一级主题不可升级'],
              ['Alt+Shift+↑ / ↓', '同级上移 / 下移（结构顺序，左右分支均相同）'],
              [
                'Ctrl+C / X / V',
                '复制缩进文本 / 标记剪切 / 读取系统剪贴板粘贴；外部文本先预览，剪切同图移动、跨图确认复制。菜单可复制 Markdown 或显式使用应用内缓存',
              ],
              ['Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y）', '撤销 / 重做；每次结构操作或剪切粘贴只占一次撤销'],
              ['Tab / Shift+Tab', '向后 / 向前移动焦点，退出画布、大纲或主题输入；不新增主题'],
              [
                '结构编辑模式（底栏开关）',
                '开启后 Tab 新增子主题、Shift+Tab 升级（大纲中为降级 / 升级），主题输入中 Tab 新增子主题；Esc 退出模式。Tab 焦点模式（Ctrl+M）开启时 Tab 始终只移动焦点',
              ],
              ['Ctrl+S / N / O / W', '保存 / 新建 / 查找导图 / 关闭导图'],
              ['Delete / Esc / F1', '删除确认 / 取消关系操作 / 打开本帮助'],
            ].map(([key, text]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <button type="button" data-autofocus onClick={() => setShortcutHelp(false)}>
            关闭帮助
          </button>
        </WorkspaceDialog>
      )}
      {deleteTarget && (
        <WorkspaceDialog
          title={deleteTarget.promote ? '删除本主题、提升子主题？' : '删除选中分支？'}
          close={() => setDeleteTarget(null)}
        >
          <p>
            将删除 {deleteTarget.count} 个主题，并移除 {deleteTarget.relationships} 条受影响关系。
            {deleteTarget.promote ? '子主题将提升到原父主题。' : '分支的所有后代包含在数量中。'}可撤销完整恢复。
          </p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                const target = deleteTarget,
                  current = workspace.get(target.mapId);
                if (current?.sessionId !== target.sessionId || current.version !== target.version) {
                  setError('删除目标已变化，请重新确认。');
                  setDeleteTarget(null);
                  return;
                }
                workspace.command({ type: 'delete', ids: target.ids, promote: target.promote }, null, target.mapId);
                workspace.select([]);
                setDeleteTarget(null);
              }}
            >
              确认删除 {deleteTarget.count} 个主题
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {trashTarget && (
        <WorkspaceDialog title="导图移到回收站？" close={() => setTrashTarget(null)}>
          <p>将“{trashTarget.title}”移到回收站；可以恢复。关闭导图不会删除它。</p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setTrashTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="danger"
              onClick={() =>
                void runAsync(async () => {
                  if (!(await workspace.recycle(trashTarget.id, trashTarget.revision)))
                    throw Error('导图状态已变化或保存未确认，请重新打开并核实。');
                  setTrashTarget(null);
                })
              }
            >
              移到回收站
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {rename && (
        <WorkspaceDialog
          title="重命名独立导图"
          description="导图名称与中心主题文字分别保存。"
          close={() => setRename(null)}
        >
          <form
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229 || composing.current))
                e.preventDefault();
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (composing.current) return;
              if (workspace.command({ type: 'document', patch: { title: rename.text } }, null, rename.id))
                setRename(null);
            }}
          >
            <label>
              导图名称
              <input
                ref={nameRef}
                required
                maxLength={200}
                value={rename.text}
                onChange={(e) => setRename({ ...rename, text: e.target.value })}
              />
            </label>
            <div className="dialog-actions">
              <button type="button" onClick={() => setRename(null)}>
                取消
              </button>
              <button type="submit">保存名称</button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {importing && (
        <WorkspaceDialog title="导入独立导图副本" close={() => setImporting(null)}>
          <p>
            源文件：{importing.name}
            <br />
            目标项目：{importing.projectName}
            <br />
            {importing.document.topics.length} 个主题 · {importing.document.relationships.length} 条关系
          </p>
          <p>版本 1 校验通过；创建独立副本，重新映射全部 ID。源文件保留，现有导图不会覆盖。</p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setImporting(null)}>
              取消
            </button>
            <button
              type="button"
              onClick={() =>
                void runAsync(async () => {
                  await workspace.create(importing.projectId, importing.document);
                  setImporting(null);
                })
              }
            >
              确认导入副本
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {exporting && (
        <WorkspaceDialog
          title={`导出 .${exporting.format}`}
          close={() => {
            setError('导出任务仍待确认，请发布或取消暂存。');
          }}
        >
          <p role="status">{exporting.phase}</p>
          <p>{exporting.path ?? '快照已固定；后续编辑不会改变本次导出。'}</p>
          {exporting.summary && <p>{exporting.summary}</p>}
          {exporting.warnings.map((w) => (
            <p key={w} role="alert">
              {w}
            </p>
          ))}
          {exporting.previews.length > 0 && (
            <div className="map-export-previews" aria-label="真实导出预览">
              {exporting.previews.map((src, i) => (
                <img key={i} src={src} alt={`第 ${i + 1} 页真实导出预览`} />
              ))}
            </div>
          )}
          {exporting.format !== 'mosaicmap' && (
            <p>文件使用已确认的范围与预览结果；重试不会重新生成，也不包含后续编辑。打印请用系统 PDF 阅读器。</p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              data-autofocus
              disabled={exporting.phase.includes('生成导出')}
              onClick={() =>
                void runAsync(async () => {
                  await invoke('mindmap_finish_export', { id: exporting.id, publish: false });
                  setExporting(null);
                })
              }
            >
              取消并清理暂存
            </button>
            {exporting.path ? (
              <button
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    await invoke('mindmap_finish_export', { id: exporting.id, publish: true });
                    setExporting(null);
                    setNotice(`导图已导出为 ${exporting.format.toUpperCase()}，使用开始导出时的固定快照。`);
                  })
                }
              >
                确认发布新文件
              </button>
            ) : (
              <button
                type="button"
                disabled={exporting.phase.includes('生成导出')}
                onClick={() =>
                  void runAsync(async () => {
                    const r = await invoke<{ path: string } | null>('mindmap_stage_export', {
                      id: exporting.id,
                      exchange: exporting.exchange,
                      artifact: exporting.artifact,
                    });
                    if (r) setExporting({ ...exporting, path: r.path, phase: '完整校验通过，等待发布' });
                    else setExporting(null);
                  })
                }
              >
                用原快照核实并重试
              </button>
            )}
          </div>
        </WorkspaceDialog>
      )}
    </section>
  );
}
