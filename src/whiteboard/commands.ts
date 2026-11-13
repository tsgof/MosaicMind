import type { DocumentCommandRegistration, WorkbenchCommand } from '../workbench/commands';
import type { WhiteboardWorkspace } from './workspace';
export function whiteboardFileCommands(workspace: WhiteboardWorkspace, show: () => Promise<boolean>): DocumentCommandRegistration {
  const ready = () => !workspace.store.getState().closing && !workspace.get()?.composing ? true as const : '请先完成输入或等待关闭操作';
  const command = (id: string, label: string, execute: WorkbenchCommand['execute'], shortcut: string): WorkbenchCommand => ({ id, label, execute, shortcut, canExecute: ready });
  return { kind: 'whiteboard', label: '图示白板', commands: {
    new: command('whiteboard-new', '新建图示白板', async context => { if (await show()) await workspace.create(context.projectId ?? null); }, 'Ctrl+N'),
    open: command('whiteboard-open', '打开白板列表', async () => { if (await show()) workspace.revealList?.(); }, 'Ctrl+O'),
    save: command('whiteboard-save', '保存当前白板', () => workspace.save(), 'Ctrl+S'),
    close: command('whiteboard-close', '关闭当前白板', () => workspace.close(), 'Ctrl+W'),
  } };
}
