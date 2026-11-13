import type { WorkspaceStore } from '../state/workspace';
import { type StructureAction } from './keyboard';
import './mindmap.css';
import type { MindmapWorkspace } from './workspace';
export const phaseLabels = {
  saved: '已保存在本机',
  dirty: '等待自动保存',
  saving: '正在保存',
  unknown: '保存结果未知 · 核实原请求',
  conflict: '版本冲突 · 草稿保留',
  error: '保存失败 · 草稿保留',
  recoveryHold: '恢复待确认 · 自动保存已暂停',
};
export type Action =
  | 'undo'
  | 'redo'
  | 'child'
  | 'sibling'
  | 'free'
  | 'relationship'
  | 'collapse'
  | 'note'
  | 'edit'
  | 'delete'
  | 'promote'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'copyMarkdown'
  | 'copyInternal'
  | 'pasteInternal'
  | StructureAction;
export interface MindmapWorkbenchProps {
  workspace: MindmapWorkspace;
  noteStore: WorkspaceStore;
  projectId: string | null;
  projectName: string;
  visible?: boolean;
}
