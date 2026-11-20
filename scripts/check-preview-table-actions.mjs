import { hoverPreviewTableBoundary } from './hover-preview-table-boundary.mjs';
import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkPreviewTableActions(page, check, screenshot) {
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const table = ['| 普通 | 对齐 |', '| --- | ---: |', '| 内容 | 42 |'].join('\n');
  const wide = [Array.from({ length: 10 }, (_, i) => `宽列 ${i + 1}`), Array(10).fill('---'), Array(10).fill('数据')]
    .map(row => `| ${row.join(' | ')} |`).join('\n');
  const suffix = `\n\n${table}\n\n${table}\n\n${wide}\n\n| 单列 |\n| --- |\n| 保留 |\n`;
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(insert => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: view.state.doc.length, insert } });
  }, suffix);
  const initial = await source();
  const tables = page.locator('.markdown-preview-body .preview-table');
  const button = (name, within = page) => within.getByRole('button', { name, exact: true });
  const scope = page.getByRole('group', { name: '表格行列操作', exact: true });
  const row = scope.getByRole('combobox', { name: '目标行' });
  const column = scope.getByRole('combobox', { name: '目标列' });
  const preview = page.getByRole('region', { name: 'Markdown 预览' });
  const ready = () => page.waitForFunction(() => document.querySelector('.markdown-preview').getAttribute('aria-busy') === 'false');
  const undo = async expected => {
    await button('撤销编辑').click();
    check('one undo restores the exact source', await source() === expected);
    await ready();
  };
  const openAt = async tableLocator => {
    await ready();
    const trigger = button('行列操作', tableLocator);
    await trigger.click();
    await scope.waitFor();
    return trigger;
  };
  const duplicate = tables.nth(2);
  await ready();
  await button('行列操作', duplicate).scrollIntoViewIfNeeded();
  await screenshot('table-actions-closed-dark');
  const heading = duplicate.locator('th').first();
  const rowEdge = await hoverPreviewTableBoundary(page, heading, 'row');
  await rowEdge.waitFor();
  check('hover draws a boundary handle without opening the menu or writing', await scope.count() === 0 && await source() === initial);
  await screenshot('table-edge-row-dark');
  await rowEdge.click();
  const rowAdded = table.split('\n').toSpliced(2, 0, '|  |  |').join('\n');
  check('clicking the header boundary inserts a row in only the second duplicate', await source() === initial.replace(`${table}\n\n${wide}`, `${rowAdded}\n\n${wide}`));
  await undo(initial);
  const colEdge = await hoverPreviewTableBoundary(page, heading, 'column');
  await colEdge.waitFor();
  await screenshot('table-edge-column-dark');
  await colEdge.click();
  const colAdded = '| 普通 |  | 对齐 |\n| --- | --- | ---: |\n| 内容 |  | 42 |';
  check('clicking a column boundary inserts at the exact separator without the menu', await scope.count() === 0 && await source() === initial.replace(`${table}\n\n${wide}`, `${colAdded}\n\n${wide}`));
  await undo(initial);
  await heading.hover({ position: { x: 25, y: 2 } });
  check('the top border does not offer an insertion before the header', await rowEdge.count() === 0);
  const trigger = button('行列操作', duplicate);
  await trigger.focus(); await page.keyboard.press('Enter');
  await scope.waitFor();
  check('keyboard opens a single disclosure and focuses row selection', await scope.count() === 1 && await row.evaluate(el => el === document.activeElement));
  check('header and its preceding position are protected', await button('删除行', scope).isDisabled() && await button('上方插入行', scope).isDisabled());
  await duplicate.getByRole('cell', { name: '42', exact: true }).click();
  check('clicking a cell in the second identical table picks its row and column', await row.inputValue() === '1' && await column.inputValue() === '1');
  check('picking a cell does not write', await source() === initial);
  await screenshot('table-actions-dark');
  await button('居中', scope).click();
  const aligned = table.replace('---: |', ':---: |');
  check('alignment edits only the second identical table', await source() === initial.replace(`${table}\n\n${wide}`, `${aligned}\n\n${wide}`));
  check('successful action returns focus to its own disclosure', await trigger.evaluate(el => el === document.activeElement));
  await duplicate.getByRole('cell', { name: '42', exact: true }).and(duplicate.locator('[align=center]')).waitFor();
  await undo(initial);

  for (const [action, expected] of [
    ['下方插入行', `${table}\n|  |  |`],
    ['删除行', table.split('\n').slice(0, 2).join('\n')],
    ['左侧插入列', '| 普通 |  | 对齐 |\n| --- | --- | ---: |\n| 内容 |  | 42 |'],
    ['删除列', '| 普通 |\n| --- |\n| 内容 |'],
  ]) {
    await openAt(duplicate);
    await row.selectOption('1'); await column.selectOption('1');
    await button(action, scope).click();
    check(`${action} updates the selected table only`, await source() === initial.replace(`${table}\n\n${wide}`, `${expected}\n\n${wide}`));
    await undo(initial);
  }

  const singleTrigger = await openAt(tables.last());
  check('cannot remove the last column', await button('删除列', scope).isDisabled());
  await page.keyboard.press('Escape');
  check('Escape dismisses without changing source and returns focus', await scope.count() === 0 && await source() === initial && await singleTrigger.evaluate(el => el === document.activeElement));

  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'light';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await page.setViewportSize({ width: 560, height: 850 });
  const wideTable = tables.nth(3);
  await openAt(wideTable);
  await column.selectOption('9');
  const scrolling = wideTable.locator('.preview-table-scroll');
  await page.waitForFunction(() => [...document.querySelectorAll('.preview-table-scroll')].some(node => node.scrollLeft > 0 && node.querySelector('[data-table-action-target]')));
  check('wide table scrolls to chosen column while controls stay visible', await scrolling.evaluate(el => el.scrollLeft > 0) && await scope.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
  await scope.scrollIntoViewIfNeeded();
  await screenshot('table-actions-narrow-light');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  check('high contrast retains a visible target outline', await wideTable.locator('[data-table-action-target]').evaluate(el => getComputedStyle(el).outlineStyle === 'solid'));
  await screenshot('table-actions-narrow-high-contrast');
  await button('右侧插入列', scope).click();
  await ready();
  check('compatible input applies the same source transaction', await source() === initial.replace(wide, wide.split('\n').map((line, i) => line + (i === 1 ? ' --- |' : '  |')).join('\n')));
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await undo(initial);
  await openAt(duplicate);
  await page.evaluate(() => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: 1, insert: '新' } });
    [...document.querySelectorAll('.preview-table-actions button')].find(node => node.textContent === '删除列').click();
  });
  const staleExpected = '新' + initial.slice(1);
  check('outdated disclosure rejects a same-length external edit before preview catches up', await source() === staleExpected);
  await page.getByRole('alert').filter({ hasText: '正文已改变' }).waitFor();
  await undo(initial);
  await openAt(duplicate);
  await page.keyboard.press('Escape');
  const wideHeading = wideTable.locator('th').nth(8);
  const narrowEdge = await hoverPreviewTableBoundary(page, wideHeading, 'column');
  await narrowEdge.waitFor();
  check('the direct handle is visible after scrolling a wide table in a narrow pane', await narrowEdge.evaluate(node => {
    const bounds = node.getBoundingClientRect(), clip = node.closest('.preview-table-scroll').getBoundingClientRect();
    return bounds.left >= clip.left && bounds.right <= clip.right + 1;
  }));
  await screenshot('table-edge-column-narrow');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  check('high contrast preserves the boundary and plus handle', await narrowEdge.isVisible() && await wideTable.locator('.preview-table-edge-line').evaluate(node => getComputedStyle(node).forcedColorAdjust === 'none'));
  await screenshot('table-edge-column-high-contrast');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await narrowEdge.click();
  check('compatible input accepts direct insertion after a scrolled column', await source() === initial.replace(wide, wide.split('\n').map((line, i) => {
    const cells = line.slice(2, -2).split(' | ');
    return `| ${cells.toSpliced(9, 0, i === 1 ? '---' : '').join(' | ')} |`;
  }).join('\n')));
  await undo(initial);
  const pendingEditor = page.getByRole('textbox', { name: '第1行 第1列', exact: true });
  await button('编辑表格', duplicate).click();
  await pendingEditor.fill('不要覆盖暂存');
  await (await hoverPreviewTableBoundary(page, heading, 'row')).click();
  check('edge insertion cannot overwrite staged panel input', await source() === initial && await pendingEditor.inputValue() === '不要覆盖暂存');
  await page.getByRole('alert').filter({ hasText: '请先完成或关闭当前对象面板' }).waitFor();
  await button('放弃修改并重新载入').click();
  await button('关闭表格编辑').click();
  await selectMarkdownDisplay(page, '阅读预览');
  await hoverPreviewTableBoundary(page, duplicate.locator('th').first(), 'row');
  check('reading mode has no write entry or boundary handle', await button('行列操作', preview).count() === 0 && await rowEdge.count() === 0);
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await button('行列操作', preview).first().waitFor({ state: 'hidden' });
  check('read-only split hides actions without writing', await source() === initial);
  assert.equal(await scope.count(), 0);
}
