import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = '今天是重阳节。\n\n模板 {name|fallback} 保持原样。';
const out = path.resolve(`docs/audit/markdown-pinyin-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
try {
  await server.listen();
  const address = `${server.resolvedUrls.local[0]}${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks }, null, 2));
  await server.close();
  console.log(`${checks.length} pinyin checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const opener = page.getByRole('button', { name: '拼音', exact: true });
  const form = page.getByRole('group', { name: '拼音选项', exact: true });
  const base = form.getByRole('textbox', { name: '汉字', exact: true });
  const reading = form.getByRole('textbox', { name: '拼音', exact: true });
  const submit = form.getByRole('button', { name: '插入拼音', exact: true });
  const preview = page.locator('.markdown-preview-body');
  const ruby = preview.locator('ruby');
  const focus = el => el.evaluate(node => node === document.activeElement);
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const select = (anchor, head = anchor) => page.evaluate(({ anchor, head }) => {
    const view = window.editorAcceptance.view(); view.focus(); view.dispatch({ selection: { anchor, head } });
  }, { anchor, head });
  await selectMarkdownDisplay(page, '分栏');
  await preview.getByText('今天是重阳节。', { exact: true }).waitFor();
  await select(3, 5);
  await opener.click();
  await reading.waitFor();
  check('selected Han text is pinned; reading is focused and opening never writes',
    (await base.inputValue()) === '重阳' && await focus(reading) && (await source()) === fixture);
  await screenshot('01-selected');
  await reading.fill('chóng yáng');
  await reading.dispatchEvent('compositionstart', { data: '中' });
  await submit.click();
  check('composition blocks submit', (await source()) === fixture && await form.isVisible());
  await reading.dispatchEvent('compositionend');
  await reading.fill('<script>');
  await submit.click();
  await form.getByRole('alert').waitFor();
  check('invalid input remains recoverable and never writes', (await source()) === fixture && (await reading.inputValue()) === '<script>');
  await reading.fill('chóng yáng');
  await reading.press('Enter');
  await ruby.locator('rt').filter({ hasText: 'chóng yáng' }).waitFor();
  check('one explicit edit preserves punctuation and old braces, native ruby is visible',
    (await source()) === fixture.replace('重阳', ':pinyin[重阳]{reading="chóng yáng"}') &&
    (await ruby.count()) === 1 && await preview.getByText('模板 {name|fallback} 保持原样。').isVisible());
  await screenshot('02-render-light');
  await page.keyboard.press('Control+z');
  await ruby.waitFor({ state: 'detached' });
  check('one undo restores exact source', (await source()) === fixture);
  await select(3, 5);
  await opener.click();
  await reading.fill('chóng yáng');
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ selection: { anchor: 1 } }));
  await submit.click();
  await form.getByRole('alert').filter({ hasText: '选区已变化' }).waitFor();
  check('changed selection never overwrites text', (await source()) === fixture);
  await reading.press('Escape');
  await form.waitFor({ state: 'detached' });
  check('Escape returns focus without writing', await focus(opener) && (await source()) === fixture);

  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'dark';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await page.setViewportSize({ width: 540, height: 640 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  const native = page.locator('.markdown-native-input');
  await native.press('Control+End');
  await opener.click();
  await base.waitFor();
  check('empty-selection form is keyboard reachable in compatible input', await focus(base));
  await base.fill('搬');
  await reading.fill('bān');
  await screenshot('03-narrow-forced-colors');
  await reading.press('Enter');
  await ruby.locator('rt').filter({ hasText: 'bān' }).waitFor();
  check('compatible input inserts explicit annotation and returns focus',
    (await source()) === fixture + ':pinyin[搬]{reading="bān"}' && await focus(native));
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading keeps ruby but hides the action', await ruby.isVisible() && !(await opener.isVisible()));
  await screenshot('04-reading-dark');
}
