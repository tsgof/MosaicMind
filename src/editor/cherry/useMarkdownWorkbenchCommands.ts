import { useMemo } from 'react';
import { navigationHandler, trustedNavigationGrant, type NavigationResult } from '../../application/navigationHandler';
import type { NavigationEntry } from '../quickNavigation';
import { documentCommandAvailability } from '../../workbench/documentCommands';
import { useRegisterEditorCommands } from '../../workbench/editorCommandRegistry';
import type { WorkbenchCommand } from '../../workbench/commands';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

const modes = [['source', '源码'], ['split', '分栏'], ['live', '即时编辑'], ['preview', '阅读预览']] as const;

export function useMarkdownWorkbenchCommands(model: CherryEditorPanelModel, entries: readonly (NavigationEntry & { sectionPath: string })[],
  result: NavigationResult | null, report: (message: string) => void) {
  const { store, mode, changeMode } = model;
  const commands = useMemo<WorkbenchCommand[]>(() => {
    const display = modes.map(([id, label]): WorkbenchCommand => ({ id: `display-${id}`, label: `切换编辑模式 · ${label}`,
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
    return [...display, ...entries.filter(entry => entry.type === 'heading').map(locate)];
  }, [store, mode, changeMode, entries, result, report]);
  useRegisterEditorCommands(commands);
}
