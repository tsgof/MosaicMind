import { VectorField } from '../ui/VectorField';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Project } from '../domain/core';
import type { DocumentCopy } from '../domain/documentFiles';
import { displayTitle } from '../domain/notes';
import type { MindmapWorkspace } from '../mindmap/workspace';
import { CurrentNoteOrganization, FolderDialog } from '../NoteLibrary';
import type { WorkspaceStore } from '../state/workspace';
import { CommandMenu, type MenuEntry } from './CommandMenu';
import {
  commandContext,
  runCommand,
  type CommandContext,
  type DocumentCommandRegistration,
  type WorkbenchCommand,
} from './commands';
import { DocumentPicker } from './DocumentPicker';
import { CopyDialog, DocumentInformation } from './FileDialogs';
import { WorkspaceDialog } from './WorkspaceDialog';

export interface FileWorkbenchHandle {
  menu(anchor: HTMLElement): void;
  rename(): void;
  picker(): void;
  create(): Promise<string | null>;
  copy(): void;
}
export function FileWorkbench({
  store,
  projects,
  visibleObject,
  showDocument,
  openImport,
  openExport,
  openFormatExport,
  openAssets,
  openBackup,
  openHistory,
  onDelete,
  search,
  controlRef,
  hasBackups,
  hasHistory,
  hasAssets,
  mindmaps,
  showMindmap,
  registered,
}: {
  store: WorkspaceStore;
  projects: Project[];
  visibleObject: CommandContext['visibleObject'];
  showDocument(): void;
  openImport(): void;
  openExport(mode: 'markdown' | 'bundle'): void;
  openFormatExport(): void;
  openAssets(): void;
  openBackup(): void;
  openHistory(): void;
  onDelete(target: { id: string; revision: number; title: string }): void;
  search(): void;
  controlRef: Ref<FileWorkbenchHandle>;
  hasBackups: boolean;
  hasHistory: boolean;
  hasAssets: boolean;
  mindmaps?: MindmapWorkspace | undefined;
  showMindmap?: (() => void) | undefined;
  registered?: DocumentCommandRegistration | undefined;
}) {
  const state = useStore(
    store,
    useShallow((s) => ({
      active: s.active,
      busy: s.busy,
      closing: s.closing,
      invalid: s.editorInvalid,
      composing: s.session?.composing,
      projectId: s.projectId,
      folders: s.folders,
      recent: s.recentNotes,
      recentError: s.recentError,
      copyTask: s.copyTask,
    })),
  );
  const [menu, setMenu] = useState(false),
    [position, setPosition] = useState({ top: 48, left: 8 });
  const trigger = useRef<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<'picker' | 'folder' | 'rename' | 'info' | 'move' | 'copy' | null>(null);
  const [rename, setRename] = useState({ id: '', sessionId: '', value: '' });
  const [copy, setCopy] = useState<DocumentCopy | null>(null),
    [copyConfirmed, setCopyConfirmed] = useState(false);
  const [localError, setLocalError] = useState('');
  const [moveId, setMoveId] = useState('');
  const composing = useRef(false);
  const context = commandContext(store, visibleObject);
  const closeMenu = useCallback((restore = true) => {
    setMenu(false);
    if (restore) trigger.current?.focus();
  }, []);
  const showMenu = (anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    trigger.current = anchor;
    setPosition({
      top: Math.min(rect.bottom + 4, window.innerHeight - 90),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 320)),
    });
    setMenu(true);
    void store.getState().refreshRecent();
  };
  const available = (ctx: CommandContext): true | string => {
    if (state.closing || state.busy) return '请等待当前操作完成';
    if (store.getState().session?.composing || composing.current) return '请先完成当前候选输入';
    if (ctx.visibleObject !== 'document' || !ctx.documentId) return '当前视图没有可操作的文档';
    if (store.getState().active?.id !== ctx.documentId || store.getState().session?.sessionId !== ctx.sessionId)
      return '文档会话已变化，请重新打开菜单';
    return true;
  };
  const writable = (ctx: CommandContext): true | string => {
    const result = available(ctx);
    return result !== true
      ? result
      : state.active?.deletedAt
        ? '回收站文档为只读，请先恢复'
        : state.invalid
          ? '请先撤销不支持的格式'
          : true;
  };
  const globalAvailable = (): true | string =>
    state.busy || state.closing
      ? '请等待当前操作完成'
      : store.getState().session?.composing || composing.current
        ? '请先完成当前候选输入'
        : true;
  const startRename = (ctx = commandContext(store, visibleObject)) => {
    const { active, draft, session } = store.getState();
    if (!active || !draft || !session || writable(ctx) !== true) return;
    setRename({ id: active.id, sessionId: session.sessionId, value: draft.title });
    setLocalError('');
    setDialog('rename');
  };
  const create = async () => {
    if (globalAvailable() !== true) return null;
    await store.getState().createNote();
    const current = store.getState();
    if (!current.active || current.error) return null;
    showDocument();
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('.editor-host-frame:not([hidden]) .title-input')?.focus(),
    );
    return current.active.id;
  };
  useImperativeHandle(controlRef, () => ({
    menu: showMenu,
    rename: () => startRename(commandContext(store, 'document')),
    picker: () => setDialog('picker'),
    create,
    copy: () => newCopy(false),
  }));
  const newCopy = (conversion: boolean) => {
    const pending = store.getState().copyTask;
    const request = pending && !pending.note ? pending.request : store.getState().captureCopy(conversion);
    if (!request) return;
    setCopy(request);
    setCopyConfirmed(!request.conversion);
    setLocalError('');
    setDialog('copy');
  };
  const command = (
    id: string,
    label: string,
    execute: WorkbenchCommand['execute'],
    canExecute: WorkbenchCommand['canExecute'] = globalAvailable,
    shortcut?: string,
  ): WorkbenchCommand => ({ id, label, execute, canExecute, ...(shortcut ? { shortcut } : {}) });
  const defaults = {
    new: command(
      'new',
      visibleObject === 'mindmap' ? '新建独立导图' : '新建文档',
      visibleObject === 'mindmap'
        ? async () => {
            await mindmaps?.create(state.projectId ?? null);
            showMindmap?.();
          }
        : create,
      globalAvailable,
      'Ctrl+N',
    ),
    open: command(
      'open',
      visibleObject === 'mindmap' ? '打开导图列表' : '打开文档…',
      () => {
        if (visibleObject === 'mindmap') {
          document.querySelector<HTMLButtonElement>('[aria-label="显示导图列表"]')?.click();
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[aria-label="搜索导图"]')?.focus());
        } else setDialog('picker');
      },
      globalAvailable,
      'Ctrl+O',
    ),
    save: command(
      'save',
      visibleObject === 'mindmap' ? '保存 / 核实当前导图' : '保存当前文档',
      () => (visibleObject === 'mindmap' ? mindmaps?.save() : store.getState().save(true)),
      visibleObject === 'mindmap'
        ? () => (mindmaps?.get() && !mindmaps.get()?.composing ? true : '请先打开导图并完成候选输入')
        : writable,
      'Ctrl+S',
    ),
    close: command(
      'close',
      visibleObject === 'mindmap' ? '关闭当前导图' : '关闭当前文档',
      () => (visibleObject === 'mindmap' ? mindmaps?.close() : store.getState().closeNote()),
      visibleObject === 'mindmap'
        ? () => (mindmaps?.get() && !mindmaps.get()?.composing ? true : '请先打开导图并完成候选输入')
        : available,
      'Ctrl+W',
    ),
  };
  const commands = registered?.kind === visibleObject ? registered.commands : defaults;
  const entries: MenuEntry[] = [
    commands.new,
    ...(registered ? [{ label: registered.label, children: [registered.commands.new, registered.commands.open] }] : []),
    ...(mindmaps
      ? [
          {
            label: '独立思维导图',
            children: [
              command('new-mindmap', '新建独立导图', async () => {
                showMindmap?.();
                await mindmaps.create(state.projectId ?? null);
              }),
              command('open-mindmaps', '打开项目导图列表', () => {
                showMindmap?.();
                requestAnimationFrame(() =>
                  document.querySelector<HTMLButtonElement>('[aria-label="显示导图列表"]')?.click(),
                );
              }),
            ],
          },
        ]
      : []),
    command(
      'folder',
      '新建文件夹…',
      () => setDialog('folder'),
      () => (state.projectId === undefined ? '先选择项目或未归属范围' : globalAvailable()),
    ),
    commands.open,
    {
      label: '最近打开',
      children: [
        ...state.recent.map((note) =>
          command('recent-' + note.id, displayTitle(note.title), async () => {
            await store.getState().openNote(note.id);
            if (store.getState().active?.id === note.id) showDocument();
          }),
        ),
        command('more-recent', '更多文档…', () => setDialog('picker')),
        command('clear-recent', '清空当前范围最近记录', () => store.getState().clearRecent()),
      ],
    },
    'separator',
    commands.save,
    command(
      'copy',
      state.copyTask && !state.copyTask.note ? '查看并核实副本任务…' : '创建工作区副本…',
      () => newCopy(false),
      (ctx) => (state.copyTask && !state.copyTask.note ? globalAvailable() : writable(ctx)),
    ),
    command('rename', '重命名…', startRename, writable, 'F2'),
    command(
      'move',
      '移动到文件夹…',
      (ctx) => {
        setMoveId(ctx.documentId!);
        setDialog('move');
      },
      (ctx) =>
        writable(ctx) !== true
          ? writable(ctx)
          : (state.active?.projectId ?? null) === state.projectId
            ? true
            : '请先切回文档所属项目',
    ),
    command('history', '查看版本历史…', openHistory, (ctx) =>
      available(ctx) !== true ? available(ctx) : hasHistory ? true : '当前历史后端不可用',
    ),
    command('info', '文档信息…', () => setDialog('info'), available),
    ...(context.format === 'tiptap'
      ? [command('markdown-copy', '新建 Markdown 副本…', () => newCopy(true), writable)]
      : []),
    'separator',
    {
      label: '从磁盘导入',
      children: [
        command('import-markdown', 'Markdown 文档…', openImport, () =>
          state.projectId === undefined ? '先选择目标项目范围' : globalAvailable(),
        ),
        command('import-assets', '素材…', openAssets, () => (hasAssets ? globalAvailable() : '素材仓储不可用')),
      ],
    },
    {
      label: '导出当前文档',
      children: [
        command('export-formats', '转换为其他格式…', openFormatExport, (ctx) =>
          available(ctx) !== true ? available(ctx) : ctx.format === 'markdown' ? true : '请先新建 Markdown 副本',
        ),
        command(
          'export-markdown',
          '原始 Markdown…',
          () => openExport('markdown'),
          (ctx) =>
            available(ctx) !== true ? available(ctx) : ctx.format === 'markdown' ? true : '请先新建 Markdown 副本',
        ),
        command(
          'export-bundle',
          '文档及资源…',
          () => openExport('bundle'),
          (ctx) =>
            available(ctx) !== true ? available(ctx) : ctx.format === 'markdown' ? true : '请先新建 Markdown 副本',
        ),
      ],
    },
    command('backup', '本地备份与恢复…', openBackup, () => (hasBackups ? globalAvailable() : '备份后端不可用')),
    'separator',
    command(
      'delete',
      '移到回收站…',
      (ctx) => {
        const active = store.getState().active;
        if (active && active.id === ctx.documentId)
          onDelete({
            id: active.id,
            revision: active.revision,
            title: displayTitle(store.getState().draft?.title ?? active.title),
          });
      },
      writable,
    ),
    command('trash', '打开回收站', async () => {
      await store.getState().setView('trash');
      showDocument();
    }),
    commands.close,
    command(
      'quit',
      '退出 MosaicMind',
      async () => {
        if (isTauri()) await getCurrentWindow().close();
      },
      () => (isTauri() ? globalAvailable() : '仅桌面窗口支持退出'),
      'Alt+F4',
    ),
  ];
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing.current ||
        store.getState().session?.composing
      )
        return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('dialog[open],[role="dialog"],[role="menu"]')) return;
      if (event.key === 'F2' && target?.closest('.title-input,[data-document-title]')) {
        event.preventDefault();
        startRename();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (
        target?.closest('input,textarea,select,[contenteditable="true"]') &&
        !target.closest('.cm-content,.prose-editor,.markdown-native-input')
      )
        return;
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        search();
        return;
      }
      const action =
        key === 'n'
          ? commands.new
          : key === 'o'
            ? commands.open
            : key === 's'
              ? commands.save
              : key === 'w'
                ? commands.close
                : null;
      if (action) {
        event.preventDefault();
        runCommand(action, commandContext(store, visibleObject));
      }
    };
    const start = () => {
        composing.current = true;
      },
      end = () => {
        composing.current = false;
      };
    window.addEventListener('keydown', handle);
    window.addEventListener('compositionstart', start);
    window.addEventListener('compositionend', end);
    return () => {
      window.removeEventListener('keydown', handle);
      window.removeEventListener('compositionstart', start);
      window.removeEventListener('compositionend', end);
    };
  });
  return (
    <>
      <VectorButton
        id="file-menu-trigger"
        data-file-trigger
        type="button"
        className="file-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={(e) => (menu ? closeMenu() : showMenu(e.currentTarget))}
      >
        文件
        <ChevronDown size={13} />
      </VectorButton>
      {menu && (
        <div className="file-menu-host" style={{ ...position, maxHeight: `calc(100dvh - ${position.top + 8}px)` }}>
          <CommandMenu entries={entries} context={context} close={closeMenu} labelledBy="file-menu-trigger" />
        </div>
      )}
      {dialog === 'picker' && (
        <DocumentPicker
          store={store}
          projects={projects}
          close={() => setDialog(null)}
          imported={openImport}
          opened={showDocument}
        />
      )}
      {dialog === 'folder' && <FolderDialog mode="create" name="" store={store} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && (
        <WorkspaceDialog
          title="重命名文档"
          description="名称保存在工作区，不会修改磁盘源文件名。"
          close={() => setDialog(null)}
        >
          <form
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229 || composing.current))
                e.preventDefault();
            }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (composing.current) return;
              const current = store.getState();
              if (
                current.active?.id !== rename.id ||
                current.session?.sessionId !== rename.sessionId ||
                !current.draft
              ) {
                setLocalError('文档会话已变化，请取消后重试。');
                return;
              }
              current.edit({ ...current.draft, title: rename.value });
              if (await store.getState().save(true)) setDialog(null);
              else setLocalError('重命名未保存，输入仍保留。请重试；冲突可创建副本。');
            }}
          >
            <VectorCopy as="label">
              文档名称
              <VectorField
                aria-label="新文档名称"
                maxLength={200}
                value={rename.value}
                onChange={(e) => setRename((value) => ({ ...value, value: e.target.value }))}
              />
            </VectorCopy>
            {localError && (
              <VectorCopy as="p" role="alert">
                {localError}
              </VectorCopy>
            )}
            <div className="dialog-actions">
              <VectorButton type="button" onClick={() => setDialog(null)}>
                取消
              </VectorButton>
              <VectorButton type="submit" disabled={state.busy || state.closing}>
                保存名称
              </VectorButton>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {dialog === 'info' && state.active && (
        <WorkspaceDialog title="文档信息" close={() => setDialog(null)}>
          <DocumentInformation store={store} projects={projects} />
          <div className="dialog-actions">
            <VectorButton type="button" onClick={() => setDialog(null)}>
              关闭
            </VectorButton>
          </div>
        </WorkspaceDialog>
      )}
      {dialog === 'move' && (
        <WorkspaceDialog
          title="移动到文件夹"
          description="仅在原项目内整理，文档 ID、正文与历史保持不变。"
          close={() => setDialog(null)}
        >
          <CurrentNoteOrganization store={store} targetId={moveId} />
          <div className="dialog-actions">
            <VectorButton type="button" onClick={() => setDialog(null)}>
              完成
            </VectorButton>
          </div>
        </WorkspaceDialog>
      )}
      {dialog === 'copy' && copy && (
        <CopyDialog
          key={copy.operationId}
          store={store}
          request={copy}
          projects={projects}
          confirmed={copyConfirmed}
          confirm={setCopyConfirmed}
          close={() => setDialog(null)}
          opened={showDocument}
        />
      )}
      {state.recentError && menu && (
        <VectorCopy as="p" className="command-error" role="alert">
          {state.recentError}
          <VectorButton type="button" onClick={() => void store.getState().refreshRecent()}>
            重试最近记录
          </VectorButton>
        </VectorCopy>
      )}
    </>
  );
}
