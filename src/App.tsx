import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { EditorHost } from './editor/EditorHost';
import { FileWorkbench, type FileWorkbenchHandle } from './workbench/FileWorkbench';
import { SettingsDialog } from './workbench/SettingsDialog';
import type { Connections } from './application/connections';
import { ConnectionsPanel } from './application/ConnectionsPanel';
import { TaskStatus } from './workbench/TaskStatus';
import { PowerMonitor } from './workbench/PowerMonitor';
import { DocumentContext } from './workbench/DocumentContext';
import { WorkspaceDialog } from './workbench/WorkspaceDialog';
import { NoteInspector } from './editor/NoteInspector';
import { markdownSettings } from './editor/markdownSettings';
import { ChevronDown, CircleHelp, FilePlus2, FolderOpen, GitBranch, Grid2X2, MessageSquareWarning, Moon, Network, PanelLeft, PanelRightClose, PanelRightOpen, Plus, Search, Settings, SlidersHorizontal, Sparkles, Sun, Trash2, X, Paperclip, Star, Archive, CalendarClock } from 'lucide-react';
import { NoteLibrary } from './NoteLibrary';
import { MarkdownImportControl } from './MarkdownImportDialog';
import { DocumentResourceControl } from './DocumentResourceDialog';
import { DocumentExportControl } from './DocumentExportDialog';
import { DraftRecoveryControl } from './DraftRecoveryPanel';
import { NoteHistoryControl } from './NoteHistoryPanel';
import type { WorkspaceStore } from './state/workspace';
import './styles.css';
import { BackupPanel, type BackupService } from './BackupPanel';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import type { LibraryRepository } from './repositories/libraryRepository';
import type { Asset } from './domain/library';
import { importAsset } from './services/assetImporter';
import { createAssetStorage } from './services/assetStorage';
import { AnalysisReviewPanel } from './AnalysisReviewPanel';
import type { AIRepository } from './repositories/aiRepository';
import type { CoreRepository } from './repositories/coreRepository';
import type { ExplorerRepository } from './repositories/explorerRepository';
import type { Project } from './domain/core';
import type { ExplorerEntity, ExplorerEvidence, ExplorerRelation, ExplorerTimelineEvent, ViewKind } from './domain/explorer';
import { KnowledgeViews } from './views/KnowledgeViews';
import type { ViewWorkspaceStore } from './state/viewWorkspace';
import type { MindmapWorkspace } from './mindmap/workspace';
import { MindmapWorkbench } from './mindmap/Workbench';

type Theme = 'dark' | 'light';
let windowThemeUpdate = Promise.resolve();

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem('mosaicmind-theme') === 'dark' ? 'dark' : 'light',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mosaicmind-theme', theme);
    if (isTauri()) {
      windowThemeUpdate = windowThemeUpdate.catch(() => {}).then(() => getCurrentWindow().setTheme(theme));
      void windowThemeUpdate.catch((error: unknown) => console.error('无法同步窗口主题', error));
    }
  }, [theme]);
  return [theme, () => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))];
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
}


function ConfirmDelete({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-description"
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="delete-title">移到回收站？</h2>
      <p id="delete-description">将“{title}”移到回收站。笔记仍保存在本机，可随时恢复。</p>
      <div className="dialog-actions">
        <button ref={cancelRef} type="button" onClick={onCancel}>
          取消
        </button>
        <button className="danger" type="button" onClick={onConfirm}>
          移到回收站
        </button>
      </div>
    </dialog>
  );
}

function AssetTray({
  assets,
  selected,
  onToggle,
  onDismiss,
  onFavorite,
  onAttach,
  currentNoteId,
}: {
  assets: Asset[];
  selected: string[];
  onToggle: (id: string) => void;
  onDismiss: () => void;
  onFavorite: () => void;
  onAttach: () => void;
  currentNoteId?: string | undefined;
}) {
  if (!assets.length) return null;
  return (
    <section className="asset-tray" aria-label="素材收件箱">
      <div className="asset-tray-head">
        <strong>素材收件箱</strong>
        <span>{assets.length} 项</span>
        <button type="button" onClick={onFavorite} title="收藏所选">
          <Star size={14} />
        </button>
        <button type="button" onClick={onDismiss} title="忽略所选">
          <Archive size={14} />
        </button>
        {currentNoteId && (
          <button type="button" onClick={onAttach} title="附加到当前笔记">
            <Paperclip size={14} />
          </button>
        )}
      </div>
      {assets.map((asset) => (
        <label key={asset.id} className="asset-row">
          <input type="checkbox" checked={selected.includes(asset.id)} onChange={() => onToggle(asset.id)} />
          <span className="asset-kind">{asset.kind}</span>
          <strong title={asset.originalFileName}>{asset.originalFileName}</strong>
          <small>{asset.processingStatus === 'failed' ? '失败，可重试' : asset.processingStatus}</small>
        </label>
      ))}
    </section>
  );
}

export function App({
  store,
  backups,
  library,
  ai,
  core,
  explorer,
  viewStore,
  mindmaps,
  connections,
  projects = [],
  onProjectsChanged,
}: {
  store: WorkspaceStore;
  backups?: BackupService | undefined;
  library?: LibraryRepository | undefined;
  ai?: AIRepository | undefined;
  core?: CoreRepository | undefined;
  explorer?: ExplorerRepository | undefined;
  viewStore?: ViewWorkspaceStore | undefined;
  mindmaps?: MindmapWorkspace | undefined;
  connections?: Connections | undefined;
  projects?: Project[] | undefined;
  onProjectsChanged?: ((projects: Project[]) => void) | undefined;
}) {
  const { active, query, view, projectId, busy: working, closing, saveStatus, editorInvalid, error } = useStore(store, useShallow(state => ({ active: state.active, query: state.query, view: state.view, projectId: state.projectId, busy: state.busy, closing: state.closing, saveStatus: state.saveStatus, editorInvalid: state.editorInvalid, error: state.error })));
  const busy = working || closing;
  const recoveryHold = useStore(store, state => state.recoveryHold);
  const [theme, toggleTheme] = useTheme();
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; revision: number; title: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 1050);
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth > 1050);
  const [activeTab, setActiveTab] = useState<'notes' | 'canvas' | 'mindmap' | 'graph' | 'timeline' | 'standalone'>('notes');
  const [selectedEntity, setSelectedEntity] = useState<ExplorerEntity | null>(null);
  const [selectedRelation, setSelectedRelation] = useState<ExplorerRelation | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ExplorerTimelineEvent | null>(null);
  const [inspectorData, setInspectorData] = useState<{ entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] }>({ entities: [], relations: [], evidence: [] });
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectCreating, setProjectCreating] = useState(false);
  const projectComposing = useRef(false);
  const [navItem, setNavItem] = useState('notes');
  const offline = false;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const filesRef = useRef<FileWorkbenchHandle>(null);
  const importRef = useRef<{ open(): void }>(null);
  const exportRef = useRef<{ open(): void }>(null);
  const historyRef = useRef<{ open(): void }>(null);
  const noteVisible = activeTab === 'notes' && navItem === 'notes';
  const mapVisible = activeTab === 'standalone' && navItem === 'notes';
  const tabMovesFocus = useStore(markdownSettings).value.tabMovesFocus;
  const toggleTabFocus = () => {
    const next = !markdownSettings.getState().value.tabMovesFocus;
    void markdownSettings.getState().change({ tabMovesFocus: next });
    if (!next && mapVisible && mindmaps?.get() && !mindmaps.get()?.composing) {
      mindmaps.mode(true);
      const session = mindmaps.get();
      const selector = session?.edit ? '[aria-label="编辑主题文字"]' : session?.view.outline ? '[role="tree"]' : '.map-canvas';
      document.querySelector<HTMLElement>(`.map-host:not([hidden]) ${selector}`)?.focus({ preventScroll: true });
    }
  };
  useEffect(() => {
    void markdownSettings.getState().load();
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === 'KeyM' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        const next = !markdownSettings.getState().value.tabMovesFocus;
        void markdownSettings.getState().change({ tabMovesFocus: next });
        if (!next && mapVisible) mindmaps?.mode(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapVisible, mindmaps]);
  useEffect(() => {
    if (!backups) return;
    const refreshed = new Set<string>();
    const sync = () => {
      const state = backups.getState();
      const completed = state.restores.filter(r => r.phase === 'restored').map(r => r.id);
      if (state.phase === 'restored' && state.id) completed.push(state.id);
      if (!completed.some(id => !refreshed.has(id))) return;
      for (const id of completed) refreshed.add(id);
      void store.getState().refresh();
      mindmaps?.store.setState(st => ({ listVersion: st.listVersion + 1 }));
      if (core) void core.listAllProjects().then(projects => onProjectsChanged?.(projects)).catch(cause => store.setState({ error: `恢复已提交，项目列表刷新失败：${String(cause)}` }));
    };
    sync(); return backups.subscribe(sync);
  }, [backups, store, mindmaps, core, onProjectsChanged]);
  const flushCanvasBeforeLeaving = useCallback(async () => {
    if (activeTab !== 'canvas' || !viewStore) return true;
    try { await viewStore.getState().flushPending(); return true; }
    catch { return false; }
  }, [activeTab, viewStore]);
  const showMindmap = async () => { if (!await flushCanvasBeforeLeaving()) return; setActiveTab('standalone'); setNavItem('notes'); };
  const showDocument = async (): Promise<boolean> => {
    if (!await flushCanvasBeforeLeaving()) return false;
    setActiveTab('notes'); setNavItem('notes');
    setSelectedEntity(null); setSelectedRelation(null); setSelectedAsset(null); setSelectedEvent(null);
    const scope = store.getState().projectId;
    if (scope !== undefined) { viewStore?.getState().setProject(scope); localStorage.setItem('mosaicmind-project', scope ?? '__unassigned'); }
    viewStore?.getState().setView('notes');
    return true;
  };
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1050px)');
    const fold = () => { if (media.matches) { setCollapsed(true); setInspectorOpen(false); } };
    media.addEventListener('change', fold);
    return () => media.removeEventListener('change', fold);
  }, []);
  useEffect(() => { connections?.setNavigation(async kind => { if (!await flushCanvasBeforeLeaving()) return; setActiveTab(kind === 'mindmap' ? 'standalone' : 'notes'); setNavItem('notes'); }); return () => connections?.setNavigation(undefined); }, [connections, flushCanvasBeforeLeaving]);
  const focusSearch = async () => { if (!await showDocument()) return; setSearchOpen(true); setCollapsed(false); requestAnimationFrame(() => searchRef.current?.focus()); };
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedAssets, setSelectedAssets] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [assetTask, setAssetTask] = useState<{ projectId: string | null; total: number; done: number; file: string; bytes: number; size: number; results: { name: string; result: string }[] } | null>(null);
  const assetImportLock = useRef(false), cancelAssetImport = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refreshAssets = useCallback(async () => {
    if (library) setAssets(await library.listAssets(navItem === 'inbox' ? 'inbox' : 'all', projectId));
  }, [library, navItem, projectId]);
  useEffect(() => {
    void refreshAssets();
  }, [refreshAssets]);
  const importFiles = (files: FileList | File[]) => {
    if (!library || assetImportLock.current || closing) return;
    assetImportLock.current = true; cancelAssetImport.current = false;
    const job = (async () => {
    if (!await flushCanvasBeforeLeaving()) { assetImportLock.current = false; return; }
    setNavItem('assets');
    const targetProjectId = projectId ?? null;
    setImporting(true);
    const selected = Array.from(files);
    setAssetTask({ projectId: targetProjectId, total: selected.length, done: 0, file: '', bytes: 0, size: 0, results: [] });
    for (const file of selected) {
      if (cancelAssetImport.current) break;
      setAssetTask(task => task && ({ ...task, file: file.name, bytes: 0, size: file.size }));
      try {
        const storage = await createAssetStorage();
        const result = await importAsset(
          {
            name: file.name,
            type: file.type,
            size: file.size,
            stream: () => file.stream() as ReadableStream<Uint8Array>,
            storage,
            onProgress: (bytes, size) => setAssetTask(task => task && ({ ...task, bytes, size })),
          },
          library,
          { projectId: targetProjectId },
        );
        setAssetTask(task => task && ({ ...task, done: task.done + 1, results: [...task.results, { name: file.name, result: result.duplicate ? '内容已存在，未重复创建' : '已导入' }] }));
      } catch (error) {
        setAssetTask(task => task && ({ ...task, done: task.done + 1, results: [...task.results, { name: file.name, result: error instanceof Error ? error.message : '导入失败，请重新选择此文件重试' }] }));
      }
    }
    try { await refreshAssets(); } catch { store.setState({ error: '素材列表读取失败，请重新打开素材库。导入结果仍保留。' }); }
    setImporting(false); assetImportLock.current = false;
    })();
    store.setState({ assetImportPending: job });
    void job.finally(() => { if (store.getState().assetImportPending === job) store.setState({ assetImportPending: null }); }).catch(() => { assetImportLock.current = false; setImporting(false); store.setState({ error: '素材导入中断，请查看任务结果。' }); });
  };
  const activeId = active?.id;
  const selectProject = async (value: string) => {
    if (!await flushCanvasBeforeLeaving()) return;
    const nextProject = value === '__unassigned' ? null : value;
    await store.getState().setProjectId(nextProject);
    localStorage.setItem('mosaicmind-project', nextProject ?? '__unassigned');
    setSelectedEntity(null);
    setSelectedRelation(null);
    setSelectedAsset(null);
    setSelectedEvent(null);
    viewStore?.getState().setProject(nextProject);
  };
  const submitProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!core || !projectName.trim() || projectCreating || projectComposing.current) return;
    setProjectCreating(true); setProjectError(null);
    try {
      let workspaces = await core.listWorkspaces();
      if (!workspaces.length) workspaces = [await core.createWorkspace('MosaicMind')];
      const project = await core.createProject({ workspaceId: workspaces[0]!.id, name: projectName, description: projectDescription || null });
      const next = [...projects, project].sort((a, b) => a.name.localeCompare(b.name));
      onProjectsChanged?.(next);
      await selectProject(project.id);
      setProjectName('');
      setProjectDescription('');
      setProjectFormOpen(false);
    } catch (cause) {
      setProjectError(cause instanceof Error ? cause.message : '项目无法创建，请重试。');
    } finally { setProjectCreating(false); }
  };
  const selectEntity = useCallback((entity: ExplorerEntity) => {
    setSelectedEntity(entity);
    setSelectedRelation(null);
    setSelectedAsset(null);
    setSelectedEvent(null);
    viewStore?.getState().select({ entityIds: [entity.id], relationIds: [], assetIds: [], eventIds: [] });
    if (activeTab === 'notes') { setActiveTab('graph'); viewStore?.getState().setView('graph'); }
  }, [activeTab, viewStore]);
  const selectRelation = useCallback((relation: ExplorerRelation) => {
    setSelectedRelation(relation);
    setSelectedAsset(null);
    setSelectedEvent(null);
    const entity = viewStore?.getState().neighborhood?.entities.find(item => item.id === relation.sourceEntityId) ?? null;
    setSelectedEntity(entity);
    viewStore?.getState().select({ entityIds: [relation.sourceEntityId, relation.targetEntityId], relationIds: [relation.id], assetIds: [], eventIds: [] });
    if (activeTab === 'notes') { setActiveTab('graph'); viewStore?.getState().setView('graph'); }
    void viewStore?.getState().focus(relation.sourceEntityId, 1);
  }, [activeTab, viewStore]);
  const focusEntityInGraph = (entityId: string) => {
    setActiveTab('graph');
    viewStore?.getState().setView('graph');
    setSelectedRelation(null);
    void viewStore?.getState().focus(entityId, 1);
  };
  useEffect(() => {
    if (!explorer) { setInspectorData({ entities: [], relations: [], evidence: [] }); return; }
    let alive = true;
    void (async () => {
      try {
        if (selectedRelation) {
          const evidence = await explorer.listRelationEvidence(projectId ?? null, selectedRelation.id);
          if (alive) setInspectorData({ entities: selectedEntity ? [selectedEntity] : [], relations: [selectedRelation], evidence });
        } else if (selectedAsset) {
          const data = await explorer.listKnowledgeForSource(projectId ?? null, 'asset', selectedAsset.id);
          if (alive) setInspectorData(data);
        } else if (selectedEntity) {
          const [relations, evidence] = await Promise.all([explorer.listEntityRelations(projectId ?? null, selectedEntity.id), explorer.listEntityEvidence(projectId ?? null, selectedEntity.id)]);
          if (alive) setInspectorData({ entities: [selectedEntity], relations, evidence });
        } else if (activeId) {
          const data = await explorer.listKnowledgeForSource(active?.projectId ?? null, 'note', activeId);
          if (alive) setInspectorData(data);
        } else setInspectorData({ entities: [], relations: [], evidence: [] });
      } catch (cause) {
        if (alive) setInspectorData({ entities: [], relations: [], evidence: [] });
        if (cause instanceof Error) store.setState({ error: cause.message });
      }
    })();
    return () => { alive = false; };
  }, [explorer, activeId, active?.projectId, projectId, selectedEntity, selectedRelation, selectedAsset, store]);
  const selectAsset = (assetId: string) => {
    const asset = assets.find(item => item.id === assetId);
    setSelectedAsset(asset ?? null);
    setSelectedEntity(null);
    setSelectedRelation(null);
    setSelectedEvent(null);
  };
  const openEvidenceSource = async (evidenceId: string) => {
    const evidence = await explorer?.getEvidence(projectId ?? null, evidenceId);
    if (!evidence) return;
    if (evidence.sourceAssetId) selectAsset(evidence.sourceAssetId);
    else if (evidence.sourceType === 'note') openNoteFromView(evidence.sourceId);
    else setNavItem('review');
  };
  const selectEvent = (event: ExplorerTimelineEvent) => {
    setSelectedEvent(event);
    setSelectedEntity(null);
    setSelectedRelation(null);
    setSelectedAsset(null);
    viewStore?.getState().select({ entityIds: [], relationIds: [], assetIds: [], eventIds: [event.id] });
  };
  const openNoteFromView = async (noteId: string) => {
    if (!await flushCanvasBeforeLeaving()) return;
    void store.getState().openNote(noteId).then(() => {
      if (store.getState().active?.id !== noteId) return;
      setSelectedAsset(null); setSelectedEntity(null); setSelectedRelation(null); setSelectedEvent(null); showDocument();
    });
  };
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => { const current = store.getState(); if (current.saveStatus !== 'saved' || current.busy || current.copyTask?.error || current.copyTask?.busy || current.assetImportPending) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [store]);

  const statusText = recoveryHold ? '恢复草稿尚未保存' :
    saveStatus === 'saved'
      ? '已保存在本机'
      : saveStatus === 'dirty'
        ? '等待自动保存'
        : saveStatus === 'saving'
          ? '正在保存'
          : '保存失败';

  const tabs = [
    { id: 'notes', label: '文档', icon: FilePlus2 },
    ...(mindmaps ? [{ id: 'standalone', label: '思维导图', icon: GitBranch }] : []),
    { id: 'canvas', label: '知识画布', icon: Grid2X2 },
    { id: 'mindmap', label: '实体导图', icon: GitBranch },
    { id: 'graph', label: '知识图谱', icon: Network },
    { id: 'timeline', label: '时间线', icon: SlidersHorizontal },
  ];
  return (
    <div className="app-shell" data-search-open={searchOpen}>
      <input
        ref={fileInputRef}
        className="sr-only"
        type="file"
        multiple
        accept=".md,.markdown,.txt,.pdf,image/*,audio/*"
        onChange={(event) => {
          if (event.target.files) void importFiles(event.target.files);
          event.currentTarget.value = '';
        }}
      />
      <header className="topbar">
        <div className="global-leading">
          <button type="button" className="icon-button" title={mapVisible ? '切换导图列表' : collapsed ? '显示导航' : '隐藏导航'} aria-label={mapVisible ? '切换导图导航' : collapsed ? '显示导航' : '隐藏导航'} aria-expanded={mapVisible ? undefined : !collapsed} aria-controls={mapVisible ? undefined : 'workspace-navigation'} onClick={() => mapVisible ? document.querySelector<HTMLButtonElement>('.map-toolbar > button:first-child')?.click() : setCollapsed(value => !value)}><PanelLeft size={18}/></button>
          <span className="toolbar-separator" />
          <FileWorkbench store={store} projects={projects} mindmaps={mindmaps} showMindmap={showMindmap} visibleObject={mapVisible ? 'mindmap' : noteVisible ? 'document' : navItem === 'review' ? 'review' : navItem === 'assets' ? 'assets' : 'knowledge'} showDocument={showDocument} openImport={() => importRef.current?.open()} openExport={mode => { exportRef.current?.open(); void store.getState().documentExport.getState().start(mode); }} openFormatExport={() => exportRef.current?.open()} openAssets={() => fileInputRef.current?.click()} openBackup={() => setBackupOpen(true)} openHistory={() => historyRef.current?.open()} onDelete={setConfirmDelete} search={focusSearch} controlRef={filesRef} hasBackups={!!backups} hasHistory={!!library} hasAssets={!!library}/>
          <div className="project-control"><select disabled={busy} className="project-switch" aria-label="当前项目" value={projectId ?? '__unassigned'} onChange={event => event.target.value === '__create' ? setProjectFormOpen(true) : void selectProject(event.target.value)}><option value="__unassigned">未归属内容</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}{core && <option value="__create">＋ 新建项目</option>}</select><ChevronDown size={13}/></div>
        </div>
        <nav className="global-views" role="tablist" aria-label="工作视图">{tabs.map(tab => { const Icon = tab.icon; return <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id && navItem === 'notes'} aria-current={activeTab === tab.id && navItem === 'notes' ? 'page' : undefined} disabled={tab.id !== 'notes' && tab.id !== 'standalone' && !(explorer && viewStore)} title={tab.id === 'mindmap' ? '实体关系的树状投影' : tab.label} onClick={async () => { if (tab.id !== activeTab && !await flushCanvasBeforeLeaving()) return; setNavItem('notes'); setActiveTab(tab.id as typeof activeTab); if (tab.id !== 'standalone') viewStore?.getState().setView(tab.id as ViewKind); setSelectedEntity(null); setSelectedRelation(null); setSelectedAsset(null); setSelectedEvent(null); }}><Icon size={16}/><span>{tab.label}</span></button>; })}</nav>
        <div className="top-actions">
          <button type="button" className="icon-button" title="搜索已保存笔记 Ctrl+K" aria-label="工作区搜索" onClick={focusSearch}><Search size={17}/></button>
          {ai && <button type="button" className="icon-button" title="AI 审核" aria-label="AI 审核" onClick={async () => { if (await flushCanvasBeforeLeaving()) setNavItem('review'); }}><Sparkles size={17}/></button>}
          {connections && <button type="button" className="icon-button" title="AI 与外部连接" aria-label="AI 与外部连接" onClick={() => setConnectionsOpen(true)}><Network size={17}/></button>}
          <button type="button" className="icon-button" title="工作台设置" aria-label="设置" onClick={() => setSettingsOpen(true)}><Settings size={17}/></button>
          <button type="button" className="icon-button" title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'} aria-label={theme === 'dark' ? '切换浅色主题' : '切换深色主题'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={17}/> : <Moon size={17}/>}</button>
          <button type="button" className="icon-button" title={mapVisible ? '切换导图属性栏' : inspectorOpen ? '隐藏检视器' : '显示检视器'} aria-label={mapVisible ? '切换导图检视器' : inspectorOpen ? '切换隐藏检视器' : '显示检视器'} aria-controls={mapVisible ? undefined : 'object-inspector'} aria-expanded={mapVisible ? undefined : inspectorOpen} onClick={() => mapVisible && mindmaps ? mindmaps.view({ inspector: !mindmaps.get()?.view.inspector }) : setInspectorOpen(value => !value)}><PanelRightOpen size={17}/></button>
        </div>
      </header>
      <MarkdownImportControl hidden controlRef={importRef} store={store} projects={projects} onOpened={showDocument}/>
      <DocumentExportControl hidden controlRef={exportRef} store={store}/>
      {library && <NoteHistoryControl hidden controlRef={historyRef} store={store} backend={library}/>}
      {projectFormOpen && <WorkspaceDialog title="新建项目" close={() => setProjectFormOpen(false)}>
        <form onCompositionStart={() => { projectComposing.current = true; }} onCompositionEnd={() => { projectComposing.current = false; }} onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229 || projectComposing.current)) event.preventDefault(); }} onSubmit={event => void submitProject(event)}>
          <label>项目名称<input autoFocus required maxLength={200} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
          <label>说明（可选）<textarea maxLength={2000} value={projectDescription} onChange={event => setProjectDescription(event.target.value)} /></label>
          {projectError && <p role="alert">{projectError}</p>}
          <div className="dialog-actions"><button type="button" onClick={() => { setProjectFormOpen(false); setProjectError(null); }}>取消</button><button className="primary-button" type="submit" disabled={projectCreating}>{projectCreating ? '正在创建…' : '创建项目'}</button></div>
        </form>
      </WorkspaceDialog>}
      <div className="workspace-grid" data-collapsed={collapsed} data-inspector={inspectorOpen} data-mindmap={mapVisible}>
        <aside id="workspace-navigation" className="sidebar" aria-label="主导航" hidden={collapsed || mapVisible}>
          <div className="sidebar-heading"><span>文档库</span><button type="button" className="icon-button" aria-label="新建笔记" title="新建文档 Ctrl+N" disabled={busy} onClick={() => void filesRef.current?.create()}><Plus size={18}/></button></div>
          <label className="search-field"><Search size={15}/><span className="sr-only">搜索笔记</span><input ref={searchRef} value={query} onChange={e => store.getState().setQuery(e.target.value)} placeholder="搜索已保存笔记…" aria-keyshortcuts="Control+K"/></label>
          <nav className="nav-list" aria-label="内容范围">
            <button type="button" className={navItem === 'notes' && view === 'notes' ? 'active' : ''} onClick={() => { void showDocument(); }}><FilePlus2 size={16}/><span>全部文档</span></button>
            {library && <button type="button" className={navItem === 'assets' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) setNavItem('assets'); }}><Paperclip size={16}/><span>素材库</span></button>}
            {core && <button type="button" onClick={() => setProjectFormOpen(true)}><FolderOpen size={16}/><span>新建项目</span></button>}
            {ai && <button type="button" className={navItem === 'review' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) setNavItem('review'); }}><MessageSquareWarning size={16}/><span>AI 审核</span></button>}
          </nav>
          <NoteLibrary store={store} onOpen={showDocument} onRename={() => filesRef.current?.rename()}/>
          <div className="sidebar-lower"><button className="trash-link" type="button" onClick={async () => { if (await flushCanvasBeforeLeaving()) { setActiveTab('notes'); setNavItem('notes'); void store.getState().setView('trash'); } }}><Trash2 size={15}/>回收站</button></div>
        </aside>
        <main className="main-panel">
          {mindmaps && <div className="map-host" hidden={!mapVisible}><MindmapWorkbench workspace={mindmaps} noteStore={store} projectId={projectId ?? null} projectName={projects.find(p => p.id === projectId)?.name ?? '未归属内容'} visible={mapVisible}/></div>}
          {navItem === 'assets' && <section className="asset-dropzone" aria-label="素材库" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); void importFiles(e.dataTransfer.files); }}><header><h2>素材库</h2><p>素材属于当前项目；导入素材不会自动插入后台文档。</p><button type="button" disabled={importing} onClick={() => fileInputRef.current?.click()}>导入素材…</button></header>{assetTask && <section className="asset-import-status" aria-label="素材导入任务"><p role="status">目标：{projects.find(p => p.id === assetTask.projectId)?.name ?? '未归属内容'} · 已处理 {assetTask.done} / {assetTask.total}{importing ? ` · ${assetTask.file}（${assetTask.bytes.toLocaleString()} / ${assetTask.size.toLocaleString()} 字节）` : assetTask.done < assetTask.total ? ' · 后续文件已取消' : ' · 处理完成'}</p>{importing && <button type="button" onClick={() => { cancelAssetImport.current = true; }}>完成当前文件后停止</button>}<details><summary>逐文件结果（失败项可重新选择重试）</summary><ul>{assetTask.results.map((item, i) => <li key={i}>{item.name}：{item.result}</li>)}</ul></details></section>}
          <AssetTray
            assets={assets}
            selected={selectedAssets}
            onToggle={(id) =>
              setSelectedAssets((value) => (value.includes(id) ? value.filter((item) => item !== id) : [...value, id]))
            }
            onDismiss={() => {
              void library?.dismissInbox(selectedAssets);
              setSelectedAssets([]);
              void refreshAssets();
            }}
            onFavorite={() => {
              void library?.bulkFavorite(selectedAssets, true);
              setSelectedAssets([]);
              void refreshAssets();
            }}
            onAttach={() => {
              if (active) void Promise.all(selectedAssets.map((id) => library?.attach(id, active.id)));
            }}
            currentNoteId={active?.id}
          />
          {!assets.length && <p className="muted-copy">暂无素材，可从文件菜单导入，或拖放文件到此处。</p>}</section>}
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              {!editorInvalid && (
                <button type="button" onClick={() => void store.getState().retry()}>
                  重试
                </button>
              )}
              <button type="button" aria-label="关闭错误提示" onClick={() => store.setState({ error: null })}>
                <X size={16} />
              </button>
            </div>
          )}
          {active && <div className="editor-host-frame" hidden={!noteVisible}><EditorHost key={active.id} store={store} disabled={busy || !!active.deletedAt} context={<DocumentContext store={store} menu={anchor => filesRef.current?.menu(anchor)} rename={() => filesRef.current?.rename()}/>} /><div className="document-attachments"><DocumentResourceControl store={store}/></div></div>}
          {navItem === 'review' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="review" query={query} offline={offline} />
          ) : navItem === 'assets' || mapVisible ? null : activeTab !== 'notes' && activeTab !== 'standalone' && explorer && viewStore ? (
            <KnowledgeViews view={activeTab} projectId={projectId} repository={explorer} store={viewStore} onEntitySelect={selectEntity} onRelationSelect={selectRelation} onOpenNote={openNoteFromView} onSelectAsset={selectAsset} onEventSelect={selectEvent} onCreateNote={async () => { const id = await filesRef.current?.create(); return id ? { id } : null; }} />
          ) : activeTab === 'graph' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="graph" query={query} offline={offline} />
          ) : activeTab === 'notes' && active ? (
            null
          ) : activeTab === 'notes' && !active ? (
            <div className="view-empty"><div className="empty-icon"><Plus size={20}/></div><h2>从一则笔记开始</h2><p>{projectId === undefined ? '先选择项目或未归属范围，再创建笔记。' : '把想法写下来，内容会自动保存在本机。'}</p><button className="primary-button" type="button" disabled={busy} onClick={() => void filesRef.current?.create()}><Plus size={16}/>新建笔记</button></div>
          ) : (
            <div className="view-empty"><h2>当前视图不可用</h2><p>请返回文档或选择已连接的知识视图。</p></div>
          )}
        </main>
        {inspectorOpen && !mapVisible && (
          <aside id="object-inspector" className="inspector" aria-label="当前内容检视器">
            <div className="inspector-title">
              <span>检视器</span>
              <button
                className="icon-button"
                title="隐藏检视器"
                aria-label="隐藏检视器"
                onClick={() => setInspectorOpen(false)}
              >
                <PanelRightClose size={16} />
              </button>
            </div>
            {selectedEvent ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><CalendarClock size={16}/></div><div><strong>{selectedEvent.title}</strong><span>时间线事件 · {selectedEvent.eventType}</span></div></div>
                <section className="inspector-section"><h3>事件信息</h3><dl className="metadata"><div><dt>日期</dt><dd>{formatDate(selectedEvent.occurredAt)}</dd></div><div><dt>说明</dt><dd>{selectedEvent.description || '无说明'}</dd></div><div><dt>来源数</dt><dd>{selectedEvent.sourceLinks.length}</dd></div></dl></section>
                <section className="inspector-section"><h3>关联来源</h3>{selectedEvent.sourceLinks.map(link => <button key={`${link.sourceType}:${link.sourceId}`} type="button" className="inspector-link" onClick={() => { if (link.sourceType === 'entity') void explorer?.getEntity(projectId ?? null, link.sourceId).then(selectEntity); else if (link.sourceType === 'note') openNoteFromView(link.sourceId); else if (link.sourceType === 'asset') selectAsset(link.sourceId); else void openEvidenceSource(link.sourceId).catch(cause => store.setState({ error: cause instanceof Error ? cause.message : '无法读取事件证据。' })); }}>{link.sourceType} · {link.sourceId.slice(0, 12)}</button>)}</section>
              </>
            ) : selectedAsset ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><Paperclip size={16}/></div><div><strong>{selectedAsset.originalFileName}</strong><span>素材 · {selectedAsset.kind}</span></div></div>
                <section className="inspector-section"><h3>来源</h3><dl className="metadata"><div><dt>处理状态</dt><dd>{selectedAsset.processingStatus}</dd></div><div><dt>AI 状态</dt><dd>{selectedAsset.aiAnalysisStatus}</dd></div><div><dt>大小</dt><dd>{selectedAsset.sizeBytes.toLocaleString('zh-CN')} 字节</dd></div></dl></section>
                <section className="inspector-section"><h3>关联知识</h3>{inspectorData.entities.map(entity => <button key={entity.id} type="button" className="inspector-link" onClick={() => selectEntity(entity)}>{entity.kind} · {entity.name}</button>)}{inspectorData.relations.map(relation => <button key={relation.id} type="button" className="inspector-link" onClick={() => selectRelation(relation)}>{relation.kind} · {relation.confirmation}</button>)}{inspectorData.evidence.map(item => <div className="evidence" key={item.id}>{item.quote}<span>素材证据{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</span></div>)}</section>
                {selectedAsset.noteId && <div className="inspector-actions"><button type="button" onClick={() => openNoteFromView(selectedAsset.noteId!)}><FilePlus2 size={15}/>打开关联笔记</button></div>}
              </>
            ) : selectedRelation ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><Network size={16}/></div><div><strong>{selectedRelation.kind}</strong><span>有向关系 · {selectedRelation.confirmation}</span></div></div>
                <section className="inspector-section"><h3>关系详情</h3><dl className="metadata"><div><dt>置信度</dt><dd>{selectedRelation.confidence === null ? '未知' : `${Math.round(selectedRelation.confidence * 100)}%`}</dd></div><div><dt>AI 推断</dt><dd>{selectedRelation.aiInferred ? '是' : '否'}</dd></div><div><dt>确认状态</dt><dd>{selectedRelation.confirmation}</dd></div><div><dt>树状关系</dt><dd>{selectedRelation.hierarchy ? '是' : '否'}</dd></div></dl></section>
                <section className="inspector-section"><h3>证据引用</h3>{inspectorData.evidence.map(item => <button key={item.id} className="inspector-evidence" type="button" onClick={() => { setSelectedEntity(null); void openEvidenceSource(item.id).catch(cause => store.setState({ error: cause instanceof Error ? cause.message : '无法打开证据来源。' })); }}>{item.quote}<small>{item.sourceType === 'asset' ? (assets.find(asset => asset.id === item.sourceAssetId)?.originalFileName ?? '素材') : '笔记'} · {item.locator?.page ? `第 ${item.locator.page} 页` : item.locator?.timestampMs !== undefined ? `${Math.floor(item.locator.timestampMs / 1000)} 秒` : item.locator ? `位置 ${item.locator.start}-${item.locator.end}` : '无定位'}</small></button>)}{!inspectorData.evidence.length && <p className="muted-copy">暂无可定位证据。</p>}</section>
              </>
            ) : selectedEntity ? (
              <>
                <div className="inspector-entity"><div className="entity-icon"><GitBranch size={16}/></div><div><strong>{selectedEntity.name}</strong><span>{selectedEntity.kind} · 项目知识</span></div></div>
                <section className="inspector-section"><h3>属性</h3><p className="muted-copy">{selectedEntity.description || '暂无描述。'}</p><dl className="metadata"><div><dt>别名</dt><dd>{selectedEntity.aliases.join('、') || '无'}</dd></div><div><dt>修订</dt><dd>{selectedEntity.revision}</dd></div></dl></section>
                <section className="inspector-section"><h3>关系 <small>{inspectorData.relations.length}</small></h3>{inspectorData.relations.map(relation => <button key={relation.id} type="button" className="inspector-link" onClick={() => selectRelation(relation)}>{relation.kind} · {Math.round((relation.confidence ?? 0) * 100)}%</button>)}</section>
                <section className="inspector-section"><h3>来源证据</h3>{inspectorData.evidence.map(item => <div className="evidence" key={item.id}>{item.quote}<span>{item.sourceType === 'asset' ? '素材来源' : '笔记来源'}{item.locator?.page ? ` · 第 ${item.locator.page} 页` : ''}</span></div>)}{!inspectorData.evidence.length && <p className="muted-copy">暂无来源证据。</p>}</section>
                <div className="inspector-actions"><button type="button" onClick={() => focusEntityInGraph(selectedEntity.id)}><Network size={15}/>在知识图谱中聚焦</button></div>
              </>
            ) : noteVisible && active ? (
              <NoteInspector store={store} busy={busy} inspectorData={inspectorData} selectEntity={selectEntity} selectRelation={selectRelation} onDelete={setConfirmDelete} onCopy={() => filesRef.current?.copy()} />
            ) : (
              <div className="inspector-empty">
                <CircleHelp size={17} />
                <p>选择内容后查看属性、关系、来源证据和 AI 线索。</p>
                <button type="button" onClick={() => void filesRef.current?.create()}>
                  <Plus size={15} />
                  创建第一则笔记
                </button>
              </div>
            )}
          </aside>
        )}

      </div>
      <footer className="statusbar">
        <span aria-live="polite">
          {mapVisible ? '独立思维导图 · 保存与布局状态见导图底栏' : noteVisible && active ? active.deletedAt ? '回收站 · 正文只读' : '正文 · ' + statusText : navItem === 'assets' ? '素材库 · 本机存储' : navItem === 'review' ? 'AI 审核 · 上传需确认' : activeTab === 'canvas' ? '知识画布 · 整理项目来源与关系；布局独立保存' : activeTab === 'mindmap' ? '实体导图 · 知识对象关系投影' : activeTab === 'graph' ? '知识图谱 · 项目实体与关系' : activeTab === 'timeline' ? '知识时间线 · 项目事件' : '未打开文档'}
        </span>
        <button type="button" className="statusbar-state" aria-pressed={tabMovesFocus} title="Tab 键焦点模式（Ctrl+M）：开启后 Tab 只移动焦点" onClick={toggleTabFocus}>{tabMovesFocus ? 'Tab · 焦点模式' : 'Tab · 编辑'}</button>
        <TaskStatus store={store} importer={() => importRef.current?.open()} exporter={() => exportRef.current?.open()}/>
        <PowerMonitor />
        <DraftRecoveryControl store={store} />

        <span className="workspace-status-hint">{working ? '任务进行中…' : 'AI：手动触发'}</span>
        <span className="workspace-status-hint">本地优先 · 隐私保护</span>
      </footer>
      {settingsOpen && <SettingsDialog close={() => setSettingsOpen(false)} theme={theme} toggleTheme={toggleTheme}/>}
      {connectionsOpen && connections && <ConnectionsPanel connections={connections} projectId={projectId} close={() => setConnectionsOpen(false)} />}
      {confirmDelete && (
        <ConfirmDelete
          title={confirmDelete.title}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            void store.getState().setDeleted(true, target);
          }}
        />
      )}
      {backupOpen && backups && <BackupPanel store={store} service={backups} onClose={() => setBackupOpen(false)} />}
    </div>
  );
}
