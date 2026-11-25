import { displayTitle } from '../domain/notes';
import type { WorkspaceStore } from '../state/workspace';
import type { CommandContext, WorkbenchCommand } from './commands';

export function documentCommandAvailability(store: WorkspaceStore, context: CommandContext): true | string {
  const { active, draft, session, busy, closing } = store.getState();
  if (busy || closing) return '请等待当前操作完成';
  if (session?.composing) return '请先完成当前候选输入';
  if (context.visibleObject !== 'document' || !active || active.id !== context.documentId || session?.sessionId !== context.sessionId)
    return '当前视图没有可操作的文档';
  if (draft?.content.format !== 'markdown') return '请先新建 Markdown 副本';
  return true;
}

export function recentDocumentCommands(store: WorkspaceStore, recent: readonly { id: string; title: string }[], showDocument: () => void, prepare?: () => Promise<boolean>): WorkbenchCommand[] {
  return recent.map(note => ({ id: `recent-${note.id}`, label: displayTitle(note.title),
    canExecute(context) {
      const { projectId, recentNotes, busy, closing, session } = store.getState();
      if (busy || closing) return '请等待当前操作完成';
      if (session?.composing) return '请先完成当前候选输入';
      if (context.projectId !== projectId || !recentNotes.some(item => item.id === note.id)) return '此文档已不在当前最近记录中';
      return true;
    },
    async execute() {
      if (prepare && !await prepare()) return;
      await store.getState().openNote(note.id);
      if (store.getState().active?.id === note.id) showDocument();
    },
  }));
}

export function formatExportCommand(store: WorkspaceStore, openFormats: () => void): WorkbenchCommand {
  return { id: 'export-formats', label: '转换为其他格式…',
    canExecute: context => documentCommandAvailability(store, context), execute: openFormats };
}

export function exportDocumentCommands(store: WorkspaceStore, open: (mode: 'markdown' | 'bundle') => void, openFormats: () => void): WorkbenchCommand[] {
  const canExecute = (context: CommandContext) => documentCommandAvailability(store, context);
  return [
    formatExportCommand(store, openFormats),
    { id: 'export-markdown', label: '原始 Markdown…', canExecute, execute: () => open('markdown') },
    { id: 'export-bundle', label: '文档及资源…', canExecute, execute: () => open('bundle') },
  ];
}

export function externalDocumentCommands(open: (() => void) | undefined, canExecute: WorkbenchCommand['canExecute']): WorkbenchCommand[] {
  return open ? [{ id: 'open-external', label: '打开外部 .md…', execute: open, canExecute }] : [];
}

export function importDocumentCommands(available: () => true | string, projectId: string | null | undefined,
  openMarkdown: () => void, openAssets: () => void, hasAssets: boolean): WorkbenchCommand[] {
  const command = makeFileCommand(available);
  return [
    command('import-markdown', 'Markdown 文档…', openMarkdown, () =>
      projectId === undefined ? '先选择目标项目范围' : available()),
    command('import-assets', '素材…', openAssets, () => hasAssets ? available() : '素材仓储不可用'),
  ];
}

export function makeFileCommand(availability: WorkbenchCommand['canExecute']) {
  return (id: string, label: string, execute: WorkbenchCommand['execute'],
    canExecute: WorkbenchCommand['canExecute'] = availability, shortcut?: string): WorkbenchCommand =>
    ({ id, label, execute, canExecute, ...(shortcut ? { shortcut } : {}) });
}
