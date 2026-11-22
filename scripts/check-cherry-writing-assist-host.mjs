import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkWritingAssistColors } from './cherry-writing-assist-color-cases.mjs';
import { writingAssistFixture as fixture } from './cherry-writing-assist-fixture.mjs';

// Product-flow acceptance against real components with synthetic in-memory documents only.
const out = path.resolve(`docs/audit/cherry-writing-assist-host-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true, switchDocuments: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const { port } = server.httpServer.address();
  const address = `http://127.0.0.1:${port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} writing-assist checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  const bar = page.getByRole('toolbar', { name: '空行插入' });
  const list = page.getByRole('listbox', { name: '代码围栏语言候选' });
  const slash = page.getByRole('listbox', { name: '斜杠命令' });
  const punct = page.getByRole('listbox', { name: '标点候选' });
  const grid = page.getByRole('grid', { name: '表格尺寸' });
  const source = page.locator('.markdown-source');
  const snapshot = () => page.evaluate(() => {
    const { draft, session } = window.editorAcceptance.store.getState();
    const view = window.editorAcceptance.view();
    return { source: draft.content.source, version: session.localVersion, selection: view.state.selection.main.head };
  });
  const place = (line, kind = 'start') => page.evaluate(({ line, kind }) => {
    const view = window.editorAcceptance.view(), input = view.dom.querySelector('.markdown-native-input') ?? view.contentDOM;
    const { from, to } = view.state.doc.line(line);
    input.focus({ preventScroll: true });
    if (kind === 'multiple') {
      const S = view.state.selection.constructor;
      view.dispatch({ selection: S.create([S.cursor(from), S.cursor(view.state.doc.line(line + 1).from)]) });
    } else view.dispatch({ selection: { anchor: kind === 'end' ? to : from, head: kind === 'start' ? from : to }, scrollIntoView: true });
  }, { line, kind });
  const text = async (value) => (await snapshot()).source === value || page.waitForFunction(value =>
    window.editorAcceptance.store.getState().draft.content.source === value, value);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const gone = async (locator) => { await frames(); assert.equal(await locator.count(), 0); };
  const insert = (value) => fixture.replace('\n\nBody', `\n${value}\nBody`);
  const setInput = (mode) => page.evaluate(mode => window.editorAcceptance.settings.getState().change({ inputMode: mode }), mode);
  const reset = async (mode = 'standard') => {
    await page.goto(address);
    await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    await source.locator('.cm-content').waitFor();
    if (mode === 'compatible') await setInput(mode);
    const input = source.locator(mode === 'compatible' ? '.markdown-native-input' : '.cm-content');
    await input.waitFor();
    return input;
  };
  await page.setViewportSize({ width: 1200, height: 700 });
  await reset();
  await place(2);
  await checkWritingAssistColors(page, checks, screenshot);
  for (const mode of ['standard', 'compatible']) {
    const input = await reset(mode);
    await place(2);
    await bar.waitFor();
    assert.deepEqual(await bar.getByRole('button').evaluateAll(buttons => buttons.map(button => button.title)),
      ['一级标题', '二级标题', '三级标题', '清单', '引用', '表格', '代码块']);
    assert.equal((await snapshot()).source, fixture);
    await screenshot(`${mode}-01-original-toolbar`);
    await input.press('Alt+F10');
    await page.waitForFunction(() => document.activeElement.title === '一级标题');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement.title === '二级标题');
    await screenshot(`${mode}-02-keyboard-focus`);
    await page.keyboard.press('Escape');
    await gone(bar);
    assert.equal(await input.evaluate(node => node === document.activeElement), true);
    assert.equal((await snapshot()).source, fixture);
    await input.press('Alt+F10');
    await page.keyboard.press('Enter');
    await text(insert('# '));
    await screenshot(`${mode}-03-host-heading-template`);
    await input.press('Control+z');
    await text(fixture);
    for (const [label, template] of [['二级标题', '## '], ['三级标题', '### '], ['清单', '- [ ] '], ['引用', '> '], ['代码块', '```\n\n```']]) {
      await place(2);
      await bar.getByRole('button', { name: label, exact: true }).click();
      await text(insert(template));
      await input.press('Control+z');
      await text(fixture);
    }
    checks.push(`${mode}: original button order, keyboard entry/arrows/Escape, headings, task, quote, code block and undo`);

    await place(2);
    await bar.getByRole('button', { name: '表格', exact: true }).click();
    await grid.waitFor();
    assert.equal(await grid.getByRole('gridcell').count(), 81);
    await screenshot(`${mode}-04-table-grid`);
    const beforeCancel = await snapshot();
    await page.keyboard.press('Escape');
    await grid.waitFor({ state: 'hidden' });
    assert.deepEqual(await snapshot(), beforeCancel);
    await bar.getByRole('button', { name: '表格', exact: true }).click();
    await grid.getByRole('gridcell', { name: '1 列 × 1 数据行' }).click();
    await page.waitForFunction(() => /\|.+\|\n\|\s*---/.test(window.editorAcceptance.store.getState().draft.content.source));
    await screenshot(`${mode}-05-table-inserted`);
    await input.press('Control+z'); await text(fixture);
    checks.push(`${mode}: shared 9×9 table grid, cancel with no patch, commit and undo`);

    await place(2);
    await input.pressSequentially('``');
    await gone(list);
    await input.press('`');
    await list.waitFor();
    assert.equal(await list.getByRole('option', { selected: true }).count(), 0);
    assert.equal(await list.getByRole('option').count(), 132);
    await screenshot(`${mode}-06-triple-backtick`);
    await input.pressSequentially('js');
    const matches = list.getByRole('option');
    await page.waitForFunction(() => document.querySelectorAll('.cherry-suggester-panel [role="option"]').length === 7);
    assert.deepEqual(await matches.allTextContents(), ['js', 'jsdoc', 'json', 'json5', 'jsonp', 'jsstacktrace', 'jsx']);
    await input.press('ArrowDown');
    assert.equal(await input.getAttribute('aria-activedescendant'), await list.getByRole('option', { name: 'js', exact: true }).getAttribute('id'));
    await screenshot(`${mode}-07-language-selected`);
    await input.press('Enter');
    await text(insert('```js\n\n```\n'));
    const completed = await snapshot();
    assert.equal(completed.selection, completed.source.indexOf('```js\n') + '```js\n'.length);
    assert.equal(await input.getAttribute('aria-activedescendant'), null);
    await screenshot(`${mode}-08-language-completed`);
    await input.press('Control+z');
    await text(insert('```js'));
    await gone(list);
    checks.push(`${mode}: 132 original candidates, js filtering, selected Enter, caret inside, one undo, no reopen`);

    await reset(mode); await place(2);
    await input.pressSequentially('```');
    await list.waitFor();
    await input.press('Enter');
    await text(insert('```\n'));
    await gone(list);
    await reset(mode); await place(2);
    await input.pressSequentially('```py');
    await list.waitFor();
    await list.getByRole('option', { name: 'python', exact: true }).click();
    await text(insert('```python\n\n```\n'));
    checks.push(`${mode}: unselected Enter remains a newline; pointer confirmation completes Python`);

    await reset(mode);
    for (const [line, kind] of [[3, 'range'], [4, 'start'], [8, 'start']]) { await place(line, kind); await gone(bar); }
    await place(8);
    await input.pressSequentially('```');
    await gone(list);
    await input.press('/');
    await gone(slash);
    await reset(mode); await place(12, 'end'); await input.press('/'); await gone(slash);
    await reset(mode); await place(3, 'end'); await input.press('/'); await gone(slash);
    checks.push(`${mode}: no float for whitespace, selection or fenced body; no slash in fenced code, URLs, or ordinary prose`);

    await reset(mode); await place(2);
    await input.press('/');
    await slash.waitFor();
    assert.deepEqual((await slash.getByRole('option').allTextContents()).map(label => label.trim()), ['一级标题', '二级标题', '三级标题', '表格', '代码', '超链接', '清单', '面板']);
    await screenshot(`${mode}-09-slash-list`);
    await input.pressSequentially('lin');
    await page.waitForFunction(() => document.querySelectorAll('.cherry-suggester-panel [role="option"]').length === 1);
    await input.press('ArrowDown');
    await input.press('Enter');
    await text(insert('[标题](https://example.com)'));
    assert.equal(await page.evaluate(() => {
      const view = window.editorAcceptance.view(), { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to);
    }), '标题');
    await input.press('Control+z'); await text(insert('/lin')); await gone(slash);
    await reset(mode); await place(2); await input.press('/');
    await slash.getByRole('option', { name: '面板' }).click();
    await text(insert('> [!NOTE]\n> 内容\n'));
    await page.locator('.markdown-alert-note').waitFor();
    await input.press('Control+z'); await text(insert('/'));
    checks.push(`${mode}: slash order, filtered keyboard link with title selected, pointer panel renders, independent undo`);
    for (const [label, template] of [
      ['一级标题', '# '], ['二级标题', '## '], ['三级标题', '### '],
      ['表格', '| 标题 | 标题 |\n| --- | --- |\n| 内容 | 内容 |\n'],
      ['代码', '```\n\n```\n'], ['清单', '- [ ] '],
    ]) {
      await reset(mode); await place(2); await input.press('/');
      await slash.getByRole('option', { name: label, exact: true }).click();
      await text(insert(template));
      if (label === '表格') await page.locator('.markdown-preview-body table').waitFor();
      await input.press('Control+z'); await text(insert('/'));
    }
    checks.push(`${mode}: all eight slash templates insert usable Markdown and independently undo`);
    await reset(mode); await place(2); await input.press('/');
    await slash.waitFor();
    const untouched = await snapshot();
    await input.press('Escape'); await gone(slash);
    assert.deepEqual(await snapshot(), untouched);
    await reset(mode); await place(2); await input.press('/');
    await slash.waitFor();
    await input.press('Enter'); await text(insert('/\n')); await gone(slash);
    checks.push(`${mode}: slash Escape does not write, unselected Enter stays an ordinary newline`);

    await reset(mode); await place(2);
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.imeSetComposition', { text: '【', selectionStart: 1, selectionEnd: 1 });
      await gone(punct);
      await cdp.send('Input.insertText', { text: '【' });
      await punct.waitFor();
    } finally { await cdp.detach(); }
    await text(insert('【'));
    if (mode === 'compatible') {
      assert.ok((await input.inputValue()).includes('Body text'), 'the native source projection includes the joined paragraph');
      assert.equal(await source.locator('.cm-content .cm-line:not(.cm-native-source-line)').filter({ hasText: 'Body text' }).count(), 0,
        'joined source lines must not also be painted by CodeMirror after composition');
    }
    await screenshot(`${mode}-10-punctuation-committed`);
    await punct.getByRole('option', { name: '[]', exact: true }).click();
    await text(insert('[]'));
    assert.equal((await snapshot()).selection, fixture.indexOf('\n\n') + 2);
    await input.press('Control+z'); await text(insert('【')); await gone(punct);
    await reset(mode); await place(2);
    await input.press('`'); await punct.waitFor();
    await input.press('`'); await punct.waitFor();
    assert.deepEqual(await punct.getByRole('option').allTextContents(), ['行内代码', '代码块']);
    const beforePunctuationEscape = await snapshot();
    await input.press('Escape'); await gone(punct);
    assert.deepEqual(await snapshot(), beforePunctuationEscape);
    checks.push(`${mode}: browser IME composition suppresses candidates until commit, paired replacement/undo, and backtick suggestions`);

    await reset(mode); await place(2);
    await input.pressSequentially('```');
    await list.waitFor();
    const beforeEscape = await snapshot();
    await input.press('Escape');
    await gone(list);
    assert.deepEqual(await snapshot(), beforeEscape);
    await reset(mode); await place(2);
    await input.pressSequentially('```');
    await list.waitFor();
    await input.press('ArrowDown');
    await input.press('Tab');
    await gone(list);
    assert.ok((await snapshot()).source.includes('```\nBody'));
    checks.push(`${mode}: Escape preserves exact Markdown and selection; Tab never accepts the highlighted item`);
  }

  const input = await reset();
  await place(2, 'multiple'); await gone(bar);
  await place(2);
  await bar.waitFor();
  const beforeCompose = await snapshot();
  await input.dispatchEvent('compositionstart', { data: '' });
  await gone(bar);
  await input.press('Alt+F10');
  await gone(bar);
  await input.dispatchEvent('compositionend', { data: '' });
  await bar.waitFor();
  assert.deepEqual(await snapshot(), beforeCompose);
  await page.setViewportSize({ width: 640, height: 560 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await selectMarkdownDisplay(page, '源码');
  await place(2);
  await bar.waitFor();
  const toolbar = await bar.boundingBox(), bounds = await source.boundingBox();
  assert.ok(toolbar.x >= bounds.x && toolbar.x + toolbar.width <= bounds.x + bounds.width);
  await screenshot('narrow-dark-source');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await input.press('Alt+F10');
  await page.waitForFunction(() => document.activeElement.title === '一级标题');
  await screenshot('forced-colors-toolbar-focus');
  await input.press('Escape');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await selectMarkdownDisplay(page, '即时编辑'); await gone(bar); await gone(list);
  await selectMarkdownDisplay(page, '阅读预览'); await gone(bar); await gone(list);
  await selectMarkdownDisplay(page, '源码');
  await place(2);
  await input.pressSequentially('```'); await list.waitFor();
  await page.evaluate(() => window.editorAcceptance.openOther());
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('different source'));
  await gone(list);
  await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
  await source.locator('.cm-content[contenteditable="false"]').waitFor();
  await place(2); await gone(bar); await gone(list);
  checks.push('multi-caret, synthetic composition, 640px dark geometry, mode suppression, session change, read-only');
}
