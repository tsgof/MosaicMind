import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';

export function TaskStatus({ store, importer, exporter }: { store: WorkspaceStore; importer(): void; exporter(): void }) {
  const imports = useStore(store.getState().markdownImport, s => s.phase);
  const exports = useStore(store.getState().documentExport, s => s.phase);
  const copy = useStore(store, s => s.copyTask);
  return <span className="task-status">{imports !== 'idle' && <button type="button" onClick={importer}>导入 · {imports === 'running' ? '进行中' : '查看结果'}</button>}{exports !== 'idle' && <button type="button" onClick={exporter}>导出 · {['published', 'partial'].includes(exports) ? '已完成' : exports === 'unknown' ? '待核实' : '查看任务'}</button>}{copy && <span>{copy.busy ? '副本 · 提交中' : copy.error ? '副本 · 待核实（文件菜单）' : '副本 · 已保存'}</span>}</span>;
}
