import { ExportPreview } from './ExportPreview';
import { protectedKey } from './keyboard';
import './mindmap.css';
import { useWorkbenchState } from './useWorkbenchState';
import { VersionHistoryPanel } from './VersionHistoryPanel';
import { createWorkbenchActions } from './workbenchActions';
import { WorkbenchBody } from './WorkbenchBody';
import { WorkbenchDialogs } from './WorkbenchDialogs';
import { createWorkbenchFiles } from './workbenchFiles';
import { WorkbenchStatus } from './WorkbenchStatus';
import { WorkbenchToolbar } from './WorkbenchToolbar';
import { type MindmapWorkbenchProps } from './workbenchTypes';
export function MindmapWorkbench(props: MindmapWorkbenchProps) {
  const stateModel = useWorkbenchState(props);
  const model = {
    ...props,
    ...stateModel,
    ...createWorkbenchActions(stateModel, props),
    ...createWorkbenchFiles(stateModel, props),
  };
  const {
    workspace,
    mapSearch,
    searchReturn,
    searchSelection,
    s,
    exportPreview,
    setExportPreview,
    compositionEpoch,
    composing,
    onKey,
    exportGenerated,
  } = model;
  return (
    <section
      className="map-workbench"
      aria-label="独立思维导图工作台"
      onKeyDownCapture={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
        if (!s || (e.target as HTMLElement).closest('dialog,[role="dialog"]')) return;
        e.stopPropagation();
        if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, !!s.composing || composing.current)) return;
        e.preventDefault();
        if (!mapSearch.open) {
          const el = document.activeElement;
          searchReturn.current = el instanceof HTMLElement ? el : null;
          searchSelection.current =
            el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
              ? [el.selectionStart, el.selectionEnd, el.selectionDirection]
              : null;
          workspace.search.open();
        } else document.querySelector<HTMLInputElement>('[aria-label="图内搜索主题文字"]')?.focus();
      }}
      onKeyDown={onKey}
      onCompositionStartCapture={() => {
        compositionEpoch.current++;
        composing.current = true;
      }}
      onCompositionEndCapture={() => {
        const epoch = ++compositionEpoch.current;
        setTimeout(() => {
          if (compositionEpoch.current === epoch) composing.current = false;
        }, 0);
      }}
    >
      <WorkbenchToolbar model={model} />
      <VersionHistoryPanel workspace={workspace} />
      {exportPreview && (
        <ExportPreview
          snapshot={exportPreview}
          onExport={exportGenerated}
          onClose={() => {
            setExportPreview(null);
            requestAnimationFrame(() =>
              document.querySelector<HTMLElement>('.map-toolbar [aria-label="导出"]')?.focus(),
            );
          }}
        />
      )}
      <WorkbenchBody model={model} />
      <WorkbenchStatus model={model} />
      <WorkbenchDialogs model={model} />
    </section>
  );
}
