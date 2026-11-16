import { z } from 'zod';
import { navigationInput, navigationOutput, navigationHandler } from './navigationHandler';
import type { WorkspaceStore } from '../state/workspace';
import type { Grant } from './service';

export const navigationTool = {
  name: 'markdown_navigation_v1' as const,
  description: '当前活动 Markdown 的左侧快速导航与独立书签元数据。query 返回快照及每页48条原文派生纯文本、至多256书签及失效状态；locate 显式定位，不切换文档/模式。create/update/delete 用 query 的完整 snapshot、稳定 id、operationId 和书签 expectedVersion；update 可显式重新绑定 entryId。需范围 read+draft_read，定位/写入另需 edit。原生幂等事务，未知结果重试原参数；不改正文或撤销历史。IME时定位被拒绝。',
  input: navigationInput, output: navigationOutput,
};
export const navigationDescriptor = () => ({ name: navigationTool.name, description: navigationTool.description,
  inputSchema: { ...z.toJSONSchema(navigationInput), type: 'object' }, outputSchema: { ...z.toJSONSchema(navigationOutput), type: 'object' },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } });
export function createNavigationTool(store: WorkspaceStore, authorize: () => Grant | null) {
  return { run: (input: unknown, signal?: AbortSignal) => navigationHandler(store).run(input, authorize, signal) };
}
export type NavigationTool = ReturnType<typeof createNavigationTool>;
