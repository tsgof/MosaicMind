import { pointIn, startTableDrag } from './drag-preview-table.mjs';
import { tableMoveRow, tableMoveAdjacent } from './markdown-table-move-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkPreviewTableDrag(page, check, screenshot, { target, source, original, expected, undo, ready }) {
  const row = target.locator('tbody tr');
  const first = row.first().locator('td').first(), second = row.last().locator('td').first();
  const head = target.locator('th'), marker = target.locator('.preview-table-drop-line');
  const moveTo = async cell => { await page.mouse.move(...await pointIn(cell), { steps: 7 }); };
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'dark';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'standard' });
  });
  await ready();
  await first.scrollIntoViewIfNeeded();
  await screenshot('table-drag-before');
  await startTableDrag(page, target, 'row', first);
  await moveTo(second);
  await marker.waitFor({ timeout: 5000 });
  check('row drag draws a horizontal landing line and does not write before release', await marker.evaluate(el => el.offsetWidth > el.offsetHeight) && await source() === original);
  await screenshot('table-drag-row-dark');
  await page.mouse.up();
  check('row drag moves only the second identical table, preserving all original bytes outside the move', await source() === expected(tableMoveRow));
  await undo(); await ready();

  await startTableDrag(page, target, 'row', first);
  await moveTo(second); await marker.waitFor({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await marker.waitFor({ state: 'detached', timeout: 5000 });
  await page.mouse.up();
  check('Escape cancels a pending row drag without writing', await source() === original);

  await startTableDrag(page, target, 'row', first);
  await moveTo(head.first());
  check('header is not a data-row drop target', await marker.count() === 0);
  await page.mouse.up();
  check('dropping a row on the header leaves source untouched', await source() === original);

  await startTableDrag(page, target, 'column', head.first());
  await moveTo(head.first());
  await page.mouse.up();
  check('dropping a column on itself is a no-op', await source() === original);

  await startTableDrag(page, target, 'row', first);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  check('dropping outside the originating table is a no-op', await source() === original);

  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'light';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await page.setViewportSize({ width: 560, height: 850 });
  await startTableDrag(page, target, 'column', head.nth(1));
  await moveTo(head.first());
  await marker.waitFor({ timeout: 5000 });
  check('column drag draws a vertical landing line and only previews the move', await marker.evaluate(el => el.offsetHeight > el.offsetWidth) && await source() === original);
  await screenshot('table-drag-column-light-narrow');
  await page.mouse.up();
  check('narrow compatible input reorders cells and their alignments only on drop', await source() === expected(tableMoveAdjacent));
  await ready();
  check('the preview renders the moved column with its original alignment', await head.first().getAttribute('align') === 'right');
  await screenshot('table-drag-column-after');
  await undo(); await ready();

  await selectMarkdownDisplay(page, '阅读预览');
  await first.hover();
  check('read-only mode never shows a drag shortcut', await target.locator('.preview-table-drag-handle').count() === 0 && await source() === original);
  await page.setViewportSize({ width: 1280, height: 850 });
  await selectMarkdownDisplay(page, '分栏'); await ready();
  await startTableDrag(page, target, 'row', first);
  await moveTo(second); await marker.waitFor({ timeout: 5000 });
  await replaceSource(page, '异' + original.slice(1));
  await page.mouse.up();
  check('a drop cannot write after an external source change during the same gesture', await source() === '异' + original.slice(1));
  await replaceSource(page, original);
  await ready();
  await page.setViewportSize({ width: 560, height: 850 });
  await checkScrolledColumn(page, check, screenshot, { target, source, original, ready });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 850 });
  await startTableDrag(page, target, 'row', first);
  await moveTo(second); await marker.waitFor({ timeout: 5000 });
  check('forced colors keep the landing marker visible without animation', await marker.evaluate(el => {
    const style = getComputedStyle(el);
    return style.forcedColorAdjust === 'none' && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.animationName === 'none';
  }));
  await screenshot('table-drag-forced-colors');
  await page.keyboard.press('Escape'); await page.mouse.up();
  await page.emulateMedia({ forcedColors: null, reducedMotion: null });

  await target.getByRole('button', { name: '编辑表格', exact: true }).click();
  const pending = page.getByRole('textbox', { name: '第1行 第1列', exact: true });
  await pending.fill('保留面板暂存');
  await startTableDrag(page, target, 'row', first);
  await moveTo(second); await page.mouse.up();
  await page.getByRole('alert').filter({ hasText: '请先完成或关闭当前对象面板' }).waitFor();
  check('row drag cannot overwrite a staged table panel or its source', await source() === original && await pending.inputValue() === '保留面板暂存');
  await page.getByRole('button', { name: '放弃修改并重新载入', exact: true }).click();
  await page.getByRole('button', { name: '关闭表格编辑', exact: true }).click();
}

function replaceSource(page, insert) {
  return page.evaluate(text => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, insert);
}

async function checkScrolledColumn(page, check, screenshot, { target, source, original, ready }) {
  const headers = ['A','B','C','D','E','F','G','H'];
  const cells = ['11','22','33','44','55','66','77','88'];
  const format = (cols, values) => [cols, cols.map(() => '---'), values].map(line => `| ${line.join(' | ')} |`).join('\n');
  const wide = `${original}\n${format(headers, cells)}\n`;
  const scroller = target.locator('.preview-table-scroll'), head = target.locator('th');
  const marker = target.locator('.preview-table-drop-line');
  await replaceSource(page, wide); await ready();
  await head.first().waitFor();
  await startTableDrag(page, target, 'column', head.first());
  await page.mouse.move(...await pointIn(head.nth(1)), { steps: 5 });
  await page.mouse.wheel(180, 0);
  await page.waitForFunction(() => [...document.querySelectorAll('.preview-table-scroll')].at(-1).scrollLeft >= 150);
  await page.mouse.move(...await pointIn(head.nth(4)), { steps: 5 });
  await marker.waitFor({ timeout: 5000 });
  check('horizontal wheel scrolling preserves the original column intent and makes new targets available', await scroller.evaluate(el => el.scrollLeft > 0) && await source() === wide);
  await screenshot('table-drag-scrolled-wide');
  await page.mouse.up();
  const reorder = parts => [...parts.slice(1, 5), parts[0], ...parts.slice(5)];
  check('drop after scrolling addresses the final logical column index', await source() === `${original}\n${format(reorder(headers), reorder(cells))}\n`);
  await replaceSource(page, original); await ready();
}