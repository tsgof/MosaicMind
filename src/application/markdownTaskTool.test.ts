import { describe, expect, it } from 'vitest';
import { markdownContent } from '../domain/noteContent';
import { planMarkdownTask, queryMarkdownTasks } from './markdownTasks';
import { runMarkdownTaskSet, runMarkdownTasks } from './markdownTaskTool';
import { setup } from './service.fixtures';

const source = '标题 🧩\r\n\r\n> 1. [X] 外部\r\n>    - [ ] 内部\r\n\r\n```md\r\n- [x] 代码\r\n```\r\n\r\n- \\[ ] 普通文字\r\n';

describe('GFM task source boundaries', () => {
  it('finds ordered and nested GFM markers in original CRLF UTF-16, not escaped text or code', () => {
    expect(queryMarkdownTasks(source)).toMatchObject([
      { itemFrom: source.indexOf('1. [X]'), markerFrom: source.indexOf('[X]'), checked: true },
      { itemFrom: source.indexOf('- [ ] 内部'), markerFrom: source.indexOf('[ ] 内部'), checked: false },
    ]);
    const [patch] = planMarkdownTask({ source, itemFrom: source.indexOf('1. [X]'), checked: false });
    expect(patch).toEqual({ from: source.indexOf('[X]') + 1, to: source.indexOf('[X]') + 2, expected: 'X', insert: ' ' });
    expect(source.slice(0, patch.from) + patch.insert + source.slice(patch.to)).toBe(source.replace('[X] 外部','[ ] 外部'));
    for (const itemFrom of [source.indexOf('- [x] 代码'), source.indexOf('[ ] 内部'), 0])
      expect(() => planMarkdownTask({ source, itemFrom, checked: true })).toThrow('任务不存在');
    expect(() => planMarkdownTask({ source, itemFrom: source.indexOf('1. [X]'), checked: true })).toThrow('已是目标状态');
  });

  it('paginates tasks with fixed snapshot IDs and validates authorization, cancellation and invalid inputs', async () => {
    const c = await setup(), source = Array.from({ length: 65 }, (_, i) => `- [ ] 合成任务 ${i}\n`).join('');
    c.store.getState().edit({ ...c.session.draft, content: markdownContent(source) });
    const { operationId, ...snapshot } = c.args();
    const read = (sourceOffset = 0) => runMarkdownTasks(c.service.run, { ...snapshot, sourceOffset });
    const first = await read();
    expect(first.tasks).toHaveLength(64);
    expect(first.tasks[0]).toEqual({ id: `${snapshot.sessionId}:${snapshot.localVersion}:0`, itemFrom: 0, markerFrom: 2, checked: false });
    expect(first.nextSourceOffset).toBe(source.indexOf('- [ ] 合成任务 64'));
    await expect(read(first.nextSourceOffset!)).resolves.toMatchObject({ tasks: [{ itemFrom: first.nextSourceOffset, checked: false }], nextSourceOffset: null });
    const args = { ...snapshot, operationId, plan: { source, itemFrom: 0, checked: true } };
    const run = (options = args, signal?: AbortSignal) => runMarkdownTaskSet(c.service.run, options, signal);
    await expect(run({ ...args, plan: { ...args.plan, source: 'different' } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, plan: { ...args.plan, itemFrom: 2 } })).resolves.toMatchObject({ error: { code: 'invalid_arguments' } });
    await expect(run({ ...args, localVersion: snapshot.localVersion + 1 })).resolves.toMatchObject({ state: 'conflict' });
    await expect(run(args, AbortSignal.abort())).resolves.toMatchObject({ state: 'cancelled' });
    const grant = { clientId: 'trusted-pipe-id', projectId: null, objects: 'all' as const };
    c.grant({ ...grant, actions: ['read', 'draft_read'] });
    await expect(run()).resolves.toMatchObject({ error: { code: 'permission_denied' } });
    c.grant({ ...grant, actions: ['read'] });
    await expect(read()).resolves.toMatchObject({ result: { error: { code: 'permission_denied' } }, tasks: [] });
    expect(c.session.draft.content).toMatchObject({ source });
  });
});
