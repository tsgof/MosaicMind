import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';

export function TaskStatus({
  store,
  importer,
  exporter,
}: {
  store: WorkspaceStore;
  importer(): void;
  exporter(): void;
}) {
  const imports = useStore(store.getState().markdownImport, (s) => s.phase);
  const exports = useStore(store.getState().documentExport, (s) => s.phase);
  const copy = useStore(store, (s) => s.copyTask);
  return (
    <VectorCopy as="span" className="task-status">
      {imports !== 'idle' && (
        <VectorButton type="button" onClick={importer}>
          导入 · {imports === 'running' ? '进行中' : '查看结果'}
        </VectorButton>
      )}
      {exports !== 'idle' && (
        <VectorButton type="button" onClick={exporter}>
          导出 · {['published', 'partial'].includes(exports) ? '已完成' : exports === 'unknown' ? '待核实' : '查看任务'}
        </VectorButton>
      )}
      {copy && <span>{copy.busy ? '副本 · 提交中' : copy.error ? '副本 · 待核实（文件菜单）' : '副本 · 已保存'}</span>}
    </VectorCopy>
  );
}
