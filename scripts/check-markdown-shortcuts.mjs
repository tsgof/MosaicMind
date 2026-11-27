import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkLineShortcutBrowser } from './check-markdown-line-shortcut-modes.mjs';
import { checkSplitLineCursors } from './check-split-line-cursors.mjs';
import { bindLinkShortcut, checkLinkShortcut, linkShortcut, linkShortcutLabel } from './check-markdown-link-shortcut.mjs';

const out = path.resolve(`docs/audit/markdown-shortcuts-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
const fixture = cherryWorkbenchEntry('alpha', { writing: true });
const persistence = 'get:async()=>null,set:async()=>undefined';
assert.ok(fixture.includes(persistence));
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), fixture.replace(persistence,
  'get:async key=>JSON.parse(sessionStorage.getItem(key) ?? "null"),set:async(key,value)=>sessionStorage.setItem(key,JSON.stringify(value))'));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} shortcut checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const chooseInput = mode => page.evaluate(async inputMode => { await window.editorAcceptance.settings.getState().change({ inputMode }); }, mode);
  const help = page.getByRole('button', { name: '快捷键帮助', exact: true });
  const button = name => page.getByRole('button', { name });
  const recorder = name => button(`正在录入${name}快捷键`);
  const close = () => page.getByRole('dialog', { name: '快捷键设置' }).press('Escape');
  const openRecorder = async name => {
    await button(new RegExp(`^录入${name}快捷键`)).press('Enter');
    await recorder(name).waitFor();
    assert.equal(await recorder(name).evaluate(el => el === document.activeElement), true);
    return recorder(name);
  };
  const read = () => page.evaluate(() => {
    const { store, settings } = window.editorAcceptance;
    const session = store.getState().session;
    const value = settings.getState().value;
    return { source: session.draft.content.source, version: session.localVersion, map: value.writingShortcuts, enabled: value.writingShortcutsEnabled };
  });
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  if (process.argv.includes('--word-only')) {
    const { checkWordBrowser } = await import('./check-markdown-word-shortcuts.mjs');
    return checkWordBrowser({ page, chooseInput, check, help, close, screenshot, skipHelp: process.argv.includes('--skip-help') });
  }
  if (process.argv.includes('--alt-only')) {
    const { checkAltBrowser } = await import('./check-markdown-alt-shortcuts.mjs');
    return checkAltBrowser(page, screenshot, chooseInput, check);
  }
  if (process.argv.includes('--resource-only')) {
    const { checkResourceShortcutBrowser } = await import('./check-markdown-resource-shortcut-browser.mjs');
    await checkResourceShortcutBrowser({ page, help, chooseInput, check, close, screenshot });
    return;
  }
  if (process.argv.includes('--line-only')) {
    await checkLineShortcutBrowser({ page, chooseInput, check, button, help, close, screenshot });
    return;
  }
  const expectSource = async expected => { await page.waitForFunction(expected => window.editorAcceptance.store.getState().session.draft.content.source === expected, expected); };
  await selectMarkdownDisplay(page, '源码');
  const standard = page.locator('.markdown-source .cm-content');
  await standard.press('Control+a'); await standard.press(linkShortcut); await expectSource('alpha');
  await help.click(); await bindLinkShortcut(page, screenshot); await close();
  const note = (name, ok) => { assert.ok(ok, name); checks.push(name); };
  await checkLinkShortcut(page, standard, { check: note, shot: screenshot, prefix: 'link-shortcut-standard', exhaustive: true });
  await chooseInput('compatible'); await selectMarkdownDisplay(page, '分栏');
  const native = page.locator('.markdown-native-input');
  await checkLinkShortcut(page, native, { check: note, shot: screenshot, prefix: 'link-shortcut-compatible' });
  await native.press('Control+a');
  await button('链接').click();
  const linkAddress = page.getByLabel('链接地址', { exact: true });
  await linkAddress.waitFor(); await expectSource('alpha');
  await screenshot('link-shortcut-toolbar-confirmation');
  await linkAddress.press('Escape'); await linkAddress.waitFor({ state: 'hidden' });
  await help.click(); await button(`禁用${linkShortcutLabel}快捷键`).click(); await close();
  for (const mode of ['standard', 'compatible']) {
    await page.setViewportSize(mode === 'standard' ? { width: 1200, height: 800 } : { width: 520, height: 740 });
    await chooseInput(mode);
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, mode === 'standard' ? 'light' : 'dark');
    await selectMarkdownDisplay(page, mode === 'standard' ? '分栏' : '源码');
    const prose = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
    const selectText = () => prose.press('Control+a');
    await check(`${mode}-01-default`, async () => {
      await selectText(); await prose.press('Control+b'); await expectSource('**alpha**');
      await prose.press('Control+z'); await expectSource('alpha');
      await help.click(); await button('录入加粗快捷键：Ctrl+B').waitFor();
      assert.equal(await page.getByRole('tab', { name: '自定义快捷键' }).evaluate(el => el === document.activeElement), true);
    });
    await check(`${mode}-02-conflict`, async () => {
      const before = await read(), field = await openRecorder('加粗');
      await field.press('Control+i');
      await page.getByText('Ctrl+I 已用于斜体。', { exact: true }).waitFor();
      await field.press('Enter');
      assert.deepEqual(await read(), before);
    });
    await check(`${mode}-03-reserved-key`, async () => {
      const before = await read();
      await recorder('加粗').press('Control+f');
      await page.getByText('Ctrl+F 已用于当前文档查找。', { exact: true }).waitFor();
      assert.equal(await page.locator('.markdown-find').count(), 0);
      await recorder('加粗').press('Escape');
      assert.equal(await button('录入加粗快捷键：Ctrl+B').evaluate(el => el === document.activeElement), true);
      assert.deepEqual(await read(), before);
      const field = await openRecorder('加粗');
      await field.press('Tab');
      await field.waitFor({ state: 'hidden' });
      assert.deepEqual(await read(), before);
    });
    await check(`${mode}-04-rebind`, async () => {
      const before = await read(), field = await openRecorder('加粗');
      await field.press('Control+Shift+Digit7');
      assert.deepEqual(await read(), before);
      await field.press('Enter');
      await button('录入加粗快捷键：Ctrl+Shift+7').waitFor();
      const after = await read();
      assert.deepEqual(after, { ...before, map: { ...before.map, bold: 'Mod-Shift-7' } });
      await close();
      await selectText(); await prose.press('Control+b');
      assert.deepEqual(await read(), after);
      await prose.press('Control+Shift+Digit7'); await expectSource('**alpha**');
      await prose.press('Control+z'); await expectSource('alpha');
    });
    await check(`${mode}-05-disable`, async () => {
      await help.click(); await button('禁用斜体快捷键').click();
      await button('录入斜体快捷键：未绑定').waitFor();
      await close();
      await selectText(); const before = await read();
      await prose.press('Control+i'); assert.deepEqual(await read(), before);
      await help.click();
      const field = await openRecorder('删除线');
      await field.press('Control+i');
      await button('保存删除线快捷键').click();
      await button('录入删除线快捷键：Ctrl+I').waitFor();
      await close();
      await selectText(); await prose.press('Control+i'); await expectSource('~~alpha~~');
      await prose.press('Control+z'); await expectSource('alpha');
    });
    await check(`${mode}-06-reload`, async () => {
      await page.reload(); await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await chooseInput(mode); await selectMarkdownDisplay(page, '源码');
      await help.click();
      await button('录入加粗快捷键：Ctrl+Shift+7').waitFor();
      await button('录入斜体快捷键：未绑定').waitFor();
      await button('录入删除线快捷键：Ctrl+I').waitFor();
    });
    await check(`${mode}-07-restore`, async () => {
      await button('恢复默认').press('Enter');
      await button('录入加粗快捷键：Ctrl+B').waitFor();
      await button('录入斜体快捷键：Ctrl+I').waitFor();
      await button('录入删除线快捷键：未绑定').waitFor();
      await close();
      await selectText(); await prose.press('Control+i'); await expectSource('*alpha*');
      await prose.press('Control+z'); await expectSource('alpha');
      await prose.press('Control+f'); await page.locator('.markdown-find').waitFor();
      await page.keyboard.press('Escape');
    });
    await check(`${mode}-08-composition`, async () => {
      await selectText();
      const before = await read();
      await prose.dispatchEvent('compositionstart', { bubbles: true });
      await prose.press('Control+b');
      await prose.dispatchEvent('compositionend', { bubbles: true });
      assert.deepEqual(await read(), before);
    });
  }
  await check('compatible-09-instant', async () => {
    await selectMarkdownDisplay(page, '即时编辑');
    const prose = page.locator('.cm-native-live .markdown-native-input');
    await prose.press('Control+a'); await prose.press('Control+b'); await expectSource('**alpha**');
    await prose.press('Control+z'); await expectSource('alpha');
  });
  const extensions = [
    ['一级标题', '1', '# alpha'], ['二级标题', '2', '## alpha'], ['三级标题', '3', '### alpha'],
    ['四级标题', '4', '#### alpha'], ['五级标题', '5', '##### alpha'],
    ['下划线', '6', ' /alpha/ '], ['代码块', '7', '```\nalpha\n```'], ['行内公式', '8', '$alpha$'],
  ];
  await check('bind-extended', async () => {
    await help.click();
    for (const [name, digit] of extensions) {
      const field = await openRecorder(name);
      await field.press(`Control+Shift+Digit${digit}`);
      await field.press('Enter');
      await button(`录入${name}快捷键：Ctrl+Shift+${digit}`).waitFor();
    }
    await close();
  });
  for (const [mode, display] of [['standard', '分栏'], ['standard', '即时编辑'], ['compatible', '源码'], ['compatible', '即时编辑']]) {
    await check(`${mode}-${display}-extended`, async () => {
      await chooseInput(mode); await selectMarkdownDisplay(page, display);
      const prose = page.locator(display === '即时编辑'
        ? mode === 'standard' ? '.cm-live-markdown .cm-content' : '.cm-native-live .markdown-native-input'
        : mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
      for (const [, digit, expected] of extensions) {
        await prose.press('Control+a'); await prose.press(`Control+Shift+Digit${digit}`);
        try { await expectSource(expected); }
        catch (error) { throw new Error(`${digit}: expected ${JSON.stringify(expected)}, got ${JSON.stringify((await read()).source)}`, { cause: error }); }
        await prose.press('Control+z'); await expectSource('alpha');
      }
    });
  }
  await check('total-disable-reload-and-find', async () => {
    await help.click(); await button('禁用自定义快捷键').click();
    assert.equal((await read()).enabled, false);
    await page.reload(); await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await page.waitForFunction(() => window.editorAcceptance.settings.getState().status === 'saved');
    assert.equal((await read()).enabled, false);
    await chooseInput('compatible');
    await selectMarkdownDisplay(page, '源码');
    const prose = page.locator('.markdown-native-input');
    await prose.press('Control+a'); await prose.press('Control+b'); await prose.press('Control+Shift+Digit1'); await expectSource('alpha');
    await prose.press('Control+f'); await page.locator('.markdown-find').waitFor(); await page.keyboard.press('Escape');
    await help.click(); await button('启用自定义快捷键').click(); await close();
    await prose.press('Control+a'); await prose.press('Control+Shift+Digit1'); await expectSource('# alpha');
    await prose.press('Control+z'); await expectSource('alpha');
  });
  await check('reading-mode-does-not-edit', async () => {
    await selectMarkdownDisplay(page, '阅读预览');
    const before = await read();
    await help.press('Control+Shift+Digit1');
    assert.deepEqual(await read(), before);
  });
  await check('record-search-and-size', async () => {
    await help.click(); await button('恢复默认配置').click();
    for (const [name, digit] of [['当前文档查找', 1], ['当前文档替换', 2], ...[12, 18, 24, 32].map((px, i) => [`选区字号 ${px}px`, i + 3])]) {
      const field = await openRecorder(name);
      await field.press(`Control+Shift+Digit${digit}`);
      await field.press('Enter');
      await button(`录入${name}快捷键：Ctrl+Shift+${digit}`).waitFor();
    }
    const before = await read(), field = await openRecorder('选区字号 12px');
    await field.press('Control+h');
    await page.getByText('Ctrl+H 已用于当前文档替换。', { exact: true }).waitFor();
    await field.press('Enter');
    assert.deepEqual(await read(), before);
    await field.press('Escape');
    await button('录入选区字号 32px快捷键：Ctrl+Shift+6').scrollIntoViewIfNeeded();
    await screenshot('rebound-shortcut-rows-narrow-dark');
    await close();
  });
  const findPanel = page.locator('.markdown-find');
  const replacement = findPanel.locator('.cherry-searcher__replace-input');
  for (const [mode, display, selector] of [
    ['standard', '分栏', '.markdown-source .cm-content'], ['compatible', '源码', '.markdown-native-input'],
    ['standard', '即时编辑', '.cm-live-markdown .cm-content'], ['compatible', '即时编辑', '.cm-native-live .markdown-native-input'],
  ]) {
    await check(`${mode}-${display}-search-and-size`, async () => {
      await chooseInput(mode); await selectMarkdownDisplay(page, display);
      const prose = page.locator(selector);
      await prose.press('Control+a');
      const before = await read();
      await prose.press('Control+f'); await prose.press('Control+h');
      assert.equal(await findPanel.isVisible(), false);
      await prose.press('Control+Shift+Digit1'); await findPanel.waitFor();
      assert.equal(await replacement.isVisible(), false);
      await prose.press('Control+Shift+Digit2'); await replacement.waitFor();
      if (mode === 'standard' && display === '分栏') await screenshot('rebound-replace-panel');
      await page.keyboard.press('Escape'); await findPanel.waitFor({ state: 'hidden' });
      assert.deepEqual(await read(), before);
      for (const [i, px] of [12, 18, 24, 32].entries()) {
        await prose.press('Control+a'); await prose.press(`Control+Shift+Digit${i + 3}`);
        await expectSource(`!${px} alpha!`);
        await prose.press('Control+z'); await expectSource('alpha');
      }
    });
  }
  await check('rebound-search-and-size-respect-composition', async () => {
    const prose = page.locator('.cm-native-live .markdown-native-input');
    await prose.press('Control+a');
    const before = await read();
    await prose.dispatchEvent('compositionstart', { bubbles: true });
    await prose.press('Control+Shift+Digit1'); await prose.press('Control+Shift+Digit3');
    await prose.dispatchEvent('compositionend', { bubbles: true });
    assert.equal(await findPanel.isVisible(), false);
    assert.deepEqual(await read(), before);
  });
  await check('reading-search-only', async () => {
    await selectMarkdownDisplay(page, '阅读预览');
    await help.press('Control+Shift+Digit1');
    await page.getByRole('search', { name: '阅读查找' }).waitFor();
    await page.keyboard.press('Escape');
    await help.press('Control+Shift+Digit2');
    await page.getByText(/阅读模式只查找，不替换/).waitFor();
    assert.equal(await replacement.isVisible(), false);
    await expectSource('alpha');
    await page.keyboard.press('Escape');
  });
  await check('rebound-search-disabled-fallback-and-reload', async () => {
    await help.click(); await button('禁用自定义快捷键').click(); await close();
    await page.reload(); await page.waitForFunction(() => window.editorAcceptance?.settings.getState().status === 'saved');
    await chooseInput('compatible'); await selectMarkdownDisplay(page, '源码');
    const prose = page.locator('.markdown-native-input');
    await prose.press('Control+Shift+Digit1');
    assert.equal(await findPanel.isVisible(), false);
    await prose.press('Control+f'); await findPanel.waitFor();
    assert.equal(await replacement.isVisible(), false);
    await prose.press('Control+h'); await replacement.waitFor();
    await page.keyboard.press('Escape');
    await help.click(); await button('启用自定义快捷键').click(); await close();
    await prose.press('Control+Shift+Digit1'); await findPanel.waitFor();
    await page.keyboard.press('Escape');
    await prose.press('Control+a'); await prose.press('Control+Shift+Digit3'); await expectSource('!12 alpha!');
    await prose.press('Control+z'); await expectSource('alpha');
  });
  await check('narrow-forced-colors-builtin-and-focus', async () => {
    await page.setViewportSize({ width: 520, height: 740 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await help.click();
    const dialog = page.getByRole('dialog', { name: '快捷键设置' });
    await dialog.waitFor();
    const bounds = await dialog.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 520 && bounds.y + bounds.height <= 740);
    await page.getByRole('tab', { name: '自定义快捷键' }).press('ArrowRight');
    await page.getByRole('tabpanel', { name: '内置快捷键' }).getByText('保存文档').waitFor();
    await screenshot('builtin-forced-colors');
    await page.keyboard.press('Escape');
    assert.equal(await help.evaluate(el => el === document.activeElement), true);
  });
  await checkLineShortcutBrowser({ page, chooseInput, check, button, help, close, screenshot });
  await page.evaluate(() => window.editorAcceptance.renderEditor(false, true));
  await checkSplitLineCursors(page, { browser: true, shot: screenshot, check(name, value) { assert.ok(value, name); checks.push(name); } });
}
