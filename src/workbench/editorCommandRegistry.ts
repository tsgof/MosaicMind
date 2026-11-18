import { createContext, useContext, useLayoutEffect } from 'react';
import { createStore } from 'zustand';
import type { WorkbenchCommand } from './commands';

export function createEditorCommandRegistry() {
  return createStore(() => ({ commands: [] as WorkbenchCommand[] }));
}
export const EditorCommandRegistry = createContext<ReturnType<typeof createEditorCommandRegistry> | null>(null);

export function useRegisterEditorCommands(commands: WorkbenchCommand[]) {
  const registry = useContext(EditorCommandRegistry);
  useLayoutEffect(() => {
    if (!registry) return;
    registry.setState({ commands });
    return () => {
      if (registry.getState().commands === commands) registry.setState({ commands: [] });
    };
  }, [registry, commands]);
}
