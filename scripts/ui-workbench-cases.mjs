import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { syntheticArticle } from './ui-workbench-fixture.mjs';
import { openFocusWritingCommand, toggleFocusWriting } from './focus-writing-entry-cases.mjs';

export async function checkNarrowModeSelector(page, check, shot) {
  const group = page.getByRole('group', { name: 'Markdown 显示方式' });
  const source = group.getByRole('button', { name: '源码', exact: true });
  const split = group.getByRole('button', { name: '分栏', exact: true });
  check('all four SVG buttons stay to the right of the statistics in a narrow window', await group.evaluate(node => {
    const rect = node.getBoundingClientRect(), stats = node.previousElementSibling?.getBoundingClientRect();
    const buttons = Array.from(node.querySelectorAll('button'));
    return stats && node.parentElement?.classList.contains('markdown-editor-footer') && buttons.length === 4 &&
      rect.left >= stats.right && rect.right <= innerWidth && buttons.every(button => {
        const box = button.getBoundingClientRect();
        return box.width >= 30 && box.height >= 30 && box.left >= 0 && box.bottom <= innerHeight && button.querySelector('svg');
      });
  }));
  await shot('focus-writing-narrow');
  await source.press('Tab');
  check('Tab reaches the split icon and reveals its Chinese hint', await split.evaluate(node => node === document.activeElement &&
    getComputedStyle(node.nextElementSibling).display !== 'none'));
  await page.keyboard.press('Space');
  await page.locator('.markdown-panes[data-mode="split"]').waitFor();
  check('activating a mode retains focus and marks only the selected button',
    await split.evaluate(node => node === document.activeElement && node.getAttribute('aria-pressed') === 'true') &&
    await group.locator('[aria-pressed="true"]').count() === 1);
  await shot('focus-writing-narrow-split');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.locator('.markdown-panes[data-mode="source"]').waitFor();
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  try {
    const appearance = await source.evaluate(node => {
      const style = getComputedStyle(node), glyph = getComputedStyle(node.querySelector('.mode-glyph-accent'));
      const inactive = getComputedStyle(node.parentElement.nextElementSibling.querySelector('button'));
      return { focused: node.matches(':focus-visible'), outline: style.outlineWidth, outlineStyle: style.outlineStyle,
        selected: node.getAttribute('aria-pressed'), border: style.borderColor, inactiveBorder: inactive.borderColor, glyph: glyph.transform };
    });
    check(`forced colors distinguishes the active icon with visible static focus: ${JSON.stringify(appearance)}`,
      appearance.focused && parseFloat(appearance.outline) >= 2 && appearance.outlineStyle !== 'none' &&
      appearance.selected === 'true' && appearance.border !== appearance.inactiveBorder && appearance.glyph === 'none');
    await shot('focus-writing-narrow-mode-forced-colors');
  } finally { await page.emulateMedia({ forcedColors: null, reducedMotion: null }); }
}

export async function checkWritingAndCommands(page, check, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await selectMarkdownDisplay(page, '源码');
  const header = page.getByRole('toolbar', { name: '源码编辑' });
  const title = page.getByRole('tablist', { name: '已打开文档' }).getByRole('tab', { selected: true });
  const appearanceActions = ['页面与阅读', '文字颜色', '快捷键帮助'];
  check('the document header has no duplicate file or directory trigger',
    !await button('文档操作菜单').count() && !await header.getByRole('button', { name: /目录/ }).count());
  check('document name is in a separate strip above the writing toolbar', !await header.locator('[data-document-title]').count() &&
    (await title.boundingBox()).y < (await header.boundingBox()).y);
  await button('文件').press('Enter');
  check('file menu still exposes creating a document and opening its details',
    await page.getByRole('menuitem', { name: '新建文档' }).isVisible() && await page.getByRole('menuitem', { name: '文档详情…' }).isVisible());
  await page.keyboard.press('Escape');
  check('closing the file menu returns keyboard focus to File', await button('文件').evaluate(node => node === document.activeElement));
  await shot('document-header-after');
  await page.setViewportSize({ width: 560, height: 780 });
  await button('页面与阅读').focus();
  for (const name of appearanceActions.slice(1)) {
    await page.keyboard.press('Tab');
    check(`narrow header Tab reaches ${name}`, await button(name).evaluate(node => node.matches(':focus-visible') && node.getBoundingClientRect().right <= innerWidth));
  }
  await shot('document-header-narrow-after');
  await page.setViewportSize({ width: 1440, height: 900 });
  await body.focus();
  const inspector = page.locator('#object-inspector'), sidebar = page.locator('#workspace-navigation');
  check('document view has no inspector before entering focus writing', await inspector.count() === 0);
  if (!await sidebar.isVisible()) await button('显示导航').click();
  await body.press('End');
  await page.keyboard.insertText('撤销标记');
  await page.keyboard.press('Shift+ArrowLeft');
  const scroller = page.locator('.cm-scroller');
  await scroller.hover();
  await page.mouse.wheel(0, 400);
  await page.waitForFunction(() => window.editorAcceptance.view().scrollDOM.scrollTop >= 390);
  const before = await page.evaluate(() => {
    const view = window.initialView = window.editorAcceptance.view();
    return { selection: view.state.selection.toJSON(), top: view.scrollDOM.scrollTop, session: window.editorAcceptance.store.getState().session.sessionId };
  });
  await toggleFocusWriting(page, '专注写作');
  check('focus writing hides navigation', !await sidebar.isVisible() && !await inspector.isVisible());
  await shot('focus-writing');
  check('focus writing keeps the reading position while both sides are hidden', await scroller.evaluate((node, top) => Math.abs(node.scrollTop - top) < 3, before.top));
  await toggleFocusWriting(page, '退出专注写作');
  check('focus writing restores navigation without a document inspector', await sidebar.isVisible() && await inspector.count() === 0);
  check('editor identity, session, selection and scroll survive round trip', await page.evaluate(before => {
    const { store, view } = window.editorAcceptance, cm = view();
    return cm === window.initialView && JSON.stringify(cm.state.selection.toJSON()) === JSON.stringify(before.selection) &&
      store.getState().session.sessionId === before.session && Math.abs(cm.scrollDOM.scrollTop - before.top) < 3;
  }, before));
  await body.press('Control+z');
  check('original undo stack restores edited source', await page.evaluate(source => window.editorAcceptance.view().state.doc.toString() === source, syntheticArticle));
  await body.dispatchEvent('compositionstart', { data: '测' });
  await body.press('Control+Shift+P');
  check('composition blocks workbench layout and dialog changes', await sidebar.isVisible() && !await page.getByRole('dialog', { name: '命令面板' }).isVisible());
  await body.dispatchEvent('compositionend', { data: '' });
  await page.setViewportSize({ width: 560, height: 780 });
  await toggleFocusWriting(page, '专注写作');
  await openFocusWritingCommand(page, '退出专注写作');
  check('narrow focus writing keeps exit within viewport', await page.getByRole('option', { name: '退出专注写作' }).evaluate(node => node.getBoundingClientRect().right <= innerWidth));
  await page.keyboard.press('Escape');
  await checkNarrowModeSelector(page, check, shot);
  await page.setViewportSize({ width: 1440, height: 900 });
  await button('切换深色主题').click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await selectMarkdownDisplay(page, '分栏');
  await page.setViewportSize({ width: 560, height: 780 });
  await page.getByRole('group', { name: 'Markdown 显示方式' }).waitFor();
  await shot('focus-writing-narrow-dark');
  await page.setViewportSize({ width: 1440, height: 900 });
  await button('切换浅色主题').click();
  await page.locator('html[data-theme="light"]').waitFor();
  await selectMarkdownDisplay(page, '源码');
  await toggleFocusWriting(page, '退出专注写作');
  const mark = name => button('定位标题：' + name);
  const card = page.getByRole('dialog', { name: '段落摘要' });
  await mark('编辑器 › 测试').hover();
  await card.getByText('编辑器 › 测试', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await mark('编辑器 › 测试 › 键盘').focus();
  await card.getByText('编辑器 › 测试 › 键盘', { exact: true }).waitFor();
  await shot('section-path');
  await mark('导出 › 测试').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(offset => window.editorAcceptance.view().state.selection.main.head === offset, syntheticArticle.lastIndexOf('## 测试'));
  check('same-name section keyboard jump reaches the correct source and active mark', await mark('导出 › 测试').getAttribute('aria-current') === 'location');
  await page.evaluate(() => {
    const cm = window.editorAcceptance.view();
    const at = cm.state.doc.toString().lastIndexOf('## 测试');
    cm.dispatch({ changes: { from: at + 3, to: at + 5, insert: '更新后的长章节名称用于验证完整路径' } });
  });
  await mark('导出 › 更新后的长章节名称用于验证完整路径').waitFor();
  check('section path updates after source changes', !await mark('导出 › 测试').count());
  await body.focus();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  const search = palette.getByRole('combobox', { name: '搜索命令' });
  const open = async text => { await page.keyboard.press('Control+Shift+P'); await search.fill(text); };
  await open('切换 源码');
  check('current editing mode explains unavailable command', await palette.getByRole('option').getAttribute('aria-disabled') === 'true');
  await search.press('Enter');
  check('unavailable command leaves the palette open', await palette.isVisible());
  await search.press('Escape');
  check('Escape restores source focus', await body.evaluate(node => node === document.activeElement));
  await open('切换');
  const initialOption = await search.getAttribute('aria-activedescendant');
  await search.press('ArrowDown');
  const nextOption = await search.getAttribute('aria-activedescendant');
  await search.press('ArrowUp');
  check('arrow keys move and restore the active command', !!nextOption && nextOption !== initialOption && await search.getAttribute('aria-activedescendant') === initialOption);
  await shot('command-palette');
  await search.fill('切换 分栏');
  await search.press('Enter');
  await page.locator('.markdown-panes[data-mode="split"]').waitFor();
  await open('定位 导出 更新后');
  await search.press('Enter');
  await page.waitForFunction(offset => window.editorAcceptance.view().state.selection.main.head === offset, syntheticArticle.lastIndexOf('## 测试'));
  check('palette executes registered mode and snapshot-bound heading commands', !await palette.isVisible());
  await open('导出当前');
  await search.press('Enter');
  const exportDialog = page.getByRole('dialog', { name: '导出 Markdown 文档' });
  await exportDialog.waitFor();
  check('export opens existing dialog without starting an export', !await exportDialog.locator('[data-export-snapshot]').count());
  await shot('export-confirmation');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.failNoteSave = true; });
  await open('最近文档 另一篇');
  await search.press('Enter');
  await page.waitForFunction(() => !!window.editorAcceptance.store.getState().error);
  check('failed save blocks recent-document switch and keeps the draft', await page.evaluate(() => {
    const state = window.editorAcceptance.store.getState();
    return state.active.title.includes('Cherry') && state.draft.content.source.includes('更新后的长章节');
  }));
  await shot('command-save-protection');
  await page.evaluate(() => { window.failNoteSave = false; });
  await open('最近文档 另一篇');
  await search.press('Enter');
  await page.waitForFunction(() => window.editorAcceptance.store.getState().active?.title === '另一篇合成文档');
  await open('最近文档 Cherry');
  await search.press('Enter');
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft?.content.source.includes('更新后的长章节'));
  check('recent-document commands switch and reopen the saved draft', !await palette.isVisible());
}

export async function checkReadingPresets(page, check, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const appearance = async () => {
    await button('文字颜色').click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  await appearance();
  const initial = await page.evaluate(() => window.editorAcceptance.settings.getState().value);
  await button('浅色实色').click();
  const reading = page.locator('.markdown-document');
  check('light preset applies solid appearance to editor', await reading.getAttribute('data-backdrop') === 'color' && await reading.getAttribute('data-tone') === 'dark');
  await shot('reading-light');
  await page.keyboard.press('Escape');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '编辑字号' }).selectOption('23');
  check('manual font-size override applies while the preset is active', await page.locator('.cherry-markdown-panel').evaluate(node => node.style.getPropertyValue('--markdown-size') === '23px'));
  await button('页面与阅读').click();
  await appearance();
  await page.evaluate(() => { window.failAppearance = true; });
  await button('深色实色').click();
  await button('重试保存').waitFor();
  check('appearance save failure retains dark preset on screen', await reading.getAttribute('data-tone') === 'light');
  await shot('reading-save-error');
  await page.evaluate(() => { window.failAppearance = false; });
  await button('重试保存').click();
  await button('重试保存').waitFor({ state: 'hidden' });
  await page.reload();
  await appearance();
  check('successful retry persists dark preset and restore action on reload', await reading.getAttribute('data-tone') === 'light' && await button('恢复原设置').isVisible());
  await shot('reading-dark-reload');
  await button('恢复原设置').click();
  const restored = await page.evaluate(() => ({ appearance: window.editorAcceptance.settings.getState().value, source: window.editorAcceptance.store.getState().draft.content.source }));
  check('restore reapplies original appearance and leaves original Markdown intact', JSON.stringify(restored.appearance) === JSON.stringify(initial) && restored.source === syntheticArticle);
  await shot('reading-restored');
}
