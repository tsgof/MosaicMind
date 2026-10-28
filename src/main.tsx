import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listenForWorkspaceClose } from './lifecycle/closeWorkspace';
import { App } from './App';
import { openRepository, openBackupService, openLibraryRepository, openAIRepository, openCoreRepository, openExplorerRepository } from './repositories/openRepository';
import type { AIRepository } from './repositories/aiRepository';
import type { BackupService } from './BackupPanel';
import type { LibraryRepository } from './repositories/libraryRepository';
import { createWorkspaceStore, type WorkspaceStore } from './state/workspace';
import { createViewWorkspaceStore, type ViewWorkspaceStore } from './state/viewWorkspace';
import type { CoreRepository } from './repositories/coreRepository';
import type { ExplorerRepository } from './repositories/explorerRepository';
import type { Project } from './domain/core';
import './styles.css';
import { markdownSettings } from './editor/markdownSettings';
import { nativeDraftPort } from './services/draftRecovery';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { MindmapWorkspace } from './mindmap/workspace';
import { NativeMindmapRepository } from './mindmap/repository';
import { createConnections, type Connections } from './application/connections';

export function Bootstrap() {
  const [store, setStore] = useState<WorkspaceStore | null>(null);
  const [backups, setBackups] = useState<BackupService | undefined>();
  const [library, setLibrary] = useState<LibraryRepository | undefined>();
  const [ai, setAi] = useState<AIRepository | undefined>();
  const [core, setCore] = useState<CoreRepository | undefined>();
  const [explorer, setExplorer] = useState<ExplorerRepository | undefined>();
  const [viewStore, setViewStore] = useState<ViewWorkspaceStore | undefined>();
  const [mindmaps, setMindmaps] = useState<MindmapWorkspace | undefined>();
  const [connections, setConnections] = useState<Connections | undefined>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let current: WorkspaceStore | null = null;
    let external: Connections | undefined;
    let mapWorkspace: MindmapWorkspace | null = null;
    let unlisten: (() => void) | undefined;
    if (!isTauri()) {
      setError('请通过 MosaicMind 桌面应用启动。本地 SQLite 数据库仅在桌面环境中可用。');
      return;
    }
    void (async () => {
      try {
        const repository = await openRepository();
        const library = await openLibraryRepository();
        const ai = await openAIRepository();
        const core = await openCoreRepository();
        const explorer = await openExplorerRepository();
        await ai.recoverInterrupted();
        const backupService = await openBackupService();
        current = createWorkspaceStore(repository, 600, undefined, { backend: library }, undefined, {
          port: nativeDraftPort, verifyResource: (noteId, id) => invoke('verify_document_resource', { noteId, id }),
        });
        const projects = await core.listAllProjects();
        const storedProject = localStorage.getItem('mosaicmind-project');
        const initialProject = storedProject === '__unassigned' ? null : projects.some(project => project.id === storedProject) ? storedProject : projects[0]?.id ?? null;
        await current.getState().setProjectId(initialProject);
        const viewWorkspace = createViewWorkspaceStore(explorer);
        mapWorkspace = new MindmapWorkspace(new NativeMindmapRepository());
        await mapWorkspace.initialize();
        await viewWorkspace.getState().setProject(initialProject);
        try {
          unlisten = await listenForWorkspaceClose(current, getCurrentWindow(), async () => {
            await Promise.all([viewWorkspace.getState().flushPending(), markdownSettings.getState().flush()]);
          }, () => backupService.getState().flush(), () => mapWorkspace!.flush());
          const unlistenBackup = await listen<{ id: string; phase: string }>('document-backup-progress', event => backupService.getState().progress(event.payload.id, event.payload.phase));
          const unlistenClose = unlisten;
          unlisten = () => { unlistenBackup(); unlistenClose(); };
        } catch {
          if (!cancelled) setError('无法注册关闭保护，工作区尚未开放编辑。请重试或检查桌面窗口权限。');
          return;
        }
        if (cancelled) { unlisten(); current.getState().dispose(); return; }
        await current.getState().initialize();
        external = createConnections(repository, current, mapWorkspace);
        await external.initialize();
        if (cancelled) { external.dispose(); return; }
        setConnections(external);
        if (!cancelled) { setMindmaps(mapWorkspace); setBackups(backupService); setLibrary(library); setAi(ai); setCore(core); setExplorer(explorer); setViewStore(viewWorkspace); setProjects(projects); setStore(current); setError(null); }
        else current.getState().dispose();
      } catch {
        if (!cancelled) setError('无法打开本地数据库。请检查磁盘空间与文件权限，然后重试。');
      }
    })();
    return () => { cancelled = true; unlisten?.(); external?.dispose(); current?.getState().dispose(); mapWorkspace?.dispose(); };
  }, [attempt]);

  if (store) return <App connections={connections} store={store} backups={backups} library={library} ai={ai} core={core} explorer={explorer} viewStore={viewStore} mindmaps={mindmaps} projects={projects} onProjectsChanged={setProjects} />;
  return <div className="boot-screen" role="status"><h1>MosaicMind</h1><p>{error ?? '正在打开本地工作区…'}</p>{error && isTauri() && <button type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>重试</button>}</div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Bootstrap /></StrictMode>);
