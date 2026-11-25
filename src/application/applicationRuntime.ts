import type { WorkspaceStore } from '../state/workspace';

export interface OperationControl {
  controller: AbortController;
  started: boolean;
  principal: string;
  projectId: string | null;
  noteId: string | null;
}

interface ApplicationRuntime {
  tail: Promise<void>;
  queued: number;
  controls: Map<string, OperationControl>;
}

const runtimes = new WeakMap<WorkspaceStore, ApplicationRuntime>();

export function applicationRuntime(store: WorkspaceStore): ApplicationRuntime {
  const runtime = runtimes.get(store) ?? { tail: Promise.resolve(), queued: 0, controls: new Map() };
  runtimes.set(store, runtime);
  return runtime;
}

export type Runtime = ReturnType<typeof applicationRuntime>;
