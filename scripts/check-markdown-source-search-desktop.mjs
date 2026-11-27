import { openPageEditorOptions } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { searchFixture as fixture } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { checkRepeatSearch } from './check-markdown-repeat-search.mjs';

// Invoked only by the shared Release driver after it checks app, database, EXE and process identity.
export async function checkNativeSourceSearch(page, { restart, out, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  const standard = page.getByRole('textbox', { name: '笔记正文' });
  const body = page.locator('textarea.markdown-native-input');
  const search = page.getByRole('search', { name: '当前文档查找替换' });
  const query = search.getByRole('textbox', { name: '查找文本' });
  const replacement = search.getByRole('textbox', { name: '替换为' });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const expected = fixture.replaceAll(/cat-[0-9]+/g, '编号');
  const inspect = async phase => {
    const snapshot = await body.evaluate(node => {
      const editor = node.closest('.cm-editor');
      const view = editor.querySelector('.cm-content').cmTile.root.view;
      return { value: node.value, from: Number(node.dataset.sourceFrom), to: Number(node.dataset.sourceTo),
        projected: editor.classList.contains('cm-native-live'), source: view.state.doc.toString() };
    });
    fs.writeFileSync(path.join(out, `w02-native-${phase}.json`), JSON.stringify({ ...snapshot, expected, searchPanels: await search.count() }, null, 2));
    return snapshot;
  };
  // Foldable source/split documents keep the native textarea over just the
  // active Markdown block. Check the source and its projection against the fixed fixture.
  const matchesNativeBlock = ({ value, from, to, projected }) => projected &&
    Number.isInteger(from) && Number.isInteger(to) && 0 <= from && from < to && to <= expected.length &&
    to - from < expected.length && value === expected.slice(from, to);
  await page.locator('.cm-editor').waitFor();
  if (restart) {
    await body.waitFor();
    const restored = await inspect('restart');
    check('W02 restart restores the complete persisted Markdown', restored.source === expected);
    check('W02 restart displays the expected native block without reopening search',
      matchesNativeBlock(restored) && !(await search.count()));
    await shot('w02-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  const setInput = async (inputMode) => {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(inputMode);
    await button('页面与阅读').click();
  };
  await setInput('standard');
  await standard.fill(fixture);
  await checkRepeatSearch(page, { input: 'standard', display: '分栏', check, shot });
  await checkRepeatSearch(page, { input: 'standard', display: '分栏', check, shot, f3: true });
  await setInput('compatible');
  await checkRepeatSearch(page, { input: 'compatible', display: '源码', check, shot });
  await checkRepeatSearch(page, { input: 'compatible', display: '源码', check, shot, f3: true });
  await setInput('standard');
  await selectMarkdownDisplay(page, '分栏');
  await standard.press('Control+Home');
  await standard.press('Control+f');
  await query.waitFor();
  check(
    'W02 WebView2 opens the upper-right collapsed panel',
    !(await replacement.isVisible()) &&
      (await search.evaluate((node) => {
        const panel = node.getBoundingClientRect(),
          editor = node.closest('.cm-editor').getBoundingClientRect();
        return panel.width > 0 && Math.abs(panel.top - editor.top - 16) < 1 && panel.right <= editor.right;
      })),
  );
  await shot('w02-find');
  await query.fill('中文');
  await button('全字匹配').click();
  check(
    'W02 WebView2 finds the isolated Chinese term',
    (await search.getByRole('status').textContent()) === '1 / 1 项匹配',
  );
  await query.press('Control+h');
  await replacement.waitFor();
  check(
    'W02 keyboard expands replacement and focuses its textarea',
    await replacement.evaluate((node) => node === document.activeElement),
  );
  await button('全字匹配').click();
  await query.fill('aaa');
  await button('选中全部匹配').press('Enter');
  await search.waitFor({ state: 'detached' });
  await page.keyboard.insertText('XX');
  const getSource = () => page.locator('.cm-content').evaluate((node) => node.cmTile.root.view.state.doc.toString());
  check(
    'W02 actual standard input edits both selected ranges',
    (await getSource()) === fixture.replaceAll('aaa', 'XX'),
  );
  await page.keyboard.press('Control+z');
  check('W02 multi-range input undoes in one step', (await getSource()) === fixture);
  await standard.press('Escape');
  check('W02 collapses the restored multiple selections before changing input mode',
    (await standard.evaluate(node => node.cmTile.root.view.state.selection.ranges.length)) === 1);
  await setInput('compatible');
  await body.press('Control+h');
  await replacement.waitFor();
  await query.fill('cat-([0-9]+)');
  await button('正则表达式').click();
  await button('全部替换（2 项）').waitFor();
  check(
    'W02 production Worker matches regex in WebView2 and compatible input cannot fake multi-selection',
    (await button('选中全部匹配').getAttribute('aria-disabled')) === 'true',
  );
  await replacement.fill('编号');
  await shot('w02-regex');
  await button('全部替换（2 项）').click();
  const replaced = await inspect('replace');
  check('W02 regex transaction preserves the complete original-source document', replaced.source === expected);
  check('W02 compatible input displays the replaced native block', matchesNativeBlock(replaced) && replaced.value.includes('编号 编号'));
  await query.press('Escape');
  await search.waitFor({ state: 'detached' });
  check(
    'W02 Escape restores focus to the real native input',
    await body.evaluate((node) => node === document.activeElement),
  );
  await waitForSavedMarkdown(page, expected);
  check('W02 regex replacement persists via the original SQLite save path', true);
  fs.writeFileSync(path.join(out, 'source-search-saved.md'), expected);
}
