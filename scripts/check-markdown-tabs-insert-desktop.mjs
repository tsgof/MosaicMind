import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const fixture = '保留这段正文\n和它的续行。\n\n```text\n不要改动围栏。\n```';
const inserted = '\n\n:::tabs\n:: 标签一\n第一页正文\n:: 标签二\n第二页正文\n:::';
const expected = fixture.replace('和它的续行。', `和它的续行。${inserted}`);

export async function checkNativeTabsInsert(page, { restart, check, shot }) {
  page.setDefaultTimeout(12000);
  const button = name => page.getByRole('button', { name, exact: true });
  if (!(await page.locator('.cm-editor').count())) {
    if (!restart) await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
    else {
      const note = page.locator('.note-list-item');
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      check('restart has exactly one synthetic note', await note.count() === 1);
      await note.first().click();
    }
  }
  if (await button('隐藏导航').isVisible()) await button('隐藏导航').click();
  await selectMarkdownDisplay(page, '分栏');
  const cm = page.locator('.markdown-source .cm-content');
  const textarea = page.locator('.markdown-source textarea.markdown-native-input');
  const preview = page.locator('.markdown-preview-body');
  const first = preview.getByRole('radio', { name: '标签一', exact: true });
  const second = preview.getByRole('radio', { name: '标签二', exact: true });
  const select = (line, col) => cm.evaluate((el, { line, col }) => {
    const view = el.cmTile.root.view;
    view.dispatch({ selection: { anchor: view.state.doc.line(line).from + col }, scrollIntoView: true });
  }, { line, col });
  const read = () => cm.evaluate(el => el.cmTile.root.view.state.doc.toString());
  const setInput = async mode => {
    const appearance = button('编辑外观');
    await appearance.click();
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(mode);
    await appearance.click();
  };
  const menu = button('插入'), item = button('正文选项卡');
  if (restart) {
    await first.waitFor();
    check('normal restart restores the exact saved source and the first page', await read() === expected && await first.isChecked());
    check('exact saved source is present in the isolated SQLite database', !!await waitForSavedMarkdown(page, expected));
    await shot('tabs-insert-restart');
    return;
  }
  await setInput('compatible');
  await textarea.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  for (const mode of ['standard', 'compatible']) {
    await setInput(mode);
    const input = mode === 'standard' ? cm : textarea;
    await select(1, 2);
    await menu.press('Enter');
    await item.waitFor();
    await shot(`tabs-insert-${mode}-menu`);
    await menu.press('End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    check(`${mode} keyboard navigation reaches the named insert action`, await item.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    check(`${mode} Escape returns focus without editing`, await menu.evaluate(el => el === document.activeElement) && await read() === fixture);
    if (mode === 'standard') {
      await menu.press('Enter');
      await menu.press('End');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
    } else { await menu.click(); await item.click(); }
    await first.waitFor();
    check(`${mode} creates one group after the whole paragraph`, await read() === expected && await first.isChecked() && await second.count() === 1);
    check(`${mode} returns focus to the editor with the first title selected`, await input.evaluate(el => el === document.activeElement) &&
      await cm.evaluate(el => { const { state } = el.cmTile.root.view; return state.sliceDoc(state.selection.main.from, state.selection.main.to) === '标签一'; }));
    await shot(`tabs-insert-${mode}-focused`);
    await page.keyboard.press('Control+z');
    check(`${mode} one undo restores exact source`, await read() === fixture);
    if (mode === 'standard') continue;
    await page.keyboard.press('Control+y');
    await first.waitFor();
    check('compatible redo restores exact inserted source', await read() === expected);
  }
  await select(12, 2);
  await menu.click(); await item.click();
  check('fenced code rejects insertion without touching the source', await read() === expected);
  await preview.locator('label').filter({ hasText: '标签二' }).click();
  await preview.getByText('第二页正文', { exact: true }).waitFor();
  check('second page is interactive and changing it leaves the source intact', await second.isChecked() && await read() === expected);
  await shot('tabs-insert-page-two');
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading mode has no insert menu', await menu.count() === 0);
  check('desktop writes the exact template to SQLite', !!await waitForSavedMarkdown(page, expected));
}
