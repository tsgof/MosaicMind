import { useCallback,useEffect,useRef,useState,type FormEvent } from 'react';
import { useTheme } from './useTheme';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { type FileWorkbenchHandle } from './workbench/FileWorkbench';
import type { Connections } from './application/connections';
import { markdownSettings } from './editor/markdownSettings';
import { FilePlus2,GitBranch,Grid2X2,Network,SlidersHorizontal } from 'lucide-react';
import type { WorkspaceStore } from './state/workspace';
import './styles.css';
import { type BackupService } from './BackupPanel';
import type { LibraryRepository } from './repositories/libraryRepository';
import type { Asset } from './domain/library';
import { importAsset } from './services/assetImporter';
import { createAssetStorage } from './services/assetStorage';
import type { AIRepository } from './repositories/aiRepository';
import type { CoreRepository } from './repositories/coreRepository';
import type { ExplorerRepository } from './repositories/explorerRepository';
import type { Project } from './domain/core';
import type { ExplorerEntity,ExplorerEvidence,ExplorerRelation,ExplorerTimelineEvent } from './domain/explorer';
import type { ViewWorkspaceStore } from './state/viewWorkspace';
import type { MindmapWorkspace } from './mindmap/workspace';
import type { WhiteboardWorkspace } from './whiteboard/workspace';

export function useAppController({
  store,
  backups,
  library,
  ai,
  core,
  explorer,
  viewStore,
  mindmaps,
  whiteboards,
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
  whiteboards?: WhiteboardWorkspace | undefined;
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

  const [activeTab, setActiveTab] = useState<'notes' | 'canvas' | 'mindmap' | 'graph' | 'timeline' | 'standalone' | 'whiteboard'>('notes');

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

  const boardVisible = activeTab === 'whiteboard' && navItem === 'notes';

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
    if (activeTab === 'whiteboard' && whiteboards && !await whiteboards.protect()) return false;
    if (activeTab !== 'canvas' || !viewStore) return true;
    try { await viewStore.getState().flushPending(); return true; }
    catch { return false; }
  }, [activeTab, viewStore, whiteboards]);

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
    ...(whiteboards ? [{ id: 'whiteboard', label: '图示白板', icon: Grid2X2 }] : []),
    { id: 'canvas', label: '知识画布', icon: Grid2X2 },
    { id: 'mindmap', label: '实体导图', icon: GitBranch },
    { id: 'graph', label: '知识图谱', icon: Network },
    { id: 'timeline', label: '时间线', icon: SlidersHorizontal },
  ];
return { searchOpen, fileInputRef, importFiles, mapVisible, collapsed, setCollapsed, store, projects, mindmaps, showMindmap, whiteboards, flushCanvasBeforeLeaving, setActiveTab, setNavItem, boardVisible, noteVisible, navItem, showDocument, importRef, exportRef, setBackupOpen, historyRef, setConfirmDelete, focusSearch, filesRef, backups, library, busy, projectId, setProjectFormOpen, selectProject, core, tabs, activeTab, explorer, viewStore, setSelectedEntity, setSelectedRelation, setSelectedAsset, setSelectedEvent, ai, connections, setConnectionsOpen, setSettingsOpen, theme, toggleTheme, inspectorOpen, view, setInspectorOpen, projectFormOpen, projectComposing, submitProject, projectName, setProjectName, projectDescription, setProjectDescription, projectError, setProjectError, projectCreating, searchRef, query, importing, assetTask, cancelAssetImport, assets, selectedAssets, setSelectedAssets, refreshAssets, active, error, editorInvalid, offline, selectEntity, selectRelation, openNoteFromView, selectAsset, selectEvent, selectedEvent, openEvidenceSource, selectedAsset, inspectorData, selectedRelation, selectedEntity, focusEntityInGraph, statusText, tabMovesFocus, toggleTabFocus, working, settingsOpen, connectionsOpen, confirmDelete, backupOpen };
}
