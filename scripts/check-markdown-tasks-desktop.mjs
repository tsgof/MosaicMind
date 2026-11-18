import assert from 'node:assert/strict';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMarkdownTasks(page, { call, noteId, body, button, check, shot }) {
  const original = (await body.inputValue()) + '\n- [ ] 合成任务\n';
  await body.fill(original);
  await waitForSavedMarkdown(page, original);
  const task = page.getByRole('checkbox', { name: '切换任务状态：合成任务' });
  await task.waitFor();
  await task.click();
  const expected = original.replace('- [ ] 合成任务', '- [x] 合成任务');
  check('WebView2 split checkbox changes exactly one source marker', await body.inputValue() === expected);
  await page.waitForFunction(() => document.querySelector('[aria-label="切换任务状态：合成任务"]')?.checked === true);
  await shot('split-task-native');
  await button('撤销编辑').click();
  check('WebView2 one undo restores exact task source', await body.inputValue() === original);
  const state = await call('notes_state', { projectId: null, noteId });
  const snapshot = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
  const { tasks } = await call('markdown_tasks_v1', snapshot);
  assert.deepEqual(tasks.map(({ itemFrom, checked }) => ({ itemFrom, checked })), [{ itemFrom: original.indexOf('- [ ] 合成任务'), checked: false }]);
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: original, itemFrom: tasks[0].itemFrom, checked: true } };
  const receipt = await call('markdown_task_set_v1', args);
  check('real named-pipe SDK task tool applies the same exact source patch', receipt.state === 'draft_applied' && await body.inputValue() === expected);
  assert.deepEqual(await call('markdown_task_set_v1', args), receipt);
  check('real named-pipe SDK rejects a stale new task operation', (await call('markdown_task_set_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await waitForSavedMarkdown(page, expected);
  check('task status round trips through the synthetic SQLite repository', await body.inputValue() === expected);
}
