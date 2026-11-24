import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { diagramSource, mermaidTabsFixture as fixture } from './cherry-mermaid-tabs-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMermaidTabs(page, { restart, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  const source = page.locator('textarea.markdown-native-input');
  const first = page.locator('.markdown-preview-body .markdown-mermaid').first();
  const second = page.locator('.markdown-preview-body .markdown-mermaid').nth(1);
  const tab = (figure, name) => figure.getByRole('tab', { name, exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const image = figure => figure.getByRole('img', { name: 'Mermaid 图表' });
  if (restart) {
    await source.waitFor();
    await image(second).waitFor();
    check('restart shows preview by default and persists no viewing-tab state in source',
      (await source.inputValue()) === fixture && (await tab(second, '预览').getAttribute('aria-selected')) === 'true');
    await shot('mermaid-tabs-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await source.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  await image(second).waitFor();
  const originalUrl = await image(second).getAttribute('src');
  await tab(second, '预览').press('ArrowRight');
  const panel = second.getByRole('tabpanel', { name: '源码', exact: true });
  check('native keyboard focuses the second source tab without changing the first diagram or the document',
    await tab(second, '源码').evaluate(node => node === document.activeElement) && await image(first).isVisible() &&
    (await panel.locator('code').textContent()) === diagramSource && (await source.inputValue()) === fixture);
  // The isolated Release is started hidden. Emulate a focused WebView and
  // scope clipboard permissions to the synthetic page rather than switch the host's active window.
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    await panel.locator('.mermaid-source-code').hover();
    await panel.getByRole('button', { name: '复制 Mermaid 源码' }).click();
    const result = panel.getByRole('status').filter({ hasText: /已复制|复制失败|预览正在更新/u });
    await result.waitFor();
    const message = await result.textContent();
    check('WebView2 confirms the copy: ' + message, message === '已复制');
    check('WebView2 clipboard offers exactly the selected diagram text',
      (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n') === diagramSource);
  } finally {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    await cdp.detach();
  }
  await shot('mermaid-tabs-native-source');
  await tab(second, '源码').press('Home');
  await image(second).waitFor();
  check('native source to preview reuses the image and retains original Markdown',
    (await image(second).getAttribute('src')) === originalUrl && (await source.inputValue()) === fixture);
  await tab(second, '预览').press('End');
  await waitForSavedMarkdown(page, fixture);
}
