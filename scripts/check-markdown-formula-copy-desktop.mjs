import { formulaFixture as fixture, inlineLatex, blockLatex } from './cherry-formula-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Run only in a disposable Windows desktop: WebView2 writes that session's OS clipboard.
export async function checkNativeFormulaCopy(page, { restart, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    const note = page.locator('.note-list-item');
    if (restart) {
      const showNavigation = page.getByRole('button', { name: '显示导航', exact: true });
      if (!(await note.first().isVisible()) && await showNavigation.isVisible()) await showNavigation.click();
      // A restart must reopen the one persisted synthetic note; never create a replacement.
      await note.first().waitFor();
      check('restart can reopen the single saved synthetic note', await note.count() === 1);
      await note.first().click();
    } else if (await note.first().isVisible()) await note.first().click();
    else await page.getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  const source = page.locator('textarea.markdown-native-input');
  const editAppearance = page.getByRole('button', { name: '页面与阅读', exact: true });
  const formula = text => page.getByRole('button', { name: `公式操作：${text}`, exact: true });
  const menu = page.getByRole('group', { name: '公式操作', exact: true });
  const group = menu.getByRole('button', { name: '输出代码' });
  const latex = menu.getByRole('button', { name: 'latex' });
  if (restart) {
    await selectMarkdownDisplay(page, '分栏');
    await formula(blockLatex).waitFor();
    check('restart restores the exact original Markdown, not a popup', await source.inputValue() === fixture && !await menu.count());
    await shot('formula-copy-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await editAppearance.click();
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await editAppearance.click();
  await source.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    await formula(inlineLatex).nth(1).click();
    await group.hover();
    await shot('formula-copy-webview2-split');
    await latex.click();
    await page.getByRole('status').filter({ hasText: '已复制 LaTeX' }).waitFor();
    check('WebView2 copies exact inline LaTeX', await page.evaluate(() => navigator.clipboard.readText()) === inlineLatex);
    await selectMarkdownDisplay(page, '阅读预览');
    await formula(blockLatex).press('Enter');
    await group.press('ArrowDown');
    await shot('formula-copy-webview2-reading');
    await latex.press('Enter');
    await page.getByRole('status').filter({ hasText: '已复制 LaTeX' }).waitFor();
    check('WebView2 keyboard copies exact block LaTeX and restores focus',
      await page.evaluate(() => navigator.clipboard.readText()) === blockLatex &&
      await formula(blockLatex).evaluate(node => node === document.activeElement));
  } finally {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    await cdp.detach();
  }
  await selectMarkdownDisplay(page, '分栏');
  check('copy preserves the persisted source', await source.inputValue() === fixture);
  await waitForSavedMarkdown(page, fixture);
}
