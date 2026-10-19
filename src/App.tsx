import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { EditorHost } from './editor/EditorHost';
import { NoteInspector } from './editor/NoteInspector';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CloudOff,
  Download,
  FilePlus2,
  FolderOpen,
  GitBranch,
  Grid2X2,
  Import,
  LayoutDashboard,
  MessageSquareWarning,
  Moon,
  MoreHorizontal,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  Upload,
  X,
  Paperclip,
  Star,
  Archive,
  CalendarClock,
} from 'lucide-react';
import { NoteLibrary, CurrentNoteOrganization } from './NoteLibrary';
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

type Theme = 'dark' | 'light';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem('mosaicmind-theme') === 'light' ? 'light' : 'dark',
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mosaicmind-theme', theme);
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
  const [collapsed, setCollapsed] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'notes' | 'canvas' | 'mindmap' | 'graph' | 'timeline'>('notes');
  const [selectedEntity, setSelectedEntity] = useState<ExplorerEntity | null>(null);
  const [selectedRelation, setSelectedRelation] = useState<ExplorerRelation | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ExplorerTimelineEvent | null>(null);
  const [inspectorData, setInspectorData] = useState<{ entities: ExplorerEntity[]; relations: ExplorerRelation[]; evidence: ExplorerEvidence[] }>({ entities: [], relations: [], evidence: [] });
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectError, setProjectError] = useState<string | null>(null);
  const [navItem, setNavItem] = useState('inbox');
  const [offline, setOffline] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedAssets, setSelectedAssets] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refreshAssets = useCallback(async () => {
    if (library) setAssets(await library.listAssets(navItem === 'inbox' ? 'inbox' : 'all', projectId));
  }, [library, navItem, projectId]);
  useEffect(() => {
    void refreshAssets();
  }, [refreshAssets]);
  const importFiles = async (files: FileList | File[]) => {
    if (!library) return;
    setImporting(true);
    for (const file of Array.from(files)) {
      try {
        const storage = await createAssetStorage();
        await importAsset(
          {
            name: file.name,
            type: file.type,
            size: file.size,
            stream: () => file.stream() as ReadableStream<Uint8Array>,
            storage,
          },
          library,
        );
      } catch (error) {
        store.setState({ error: error instanceof Error ? error.message : '导入失败，请重试。' });
      }
    }
    await refreshAssets();
    setImporting(false);
  };
  void assets;
  void selectedAssets;
  void importing;
  const activeId = active?.id;
  const selectProject = async (value: string) => {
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
    if (!core || !projectName.trim()) return;
    setProjectError(null);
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
    }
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
  const openNoteFromView = (noteId: string) => {
    setSelectedAsset(null);
    setSelectedEntity(null);
    setSelectedRelation(null);
    setSelectedEvent(null);
    setActiveTab('notes');
    void store.getState().openNote(noteId);
  };
  useEffect(() => {
    const button = document.querySelector<HTMLButtonElement>('button[aria-label="导入资料"]');
    if (!button) return;
    const open = () => fileInputRef.current?.click();
    button.addEventListener('click', open);
    return () => button.removeEventListener('click', open);
  }, [library]);

  useEffect(() => {
    let composing = false;
    const startComposition = () => { composing = true; };
    const endComposition = () => { composing = false; };
    const handleKey = (event: KeyboardEvent) => {
      if (composing || event.defaultPrevented || event.keyCode === 229 || (event.target instanceof Element && event.target.closest('dialog[open],[role="dialog"]'))) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (event.altKey || event.shiftKey || event.isComposing) return;
      if ((confirmDelete || backupOpen) && ['k', 'n', 's'].includes(key)) {
        event.preventDefault();
        return;
      }
      if (key === 'k') {
        if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]') && !event.target.closest('.cm-content,.prose-editor,.markdown-native-input')) return;
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (key === 'n') {
        event.preventDefault();
        void store.getState().createNote();
      }
      if (key === 's') {
        event.preventDefault();
        void store.getState().save(true);
      }
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const current = store.getState();
      if (current.saveStatus !== 'saved' || current.busy) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('compositionstart', startComposition);
    window.addEventListener('compositionend', endComposition);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('compositionstart', startComposition);
      window.removeEventListener('compositionend', endComposition);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [store, confirmDelete, backupOpen]);

  const statusText = recoveryHold ? '恢复草稿尚未保存' :
    saveStatus === 'saved'
      ? '已保存在本机'
      : saveStatus === 'dirty'
        ? '等待自动保存'
        : saveStatus === 'saving'
          ? '正在保存'
          : '保存失败';

  const nav = [
    { id: 'inbox', label: '收件箱', icon: Download, count: 3 },
    { id: 'knowledge', label: '知识库', icon: LayoutDashboard },
    { id: 'projects', label: '项目', icon: FolderOpen },
    { id: 'review', label: '待确认项', icon: MessageSquareWarning, count: 2 },
    { id: 'revisit', label: '复习', icon: Tags },
    { id: 'workshop', label: '成果工坊', icon: Sparkles },
  ];
  const tabs = [
    { id: 'notes', label: '笔记', icon: FilePlus2 },
    { id: 'canvas', label: '画布', icon: Grid2X2 },
    { id: 'mindmap', label: '思维导图', icon: GitBranch },
    { id: 'graph', label: '知识图谱', icon: Network },
    { id: 'timeline', label: '时间线', icon: SlidersHorizontal },
  ];
  const EmptyView = () => (
    <div className="view-empty">
      <div className="empty-icon">
        <Plus size={20} />
      </div>
      <h2>
        {activeTab === 'canvas'
          ? '画布尚未建立'
          : activeTab === 'mindmap'
            ? '从一则笔记开始梳理'
            : activeTab === 'graph'
              ? '知识图谱等待关系'
              : activeTab === 'timeline'
                ? '时间线还没有事件'
                : view === 'trash'
                  ? '从回收站选择笔记'
                  : '从一则笔记开始'}
      </h2>
      <p>
        {activeTab === 'notes'
          ? '把想法写下来，内容会自动保存在本机。'
          : '选择资料或创建第一个节点，开始组织你的知识。'}
      </p>
      <button
        className="primary-button"
        type="button"
        disabled={busy}
        onClick={() => void store.getState().createNote()}
      >
        <Plus size={16} />
        新建笔记
      </button>
    </div>
  );
  return (
    <div
      className="app-shell"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void importFiles(event.dataTransfer.files);
      }}
    >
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
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          {!collapsed && <span>MosaicMind</span>}
        </div>
        <div className="project-control">
          <select className="project-switch" aria-label="当前项目" value={projectId ?? '__unassigned'} onChange={event => event.target.value === '__create' ? setProjectFormOpen(true) : void selectProject(event.target.value)}>
            <option value="__unassigned">未归属内容</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
            <option value="__create">＋ 新建项目</option>
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </div>
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">搜索笔记</span>
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => store.getState().setQuery(event.target.value)}
            placeholder="搜索已保存笔记…"
            aria-keyshortcuts="Control+K Meta+K"
          />
          <kbd aria-hidden="true">Ctrl K</kbd>
        </label>
        <div className="top-actions">
          <DocumentResourceControl store={store} />
          <DocumentExportControl store={store} />
          <MarkdownImportControl store={store} projects={projects} />
          <button className="icon-button" title="导入素材（保存为资料）" aria-label="导入素材" disabled={busy || importing} onClick={() => fileInputRef.current?.click()}>
            <Import size={17} />
          </button>
          <button
            className="icon-button sync-button"
            title={offline ? '离线模式' : '已同步'}
            aria-label={offline ? '离线模式' : '已同步'}
            onClick={() => setOffline((v) => !v)}
          >
            {offline ? <CloudOff size={17} /> : <Upload size={17} />}
          </button>
          <button className="icon-button" title="AI 状态：手动触发" aria-label="AI 状态" onClick={() => setNavItem('review')}>
            <Sparkles size={17} />
          </button>
          <button className="icon-button" title="设置" aria-label="设置" onClick={() => setNavItem('review')}>
            <Settings size={17} />
          </button>
          <button
            className="icon-button"
            title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
            aria-label={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>
      {projectFormOpen && <dialog open className="dialog project-dialog" aria-labelledby="new-project-title">
        <form onSubmit={event => void submitProject(event)}>
          <h2 id="new-project-title">新建项目</h2>
          <label>项目名称<input autoFocus required maxLength={200} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
          <label>说明（可选）<textarea maxLength={2000} value={projectDescription} onChange={event => setProjectDescription(event.target.value)} /></label>
          {projectError && <p role="alert">{projectError}</p>}
          <div className="dialog-actions"><button type="button" onClick={() => { setProjectFormOpen(false); setProjectError(null); }}>取消</button><button className="primary-button" type="submit">创建项目</button></div>
        </form>
      </dialog>}
      <div className="workspace-grid" data-collapsed={collapsed} data-inspector={inspectorOpen}>
        <aside className="sidebar" aria-label="主导航">
          <div className="sidebar-heading">
            <button
              className="icon-button"
              title={collapsed ? '展开导航' : '折叠导航'}
              aria-label={collapsed ? '展开导航' : '折叠导航'}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </button>
            {!collapsed && (
              <>
                <span>工作区</span>
                <button
                  className="icon-button"
                  type="button"
                  title="新建笔记 Ctrl+N"
                  aria-label="新建笔记"
                  disabled={busy}
                  onClick={() => void store.getState().createNote()}
                >
                  <Plus size={18} />
                </button>
              </>
            )}
          </div>
          <nav className="nav-list">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={navItem === item.id ? 'active' : ''}
                  onClick={() => setNavItem(item.id)}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={16} />
                  <span>{!collapsed && item.label}</span>
                  {!collapsed && item.count && <b>{item.count}</b>}
                </button>
              );
            })}
            <button
              type="button"
              className={navItem === 'notes' ? 'active' : ''}
              onClick={() => {
                setNavItem('notes');
                void store.getState().setView('notes');
              }}
              title={collapsed ? '我的笔记' : undefined}
            >
              <Pin size={16} />
              <span>{!collapsed && '我的笔记'}</span>
            </button>
          </nav>
          {!collapsed && activeTab === 'notes' && <NoteLibrary store={store} />}
          {!collapsed && (
            <div className="sidebar-lower">
              <button className="backup-button" type="button" disabled={busy} onClick={() => setBackupOpen(true)}>
                <Upload size={15} />
                本地备份与恢复
              </button>
              <button className="trash-link" type="button" onClick={() => void store.getState().setView('trash')}>
                <Trash2 size={15} />
                回收站
              </button>
            </div>
          )}
        </aside>
        <main className="main-panel">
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
          <div className="view-tabs" role="tablist">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={activeTab === tab.id ? 'active' : ''}
                  onClick={() => { const nextView = tab.id as ViewKind; setActiveTab(nextView); viewStore?.getState().setView(nextView); setSelectedEntity(null); setSelectedRelation(null); }}
                >
                  <Icon size={15} />
                  {tab.label}
                </button>
              );
            })}
            <span className="tab-spacer" />
            <button className="icon-button" title="更多视图" aria-label="更多视图">
              <MoreHorizontal size={17} />
            </button>
          </div>
          {active && <CurrentNoteOrganization store={store} />}
          {active && <div className="editor-host-frame" hidden={activeTab !== 'notes' || (navItem === 'review' && !!ai)}><EditorHost key={active.id} store={store} disabled={busy || !!active.deletedAt} /></div>}
          {navItem === 'review' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="review" query={query} offline={offline} />
          ) : activeTab !== 'notes' && explorer && viewStore ? (
            <KnowledgeViews view={activeTab} projectId={projectId} repository={explorer} store={viewStore} onEntitySelect={selectEntity} onRelationSelect={selectRelation} onOpenNote={openNoteFromView} onSelectAsset={selectAsset} onEventSelect={selectEvent} onCreateNote={async () => { await store.getState().createNote(); const note = store.getState().active; return note ? { id: note.id } : null; }} />
          ) : activeTab === 'graph' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="graph" query={query} offline={offline} />
          ) : activeTab === 'notes' && active ? (
            null
          ) : activeTab === 'notes' && !active ? (
            <div className="view-empty"><div className="empty-icon"><Plus size={20}/></div><h2>从一则笔记开始</h2><p>{projectId === undefined ? '先选择项目或未归属范围，再创建笔记。' : '把想法写下来，内容会自动保存在本机。'}</p><button className="primary-button" type="button" disabled={busy} onClick={() => void store.getState().createNote()}><Plus size={16}/>新建笔记</button></div>
          ) : (
            <EmptyView />
          )}
        </main>
        {inspectorOpen && (
          <aside className="inspector" aria-label="当前内容检视器">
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
            ) : active ? (
              <NoteInspector store={store} busy={busy} inspectorData={inspectorData} selectEntity={selectEntity} selectRelation={selectRelation} onDelete={setConfirmDelete} />
            ) : (
              <div className="inspector-empty">
                <CircleHelp size={17} />
                <p>选择内容后查看属性、关系、来源证据和 AI 线索。</p>
                <button type="button" onClick={() => void store.getState().createNote()}>
                  <Plus size={15} />
                  创建第一则笔记
                </button>
              </div>
            )}
          </aside>
        )}
        {!inspectorOpen && (
          <button
            className="inspector-reveal"
            title="显示检视器"
            aria-label="显示检视器"
            onClick={() => setInspectorOpen(true)}
          >
            <PanelRightOpen size={16} />
          </button>
        )}
      </div>
      <footer className="statusbar">
        <span aria-live="polite">
          {offline ? '离线 · ' : ''}{active && !active.deletedAt ? statusText : '本地工作区'}
        </span>
        <DraftRecoveryControl store={store} />
        {library && <NoteHistoryControl store={store} backend={library} />}
        <span className="workspace-status-hint">{working ? '任务进行中…' : 'AI：手动触发'}</span>
        <span className="workspace-status-hint">本地优先 · 隐私保护</span>
      </footer>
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
      {backupOpen && backups && <BackupPanel store={store} service={backups} onClose={() => setBackupOpen(false)} onRestored={async () => { if (core) onProjectsChanged?.(await core.listAllProjects()); }} />}
    </div>
  );
}
