import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkMarkdownTasks(page, check, screenshot) {
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const task = label => page.getByRole('checkbox', { name: `切换任务状态：${label}`, exact: true });
  const call = (name, args) => page.evaluate(async ({ name, args }) => {
    const { mcp } = window.editorAcceptance;
    const reply = await mcp.handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name, arguments: args } });
    return reply.result?.structuredContent ?? reply.error;
  }, { name, args });
  const state = () => page.evaluate(() => {
    const { session } = window.editorAcceptance.store.getState();
    return { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision };
  });
  const undo = () => page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  if (process.argv.includes('--tasks-negative-control')) {
    let intercepted = false;
    await page.route('**/src/editor/cherry/useMarkdownObjectActions.ts*', async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace(/patch\.current\?\.\(planMarkdownTask\(\{\s*\.\.\.task,\s*source:\s*content\.source\s*\}\)\)\)/, 'true)');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Task negative control did not intercept the task patch');
  }
  const original = await source();
  const first = task('已完成'), second = task('待处理');
  await second.waitFor();
  check('split exposes labeled tasks and reflects the saved marker state', await first.isChecked() && !await second.isChecked());
  await page.getByRole('button', { name: '返回 Mermaid 源码', exact: true }).waitFor({ state: 'attached' });
  await page.getByRole('button', { name: '编辑表格', exact: true }).waitFor({ state: 'attached' });
  await second.focus();
  await screenshot('split-task-before');
  await page.evaluate(() => {
    const pane = document.querySelector('.markdown-preview-pane');
    const checkbox = pane.querySelector('[aria-label="切换任务状态：待处理"]');
    const figure = pane.querySelector('.markdown-mermaid');
    const back = [...figure.querySelectorAll('button')].find(node => node.textContent === '返回 Mermaid 源码');
    const tableEdit = pane.querySelector('.preview-table-edit');
    let reset = false;
    const observer = new MutationObserver(records => {
      reset ||= records.some(record => [...record.removedNodes].some(node => [checkbox, figure, back, tableEdit].some(target => node.contains(target))));
    });
    observer.observe(pane, { childList: true, subtree: true });
    window.finishTaskPreviewProbe = () => { observer.disconnect(); return !reset; };
  });
  await page.keyboard.press('Space');
  check('split keyboard toggle changes only the targeted marker in original source', await source() === original.replace('- [ ] 待处理','- [x] 待处理'));
  await page.waitForFunction(() => document.querySelector('[aria-label="切换任务状态：待处理"]')?.checked === true);
  check('task toggle does not remove unrelated preview controls while analysis updates', await page.evaluate(() => window.finishTaskPreviewProbe()));
  check('preview result keeps the keyboard focus on the same checkbox', await second.evaluate(el => el === document.activeElement));
  await screenshot('split-task-keyboard');
  await undo();
  check('one undo restores the entire source exactly', await source() === original);
  await page.waitForFunction(() => document.querySelector('[aria-label="切换任务状态：待处理"]')?.checked === false);
  await page.evaluate(() => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, insert: '过期测试\n' } });
    document.querySelector('[aria-label="切换任务状态：待处理"]').click();
  });
  check('stale preview cannot change the task after a separate source edit', await source() === '过期测试\n' + original);
  await undo();
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading preview cannot edit tasks', await page.getByRole('checkbox', { name: '只读任务状态：待处理', exact: true }).isDisabled());
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  check('a frozen split host does not offer task writes', await page.getByRole('checkbox', { name: '只读任务状态：待处理', exact: true }).isDisabled());
  await page.evaluate(() => window.editorAcceptance.renderEditor(false));
  await second.waitFor();
  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await body.focus();
  await body.dispatchEvent('compositionstart', { data: '' });
  await second.evaluate(node => node.click());
  check('a composition blocks checkbox writes', await source() === original);
  await body.dispatchEvent('compositionend', { data: '' });

  const snapshot = await state(), query = await call('markdown_tasks_v1', snapshot);
  check('MCP query reports exact item/marker positions and checked states', query?.tasks?.length === 2 && query.tasks[1].itemFrom === original.indexOf('- [ ] 待处理') && query.tasks[1].markerFrom === original.indexOf('[ ] 待处理') && query.tasks[1].checked === false);
  const command = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: original, itemFrom: query.tasks[0].itemFrom, checked: false } };
  const receipt = await call('markdown_task_set_v1', command);
  check('MCP write is visible on the same mounted editor and exact preview task', receipt?.state === 'draft_applied' && await source() === original.replace('- [x] 已完成','- [ ] 已完成'));
  await page.waitForFunction(() => document.querySelector('[aria-label="切换任务状态：已完成"]')?.checked === false);
  await screenshot('split-task-mcp');
  check('MCP duplicate returns original receipt while new stale operation conflicts', JSON.stringify(await call('markdown_task_set_v1', command)) === JSON.stringify(receipt) && (await call('markdown_task_set_v1', { ...command, operationId: crypto.randomUUID() })).state === 'conflict');
  await undo();
  check('MCP task write shares one exact undo', await source() === original);
}
