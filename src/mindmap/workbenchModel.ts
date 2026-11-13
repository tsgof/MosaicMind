import type { useWorkbenchState } from './useWorkbenchState';
import type { createWorkbenchActions } from './workbenchActions';
import type { createWorkbenchFiles } from './workbenchFiles';
import type { MindmapWorkbenchProps } from './workbenchTypes';
export type WorkbenchModel = MindmapWorkbenchProps &
  ReturnType<typeof useWorkbenchState> &
  ReturnType<typeof createWorkbenchActions> &
  ReturnType<typeof createWorkbenchFiles>;
