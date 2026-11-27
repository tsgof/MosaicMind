import { useCallback, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import type { SourcePatch } from '../../application/markdownPatch';
import type { HostMarkdownPatch } from './cherryAdapter';
import type { DisplayMode } from './markdownDisplayModeOptions';
import type { ResolveVersionedTableActions } from '../PreviewTableActions';
import { planTapdTableImport } from '../markdownTapdImport';
import { planTableLayout, unavailableTableStructure, type TableLayoutEdit } from '../markdownTableLayoutPlan';
import { editableTable, planMarkdownTableEdits, planMarkdownTableMove, queryMarkdownTables,
  readNestedTable, readMarkdownTableCellInput, planMarkdownTableCellInput } from '../markdownTables';

export function useResolvePreviewTableActions({ store, view, busy, canEdit, mode, objectPanelOpen, patch, report }: {
  store: WorkspaceStore;
  view: RefObject<EditorView | null>;
  busy(): boolean;
  canEdit: RefObject<boolean>;
  mode: RefObject<DisplayMode>;
  objectPanelOpen: RefObject<boolean>;
  patch: RefObject<HostMarkdownPatch | null>;
  report(message: string): void;
}) {
  return useCallback<ResolveVersionedTableActions>((offset, version, sessionId, nested, tapd) => {
    const ensureWritable = () => {
      if (objectPanelOpen.current) throw new Error('请先完成或关闭当前对象面板；未修改正文。');
      if (busy() || !canEdit.current || mode.current !== 'split' || !view.current || view.current.state.readOnly ||
        document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('只读、非分栏、候选输入或弹窗期间不能就地修改表格。');
    };
    ensureWritable();
    const session = store.getState().session, content = session?.draft.content;
    if (!session || session.sessionId !== sessionId || session.localVersion !== version || content?.format !== 'markdown')
      throw new Error('表格预览已过期，请等待更新后重试。');
    const { source } = content;
    const commit = (plan: () => SourcePatch[]) => {
      ensureWritable();
      const active = store.getState().session;
      if (active !== session || active.localVersion !== version || active.draft.content.format !== 'markdown' || active.draft.content.source !== source)
        throw new Error('正文已改变，未修改表格；请重新打开行列操作。');
      const patches = plan();
      if (!patches.length) { report('表格没有改变。'); return; }
      if (!patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
      report('表格已更新，可撤销一次还原。');
    };
    if (tapd) {
      const { patches, ...preview } = planTapdTableImport(source, offset);
      return { rows: 0, align: [], apply: unavailableTableStructure, tapd: { ...preview, apply() { commit(() => patches); } } };
    }
    const cell = (row: number, column: number) => {
      const location = { source, tableFrom: offset, row, column, nested: nested ?? false };
      const value = readMarkdownTableCellInput(location);
      return { value, apply(next: string, captureResult?: boolean) {
        let expected = source;
        if (next !== value || captureResult) commit(() => {
          const patches = next === value ? [] : planMarkdownTableCellInput(location, next);
          if (captureResult) expected = patches.reduceRight((text, { from, to, insert }) =>
            text.slice(0, from) + insert + text.slice(to), source);
          return patches;
        });
        return captureResult ? expected : undefined;
      } };
    };
    const layout = (action: TableLayoutEdit) => {
      const { patches, ...plan } = planTableLayout(source, offset, action);
      return { ...plan, apply() { commit(() => patches); } };
    };
    if (nested) {
      const table = readNestedTable(source, offset);
      const align = (table.align ?? table.children[0]!.children.map(() => null)).map(value => value ?? 'default' as const);
      return { rows: table.children.length, align, cell, layout,
        apply: unavailableTableStructure };
    }
    const target = queryMarkdownTables(source).find(table => table.from === offset);
    if (!target) throw new Error('无法定位表格，请在更新后的预览中重试。');
    const table = editableTable(target);
    return { rows: table.rows.length, align: table.align, cell, layout,
      apply(action, splitOverlaps) {
        commit(() => action.kind === 'move_row' || action.kind === 'move_column' ? planMarkdownTableMove({ source, tableFrom: offset, action, splitOverlaps: splitOverlaps ?? false }) :
          planMarkdownTableEdits({ source, tableFrom: offset, actions: [action], splitOverlaps: splitOverlaps ?? false }));
      },
    };
  }, [busy, canEdit, mode, objectPanelOpen, patch, report, store, view]);
}
