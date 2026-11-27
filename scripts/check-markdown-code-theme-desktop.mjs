import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { codeThemeFixture } from './cherry-code-theme-fixture.mjs';

export async function checkNativeCodeTheme(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  if (!await page.locator('.cm-editor').count()) {
    if (restart) {
      const show = button('显示导航');
      if (!await page.locator('.note-list-item').first().isVisible() && await show.isVisible()) await show.click();
      await page.locator('.note-list-item').first().click();
    } else await page.getByText('新建笔记', { exact: true }).click();
  }
  await selectMarkdownDisplay(page, restart ? '阅读预览' : '分栏');
  const source = page.locator('.cm-content');
  if (!restart) {
    const editor = page.locator('.markdown-native-input:visible, .cm-content[contenteditable=true]:visible').first();
    await editor.fill(codeThemeFixture);
    await waitForSavedMarkdown(page, codeThemeFixture);
  }
  const trigger = button('代码主题');
  const block = page.locator('.preview-code[data-fenced-code]').first();
  await block.waitFor();
  if (!restart) {
    await trigger.click(); await button('one dark').click();
    await trigger.click(); await button('自动换行').click();
  }
  check('preview paints the selected theme and wraps code', await block.evaluate(node =>
    getComputedStyle(node).backgroundColor === 'rgb(40, 44, 52)' && getComputedStyle(node.querySelector('pre')).whiteSpace === 'pre-wrap'));
  if (restart) await selectMarkdownDisplay(page, '分栏');
  check('appearance leaves exact persisted Markdown unchanged', await source.evaluate(node => node.cmTile.root.view.state.doc.toString()) === codeThemeFixture);
  await trigger.click();
  check('selected theme and wrap are reflected in controls', await button('one dark').getAttribute('aria-pressed') === 'true' &&
    await button('自动换行').getAttribute('aria-pressed') === 'true');
  await shot(restart ? 'code-theme-restart' : 'code-theme');
  await page.keyboard.press('Escape');
}
