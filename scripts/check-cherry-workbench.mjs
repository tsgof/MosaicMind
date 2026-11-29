import { cherryWorkbenchSource as fixture, searchFixture, tableSizeFixture, cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { checkMarkdownWritingPrototype, writingFixture } from './check-markdown-writing-prototype.mjs';
import { configureCherryNegativeControls } from './cherry-negative-controls.mjs';
import { checkMarkdownMermaidViewer, mermaidFixture } from './check-markdown-mermaid-viewer.mjs';
import { checkMarkdownObjectActions } from './check-markdown-object-actions.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
// Synthetic, memory-only editor acceptance. Never launches the installed app or opens a real DB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { checkMarkdownAppearance } from './check-markdown-appearance.mjs';
import { checkReadingPlate } from './check-reading-plate.mjs';
import { checkTextHalo } from './check-text-halo.mjs';
import { checkReadingEnhancement } from './check-reading-enhancement.mjs';
import { checkAppearanceRangePointer } from './check-appearance-range-pointer.mjs';
import { checkLocalBlurScroll } from './check-local-blur-scroll.mjs';
import { checkTitleBackdrop } from './check-title-backdrop.mjs';
import { checkMarkdownTables } from './check-markdown-tables.mjs';
import { checkMarkdownImages } from './check-markdown-images.mjs';
import { checkRichPaste } from './check-rich-paste.mjs';
import { checkMarkdownToc } from './check-markdown-toc.mjs';
import { checkMarkdownOutline } from './check-markdown-outline.mjs';

const out = path.resolve('docs/audit/cherry-workbench-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES;
const require = createRequire(runtime ? path.resolve(runtime, '__cherry_browser__.cjs') : import.meta.url);
const { chromium } = require('playwright');
const tableSize = process.argv.includes('--table-size-only');
const searchOnly = process.argv.includes('--source-search-only');
const mermaidOnly = process.argv.includes('--mermaid-only');
const serveWriting = process.argv.includes('--serve-writing-prototype');
const writing = serveWriting || process.argv.includes('--writing-prototype');
const entry = cherryWorkbenchEntry(tableSize ? tableSizeFixture : writing ? writingFixture : mermaidOnly ? mermaidFixture(fixture) : searchOnly ? searchFixture : fixture, {title: true,appearanceSettings: !writing, writing: writing || tableSize, switchDocuments: process.argv.includes('--paint-switch-only') });
fs.writeFileSync(path.join(out, 'editor.tsx'), entry);
fs.writeFileSync(path.join(out, 'index.html'), cherryWorkbenchHtml);
const server = await createServer({ optimizeDeps: { entries: [path.join(out, 'index.html')] }, server: { host: '127.0.0.1', port: 19880, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
const address = 'http://127.0.0.1:19880/' + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/');
if (serveWriting) {
  console.log(`Writing prototype: ${address}?layout=writing\nCurrent layout: ${address}\nSynthetic in-memory note. Ctrl+C to stop.`);
  await new Promise(resolve => process.once('SIGINT', resolve));
  await server.close();
  process.exit(0);
}
const executable = process.env.MOSAICMIND_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'browser-profile');
const child = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
let browser, processInfo;
const errors = [], checks = [];
try {
  processInfo = identity();
  assert.equal(path.normalize(processInfo.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(processInfo.CommandLine.includes(profile)); assert.ok(processInfo.CreationDate);
  fs.writeFileSync(path.join(out, 'browser-identity.json'), JSON.stringify(processInfo, null, 2));
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(activePort); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(fs.existsSync(activePort));
  const port = Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]);
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const page = browser.contexts()[0].pages()[0];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => { errors.push('Unexpected dialog: ' + dialog.message()); void dialog.dismiss(); });
  await configureCherryNegativeControls(page, { mermaidOnly });
  const paintSwitch = process.argv.includes('--paint-switch-only') ? await import('./check-markdown-paint-switch.mjs') : null;
  await paintSwitch?.configurePaintSwitchNegativeControl(page);
  const viewportProbe = process.argv.some(arg => ['--mode-viewport-only', '--fractional-live-width'].includes(arg))
    ? await (await import('./check-markdown-mode-viewport.mjs')).prepareViewportProbe(page) : null;
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto(tableSize ? address + '?layout=writing' : address);
  await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  await page.locator(searchOnly || tableSize ? '.markdown-preview-body h1' : '.markdown-preview-body sup').waitFor();
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  const screenshot = name => page.screenshot({ path: path.join(out, name + '.png') });
  let templates = [];
  if (process.argv.includes('--backdrop-presets-only')) {
    await (await import('./check-backdrop-presets.mjs')).checkBackdropPresetViewports(page, check, screenshot);
  } else if (tableSize) {
    await (await import('./check-markdown-table-size.mjs')).checkTableSize(page, check, screenshot);
  } else if (writing) {
    await checkMarkdownWritingPrototype(page, check, screenshot);
  } else if (paintSwitch) {
    await paintSwitch.checkPaintSwitch(page, check, screenshot);
  } else if (viewportProbe) {
    await viewportProbe(check, screenshot);
  } else if (process.argv.includes('--live-exit-only')) {
    const { checkLiveExitFrames } = await import('./check-markdown-live-exit.mjs');
    await checkLiveExitFrames(page, check, screenshot);
  } else if (process.argv.includes('--live-return-only')) {
    const { checkLiveReturn } = await import('./check-markdown-live-return.mjs');
    await checkLiveReturn(page, check, screenshot);
  } else if (process.argv.includes('--blur-scroll-only')) {
    await checkLocalBlurScroll(page, check, screenshot, (name, bytes, ext) => fs.writeFileSync(path.join(out, name + '.' + ext), bytes));
  } else if (process.argv.includes('--range-pointer-only')) {
    await page.getByRole('button', { name: '页面与阅读', exact: true }).click();
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('blur');
    for (const width of [1280, 760, 560]) {
      await page.setViewportSize({ width, height: width === 560 ? 600 : 850 });
      for (const theme of ['light', 'dark']) {
        await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
        await checkAppearanceRangePointer(page, check, name => screenshot(`${name}-${width}-${theme}`));
      }
    }
  } else if (process.argv.includes('--outline-only')) {
    await checkMarkdownOutline(page, check, screenshot);
  } else if (process.argv.includes('--toc-only')) {
    await checkMarkdownToc(page, check, screenshot);
  } else if (searchOnly) {
    await (await import('./check-markdown-source-search.mjs')).checkSourceSearch(page, check, screenshot);
  } else if (process.argv.includes('--rich-paste-only')) {
    await checkRichPaste(page, check, screenshot);
  } else if (process.argv.includes('--heading-numbers-only')) {
    await (await import('./check-markdown-heading-numbers.mjs')).checkMarkdownHeadingNumbers(page, check, screenshot);
  } else if (process.argv.includes('--table-paste-only')) {
    await (await import('./check-markdown-table-paste.mjs')).checkMarkdownTablePaste(page, check, screenshot);
  } else if (process.argv.includes('--table-sort-only')) {
    await (await import('./check-markdown-table-sort.mjs')).checkMarkdownTableSort(page, check, screenshot);
  } else if (process.argv.includes('--list-text-only')) {
    await (await import('./check-markdown-list-text.mjs')).checkListText(page, check, screenshot);
  } else if (process.argv.includes('--tasks-only')) {
    await (await import('./check-markdown-tasks.mjs')).checkMarkdownTasks(page, check, screenshot);
  } else if (process.argv.includes('--selection-only')) {
    const { checkSelectionToolbar } = await import('./check-markdown-selection-toolbar.mjs');
    await checkSelectionToolbar(page, check, screenshot);
  } else if (mermaidOnly) {
    await checkMarkdownMermaidViewer(page, check, screenshot);
  } else if (process.argv.includes('--objects-only')) {
    await checkMarkdownObjectActions(page, check, screenshot);
  } else if (process.argv.includes('--image-viewer-only')) {
    await (await import('./check-managed-image-viewer.mjs')).checkManagedImageViewer(page, check, screenshot);
  } else if (process.argv.includes('--images-only')) {
    await checkMarkdownImages(page, check, screenshot);
  } else if (process.argv.includes('--table-move-only')) {
    await (await import('./check-markdown-table-move.mjs')).checkMarkdownTableMove(page, check, screenshot);
  } else if (process.argv.includes('--table-actions-only')) {
    await (await import('./check-preview-table-actions.mjs')).checkPreviewTableActions(page, check, screenshot);
  } else if (process.argv.includes('--tables-only')) {
    await checkMarkdownTables(page, check, screenshot);
  } else if (process.argv.includes('--title-backdrop-only')) {
    await checkTitleBackdrop(page, check, screenshot);
  } else {
  if (!process.argv.includes('--reading-plate-only')) {
  await checkMarkdownOutline(page, check, screenshot);
  await checkMarkdownToc(page, check, screenshot);
  await checkRichPaste(page, check, screenshot);
  await checkMarkdownTables(page, check, screenshot);
  check('unknown directives stay literal without invalid paragraph nesting', await page.locator('.markdown-preview-body').evaluate(node => node.textContent.includes(':unknown[原文]') && node.textContent.includes(':::unknown') && !node.querySelector('p > pre')));
  for (const width of [1280, 760, 560]) {
    await page.setViewportSize({ width, height: 850 });
    await selectMarkdownDisplay(page, '源码');
    await selectMarkdownDisplay(page, '分栏');
    const panes = await page.evaluate(() => [...document.querySelectorAll('.markdown-panes > :is(.markdown-source,.markdown-preview-pane)')].map(node => ({ x: node.getBoundingClientRect().x, width: node.getBoundingClientRect().width, visible: getComputedStyle(node).display !== 'none' })));
    check('both split panes visible at ' + width, panes.length === 2 && panes.every(p => p.visible && p.width > 150) && panes[1].x > panes[0].x);
    check('no horizontal page overflow at ' + width, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screenshot('split-' + width + '-dark');
  }
  await page.setViewportSize({ width: 1280, height: 850 });
  const body = page.getByRole('textbox', { name: '笔记正文' });
  await body.click(); await page.keyboard.press('Control+Home');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  const initialSelection = await page.evaluate(() => window.editorAcceptance.view().state.selection.toJSON());
  const original = await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const color = name => page.getByRole('button', { name, exact: true });
  await color('Aa 文字与底色').click(); await screenshot('color-options-dark');
  await color('颜色 #004D99').click();
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.startsWith('!!#004d99 格式目标!!'));
  await screenshot('color-applied-dark');
  await color('颜色 #FFE6CC').click();
  await color('清除颜色').click();
  check('changing and resetting color keeps the original text', await page.evaluate(original => window.editorAcceptance.store.getState().draft.content.source === original, original));
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click(); await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await selectMarkdownDisplay(page, '即时编辑'); await screenshot('live-dark');
  await selectMarkdownDisplay(page, '分栏');
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  check('formatting is one undo across modes', await page.evaluate(original => window.editorAcceptance.store.getState().draft.content.source === original, original));
  const selection = await page.evaluate(() => window.editorAcceptance.view().state.selection.toJSON());
  check('undo restores selection', JSON.stringify(selection) === JSON.stringify(initialSelection));
  await page.getByRole('button', { name: '文字格式', exact: true }).click(); await page.keyboard.press('Tab'); await page.keyboard.press('Escape');
  check('Escape returns focus to format trigger', await page.getByRole('button', { name: '文字格式', exact: true }).evaluate(node => node === document.activeElement));
  await page.getByRole('button', { name: '文字格式', exact: true }).click(); await page.getByRole('button', { name: '居中', exact: true }).click();
  await page.locator('.markdown-preview-body .cherry-align').first().waitFor(); await screenshot('alignment-dark');
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.getByRole('button', { name: '插入', exact: true }).click(); await page.getByRole('button', { name: '独立公式', exact: true }).click();
  await page.locator('.markdown-preview-body .katex-display').waitFor(); await screenshot('formula-dark');
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.getByRole('button', { name: '插入', exact: true }).click(); await screenshot('charts-menu-dark');
  await page.getByRole('button', { name: '柱状图', exact: true }).click();
  check('drawing preserves selected prose', await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source.startsWith('格式目标\n\n```mermaid\nxychart-beta')));
  // Undo the insertion, then exercise insertion at the end of the same document.
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await body.click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '插入', exact: true }).click(); await page.getByRole('button', { name: '柱状图', exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('.markdown-mermaid img')].length >= 2, { timeout: 30000 });
  check('inserted Mermaid chart renders', await page.locator('.markdown-mermaid img').count() >= 2);
  templates = await page.evaluate(async () => {
    const { diagramSources } = await import('/src/editor/markdownFormatting.ts');
    const { renderMermaidDataUrl } = await import('/src/services/mermaidRender.ts');
    const result = [];
    for (const [name, source] of Object.entries(diagramSources)) { const url = await renderMermaidDataUrl(source); result.push({ name, rendered: url.startsWith('data:image/') }); }
    return result;
  });
  check('all drawing/chart templates render', templates.length === 9 && templates.every(item => item.rendered));
  const failureCleanup = await page.evaluate(async () => {
    const { renderMermaidDataUrl } = await import('/src/services/mermaidRender.ts');
    let rejected = false;
    try { await renderMermaidDataUrl('xychart-beta\n x-axis [一月, 二月]\n bar [1,2]'); } catch { rejected = true; }
    return rejected && !document.querySelector('[id^="dmosaicmind-diagram-"]');
  });
  check('invalid diagrams leave no error SVG outside the preview', failureCleanup);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => { document.querySelector('.markdown-preview-pane').scrollTop = 0; }); await screenshot('split-light');
  await page.getByRole('button', { name: '插入', exact: true }).click(); await screenshot('insert-options-light');
  await page.keyboard.press('Escape');
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await selectMarkdownDisplay(page, '即时编辑');
  await page.locator('textarea.markdown-native-input').waitFor(); await screenshot('compatible-live-light');
  await selectMarkdownDisplay(page, '阅读预览');
  check('preview hides mutation commands', await page.getByRole('button', { name: '加粗', exact: true }).count() === 0);
  await screenshot('reading-light');
  await checkMarkdownAppearance(page, check, screenshot);
  await checkTitleBackdrop(page, check, screenshot);
  }
  await checkReadingPlate(page, check, screenshot);
  await checkTextHalo(page, check, screenshot);
  await checkReadingEnhancement(page, check, screenshot, { artifact: (name, bytes, ext = 'png') => fs.writeFileSync(path.join(out, name + '.' + ext), bytes) });
  }
  check('browser has no errors', errors.length === 0);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors, templates }, null, 2));
  console.log(`${checks.length} browser checks passed; screenshots: ${out}`);
} catch (error) {
  const state = browser ? await browser.contexts()[0].pages()[0].evaluate(() => ({ text: document.body.innerText, source: window.editorAcceptance?.store.getState().draft.content.source, alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null) : null;
  fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify({ error: String(error.stack ?? error), checks, errors, state }, null, 2));
  if (browser) await browser.contexts()[0].pages()[0].screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  // Verify the same isolated process identity again before ending only that browser.
  try {
    const current = identity();
    if (processInfo && current?.ProcessId === processInfo.ProcessId && current.ExecutablePath === processInfo.ExecutablePath && current.CreationDate === processInfo.CreationDate && current.CommandLine.includes(profile)) {
      if (browser) { const session = await browser.contexts()[0].newCDPSession(browser.contexts()[0].pages()[0]); await session.send('Browser.close').catch(() => {}); }
      else child.kill();
    }
  } finally { await browser?.close().catch(() => {}); await server.close(); }
}
