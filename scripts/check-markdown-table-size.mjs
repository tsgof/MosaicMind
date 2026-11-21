import { tableSizeFixture as source } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkTableSize(page, check, screenshot) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const grid = page.getByRole('grid', { name: '表格尺寸', exact: true });
  const cell = (column, row) => grid.getByRole('gridcell', { name: `${column} 列 × ${row} 数据行`, exact: true });
  const previewTable = page.locator('.markdown-preview-body table');
  const getSource = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const select = (from, to = from) =>
    page.evaluate(
      ({ from, to }) => window.editorAcceptance.view().dispatch({ selection: { anchor: from, head: to } }),
      { from, to },
    );
  const open = async () => {
    await button('表格').click();
    await button('新建表格').click();
    await grid.waitFor();
  };
  const undo = async () => {
    await button('撤销编辑').click();
    await previewTable.waitFor({ state: 'detached' });
    check('T04 one undo restores exact original bytes', (await getSource()) === source);
  };
  const colors = (theme) =>
    page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
  await page.setViewportSize({ width: 1200, height: 760 });
  await colors('light');
  await selectMarkdownDisplay(page, '分栏');
  await select(0);
  await open();
  const geometry = await grid.evaluate((node) => ({
    width: node.getBoundingClientRect().width,
    height: node.getBoundingClientRect().height,
    cell: node.querySelector('td').getBoundingClientRect().width,
  }));
  check(
    `T04 original 174px grid / 16px cells: ${JSON.stringify(geometry)}`,
    geometry.width === 174 && geometry.height === 174 && geometry.cell === 16,
  );
  check(
    'T04 9 by 9 and opening does not write',
    (await grid.getByRole('gridcell').count()) === 81 && (await getSource()) === source,
  );
  await cell(4, 2).hover();
  check('T04 highlights the same rectangular area as Cherry', (await grid.locator('td.active').count()) === 8);
  await screenshot('t04-hover-4-by-2');
  await cell(2, 1).hover();
  check('T04 rectangle shrinks when moving back', (await grid.locator('td.active').count()) === 2);
  await cell(1, 1).click();
  await grid.waitFor({ state: 'detached' });
  await previewTable.waitFor();
  const single = '\n\n| Header |\n| ------ |\n| Sample |\n\n';
  check(
    'T04 minimum size writes Cherry template and produces a real top-level table',
    (await getSource()) === single + source &&
      (await previewTable.locator('thead th').count()) === 1 &&
      (await previewTable.locator('tbody tr').count()) === 1,
  );
  await screenshot('t04-minimum-inserted');
  await undo();
  await open();
  await cell(1, 1).press('Escape');
  await grid.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement.matches('[data-writing-trigger="表格"]'));
  check(
    'T04 keyboard cancellation returns focus to the launcher without writing',
    (await button('表格').evaluate((node) => document.activeElement === node)) && (await getSource()) === source,
  );

  const start = source.indexOf('保留选中文字');
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await select(start, start + 6);
  await colors('dark');
  await page.setViewportSize({ width: 560, height: 670 });
  await open();
  await cell(1, 1).focus();
  await page.keyboard.press('End');
  for (let row = 1; row < 9; row++) await page.keyboard.press('ArrowDown');
  check(
    'T04 keyboard moves to last cell with a full rectangle',
    (await cell(9, 9).evaluate((node) => node === document.activeElement)) &&
      (await grid.locator('td.active').count()) === 81,
  );
  check(
    'T04 narrow layout stays fully within viewport',
    await grid.evaluate((node) => {
      const r = node.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }),
  );
  await screenshot('t04-keyboard-9-by-9-dark');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await screenshot('t04-high-contrast');
  await page.keyboard.press('Enter');
  await previewTable.waitFor();
  const large = await getSource();
  check(
    'T04 9×9 has 9 data rows in addition to its header, preserves selected text',
    (await previewTable.locator('thead th').count()) === 9 &&
      (await previewTable.locator('tbody tr').count()) === 9 &&
      large.split('保留选中文字').length === 2 &&
      large.endsWith('尾部内容  \n'),
  );
  await page.waitForFunction(() => document.activeElement.matches('textarea.markdown-native-input'));
  check(
    'T04 completion restores compatible textarea focus',
    await page.locator('textarea.markdown-native-input').evaluate((node) => node === document.activeElement),
  );
  await undo();
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });

  await select(start);
  await open();
  await page.evaluate(
    ({ offset }) => {
      const old = document.querySelector('td[data-row="1"][data-col="1"]');
      window.editorAcceptance.view().dispatch({ selection: { anchor: offset } });
      old.click();
    },
    { offset: start + 1 },
  );
  await grid.waitFor({ state: 'detached' });
  check('T04 changed selection refuses a same-tick stale insertion', (await getSource()) === source);
  await open();
  await page.evaluate(() => {
    const view = window.editorAcceptance.view(),
      old = document.querySelector('td[data-row="1"][data-col="1"]');
    view.dispatch({ changes: { from: view.state.doc.length, insert: '后来输入' } });
    old.click();
  });
  await grid.waitFor({ state: 'detached' });
  check(
    'T04 changed draft refuses stale insertion and preserves the new edit',
    (await getSource()) === source + '后来输入',
  );
  await button('撤销编辑').click();
  await open();
  await page.locator('.title-input, .document-context').first().click();
  await grid.waitFor({ state: 'detached' });
  check('T04 pointer dismissal does not write', (await getSource()) === source);
  const tool = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance,
      current = store.getState().session;
    const request = {
      projectId: null,
      noteId: current.noteId,
      sessionId: current.sessionId,
      localVersion: current.localVersion,
      expectedRevision: current.baseRevision,
      operationId: crypto.randomUUID(),
      plan: {
        source: current.draft.content.source,
        anchor: 0,
        head: 0,
        eol: 'lf',
        columns: 1,
        dataRows: 1,
      },
    };
    const call = (id) =>
      mcp.handle({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'markdown_table_size_insert_v1', arguments: request },
      });
    const first = (await call(71)).result.structuredContent,
      replay = (await call(72)).result.structuredContent;
    return { state: first.state, sameReceipt: JSON.stringify(first) === JSON.stringify(replay) };
  });
  await previewTable.waitFor();
  check(
    'T04 MCP uses the same rendered template and replays without inserting a duplicate',
    tool.state === 'draft_applied' &&
      tool.sameReceipt &&
      (await getSource()) === single + source &&
      (await previewTable.count()) === 1,
  );
  await undo();
  await selectMarkdownDisplay(page, '阅读预览');
  check(
    'T04 read-only reading view has no insertion grid or entry',
    !(await grid.count()) && !(await button('新建表格').count()),
  );
}
