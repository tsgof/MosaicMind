import assert from 'node:assert/strict';
import { fixture } from './cherry-list-text-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeListText(page, { call, noteId, body, button, check, shot }) {
  await body.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  const preview = page.locator('.markdown-preview-body');
  const item = preview.locator(`[data-list-item-from="${fixture.lastIndexOf('- 重复文本')}"]`);
  const input = page.getByRole('textbox', { name: '列表项文字', exact: true });
  await item.waitFor();
  await item.press('F2');
  await input.fill('窗口关闭前暂存');
  await preview.locator('h1').click();
  check('T05 WebView2 blur never writes staged list text', (await body.inputValue()) === fixture);
  await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }));
  await page.getByRole('alert').filter({ hasText: '列表文字有待应用的修改' }).waitFor();
  await input.waitFor();
  check(
    'T05 native close preserves unsubmitted list text and original source',
    (await input.textContent()) === '窗口关闭前暂存' && (await body.inputValue()) === fixture,
  );
  await shot('t05-close-guard');
  await input.press('Escape');
  await input.waitFor({ state: 'detached' });
  check('T05 native cancellation keeps every source byte', (await body.inputValue()) === fixture);

  await item.click();
  await input.fill('桌面第二项🧩');
  await shot('t05-native-inline');
  await input.press('Control+Enter');
  await item.filter({ hasText: '桌面第二项🧩' }).waitFor();
  check(
    'T05 native apply changes only the second duplicate',
    (await body.inputValue()) === fixture.replace('- 重复文本\n- 重复文本', '- 重复文本\n- 桌面第二项🧩'),
  );
  await button('撤销编辑').click();
  await item.filter({ hasText: '重复文本' }).waitFor();
  check('T05 one native undo restores the exact source', (await body.inputValue()) === fixture);

  const state = await call('notes_state', { projectId: null, noteId });
  const snapshot = {
    projectId: null,
    noteId,
    sessionId: state.sessionId,
    localVersion: state.localVersion,
    expectedRevision: state.revision,
  };
  const query = await call('markdown_list_text_query_v1', snapshot);
  const task = query.items.find((item) => item.expected === '已完成');
  check(
    'T05 named-pipe SDK query reports the exact task item and checked flag',
    query.result.state === 'queried' && task?.itemFrom === fixture.indexOf('- [x]') && task.checked,
  );
  const args = {
    ...snapshot,
    operationId: crypto.randomUUID(),
    plan: { source: fixture, itemFrom: task.itemFrom, expected: task.expected, text: '原生命令' },
  };
  const expected = fixture.replace('- [x] 已完成', '- [x] 原生命令');
  const result = await call('markdown_list_text_set_v1', args);
  check(
    'T05 real SDK updates the mounted editor, preserving the checked task marker',
    result.state === 'draft_applied' && (await body.inputValue()) === expected,
  );
  assert.deepEqual(await call('markdown_list_text_set_v1', args), result);
  check(
    'T05 repeated SDK operation returns its original receipt and new stale intent conflicts',
    (await call('markdown_list_text_set_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict',
  );
  await waitForSavedMarkdown(page, expected);
  const checkbox = page.getByRole('checkbox', { name: '切换任务状态：原生命令' });
  await checkbox.waitFor();
  check('T05 SQLite persists rewritten text and the independent checkbox stays checked', await checkbox.isChecked());
  await shot('t05-native-sdk');
}
