import { checkTableCellNavigation, checkWideTableCellNavigation } from './check-table-cell-navigation.mjs';
import { tableCellFixture as fixture, tableCellFixtureTable } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkTableCell(page, check, shot) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tables = page.locator('.markdown-preview-body .preview-table');
  const cell = (row, col, which = 0) => tables.nth(which).locator('tr').nth(row).locator('th,td').nth(col);
  const widget = page.getByRole('group', { name: '单元格原位编辑' });
  const input = widget.getByRole('textbox');
  const apply = button('应用单元格修改');
  const cancel = button('取消单元格修改');
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const setDoc = (insert) =>
    page.evaluate((insert) => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } });
    }, insert);
  const theme = (value) =>
    page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, value);
  const closed = () => widget.waitFor({ state: 'detached' });
  const open = async (target) => {
    await target.click({ position: { x: 5, y: 5 } });
    await input.waitFor();
  };
  await page.setViewportSize({ width: 1200, height: 760 });
  await theme('light');
  await selectMarkdownDisplay(page, '分栏');
  await setDoc(fixture);
  await cell(1, 1, 1).waitFor();
  await cell(2, 1).locator('br').waitFor({ state: 'attached' });
  await open(cell(2, 1));
  check('T03 existing markers render as breaks and open as actual lines', (await input.inputValue()) === '上\n下');
  await input.press('Control+End');
  await input.press('Enter');
  await input.press('z');
  check('T03 Enter stays staged until explicit confirmation', (await input.inputValue()) === '上\n下\nz' && (await source()) === fixture);
  await shot('t03-staged-three-lines');
  await input.press('Control+Enter');
  await closed();
  await cell(2, 1).locator('br').nth(1).waitFor({ state: 'attached' });
  check('T03 apply adds one canonical break to the active table only',
    (await source()) === fixture.replace('上<br>下', '上<br>下<br>z') && (await cell(2, 1).locator('br').count()) === 2);
  await shot('t03-applied-three-lines');
  await open(cell(2, 1));
  check('T03 reopening round-trips the applied cell', (await input.inputValue()) === '上\n下\nz');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('粘贴第一行\r\n第二行'));
  await input.press('Control+a');
  await input.press('Control+v');
  check('T03 browser clipboard pastes multiple lines without writing a draft',
    (await input.inputValue()) === '粘贴第一行\n第二行' && (await source()) === fixture.replace('上<br>下', '上<br>下<br>z'));
  await shot('t03-clipboard-staged');
  await input.fill('`代码\n内`');
  await input.press('Control+Enter');
  await widget.getByRole('alert').waitFor();
  check('T03 a break inside inline code keeps the original source and the rejected temporary text',
    (await input.inputValue()) === '`代码\n内`' && (await source()) === fixture.replace('上<br>下', '上<br>下<br>z'));
  await shot('t03-literal-newline-rejected');
  await input.press('Escape');
  await closed();
  await button('撤销编辑').click();
  await cell(2, 1).locator('br').nth(1).waitFor({ state: 'detached' });
  check('T03 one undo restores exact source after multiline apply', (await source()) === fixture);
  await open(cell(1, 1));
  const [box, target] = await Promise.all([input.boundingBox(), cell(1, 1).boundingBox()]);
  check(
    'T03 textarea covers the original cell exactly with inherited alignment',
    ['x', 'y', 'width', 'height'].every((key) => Math.abs(box[key] - target[key]) <= 1) &&
      /right/.test(await input.evaluate((node) => getComputedStyle(node).textAlign)) &&
      (await input.inputValue()) === '目标',
  );
  await shot('t03-inline-light');
  await input.fill('待取消');
  check('T03 typing stages only; it does not write before Apply', (await source()) === fixture);
  await page.locator('.markdown-preview-body h1').click();
  check(
    'T03 clicking outside does not write or drop a dirty cell',
    (await source()) === fixture && (await input.inputValue()) === '待取消',
  );
  await button('源码').click();
  check(
    'T03 dirty cell blocks changing mode',
    (await page.locator('.markdown-panes').getAttribute('data-mode')) === 'split',
  );
  const saved = await page.evaluate(() => window.editorAcceptance.store.getState().save());
  check('T03 existing pending-edit guard blocks save', saved === false);
  await input.press('Escape');
  await closed();
  await page.waitForFunction(() => document.activeElement?.tagName === 'TD');
  check(
    'T03 Escape cancels and restores cell focus',
    (await source()) === fixture && (await cell(1, 1).evaluate((node) => document.activeElement === node)),
  );
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('F2');
  await input.waitFor();
  check('T03 keyboard moves to and opens the real header', (await input.inputValue()) === '字段');
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ tabMovesFocus: true }));
  await input.press('Tab');
  check(
    'T03 Tab focus mode reaches Apply without switching cells',
    await apply.evaluate((node) => document.activeElement === node),
  );
  await cancel.click();
  await closed();
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ tabMovesFocus: false }));
  await checkTableCellNavigation(page, check, shot, { cell, input, open, source, fixture, closed, button });

  await open(cell(3, 1, 1));
  check('T03 the second duplicate loads the entire escaped-pipe cell', (await input.inputValue()) === '甲\\|乙');
  await input.fill('**改** `c|d` | 反斜线');
  await input.evaluate((node) => {
    const clip = new DataTransfer();
    clip.setData('text/plain', '第一行\n第二行'.repeat(8192));
    node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clip, bubbles: true, cancelable: true }));
  });
  check(
    'T03 oversized paste keeps both the draft and the previous temporary value',
    (await input.inputValue()) === '**改** `c|d` | 反斜线' && (await source()) === fixture,
  );
  await input.press('Control+Enter');
  await closed();
  await tables.nth(1).getByText('反斜线', { exact: false }).waitFor();
  const first = fixture.indexOf(tableCellFixtureTable),
    second = fixture.indexOf(tableCellFixtureTable, first + tableCellFixtureTable.length);
  const actual = await source();
  check(
    'T03 applies through set_cell with correct code and pipe escaping in just the second table',
    actual.slice(0, second) === fixture.slice(0, second) &&
      actual.includes('`c\\|d` \\| 反斜线') &&
      actual.endsWith(fixture.slice(second + tableCellFixtureTable.length)),
  );
  await shot('t03-applied-second-table');
  await button('撤销编辑').click();
  await cell(3, 1, 1).filter({ hasText: '甲|乙' }).waitFor();
  check('T03 a single undo restores full original bytes', (await source()) === fixture);
  await cell(3, 0).getByText('链接', { exact: false }).click();
  check('T03 existing inline links do not get taken over by cell editor', !(await widget.count()));

  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await page.setViewportSize({ width: 760, height: 560 });
  await theme('dark');
  await open(cell(1, 1));
  await input.fill('暂存后滚动');
  await input.press('Control+End');
  await input.press('Enter');
  await input.press('z');
  const scroll = page.locator('.markdown-preview-pane');
  await scroll.evaluate((node) => (node.scrollTop = 620));
  await input.waitFor({ state: 'hidden' });
  check(
    'T03 offscreen anchor keeps an explicit recovery entry and no write',
    (await button('返回待应用单元格').isVisible()) && (await source()) === fixture,
  );
  await button('返回待应用单元格').click();
  await input.waitFor();
  check('T03 scroll return recovers intact staged text', (await input.inputValue()) === '暂存后滚动\nz');
  await page.setViewportSize({ width: 820, height: 600 });
  await page.waitForFunction(() => {
    const edit = document.querySelector('.preview-inline-cell textarea');
    const target = document.querySelector('.preview-table tbody td:nth-child(2)');
    if (!edit || !target) return false;
    const box = edit.getBoundingClientRect(),
      cell = target.getBoundingClientRect();
    return (
      Math.abs(box.left - cell.left) <= 1 && Math.abs(box.top - cell.top) <= 1 && Math.abs(box.width - cell.width) <= 1
    );
  });
  check(
    'T03 resizing reanchors the overlay without losing its temporary value',
    (await input.inputValue()) === '暂存后滚动\nz',
  );
  await shot('t03-inline-dark-compatible');
  await input.dispatchEvent('compositionstart', { data: '候选' });
  await input.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, cancelable: true });
  check('T03 composing Enter does not apply', (await input.isVisible()) && (await source()) === fixture);
  await input.dispatchEvent('compositionend');

  const result = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance,
      session = store.getState().session;
    const current = session.draft.content.source;
    const params = {
      projectId: null,
      noteId: session.noteId,
      sessionId: session.sessionId,
      localVersion: session.localVersion,
      expectedRevision: session.baseRevision,
      operationId: crypto.randomUUID(),
      plan: {
        source: current,
        tableFrom: current.indexOf('| 字段'),
        actions: [{ kind: 'set_cell', row: 1, column: 1, value: '来自外部<br>第二行' }],
      },
    };
    const call = (id, args) =>
      mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'markdown_table_v1', arguments: args } });
    const first = (await call(51, params)).result.structuredContent,
      again = (await call(52, params)).result.structuredContent;
    return { state: first.state, replay: JSON.stringify(first) === JSON.stringify(again) };
  });
  await widget.getByRole('alert').filter({ hasText: '表格已改变' }).waitFor();
  const external = await source();
  await cell(1, 1).locator('br').waitFor({ state: 'attached' });
  check(
    'T03 same-cell MCP update uses existing operation, preserves stale text for copying and disables apply',
    result.state === 'draft_applied' &&
      result.replay &&
      (await input.inputValue()) === '暂存后滚动\nz' &&
      (await input.getAttribute('readonly')) !== null &&
      (await apply.isDisabled()) &&
      external.includes('来自外部<br>第二行'),
  );
  await input.press('Control+Shift+Enter');
  check('T03 stale apply-and-advance cannot overwrite the external cell or activate another cell',
    (await source()) === external && (await input.inputValue()) === '暂存后滚动\nz');
  await shot('t03-conflict-keeps-draft');
  await cancel.click();
  await closed();
  await button('撤销编辑').click();
  await selectMarkdownDisplay(page, '阅读预览');
  await cell(1, 1).click();
  check(
    'T03 reading shows cell breaks but cannot open an editor or change draft',
    (await cell(2, 1).locator('br').count()) === 1 && !(await widget.count()) && (await source()) === fixture,
  );
  await selectMarkdownDisplay(page, '分栏');
  await checkWideTableCellNavigation(page, check, shot, { input, setDoc, source });
}
