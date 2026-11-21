import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { tableCellFixture as fixture, tableCellFixtureTable } from './cherry-workbench-source.mjs';

// Only runs inside the workbench runner's isolated, memory-backed browser fixture.
export async function checkTableCellBaseline(page, check, shot) {
  const buttons = (name) => page.getByRole('button', { name, exact: true });
  const tables = page.locator('.markdown-preview-body .preview-table');
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const cell = (row, col, table = 0) => tables.nth(table).locator('tr').nth(row).locator('th,td').nth(col);
  const editor = page.getByRole('textbox', { name: '笔记正文' });
  const targetCell = page.getByRole('textbox', { name: '第3行 第2列' });
  const replaceAll = (insert) =>
    page.evaluate((insert) => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } });
    }, insert);
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await selectMarkdownDisplay(page, '分栏');
  await replaceAll(fixture);
  await cell(1, 1, 1).waitFor();
  await cell(1, 1).click();
  check(
    'T03 baseline: clicking the preview cell does not open an inline editor or write',
    (await source()) === fixture &&
      (await cell(1, 1).locator('textarea,input,[contenteditable=true]').count()) === 0 &&
      !(await targetCell.count()),
  );
  check(
    'T03 panel baseline: a parsed <br> still renders even with the inline editor disabled',
    (await cell(2, 1).locator('br').count()) === 1,
  );
  check('T03 baseline: escaped pipe remains one visible cell', (await cell(3, 1, 1).textContent()) === '甲|乙');
  await shot('t03-current-preview-br');
  await buttons('编辑表格').nth(1).click();
  await targetCell.waitFor();
  check(
    'T03 baseline: visual panel loads all source bytes for the escaped pipe',
    (await targetCell.inputValue()) === '甲\\|乙',
  );
  check(
    'T03 baseline: visual panel treats the existing br token as literal Markdown input',
    (await page.getByRole('textbox', { name: '第2行 第2列' }).inputValue()) === '上<br>下',
  );
  await targetCell.fill('新 | 内容');
  check('T03 baseline: typing only stages the current panel draft', (await source()) === fixture);
  await shot('t03-current-table-panel');
  await targetCell.press('Control+Enter');
  const first = fixture.indexOf(tableCellFixtureTable),
    second = fixture.indexOf(tableCellFixtureTable, first + tableCellFixtureTable.length);
  check(
    'T03 baseline: applying targets only the second duplicate and escapes a new pipe',
    (await source()).slice(0, second) === fixture.slice(0, second) && (await source()).includes('新 \\| 内容'),
  );
  await buttons('关闭表格编辑').click();
  await buttons('撤销编辑').click();
  check('T03 baseline: undo restores the exact fixture', (await source()) === fixture);
  const exported = await page.evaluate(async (source) => {
    const { convertMarkdownExport } = await import('/src/services/markdownFormatExport.ts');
    const result = await convertMarkdownExport(source, '单元格基准', 'html-plain');
    const dom = new DOMParser().parseFromString(new TextDecoder().decode(result.data), 'text/html');
    const cells = [...dom.querySelectorAll('td')].filter((node) => node.textContent.includes('上<br>下'));
    return { literal: cells.length, breaks: dom.querySelectorAll('td br').length };
  }, fixture);
  check(
    'T03 panel baseline: HTML export has one break in each duplicate table',
    exported.literal === 0 && exported.breaks === 2,
  );
  await selectMarkdownDisplay(page, '阅读预览');
  await cell(1, 1).waitFor();
  await cell(1, 1).click();
  check(
    'T03 baseline: reading neither opens the editing panel nor changes authoritative source',
    !(await targetCell.count()) && (await source()) === fixture && !(await editor.count()),
  );
}
