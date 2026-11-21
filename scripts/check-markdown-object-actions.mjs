import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function disableReadingHighlight(page) {
  await page.route('**/src/editor/markdownReadingSearch.css', async route => {
    const response = await route.fetch(), original = await response.text();
    assert.ok(original.includes('#ffba48'), 'Negative control must remove the actual active highlight color');
    await route.fulfill({ response, body: original.replaceAll('#ffba48', 'transparent') });
  });
}

export async function checkMarkdownObjectActions(page, check, screenshot) {
  const button = (name, root = page) => root.getByRole('button', { name, exact: true });
  const mode = name => selectMarkdownDisplay(page, name);
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const setCaret = token => page.evaluate(token => {
    const v = window.editorAcceptance.view();
    v.dispatch({ selection: { anchor: v.state.doc.toString().indexOf(token) + 1 }, scrollIntoView: true }); v.focus();
  }, token);
  const original = '# 对象操作验收\n\n跨**格式** 甲\n\n跨格式 乙\n\n[**带格式**](https://example.test/a "title")\n\n```js\nconst x = 1;\n  const y = 2;\n```\n\n| A | B |\n| --- | --- |\n| x | y |\n\n' + ('长段正文用于检查滚动。\n\n'.repeat(45));
  await page.evaluate(async text => {
    const a = window.editorAcceptance, v = a.view();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, selection: { anchor: 0 } });
    await a.settings.getState().change({ codeLineNumbers: true });
  }, original);
  await mode('分栏');
  const pane = page.locator('.markdown-preview-pane');
  const group = page.getByRole('group', { name: 'Markdown 显示方式' });
  check('wide mode group has exactly four choices', await group.getByRole('button').count() === 4);
  check('single primary find and help', await button('查找替换').count() === 1 && await button('快捷键帮助').count() === 1);
  const divider = page.getByRole('separator', { name: '调整分栏比例' });
  const grip = () => divider.evaluate(node => {
    const hint = getComputedStyle(node, '::after');
    return { visible: hint.content !== 'none' && hint.borderBlockStartWidth !== '0px',
      height: parseFloat(hint.height), outline: getComputedStyle(node).outlineStyle };
  });
  check('idle splitter does not draw a center line', !(await grip()).visible);
  await pane.focus();
  await page.keyboard.press('Shift+Tab');
  check('splitter is keyboard reachable from preview', await divider.evaluate(node => node === document.activeElement));
  await divider.press('Home');
  const focusedGrip = await grip();
  check(`keyboard focus shows only a short splitter grip: ${JSON.stringify(focusedGrip)}`, focusedGrip.visible && focusedGrip.height > 0 && focusedGrip.height <= 40 && focusedGrip.outline === 'none');
  const ratio = () => page.evaluate(() => window.editorAcceptance.settings.getState().value.split);
  await page.waitForFunction(() => window.editorAcceptance.settings.getState().value.split === 30);
  await divider.press('ArrowRight');
  check('separator keyboard persists through existing settings', await ratio() === 31);
  await screenshot('split-keyboard-grip');
  const split = await page.locator('.markdown-panes').boundingBox(), start = await divider.boundingBox();
  assert.ok(split && start);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(split.x + split.width * .58, start.y + start.height / 2, { steps: 4 });
  check('drag previews ratio without updating settings', await divider.getAttribute('aria-valuenow') === '58' && await ratio() === 31);
  await page.mouse.up();
  check('drag commits ratio on release', await ratio() === 58);
  await page.setViewportSize({ width: 560, height: 790 });
  check('narrow mode buttons retain chosen split and both panes', await button('分栏').getAttribute('aria-pressed') === 'true' && await pane.isVisible() && await page.locator('.markdown-source').isVisible());
  await mode('即时编辑'); await mode('源码'); await mode('分栏');
  check('narrow view does not create page horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screenshot('narrow-split');
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const code = page.locator('.preview-code').filter({ has: button('复制代码') }).first();
  await button('复制代码', code).click();
  await code.getByRole('status').filter({ hasText: '已复制' }).waitFor();
  assert.equal((await clipboard()).replaceAll('\r\n', '\n'), 'const x = 1;\n  const y = 2;');
  check('clipboard contains exact code content, without line numbers or fences', true);
  await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('simulated denial')) }));
  await button('复制代码', code).click();
  check('clipboard denial is visible and retryable', await code.getByRole('status').filter({ hasText: '复制失败，可重试' }).isVisible());
  await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'writeText'));
  const actions = button('链接操作').first(), field = page.getByRole('textbox', { name: '链接地址' });
  const waitForOriginalLink = () => page.locator('.markdown-preview[aria-busy="false"] [role="link"][title="https://example.test/a"]').waitFor();
  const edit = async () => { await waitForOriginalLink(); await actions.click(); await button('编辑链接').click(); await field.waitFor(); };
  await actions.press('Enter');
  await button('复制链接').click();
  await page.locator('.preview-link-menu').getByRole('status').filter({ hasText: '已复制' }).waitFor();
  check('copied hyperlink is the actual HTTP address', await clipboard() === 'https://example.test/a');
  await button('编辑链接').click();
  await field.fill('javascript:alert(1)'); await field.press('Enter');
  check('unsafe address is rejected before altering draft', await page.locator('.preview-link-menu [role=alert]').isVisible() && await source() === original);
  await field.fill('https://example.test/new?q=1&v=2');
  await field.evaluate(node => node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
  await field.press('Enter');
  check('link edit waits for composition to finish', await source() === original && await field.isVisible());
  await field.evaluate(node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await screenshot('link-edit');
  await field.press('Enter');
  const updated = original.replace('https://example.test/a', '<https://example.test/new?q=1&amp;v=2>');
  check('link edit preserves title and formatted label', await source() === updated);
  await button('撤销编辑').click();
  check('link edit takes one undo', await source() === original);
  await waitForOriginalLink();
  await actions.click(); await button('取消链接').click();
  check('unlink keeps raw formatted label and returns focus to preview', await source() === original.replace('[**带格式**](https://example.test/a "title")', '**带格式**') && await pane.evaluate(node => node === document.activeElement));
  await button('撤销编辑').click();
  check('unlink takes one undo', await source() === original);
  await edit();
  await field.fill('https://example.test/stale');
  await field.evaluate(node => {
    const v = window.editorAcceptance.view();
    v.dispatch({ changes: { from: v.state.doc.length, insert: '过期探针\n' } });
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await page.getByRole('alert').filter({ hasText: '链接快照已过期' }).waitFor();
  check('an edit opened on a previous snapshot cannot write', await source() === original + '过期探针\n');
  if (await field.isVisible()) await field.press('Escape');
  await button('撤销编辑').click();
  await mode('源码'); await setCaret('| x'); await page.keyboard.press('Control+Alt+Enter');
  await page.getByRole('region', { name: '可视表格编辑' }).waitFor();
  check('caret opens the existing table editor on the correct object', await page.getByRole('textbox', { name: '第1行 第1列', exact: true }).inputValue() === 'x');
  await button('关闭表格编辑').click();
  await setCaret('跨**');
  const editorSnapshot = () => page.evaluate(() => {
    const a = window.editorAcceptance, v = a.view();
    return { id: a.store.getState().session.sessionId, selection: v.state.selection.toJSON() };
  });
  const before = await editorSnapshot();
  await mode('阅读预览');
  check('reading does not reserve a disabled formatting toolbar', await page.getByRole('toolbar', { name: 'Markdown 格式' }).count() === 0);
  await pane.focus(); await page.keyboard.press('Control+f');
  const find = page.getByRole('textbox', { name: '查找阅读正文' });
  await find.fill('跨格式');
  const search = page.getByRole('search', { name: '阅读查找' });
  await search.getByRole('status').filter({ hasText: '1 / 2' }).waitFor();
  check('reading search actually paints CSS highlights across formatted spans', await page.evaluate(() => {
    const body = document.querySelector('.markdown-preview-body');
    const range = [...(CSS.highlights.get('mosaic-reading-current') ?? [])][0];
    return CSS.highlights.get('mosaic-reading-matches')?.size === 2 && range?.toString() === '跨格式' &&
      range.startContainer.parentElement !== range.endContainer.parentElement && getComputedStyle(body, '::highlight(mosaic-reading-current)').backgroundColor !== 'rgba(0, 0, 0, 0)';
  }));
  await find.press('Enter'); await search.getByRole('status').filter({ hasText: '2 / 2' }).waitFor();
  await find.press('Shift+Enter'); await search.getByRole('status').filter({ hasText: '1 / 2' }).waitFor();
  await screenshot('reading-find');
  await find.press('Escape');
  check('Escape clears highlights and focuses reading without switching mode', await pane.evaluate(node => document.activeElement === node && !CSS.highlights.has('mosaic-reading-matches')) && await page.locator('.markdown-panes').getAttribute('data-mode') === 'preview');
  await page.keyboard.press('Control+h'); await find.waitFor();
  check('reading replace shortcut only opens find and explains read-only', await page.getByRole('status').filter({ hasText: '阅读模式只查找，不替换' }).isVisible());
  await find.press('Escape');
  await actions.click();
  check('reading links expose copy and no mutation actions', await button('复制链接').isVisible() && await button('编辑链接').count() === 0 && await button('取消链接').count() === 0);
  await button('复制链接').press('Escape');
  check('object Escape returns focus to its trigger', await actions.evaluate(node => node === document.activeElement));
  await mode('源码');
  assert.deepEqual(await editorSnapshot(), before);
  check('reading find preserves source, active session and selection', await source() === original);
  await button('撤销编辑').click();
  check('reading mode preserves the preexisting edit history', await source() !== original);
}
