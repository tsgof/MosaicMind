import { selectMarkdownDisplay } from './select-markdown-display.mjs';
﻿import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkNarrowModeSelector } from './ui-workbench-cases.mjs';
import { openFocusWritingCommand, toggleFocusWriting } from './focus-writing-entry-cases.mjs';
import { glassDesktopContext } from './glass-desktop-context.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const phase = process.argv[3];
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const appearance = async () => {
  await button('文字颜色').click();
  await page.getByRole('tab', { name: '背景', exact: true }).click();
};
const persisted = async () => page.evaluate(async () => {
  const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] });
  return JSON.parse(rows[0]?.value_json ?? '{}');
});
const waitSaved = async predicate => {
  for (let i = 0; i < 80; i++) {
    if (predicate(await persisted())) return;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw Error('Native appearance settings failed to persist');
};
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  if (!await page.locator('.cm-editor').count()) await page.locator('.note-list-item').first().click();
  const initialText = fs.readFileSync(path.join(m.out, 'expected-source.md'), 'utf8');
  const source = () => page.locator('.cm-content').evaluate(n => n.cmTile.root.view.state.doc.toString());
  if (phase === 'after-preset-restart') {
    await appearance();
    check('native restart loads dark reading preset', (await persisted()).readingPreset?.kind === 'dark' && await button('恢复原设置').isVisible());
    await shot('desktop-reading-preset-restart');
    await button('恢复原设置').click();
    await waitSaved(value => value.readingPreset === null && value.backdrop.kind === 'image' && value.readingEnhancement.mode === 'glass');
    check('native restore brings back the original image and glass', await page.locator('.markdown-document').getAttribute('data-reading-enhancement') === 'glass');
    await page.keyboard.press('Escape');
  } else {
    await selectMarkdownDisplay(page, '源码');
    const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
    await body.focus();
    await toggleFocusWriting(page, '专注写作');
    check('desktop focus writing hides both panes',
      !await page.locator('#workspace-navigation').isVisible() && !await page.locator('#object-inspector').isVisible());
    await shot('desktop-focus-writing');
    await page.setViewportSize({ width: 560, height: 780 });
    await checkNarrowModeSelector(page, check, name => shot(`desktop-${name}`));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await (await openFocusWritingCommand(page, '退出专注写作')).press('Enter');
    await body.focus();
    await page.keyboard.press('Control+Shift+P');
    const search = page.getByRole('combobox', { name: '搜索命令' });
    await search.fill('切换 阅读'); await search.press('Enter');
    check('desktop palette activates actual reading mode', await page.locator('.markdown-panes').getAttribute('data-mode') === 'preview');
    await appearance(); await button('深色实色').click();
    await waitSaved(value => value.readingPreset?.kind === 'dark');
    check('native SQLite persisted dark preset', await page.locator('.markdown-document').getAttribute('data-backdrop') === 'color');
    await page.keyboard.press('Escape');
    await shot('desktop-reading-preset');
  }
  check('desktop source remains byte-for-byte equivalent', await source() === initialText);
  assert.deepEqual(errors, []);
  console.log(`${checks.length} WebView2 checks passed`);
} catch (error) {
  await shot(`desktop-ui-failure-${phase}`).catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, `desktop-ui-${phase}.json`), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
