import { isBodyPanelKind } from '../markdownBodyPanelInsert';
import { useMemo } from 'react';
import { navigationHandler, trustedNavigationGrant, type NavigationResult } from '../../application/navigationHandler';
import type { NavigationEntry } from '../quickNavigation';
import { documentCommandAvailability } from '../../workbench/documentCommands';
import { useRegisterEditorCommands } from '../../workbench/editorCommandRegistry';
import type { WorkbenchCommand } from '../../workbench/commands';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

import { writingFormats, canApplyWritingFormat, writingEntryCommands, type WritingEntry } from './writingFormats';
import { markdownDisplayModes } from './markdownDisplayModeOptions';
import { prepareWritingHalfWidth, selectedFullWidth } from './writingHalfWidth';

export function useMarkdownWorkbenchCommands(model: CherryEditorPanelModel, entries: readonly (NavigationEntry & { sectionPath: string })[],
  result: NavigationResult | null, report: (message: string) => void, openWritingEntry?: (entry: WritingEntry) => void) {
  const { store, mode, changeMode, openObjectAtCaret, disabled, writingPrototype, view, run, composing, canEdit, tablePatch, toolbar } = model;
  const commands = useMemo<WorkbenchCommand[]>(() => {
    const display = markdownDisplayModes.map(([id, label]): WorkbenchCommand => ({ id: `display-${id}`, label: `切换编辑模式 · ${label}`,
      canExecute: context => {
        const available = documentCommandAvailability(store, context);
        return available !== true ? available : id === mode ? '当前已使用此模式' : true;
      },
      execute: () => changeMode(id),
    }));
    const snapshot = result?.snapshot;
    const locate = (entry: (typeof entries)[number]): WorkbenchCommand => ({
      id: `heading-${snapshot?.localVersion}-${entry.id}`, label: `定位标题 · ${entry.sectionPath}`,
      canExecute(context) {
        const available = documentCommandAvailability(store, context), state = store.getState();
        if (available !== true) return available;
        if (state.active?.deletedAt) return '回收站中的文档不可定位';
        return snapshot && snapshot.sessionId === state.session?.sessionId && snapshot.localVersion === state.session?.localVersion
          ? true : '标题正在更新，请稍后重试';
      },
      async execute() {
        if (!snapshot) return;
        const receipt = await navigationHandler(store).run({ action: 'locate', snapshot, entryId: entry.id }, () => trustedNavigationGrant(store));
        if (receipt.error) report(receipt.error.message);
      },
    });
    const object: WorkbenchCommand = { id: 'markdown-object-at-caret', label: '编辑光标处表格或图片',
      canExecute(context) {
        const available = documentCommandAvailability(store, context);
        return available !== true ? available : disabled || mode === 'preview' ? '请返回可编辑模式' : true;
      }, execute: openObjectAtCaret,
    };
    const writingAvailable: WorkbenchCommand['canExecute'] = context => {
      const available = documentCommandAvailability(store, context);
      return available !== true ? available : disabled || mode === 'preview' ? '请返回可编辑模式' : true;
    };
    const prepareHalfWidth: NonNullable<WorkbenchCommand['prepareExecution']> = () => {
      const editor = view.current, from = editor ? selectedFullWidth(editor) : null;
      const apply = editor && from !== null && prepareWritingHalfWidth({ store, view, canEdit, composing, tablePatch }, editor, from, true);
      return apply ? () => { if (!apply()) report('正文或选区已变化，未转换符号。'); } : null;
    };
    const halfWidth: WorkbenchCommand = {
      id: 'markdown-half-width', label: '将选中的符号转半角',
      canExecute(context) {
        const available = writingAvailable(context), editor = view.current, session = store.getState().session;
        if (available !== true) return available;
        if (mode === 'live') return '请切换到源码或分栏';
        if (!editor || editor.state.readOnly || composing.current || editor.compositionStarted || session?.composing || session?.recoveryHold)
          return '当前正文不可修改';
        return selectedFullWidth(editor) !== null ? true : '请选择一个可转换的全角符号';
      },
      prepareExecution: prepareHalfWidth,
      execute: context => prepareHalfWidth(context)?.(),
    };
    const entryCommands = writingPrototype && openWritingEntry ? writingEntryCommands.map(([entry, label]): WorkbenchCommand => ({
      id: `markdown-writing-open-${entry}`, label,
      canExecute: context => toolbar.visible ? writingAvailable(context) : '请先显示写作工具栏',
      execute: () => openWritingEntry(entry),
    })) : [];
    const formats = writingPrototype ? writingFormats.map((item): WorkbenchCommand => ({
      id: `markdown-writing-${item.id}`, label: item.label,
      canExecute: writingAvailable,
      execute() {
        if (view.current && !composing.current && !view.current.compositionStarted && (isBodyPanelKind(item.action.kind) || canApplyWritingFormat(view.current.state))) run(item.action);
        else report('当前位置不支持此写作命令。');
      },
    })) : [];
    return [...display, toolbar.command, object, halfWidth, ...formats, ...entryCommands, ...entries.filter(entry => entry.type === 'heading').map(locate)];
  }, [store, mode, changeMode, entries, result, report, openObjectAtCaret, disabled, writingPrototype, view, run, composing, canEdit, tablePatch, openWritingEntry, toolbar]);
  useRegisterEditorCommands(commands);
}
