import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const conversions = [['·', '`'], ['￥', '$'], ['、', '/'], ['：', ':'], ['【', '['], ['】', ']'],
  ['（', '('], ['）', ')'], ['《', '<'], ['》', '>'], ['「', '{'], ['」', '}']];
const mapped = conversions.map(([symbol]) => symbol);
const fixture = '## 合成夹具\r\n\r\n' + [...mapped, '"', 'Ａ', '１', '！', '，', '。“”'].map(symbol => `x${symbol}y`).join(' ') +
  '\r\n\r\n行内代码 `x：：y`';
const out = path.resolve(`docs/audit/markdown-half-width-${Date.now()}`);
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
  await server.close();
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks }, null, 2));
  console.log(`${checks.length} half-width checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const inputMode = (inputMode, theme) => page.evaluate(async ({ inputMode, theme }) => {
    document.documentElement.dataset.theme = theme;
    await window.editorAcceptance.settings.getState().change({ inputMode });
  }, { inputMode, theme });
  const marks = page.locator('.cm-content .cm-fullWidth');
  const body = page.locator('.markdown-source .cm-content');
  const native = page.locator('textarea.markdown-native-input');
  const raw = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const at = n => marks.nth(n);
  const replacement = (offset, insert) => fixture.slice(0, offset) + insert + fixture.slice(offset + 1);
  const held = ['Control'];
  const search = page.getByRole('combobox', { name: '搜索命令' });
  const command = page.getByRole('option').filter({ hasText: '将选中的符号转半角' });
  const palette = async () => {
    await page.keyboard.press('Control+Shift+p');
    await search.fill('转半角');
    await command.waitFor();
  };

  await inputMode('standard', 'light');
  await selectMarkdownDisplay(page, '分栏');
  await at(13).waitFor();
  const visible = await marks.allTextContents();
  check('only the 12 mapped glyphs and two inline repeats are marked', JSON.stringify(visible) === JSON.stringify([...mapped, '：', '：']));
  await at(0).hover();
  check('Cherry tooltip, cursor and light color match', /Ctrl\/Cmd点击切换成半角/.test(await at(0).getAttribute('title')) &&
    await at(0).evaluate(node => getComputedStyle(node).cursor === 'pointer' && getComputedStyle(node).color === 'rgb(52, 58, 64)'));
  await screenshot('01-standard-light-marks');
  await at(0).click();
  check('ordinary click is not a write', await raw() === fixture);
  for (const [i, [before, after]] of conversions.entries()) {
    await at(i).click({ modifiers: held });
    check(`Ctrl+click converts only ${before} to ${after} preserving CRLF`, await raw() === replacement(fixture.indexOf(before), after));
    await page.keyboard.press('Control+z');
    check(`one undo restores ${before} exactly`, await raw() === fixture);
  }
  await page.setViewportSize({ width: 520, height: 800 });
  await inputMode('standard', 'dark');
  await selectMarkdownDisplay(page, '源码');
  check('dark standard marks match Cherry colors', await at(13).evaluate(node => getComputedStyle(node).color === 'rgb(206, 212, 218)'));
  await screenshot('02-standard-dark-inline-repeat');
  await at(13).click({ modifiers: held });
  check('the second adjacent inline-code colon alone changes', await raw() === replacement(fixture.lastIndexOf('：'), ':'));
  await screenshot('03-standard-dark-converted');
  await page.keyboard.press('Control+z');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  check('forced colors keep a non-color marker', await at(13).evaluate(node => getComputedStyle(node).textDecorationStyle === 'dotted'));
  await screenshot('04-standard-forced-colors');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await body.dispatchEvent('compositionstart', { data: '中' });
  await at(13).click({ modifiers: held });
  check('composition rejects Ctrl+click', await raw() === fixture);
  await body.dispatchEvent('compositionend', { data: '' });
  await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing && !window.editorAcceptance.view().compositionStarted);
  await body.press('Escape');

  await inputMode('compatible', 'dark');
  await native.waitFor();
  check('compatible input owns the glyphs with no overlay marks', await marks.count() === 0);
  await native.press('Control+End');
  await native.press('ArrowLeft');
  await native.press('ArrowLeft');
  await native.press('Shift+ArrowLeft');
  await page.waitForFunction(() => {
    const state = window.editorAcceptance.view().state, from = state.doc.toString().lastIndexOf('：');
    return state.selection.main.from === from && state.selection.main.to === from + 1;
  });
  const currentSelection = () => native.evaluate(node => {
    const state = window.editorAcceptance.view().state;
    const { from, to } = state.selection.main;
    return { selected: node.value.slice(node.selectionStart, node.selectionEnd), value: node.value, from, to,
      cmText: state.sliceDoc(from, to), composing: window.editorAcceptance.store.getState().session.composing };
  });
  const beforePalette = await currentSelection();
  await palette();
  if (await command.getAttribute('aria-disabled') !== 'false')
    throw new Error(JSON.stringify({ beforePalette, after: await currentSelection(), command: await command.textContent() }));
  check('one native selected inline-code symbol enables the command', beforePalette.selected === '：');
  await screenshot('05-compatible-keyboard-command');
  await search.press('Enter');
  check('keyboard conversion edits once and returns native focus', await raw() === replacement(fixture.lastIndexOf('：'), ':') &&
    await native.evaluate(node => node === document.activeElement));
  await screenshot('06-compatible-converted');
  await native.press('Control+z');
  check('compatible input uses the same undo history', await raw() === fixture);
  await native.press('Control+a');
  await palette();
  await search.press('Enter');
  check('multi-character selection cannot execute or write', await command.getAttribute('aria-disabled') === 'true' && await search.isVisible() && await raw() === fixture);
  await search.press('Escape');
  await inputMode('standard', 'dark');
  await at(13).waitFor();
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading mode has no marks and never changes source', await marks.count() === 0 && await raw() === fixture);
  await selectMarkdownDisplay(page, '源码');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
  await page.waitForFunction(() => window.editorAcceptance.view().state.readOnly);
  await palette();
  check('read-only editor has no markers and disallows the command', await marks.count() === 0 &&
    await command.getAttribute('aria-disabled') === 'true' && await raw() === fixture);
}
