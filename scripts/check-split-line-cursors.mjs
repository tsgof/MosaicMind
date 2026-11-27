import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { lineShortcutFixture as fixture } from './cherry-line-shortcut-cases.mjs';
import { altDrag, checkMouseSelections, dragMarkdownRectangle } from './cherry-mouse-selection-cases.mjs';
import { checkProductNextOccurrence, occurrenceKey } from './cherry-next-occurrence-cases.mjs';
import { checkProductGoToLine } from './check-markdown-go-to-line.mjs';
import { checkPreviewHighlight } from './check-markdown-preview-highlight.mjs';

const chord = 'Control+Shift+KeyL';
const cursors = [[3, 3], [11, 11], [17, 17]];
const edited = 'one!\nalpha 中!\nthree!\n';
const read = page => page.locator('.markdown-source .cm-content').evaluate(node => {
  const { doc, selection } = node.cmTile.root.view.state;
  return { source: doc.toString(), ranges: selection.ranges.map(range => [range.from, range.to]) };
});

export async function checkSplitLineCursors(page, { check, shot, browser = false }) {
  const cm = page.locator('.markdown-source .cm-content');
  const native = page.locator('.markdown-native-input');
  const appearance = page.getByRole('button', { name: '页面与阅读', exact: true });
  const modeSelect = page.getByRole('combobox', { name: '正文输入方式' });
  const setInput = async input => {
    await openPageEditorOptions(page); await modeSelect.selectOption(input); await appearance.click();
  };
  await selectMarkdownDisplay(page, '源码');
  await setInput('standard');
  if (browser) await page.setViewportSize({ width: 1200, height: 800 });
  await checkPreviewHighlight(page, { browser, setInput, check, shot });
  await checkProductGoToLine(page, { browser, setInput, check, shot });
  await checkProductNextOccurrence(page, cm, async id => {
    check(`source-${id}`, true);
    await shot(`source-${id}`);
  });
  await cm.fill(fixture);
  const mouseCheck = async name => checkMouseSelections(page, cm, () => read(page), async id => {
    check(id, true);
    await shot(id);
  }, name);
  await mouseCheck('mouse-source');
  await selectMarkdownDisplay(page, '分栏');
  if (browser) await page.setViewportSize({ width: 740, height: 800 });
  await checkProductNextOccurrence(page, cm, async id => {
    check(`split-${id}`, true);
    await shot(`split-${id}`);
  });
  await cm.fill(fixture);
  await mouseCheck('mouse-split');
  await selectMarkdownDisplay(page, '源码');
  const chooseThree = async () => {
    await cm.press('Control+Home'); await cm.press('Shift+ArrowDown'); await cm.press('Shift+ArrowDown');
  };
  await chooseThree();
  await cm.press(chord); await cm.press(chord);
  assert.deepEqual(await read(page), { source: fixture, ranges: cursors });
  check('source split: three distinct line ends, no source edit', true);
  await shot('split-cursors-source');
  await page.keyboard.type('!');
  check('typing changes all three original line ends', (await read(page)).source === edited);
  await cm.press('Control+z');
  assert.deepEqual(await read(page), { source: fixture, ranges: cursors });
  check('one undo restores all three cursors and exact Markdown', true);
  await selectMarkdownDisplay(page, '分栏');
  assert.deepEqual(await read(page), { source: fixture, ranges: cursors });
  await cm.press('Control+End'); await cm.press('Shift+ArrowUp'); await cm.press(chord);
  assert.deepEqual(await read(page), { source: fixture, ranges: [[17, 17], [18, 18]] });
  check('split-pane and reverse selection include trailing empty line', true);
  await shot('split-cursors-split');

  await openPageEditorOptions(page);
  await modeSelect.selectOption('compatible');
  await page.getByRole('alert').filter({ hasText: '收起多光标' }).waitFor();
  check('input-mode change is rejected without dropping active cursors', await modeSelect.inputValue() === 'standard' &&
    (await read(page)).ranges.length === 2 && await native.count() === 0);
  await shot('split-cursors-switch-blocked');
  await appearance.click();
  if (!browser) await checkParkedSplitCursors(page, { check, shot });
  await chooseThree(); await cm.press(chord); await page.keyboard.type('!'); await cm.press('Escape');
  check('Escape collapses the selection without altering the edit', (await read(page)).ranges.length === 1 && (await read(page)).source === edited);
  await setInput('compatible'); await native.waitFor();
  await native.press('Control+z');
  check('native undo preserves source history but restores only one selection', (await read(page)).source === fixture && (await read(page)).ranges.length === 1);
  await native.press('Control+Home');
  const before = await read(page);
  await native.press(chord); await native.press(occurrenceKey);
  assert.deepEqual(await read(page), before);
  check('native input does not take over Ctrl+Shift+L', true);
  const nativeBounds = await native.boundingBox();
  assert.ok(nativeBounds && nativeBounds.width > 25 && nativeBounds.height > 32);
  await altDrag(page, { x: nativeBounds.x + 10, y: nativeBounds.y + 10 }, { x: nativeBounds.x + 25, y: nativeBounds.y + 32 });
  const nativeDrag = await read(page);
  check('Alt-drag in compatible input does not add rectangular ranges', nativeDrag.source === fixture && nativeDrag.ranges.length === 1);
  if (!browser) return;

  await setInput('standard');
  await checkBrowserSplitBoundaries(page, { cm, check, shot, chooseThree });
}

async function checkParkedSplitCursors(page, { check, shot }) {
  const tabs = page.getByRole('tablist', { name: '已打开文档' });
  const active = tabs.locator('[aria-selected="true"]');
  const original = await active.getAttribute('id');
  assert.ok(original);
  await page.keyboard.press('Control+n');
  await tabs.locator(`[aria-selected="true"]:not([id="${original}"])`).waitFor();
  const extra = await active.getAttribute('id');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '工作台设置' });
  const input = dialog.getByRole('combobox', { name: '正文输入方式' });
  await input.selectOption('compatible');
  await dialog.getByRole('alert').filter({ hasText: '其他已打开的文档' }).waitFor();
  check('workbench settings reject native mode while another tab has multiple cursors', await input.inputValue() === 'standard');
  await shot('split-cursors-parked-switch-blocked');
  await dialog.getByRole('button', { name: '关闭设置' }).click();
  await tabs.locator(`[id="${original}"]`).click();
  await tabs.locator(`[id="${original}"][aria-selected="true"]`).waitFor();
  await page.waitForFunction(source => document.querySelector('#active-document-panel .cm-content')?.cmTile?.root.view.state.doc.toString() === source, fixture);
  assert.deepEqual(await read(page), { source: fixture, ranges: [[17, 17], [18, 18]] });
  check('returning to the parked tab restores the same two cursors', true);
  await tabs.locator(`[id="${extra}"] + .document-tab-close`).click();
  await tabs.locator(`[id="${extra}"]`).waitFor({ state: 'detached' });
}

async function checkBrowserSplitBoundaries(page, { cm, check, shot, chooseThree }) {
  await page.setViewportSize({ width: 520, height: 800 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await selectMarkdownDisplay(page, '源码');
  await cm.press('Control+Home');
  await dragMarkdownRectangle(page, cm);
  assert.deepEqual(await read(page), { source: fixture, ranges: [[1, 2], [5, 6], [13, 14]] });
  check('rectangle stays usable in a 520px high-contrast window', true);
  await shot('mouse-source-forced-colors-narrow');
  await cm.press('Control+Home'); await cm.press('ArrowRight');
  const caret = await read(page);
  await cm.dispatchEvent('compositionstart', { data: '中' });
  await cm.dispatchEvent('keydown', { key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true, isComposing: true, bubbles: true, cancelable: true });
  await cm.dispatchEvent('keydown', { key: 'd', code: 'KeyD', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true });
  assert.deepEqual(await read(page), caret);
  await dragMarkdownRectangle(page, cm);
  assert.equal((await read(page)).ranges.length, 1);
  assert.equal((await read(page)).source, fixture);
  check('composition is not intercepted', true);
  await cm.dispatchEvent('compositionend', { data: '' });
  await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing);
  await chooseThree();
  const selected = await read(page);
  await cm.press('Control+f');
  const search = page.getByRole('textbox', { name: '查找文本' });
  await search.press(chord); await search.press(occurrenceKey);
  assert.deepEqual(await read(page), selected);
  check('find field does not run the editor shortcut', true);
  await search.press('Escape');
  await selectMarkdownDisplay(page, '即时编辑');
  const live = await read(page);
  await cm.press(chord); await cm.press(occurrenceKey);
  assert.deepEqual(await read(page), live);
  check('live editing does not register the shortcut', true);
  await cm.press('Control+Home');
  await dragMarkdownRectangle(page, cm);
  assert.equal((await read(page)).source, live.source);
  check('live editing does not add rectangular ranges', (await read(page)).ranges.length === 1);
  await selectMarkdownDisplay(page, '源码');
  await cm.fill('# alpha\n\nalpha\n\n# Next\n');
  const fold = page.locator('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]').first();
  await fold.click();
  const placeholder = page.locator('.cm-foldPlaceholder');
  await placeholder.waitFor();
  await cm.press('Control+Home'); await cm.press('ArrowRight'); await cm.press('ArrowRight'); await cm.press('ArrowRight');
  await cm.press(occurrenceKey); await cm.press(occurrenceKey);
  await placeholder.waitFor({ state: 'detached' });
  assert.deepEqual(await read(page), { source: '# alpha\n\nalpha\n\n# Next\n', ranges: [[2, 7], [9, 14]] });
  check('next occurrence reveals the folded match without changing source', true);
  await shot('occurrence-revealed-fold');
  await cm.press('Escape');
  const folded = '# Heading\n\ninside\n\n# Next\n';
  await cm.fill(folded);
  await fold.click();
  await placeholder.waitFor();
  await cm.press('Control+a'); await cm.press(chord);
  await placeholder.waitFor({ state: 'detached' });
  check('selected folded lines are revealed before any typing', (await read(page)).source === folded && (await read(page)).ranges.length === 6);
  await shot('split-cursors-reveal-fold-dark-narrow');
  await cm.press('Escape');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
  await page.waitForFunction(() => window.editorAcceptance.view().state.readOnly);
  const frozen = await read(page);
  await cm.press(chord); await cm.press(occurrenceKey);
  assert.deepEqual(await read(page), frozen);
  check('read-only source does not split cursors', true);
  await dragMarkdownRectangle(page, cm, 1, 14);
  check('read-only source does not add rectangular ranges', (await read(page)).ranges.length === 1 && (await read(page)).source === frozen.source);
}
