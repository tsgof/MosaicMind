import { toolContent } from './mcpFrame';
import { runVideoCoverQuery, runVideoCoverSet, videoCoverQuery, videoCoverSet, type RunVideoCoverTool } from './markdownVideoCoverTool';

export { videoCoverQuery, videoCoverSet, videoCoverDescriptors } from './markdownVideoCoverTool';

export async function dispatchVideoCoverTool(run: RunVideoCoverTool, call: { name: string; arguments?: unknown }, signal: AbortSignal) {
  const invalid = { kind: 'invalid' as const, message: 'Invalid video cover parameters' };
  if (call.name === videoCoverQuery.name) {
    if (!videoCoverQuery.input.safeParse(call.arguments).success) return invalid;
    const result = await runVideoCoverQuery(run, call.arguments, signal);
    return { kind: 'result' as const, value: { content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result, isError: result.result.error !== null } };
  }
  if (!videoCoverSet.input.safeParse(call.arguments).success) return invalid;
  return { kind: 'result' as const, value: toolContent(await runVideoCoverSet(run, call.arguments, signal)) };
}
