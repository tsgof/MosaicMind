import assert from 'node:assert/strict';
import { mobilePreviewFixture as fixture } from './cherry-mobile-preview-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Called after the shared runner checks process identity, isolated SQLite and bundle.
export async function checkNativeMobilePreview(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = page.locator('textarea.markdown-native-input');
  if (!(await page.locator('.cm-editor').count())) {
    const note = page.locator('.note-list-item');
    if (restart) {
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      assert.equal(await note.count(), 1);
      await note.first().click();
    } else await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  const openNav = button('隐藏导航');
  if (await openNav.isVisible()) await openNav.click();
  await selectMarkdownDisplay(page, '源码');
  if (!restart) {
    const appearance = button('页面与阅读');
    await appearance.click();
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
    await appearance.click();
    await source.fill(fixture);
    await waitForSavedMarkdown(page, fixture);
  }
  await selectMarkdownDisplay(page, '分栏');
  const pane = page.locator('.markdown-preview-pane');
  const heading = pane.getByRole('heading', { name: /第 5 节/u });
  const phone = button('移动端预览');
  await heading.waitFor();
  const saved = () => page.evaluate(async () => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db',
      query: 'SELECT id,revision,content_json FROM notes WHERE deleted_at IS NULL', values: [] });
    if (rows.length !== 1) throw Error('Expected one synthetic note');
    return rows[0];
  });
  const before = await saved();
  check('default/restart opens wide with byte-exact saved Markdown', await phone.getAttribute('aria-pressed') === 'false' &&
    await source.inputValue() === fixture && JSON.parse(before.content_json).source === fixture);
  if (restart) { await shot('mobile-preview-restart'); return; }

  await heading.evaluate(node => {
    const scroller = node.closest('.markdown-preview-pane');
    scroller.scrollTop += node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    window.mobileProof = { scroller, node };
  });
  await phone.press('Enter');
  await page.waitForFunction(() => document.querySelector('.markdown-preview-pane')?.hasAttribute('data-mobile-preview'));
  check('native split uses the same scroll DOM and keeps chapter anchor', await heading.evaluate(node => {
    const { scroller, node: before } = window.mobileProof;
    return scroller === node.closest('.markdown-preview-pane') && before === node && Math.abs(node.getBoundingClientRect().top - scroller.getBoundingClientRect().top) < 4;
  }) && await phone.evaluate(node => node === document.activeElement));
  await shot('mobile-preview-native-split');
  await selectMarkdownDisplay(page, '阅读预览');
  await pane.press('Control+f');
  const find = page.getByRole('textbox', { name: '查找阅读正文' });
  await find.fill('锚点检查');
  await page.getByRole('search', { name: '阅读查找' }).getByText('1 / 1').waitFor();
  check('reading keeps 375px and native search match', await pane.evaluate(node => node.offsetWidth === 375) &&
    await phone.getAttribute('aria-pressed') === 'true');
  await shot('mobile-preview-native-reading');
  await find.press('Escape');
  await selectMarkdownDisplay(page, '分栏');
  check('width and reading search do not write source or SQLite revision', await source.inputValue() === fixture &&
    JSON.stringify(await saved()) === JSON.stringify(before) && await phone.getAttribute('aria-pressed') === 'true');
}
