import { fixture } from './cherry-list-text-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkListText(page, check, shot) {
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const input = page.getByRole('textbox', { name: '列表项文字', exact: true });
  const preview = page.locator('.markdown-preview-body');
  const target = (itemFrom) => preview.locator(`[data-list-item-from="${itemFrom}"]`);
  const second = target(fixture.lastIndexOf('- 重复文本'));
  const ordered = target(fixture.indexOf('3. 编号列表'));
  const task = target(fixture.indexOf('- [x] 已完成'));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const undo = () => button('撤销编辑').click();
  const canceled = () => input.waitFor({ state: 'detached' });
  const show = (element) => element.waitFor({ state: 'visible' });
  const call = (name, args) =>
    page.evaluate(
      async ({ name, args }) => {
        const reply = await window.editorAcceptance.mcp.handle({
          jsonrpc: '2.0',
          id: 9,
          method: 'tools/call',
          params: { name, arguments: args },
        });
        return reply.result?.structuredContent ?? reply.error;
      },
      { name, args },
    );
  const snapshot = () =>
    page.evaluate(() => {
      const { session } = window.editorAcceptance.store.getState();
      return {
        noteId: session.noteId,
        projectId: null,
        sessionId: session.sessionId,
        localVersion: session.localVersion,
        expectedRevision: session.baseRevision,
      };
    });
  const editSource = (insert, replace = false) =>
    page.evaluate(
      ({ insert, replace }) => {
        const view = window.editorAcceptance.view();
        view.dispatch({ changes: { from: 0, to: replace ? view.state.doc.length : 0, insert } });
      },
      { insert, replace },
    );

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await editSource(fixture, true);
  await show(second);
  check(
    'only eligible top-level plain items expose a focusable activation target',
    (await preview.locator('[data-list-item-from][tabindex="0"]').count()) === 5,
  );
  check(
    'formatted item keeps its original anchor with no list-edit target',
    await preview
      .getByText('跳转', { exact: true })
      .evaluate((el) => el.tagName === 'A' && !el.closest('[data-list-item-from]')),
  );
  await preview.getByRole('link', { name: '跳转', exact: true }).click();
  check(
    'formatting link still navigates independently without staging a list write',
    (await input.count()) === 0 && (await source()) === fixture,
  );
  await shot('t05-01-before');
  const before = await second.boundingBox();
  await second.click();
  await show(input);
  const after = await input.boundingBox();
  check(
    'click opens the same text at its existing inline geometry and focuses it',
    Math.abs(before.x - after.x) <= 1 &&
      Math.abs(before.y - after.y) <= 1 &&
      (await input.evaluate((el) => el === document.activeElement)),
  );
  await input.fill('第二项新文字🧩');
  await input.press('Enter');
  check(
    'plain Enter does not write or continue a list',
    (await source()) === fixture && (await input.textContent()) === '第二项新文字🧩',
  );
  await shot('t05-02-staged-light');
  await preview.locator('h1').click();
  check(
    'blur preserves staged text without writing',
    (await source()) === fixture && (await input.textContent()) === '第二项新文字🧩',
  );
  await ordered.click();
  check('another target cannot replace dirty staged text', (await input.textContent()) === '第二项新文字🧩');
  check(
    'save is blocked while the list edit is staged',
    (await page.evaluate(() => window.editorAcceptance.store.getState().save(true))) === false,
  );
  await selectMarkdownDisplay(page, '阅读预览');
  check('mode switch is blocked without dropping staged text', await input.isVisible());
  await input.press('Escape');
  await canceled();
  await page.waitForFunction(() => document.activeElement?.classList.contains('preview-list-text'));
  check(
    'Escape cancels without a source write and restores the same item focus',
    (await source()) === fixture && (await second.evaluate((node) => node === document.activeElement)),
  );
  await shot('t05-03-cancel-focus');
  await page.keyboard.press('F2');
  await input.fill('第二项新文字🧩');
  await input.evaluate((node) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', '多\n行');
    node.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
  });
  check('multiline paste preserves the current staged edit', (await input.textContent()) === '第二项新文字🧩');
  await input.press('Control+Enter');
  await canceled();
  await show(second.filter({ hasText: '第二项新文字🧩' }));
  check(
    'Ctrl+Enter affects only the selected duplicate with one new text range',
    (await source()) === fixture.replace('- 重复文本\n- 重复文本', '- 重复文本\n- 第二项新文字🧩'),
  );
  await shot('t05-04-applied-light');
  await undo();
  await show(second.filter({ hasText: '重复文本' }));
  check('one undo restores the original source exactly', (await source()) === fixture);

  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await page.setViewportSize({ width: 760, height: 560 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await ordered.focus();
  await page.keyboard.press('Enter');
  await show(input);
  await input.fill('编号保留');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '候选', selectionStart: 2, selectionEnd: 2 });
  check('Chromium composition inserts real provisional DOM text', (await input.textContent()).includes('候选'));
  await input.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, cancelable: true });
  await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true, cancelable: true });
  check(
    'composition Enter and Escape do not apply or close the inline editor',
    (await input.isVisible()) && (await source()) === fixture,
  );
  const during = await snapshot();
  const args = {
    ...during,
    operationId: crypto.randomUUID(),
    plan: { source: fixture, itemFrom: fixture.indexOf('- [x]'), expected: '已完成', text: '外部文字' },
  };
  check(
    'the mounted editor rejects external patches during inline composition',
    (await call('markdown_list_text_set_v1', args)).state !== 'draft_applied' && (await source()) === fixture,
  );
  await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await cdp.detach();
  await input.fill('编号保留');
  check(
    'pointer Apply remains in the narrow preview viewport',
    await button('应用列表修改').evaluate((node) => {
      const range = node.getBoundingClientRect(),
        pane = node.closest('.markdown-preview-pane').getBoundingClientRect();
      return range.bottom <= pane.bottom + 1 && range.top >= pane.top;
    }),
  );
  await shot('t05-05-compatible-dark-narrow');
  await button('应用列表修改').click();
  await canceled();
  await show(ordered.filter({ hasText: '编号保留' }));
  check(
    'compatible input shares the same ordered-item replacement and undo',
    (await source()) === fixture.replace('3. 编号列表', '3. 编号保留'),
  );
  await undo();
  await show(ordered.filter({ hasText: '编号列表' }));
  check('compatible undo also restores exact source', (await source()) === fixture);

  await task.click();
  await input.fill('保留旧暂存');
  const state = await snapshot();
  const items = await call('markdown_list_text_query_v1', state);
  check(
    'MCP queries maintained source and never reads unsubmitted list text',
    items.items.length === 5 &&
      items.items.some((i) => i.expected === '已完成' && i.checked) &&
      !JSON.stringify(items).includes('保留旧暂存'),
  );
  const command = { ...args, ...state, operationId: crypto.randomUUID() };
  const done = await call('markdown_list_text_set_v1', command);
  check(
    'versioned MCP replacement uses the same mounted editor; task stays checked',
    done.state === 'draft_applied' && (await source()) === fixture.replace('[x] 已完成', '[x] 外部文字'),
  );
  const recovery = page.getByRole('textbox', { name: '未应用的列表文字' });
  await show(recovery);
  check(
    'concurrent edit leaves the old temporary text copyable without applying',
    (await recovery.inputValue()) === '保留旧暂存' &&
      (await recovery.getAttribute('readonly')) !== null &&
      (await button('应用列表修改').count()) === 0,
  );
  await shot('t05-06-stale-draft');
  check(
    'MCP repeated operation gets its original receipt; a new stale intent conflicts',
    JSON.stringify(await call('markdown_list_text_set_v1', command)) === JSON.stringify(done) &&
      (await call('markdown_list_text_set_v1', { ...command, operationId: crypto.randomUUID() })).state === 'conflict',
  );
  await button('取消列表编辑').click();
  await canceled();
  const checkbox = page.getByRole('checkbox', { name: '切换任务状态：外部文字' });
  await checkbox.waitFor();
  check('task remains checked after editing its text', await checkbox.isChecked());
  const edited = await source();
  await checkbox.click();
  check(
    'task checkbox still changes only its marker',
    (await source()) === edited.replace('[x] 外部文字', '[ ] 外部文字') && !(await input.count()),
  );
  await undo();
  check('one undo affects only the checkbox transaction', (await source()) === edited);
  await undo();
  await show(task.filter({ hasText: '已完成' }));
  check('MCP edit has one shared exact undo', (await source()) === fixture);
  await selectMarkdownDisplay(page, '阅读预览');
  check(
    'reading mode has no inline text activation targets',
    (await preview.locator('[data-list-item-from]').count()) === 0,
  );
  await shot('t05-07-reading');
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await page.waitForFunction(() => !document.querySelector('[data-list-item-from]'));
  check('disabled split editor exposes no inline write entry', (await input.count()) === 0);
  await page.evaluate(() => window.editorAcceptance.renderEditor(false));
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 560, height: 620 });
  await show(second);
  await second.press('F2');
  await show(input);
  check(
    'forced colors preserve a visible focus outline and reduced-motion narrow layout stays in the viewport',
    await input.evaluate((node) => {
      const outline = getComputedStyle(node);
      return (
        outline.outlineStyle === 'solid' &&
        parseFloat(outline.outlineWidth) >= 2 &&
        document.documentElement.scrollWidth <= innerWidth
      );
    }),
  );
  await shot('t05-08-forced-colors');
  await input.press('Escape');
  await canceled();
}
