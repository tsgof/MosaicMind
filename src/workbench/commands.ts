import type { WorkspaceStore } from '../state/workspace';

export interface CommandContext {
  projectId: string | null | undefined;
  visibleObject: 'document' | 'knowledge' | 'assets' | 'review' | 'mindmap' | 'whiteboard';
  documentId: string | null;
  sessionId: string | null;
  format: 'markdown' | 'tiptap' | null;
  revision: number | null;
  closing: boolean;
}
export interface WorkbenchCommand {
  id: string;
  label: string;
  shortcut?: string;
  canExecute(context: CommandContext): true | string;
  prepareExecution?(context: CommandContext): (() => void) | null;
  execute(context: CommandContext): void | Promise<unknown>;
}
export interface DocumentCommandRegistration {
  kind: CommandContext['visibleObject']; label: string;
  commands: Record<'new' | 'open' | 'save' | 'close', WorkbenchCommand>;
}
export function commandContext(store: WorkspaceStore, visibleObject: CommandContext['visibleObject']): CommandContext {
  const state = store.getState();
  return { projectId: state.projectId, visibleObject, documentId: visibleObject === 'document' ? state.active?.id ?? null : null,
    sessionId: visibleObject === 'document' ? state.session?.sessionId ?? null : null,
    format: visibleObject === 'document' ? state.active?.content.format ?? null : null,
    revision: visibleObject === 'document' ? state.active?.revision ?? null : null, closing: state.closing };
}
export function runCommand(command: WorkbenchCommand, context: CommandContext): boolean {
  if (command.canExecute(context) !== true) return false;
  void command.execute(context); return true;
}
