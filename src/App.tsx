

import type { Connections } from './application/connections';

import type { WorkspaceStore } from './state/workspace';

import './styles.css';

import { type BackupService } from './BackupPanel';

import type { LibraryRepository } from './repositories/libraryRepository';

import type { AIRepository } from './repositories/aiRepository';

import type { CoreRepository } from './repositories/coreRepository';

import type { ExplorerRepository } from './repositories/explorerRepository';

import type { Project } from './domain/core';

import type { ViewWorkspaceStore } from './state/viewWorkspace';

import type { MindmapWorkspace } from './mindmap/workspace';

import type { WhiteboardWorkspace } from './whiteboard/workspace';

import { AppShell } from './AppShell';
import { useAppController } from './useAppController';
export function App({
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
const model=useAppController({store, backups, library, ai, core, explorer, viewStore, mindmaps, whiteboards, connections, projects, onProjectsChanged});
return <AppShell {...model}/>;
}
