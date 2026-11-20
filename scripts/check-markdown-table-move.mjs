import { checkPreviewTableDrag } from './check-preview-table-drag.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { tableMoveBefore, tableMoveRow, tableMoveAdjacent } from './markdown-table-move-fixture.mjs';

export async function checkMarkdownTableMove(page, check, screenshot) {
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const prefix = await source();
  const original = `${prefix}\n\n${tableMoveBefore}\n\n${tableMoveBefore}\n\n原文  \n`;
  const expected = table => `${prefix}\n\n${tableMoveBefore}\n\n${table}\n\n原文  \n`;
  const byName = (name, within = page) => within.getByRole('button', { name, exact: true });
  const target = page.locator('.markdown-preview-body .preview-table').last();
  const scope = page.getByRole('group', { name: '表格行列操作', exact: true });
  const row = scope.getByRole('combobox', { name: '目标行' }), column = scope.getByRole('combobox', { name: '目标列' });
  const ready = () => page.waitForFunction(() => document.querySelector('.markdown-preview').getAttribute('aria-busy') === 'false');
  const open = async () => { await ready(); await byName('行列操作', target).press('Enter'); await scope.waitFor(); };
  const undo = async () => { await byName('撤销编辑').click(); check('one undo restores exact Markdown', await source() === original); };
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(text => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, original);
  await ready();
  await target.getByRole('cell', { name: '乙', exact: true }).waitFor();
  await open();
  check('header is protected against movement', await byName('上移行', scope).isDisabled() && await byName('下移行', scope).isDisabled());
  await row.selectOption('1');
  check('first data row cannot move into header', await byName('上移行', scope).isDisabled());
  check('first column cannot move outside the table', await byName('左移列', scope).isDisabled());
  await screenshot('table-move-standard-dark');
  await byName('下移行', scope).press('Enter');
  check('keyboard moves only the selected duplicate, preserving physical row text', await source() === expected(tableMoveRow));
  await open();
  check('moving retains the selected data row at its new position', await row.inputValue() === '2' && await byName('下移行', scope).isDisabled());
  await byName('上移行', scope).press('Enter');
  check('last data row can return to the first data position', await source() === original);
  await open();
  await byName('右移列', scope).press('Enter');
  check('moving a column also moves the delimiter and every data cell', await source() === expected(tableMoveAdjacent));
  await ready();
  check('preview labels and alignment follow moved columns', await target.locator('th').first().evaluate(el => el.textContent === 'T02分数' && el.getAttribute('align') === 'right'));
  await undo();
  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'light';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await page.setViewportSize({ width: 560, height: 850 });
  await open();
  await column.selectOption('1');
  await byName('左移列', scope).scrollIntoViewIfNeeded();
  await screenshot('table-move-compatible-narrow');
  await byName('左移列', scope).press('Enter');
  check('narrow compatible input applies the same fixed column move', await source() === expected(tableMoveAdjacent));
  await undo();

  await checkPreviewTableDrag(page, check, screenshot, { target, source, original, expected, undo, ready });
  await open();
  await row.selectOption('1');
  await page.evaluate(() => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: 1, insert: '异' } });
    [...document.querySelectorAll('.preview-table-actions button')].find(node => node.textContent === '下移行').click();
  });
  check('a pending row move rejects an externally changed snapshot', await source() === '异' + original.slice(1));
  await page.getByRole('alert').filter({ hasText: '正文已改变' }).waitFor();
}
