import { VectorCopy } from './ui/VectorCopy';
import { VectorButton } from './ui/VectorButton';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri, invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import { listenForWorkspaceClose } from './lifecycle/closeWorkspace';
import { App } from './App';
import {
  openRepository,
  openBackupService,
  openLibraryRepository,
  openAIRepository,
  openCoreRepository,
  openExplorerRepository,
} from './repositories/openRepository';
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
import { MindmapWorkspace } from './mindmap/workspace';
import { WhiteboardWorkspace } from './whiteboard/workspace';
import { NativeWhiteboardRepository } from './whiteboard/repository';
import { NativeMindmapRepository } from './mindmap/repository';
import { createConnections, type Connections } from './application/connections';
import {
  AttemptOwner,
  runStartupAttempt,
  startupFailure,
  StartupFailure,
  type StartupDiagnostic,
  type StartupPhase,
} from './startup/bootstrapRuntime';

interface StartupRuntime {
  store: WorkspaceStore;
  backups: BackupService;
  library: LibraryRepository;
  ai: AIRepository;
  core: CoreRepository;
  explorer: ExplorerRepository;
  viewStore: ViewWorkspaceStore;
  mindmaps: MindmapWorkspace;
  whiteboards: WhiteboardWorkspace;
  connections: Connections;
  projects: Project[];
}
interface AttemptState {
  repository?: Awaited<ReturnType<typeof openRepository>>;
  library?: LibraryRepository;
  ai?: AIRepository;
  core?: CoreRepository;
  explorer?: ExplorerRepository;
  backups?: BackupService;
  store?: WorkspaceStore;
  viewStore?: ViewWorkspaceStore;
  mindmaps?: MindmapWorkspace;
  whiteboards?: WhiteboardWorkspace;
  connections?: Connections;
  projects: Project[];
}

const stageMessage = (diagnostic: StartupDiagnostic) =>
  `启动阶段失败：${diagnostic.stage}（${diagnostic.code}，${Math.round(diagnostic.durationMs)}ms）`;

function buildPhases(state: AttemptState): readonly StartupPhase<unknown>[] {
  return [
    {
      stage: 'native-readiness',
      run: async () => {
        if (!isTauri()) throw startupFailure('native-readiness', 'NATIVE_UNAVAILABLE', false);
      },
    },
    {
      stage: 'database-migration',
      run: async () => {
        state.repository = await openRepository();
        state.library = await openLibraryRepository();
        state.ai = await openAIRepository();
        state.core = await openCoreRepository();
        state.explorer = await openExplorerRepository();
      },
    },
    {
      stage: 'recovery-check',
      run: async () => {
        if (!state.ai) throw startupFailure('recovery-check', 'DATABASE_NOT_READY');
        await state.ai.recoverInterrupted();
        state.backups = await openBackupService();
      },
    },
    {
      stage: 'session-workspace',
      run: async ({ owner }) => {
        if (!state.repository || !state.library || !state.core || !state.explorer)
          throw startupFailure('session-workspace', 'DATABASE_NOT_READY');
        state.store = createWorkspaceStore(state.repository, 600, undefined, { backend: state.library }, undefined, {
          port: nativeDraftPort,
          verifyResource: (noteId, id) => invoke('verify_document_resource', { noteId, id }),
        });
        owner.own(() => state.store?.getState().dispose());
        const projects = await state.core.listAllProjects();
        state.projects = projects;
        const stored = localStorage.getItem('mosaicmind-project');
        const initial =
          stored === '__unassigned'
            ? null
            : projects.some((project) => project.id === stored)
              ? stored
              : (projects[0]?.id ?? null);
        await state.store.getState().setProjectId(initial);
        state.viewStore = createViewWorkspaceStore(state.explorer);
        await state.viewStore.getState().setProject(initial);
        state.mindmaps = new MindmapWorkspace(new NativeMindmapRepository());
        owner.own(state.mindmaps);
        await state.mindmaps.initialize();
        state.whiteboards = new WhiteboardWorkspace(new NativeWhiteboardRepository());
        owner.own(state.whiteboards);
        await state.whiteboards.initialize();
      },
    },
    {
      stage: 'close-protection',
      run: async ({ owner }) => {
        if (!state.store || !state.viewStore || !state.mindmaps || !state.backups)
          throw startupFailure('close-protection', 'SESSION_NOT_READY');
        const close = await listenForWorkspaceClose(
          state.store,
          getCurrentWindow(),
          async () => {
            const results = await Promise.allSettled([
              state.viewStore!.getState().flushPending(),
              markdownSettings.getState().flush(),
            ]);
            const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
            if (failures.length)
              throw new AggregateError(
                failures.map((result) => result.reason),
                'View or settings flush failed',
              );
          },
          () => state.backups!.getState().flush(),
          async () => {
            const all = await Promise.allSettled([state.mindmaps!.flush(), state.whiteboards!.flush()]);
            return all.every((r) => r.status === 'fulfilled' && r.value);
          },
        );
        owner.own(close);
        const progress = await listen<{ id: string; phase: string }>('document-backup-progress', (event) =>
          state.backups?.getState().progress(event.payload.id, event.payload.phase),
        );
        owner.own(progress);
      },
    },
    {
      stage: 'connections',
      run: async ({ owner }) => {
        if (!state.repository || !state.store || !state.mindmaps)
          throw startupFailure('connections', 'SESSION_NOT_READY');
        state.connections = createConnections(state.repository, state.store, state.mindmaps, state.whiteboards);
        owner.own(state.connections);
        await state.connections.initialize();
      },
    },
    {
      stage: 'renderer-ready',
      run: async () => {
        if (
          !state.store ||
          !state.backups ||
          !state.library ||
          !state.ai ||
          !state.core ||
          !state.explorer ||
          !state.viewStore ||
          !state.mindmaps ||
          !state.whiteboards ||
          !state.connections
        )
          throw startupFailure('renderer-ready', 'RUNTIME_INCOMPLETE', false);
        return {
          store: state.store,
          backups: state.backups,
          library: state.library,
          ai: state.ai,
          core: state.core,
          explorer: state.explorer,
          viewStore: state.viewStore,
          mindmaps: state.mindmaps,
          whiteboards: state.whiteboards,
          connections: state.connections,
          projects: state.projects,
        } satisfies StartupRuntime;
      },
    },
  ];
}

export function Bootstrap() {
  const [runtime, setRuntime] = useState<StartupRuntime | null>(null);
  const [diagnostic, setDiagnostic] = useState<StartupDiagnostic | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const owner = new AttemptOwner();
    const state: AttemptState = { projects: [] };
    let active = true;
    let committed = false;
    void runStartupAttempt<StartupRuntime>(buildPhases(state), controller.signal, owner)
      .then((value) => {
        if (active && !controller.signal.aborted) {
          committed = true;
          setRuntime(value);
        }
      })
      .catch((error) => {
        if (active && error instanceof StartupFailure) setDiagnostic(error.diagnostic);
      })
      .finally(() => {
        if (!committed) void owner.dispose();
      });
    return () => {
      active = false;
      controller.abort();
      void owner.dispose();
    };
  }, [attempt]);
  if (runtime)
    return (
      <App
        connections={runtime.connections}
        store={runtime.store}
        backups={runtime.backups}
        library={runtime.library}
        ai={runtime.ai}
        core={runtime.core}
        explorer={runtime.explorer}
        viewStore={runtime.viewStore}
        mindmaps={runtime.mindmaps}
        whiteboards={runtime.whiteboards}
        projects={runtime.projects}
        onProjectsChanged={(projects) => setRuntime((previous) => (previous ? { ...previous, projects } : previous))}
      />
    );
  return (
    <VectorCopy as="div" className="boot-screen" role={diagnostic ? 'alert' : 'status'}>
      <VectorCopy as="h1">MosaicMind</VectorCopy>
      <VectorCopy as="p">{diagnostic ? stageMessage(diagnostic) : '正在打开本地工作区…'}</VectorCopy>
      {diagnostic?.retryable && isTauri() && (
        <VectorButton
          type="button"
          onClick={() => {
            setDiagnostic(null);
            setRuntime(null);
            setAttempt((value) => value + 1);
          }}
        >
          重试
        </VectorButton>
      )}
    </VectorCopy>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Bootstrap />
  </StrictMode>,
);
