import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Command } from 'lucide-react';
import { useStore } from 'zustand';
import { WorkspaceDialog } from './WorkspaceDialog';
import { commandContext, runCommand, type CommandContext, type WorkbenchCommand } from './commands';
import { formatExportCommand, recentDocumentCommands } from './documentCommands';
import type { createEditorCommandRegistry } from './editorCommandRegistry';
import type { WorkspaceStore } from '../state/workspace';
import { VectorButton } from '../ui/VectorButton';
import './commandPalette.css';

export function CommandPaletteControl({ registry, store, visibleObject, showDocument, prepareDocument, openExport, focusWriting }: {
  registry: ReturnType<typeof createEditorCommandRegistry>;
  store: WorkspaceStore;
  visibleObject: CommandContext['visibleObject'];
  showDocument(): void;
  prepareDocument(): Promise<boolean>;
  openExport(): void;
  focusWriting?: WorkbenchCommand | undefined;
}) {
  const [open, setOpen] = useState(false);
  const allowed = useCallback(() => !store.getState().session?.composing &&
    !document.querySelector('dialog[open],[role="menu"],.appearance-popover'), [store]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 || !event.ctrlKey ||
        !event.shiftKey || event.altKey || event.metaKey || event.code !== 'KeyP' || !allowed()) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [allowed]);
  const close = () => flushSync(() => setOpen(false));
  return <>
    <VectorButton type="button" className="icon-button" aria-label="命令面板" aria-haspopup="dialog"
      aria-keyshortcuts="Control+Shift+P" title="命令面板（Ctrl+Shift+P）"
      onMouseDown={event => { if (store.getState().session?.composing) event.preventDefault(); }}
      onClick={() => { if (allowed()) setOpen(true); }}><Command size={17} /></VectorButton>
    {open && <CommandPalette {...{ registry, store, visibleObject, showDocument, prepareDocument, openExport, focusWriting, close }} />}
  </>;
}

function CommandPalette({ registry, store, visibleObject, showDocument, prepareDocument, openExport, focusWriting, close }: {
  registry: ReturnType<typeof createEditorCommandRegistry>;
  store: WorkspaceStore;
  visibleObject: CommandContext['visibleObject'];
  showDocument(): void;
  prepareDocument(): Promise<boolean>;
  openExport(): void;
  focusWriting?: WorkbenchCommand | undefined;
  close(): void;
}) {
  const id = useId();
  const [query, setQuery] = useState(''), [selectedId, setSelectedId] = useState('');
  const composing = useRef(false);
  const recent = useStore(store, state => state.recentNotes);
  const recentError = useStore(store, state => state.recentError);
  const editor = useStore(registry, state => state.commands);
  const context = commandContext(store, visibleObject);
  useEffect(() => { void store.getState().refreshRecent(); }, [store]);
  const commands = [...(editor.length ? editor.filter(command => context.visibleObject === 'document' || !command.id.startsWith('heading-')) : [{
    id: 'display-unavailable', label: '切换编辑模式', canExecute: () => '请打开 Markdown 文档', execute: () => {},
  }]), ...(focusWriting ? [focusWriting] : []), { ...formatExportCommand(store, openExport), label: '导出当前文档 · 转换为其他格式…' },
  ...recentDocumentCommands(store, recent, showDocument, prepareDocument).map(command => ({ ...command, label: `最近文档 · ${command.label}` }))];
  const tokens = query.toLocaleLowerCase().trim().split(/\s+/);
  const rows = commands.filter(command => tokens.every(token => command.label.toLocaleLowerCase().includes(token))).slice(0, 150);
  const chosen = rows.find(row => row.id === selectedId) ?? rows.find(row => row.canExecute(context) === true) ?? rows[0];
  const option = (command: WorkbenchCommand) => `${id}-${command.id}`;
  const execute = (command: WorkbenchCommand) => {
    const current = commandContext(store, visibleObject);
    if (composing.current || command.canExecute(current) !== true) return;
    if (command.prepareExecution) {
      const executePrepared = command.prepareExecution(current);
      if (!executePrepared) return;
      close();
      executePrepared();
      return;
    }
    close();
    runCommand(command, commandContext(store, visibleObject));
  };
  return <WorkspaceDialog title="命令面板" close={close}>
    <input data-autofocus className="command-palette-input" role="combobox" aria-label="搜索命令" aria-autocomplete="list"
      aria-expanded="true" aria-controls={id} aria-activedescendant={chosen && option(chosen)} placeholder="搜索命令、标题或最近文档"
      value={query} onChange={event => { setQuery(event.target.value); setSelectedId(''); }}
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={event => {
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        if (event.key === 'Enter' && chosen) { event.preventDefault(); execute(chosen); }
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows.length) {
          event.preventDefault();
          const index = rows.indexOf(chosen!);
          const next = rows[(index + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]!;
          setSelectedId(next.id);
          document.getElementById(option(next))?.scrollIntoView({ block: 'nearest' });
        }
      }} />
    <div className="command-palette-list" id={id} role="listbox" aria-label="命令结果">
      {rows.map(command => {
        const available = command.canExecute(context);
        return <button type="button" role="option" tabIndex={-1} key={command.id} id={option(command)}
          aria-selected={chosen === command} aria-disabled={available !== true}
          onMouseDown={event => event.preventDefault()} onClick={() => execute(command)}>
          <span>{command.label}</span>{available !== true && <small>{available}</small>}
        </button>;
      })}
    </div>
    {!rows.length && <p role="status">没有匹配的命令</p>}
    {recentError && <p role="status">{recentError}</p>}
    <div className="dialog-actions"><VectorButton type="button" onClick={close}>关闭</VectorButton></div>
  </WorkspaceDialog>;
}
