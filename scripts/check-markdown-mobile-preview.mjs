import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { mobilePreviewFixture as fixture } from './cherry-mobile-preview-fixture.mjs';

const negative = process.argv.includes('--negative-drop-anchor');
const out = path.resolve(`docs/audit/markdown-mobile-preview-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { title: true, switchDocuments: true }) + `
import {undoDepth} from '@codemirror/commands';
store.getState().enableDocumentTabs();
Object.assign(window.editorAcceptance, { openFirst: () => store.getState().openNote(id), undoDepth });`);
const dist = path.join(out, 'browser');
await build({ logLevel: 'warn', build: { outDir: dist, emptyOutDir: false, rolldownOptions: { input: index } }, plugins: negative ? [{
  name: 'r07-negative-drop-anchor', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/editor/cherry/useMobilePreview.ts')) return;
    const anchor = 'restorePreviewModeScroll(next.editor, next.element, blocks, next.anchor)';
    assert.ok(code.includes(anchor));
    return code.replace(anchor, '((next.element.scrollTop = 0), () => {})');
  },
}] : [] });
const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 19910, strictPort: true } });
const checks = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
try {
  const address = 'http://127.0.0.1:19910/' + path.relative(process.cwd(), index).replaceAll('\\', '/');
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, negative }, null, 2));
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  console.log(`${checks.length} R07 checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(9000);
  const phone = page.getByRole('button', { name: '移动端预览', exact: true });
  const pane = page.locator('.markdown-preview-pane');
  const heading = pane.getByRole('heading', { name: /第 5 节/u });
  const pressed = flag => phone.getAttribute('aria-pressed').then(value => value === String(flag));
  const focus = control => control.evaluate(node => node === document.activeElement);
  const width = () => pane.evaluate(node => node.offsetWidth);
  const frames = () => page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(resolve => requestAnimationFrame(resolve));
  });
  const snapshot = () => page.evaluate(() => {
    const { store, view, undoDepth } = window.editorAcceptance;
    const { session, draft } = store.getState(), instance = view();
    return { id: session.sessionId, source: draft.content.source, version: session.localVersion, revision: session.baseRevision,
      undoDepth: undoDepth(instance.state), selection: instance.state.selection.toJSON() };
  });
  const sourceScroll = () => page.evaluate(() => window.editorAcceptance.view().scrollDOM.scrollTop);
  const placeHeading = () => heading.evaluate(node => {
    const parent = node.closest('.markdown-preview-pane');
    parent.scrollTop += node.getBoundingClientRect().top - parent.getBoundingClientRect().top;
    window.r07Original = { node, parent, editor: window.editorAcceptance.view() };
  });
  const sameHeading = () => heading.evaluate(node => {
    const { node: original, parent, editor } = window.r07Original;
    return node === original && node.closest('.markdown-preview-pane') === parent && editor === window.editorAcceptance.view() &&
      Math.abs(node.getBoundingClientRect().top - parent.getBoundingClientRect().top) < 4;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(address);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await heading.waitFor();
  check('split starts wide; 30px original phone control sits 10px from the preview shell right edge',
    await pressed(false) && await width() > 375 && await phone.evaluate(button => {
      const b = button.getBoundingClientRect(), shell = button.closest('.markdown-panes').getBoundingClientRect();
      return b.width === 30 && b.height === 30 && Math.abs(shell.right - b.right - 10) < 1 && !!button.querySelector('svg[viewBox="1 1 22 22"]');
    }));
  await screenshot('01-wide-split');
  const initial = await snapshot();
  const source = page.locator('.markdown-source');
  const wideSource = await source.evaluate(node => node.offsetWidth);
  await placeHeading();
  await frames();
  const sourceTop = await sourceScroll();
  await phone.press('Enter');
  await frames();
  check('keyboard shows 375px canvas with original padding, leaving source column geometry untouched',
    await focus(phone) && await pressed(true) && await width() === 375 && await source.evaluate(node => node.offsetWidth) === wideSource &&
    await pane.locator('.markdown-preview').evaluate(node => getComputedStyle(node).padding === '25px 30px'));
  check('entering mobile keeps the current heading, CodeMirror instance and source scroll', await sameHeading() && Math.abs(await sourceScroll() - sourceTop) < 2);
  await screenshot('02-375-current-heading');
  await phone.press('Space');
  await frames();
  check('returning wide keeps the same heading and focuses the toggle without altering the draft', await pressed(false) && await focus(phone) && await sameHeading());
  assert.deepEqual(await snapshot(), initial);
  checks.push('source, session, revision, selection and undo unchanged');
  await screenshot('03-return-wide-same-heading');

  await pane.evaluate(node => { node.scrollTop = 0; });
  await phone.click();
  const table = pane.locator('.preview-table-scroll');
  check('wide tables scroll internally instead of widening the 375px pane', await table.evaluate(node => {
    const parent = node.closest('.markdown-preview-pane');
    node.scrollLeft = node.scrollWidth;
    return node.scrollLeft > 0 && parent.scrollWidth === parent.clientWidth && parent.scrollLeft === 0;
  }));
  await screenshot('04-table-horizontal');
  const previewTop = await pane.evaluate(node => node.scrollTop);
  await source.evaluate(node => { node.querySelector('.cm-scroller').scrollTop += 660; });
  await page.waitForFunction(top => document.querySelector('.markdown-preview-pane').scrollTop > top + 100, previewTop);
  const mobileSourceTop = await sourceScroll();
  await pane.evaluate(node => { node.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 850 })); node.scrollTop += 850; });
  await page.waitForFunction(top => document.querySelector('.markdown-source .cm-scroller').scrollTop > top + 100, mobileSourceTop);
  checks.push('both directions of split scroll synchronization still use the same mobile pane');
  const cell = table.locator('td[tabindex]').first();
  await cell.focus();
  await page.setViewportSize({ width: 560, height: 720 });
  check('narrow split clamps to its own grid track and retains focus on the same table cell',
    await pressed(true) && await focus(cell) && await pane.evaluate(node => {
      const track = parseFloat(getComputedStyle(node.parentElement).gridTemplateColumns.split(' ').at(-1));
      return node.offsetWidth < 375 && Math.abs(node.offsetWidth - track) <= 1 && node.getBoundingClientRect().right <= innerWidth + 1;
    }));
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await screenshot('05-dark-narrow');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await phone.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const focusStyle = await phone.evaluate(node => ({ actual: document.activeElement?.outerHTML.slice(0, 200),
    matched: node.matches(':focus-visible'), outline: getComputedStyle(node).outlineStyle, transition: getComputedStyle(node).transitionDuration }));
  check('high-contrast toggle shows keyboard focus and no relayout animation ' + JSON.stringify(focusStyle),
    focusStyle.matched && focusStyle.outline !== 'none' && focusStyle.transition.split(',').every(value => parseFloat(value) < .001));
  await screenshot('06-high-contrast');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });

  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  const ime = page.locator('textarea.markdown-native-input');
  await ime.waitFor();
  await frames();
  // Compatible input projects the active source window, not the full document.
  const inputWindow = await ime.inputValue();
  const compatibleBefore = await snapshot();
  await phone.click();
  await frames();
  check('compatible input retains its native source window while toggling',
    await pressed(false) && inputWindow.length > 0 && await ime.inputValue() === inputWindow);
  assert.equal(compatibleBefore.source, fixture);
  assert.deepEqual(await snapshot(), compatibleBefore);
  assert.equal(await page.evaluate(() => window.editorAcceptance.view().state.doc.toString()), fixture);
  checks.push('compatible full text, selection, revision and undo unchanged');
  await ime.dispatchEvent('compositionstart');
  await phone.click();
  check('synthetic active composition blocks the change rather than ending the draft input', await pressed(false));
  await ime.dispatchEvent('compositionend');
  await frames();
  await phone.click();
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading inherits mobile state and hides source', await pressed(true) && await width() === 375 && !await source.isVisible());
  await pane.press('Control+f');
  const find = page.getByRole('textbox', { name: '查找阅读正文' });
  await find.fill('锚点检查');
  const search = page.getByRole('search', { name: '阅读查找' });
  await search.getByRole('status').getByText('1 / 1').waitFor();
  await phone.click();
  check('reading search keeps its query, match and DOM-highlight across width changes',
    await pressed(false) && await find.inputValue() === '锚点检查' && await search.getByRole('status').textContent() === '1 / 1' &&
    await pane.evaluate(() => CSS.highlights.has('mosaic-reading-current')));
  await screenshot('07-reading-search');
  await find.press('Escape');
  check('Esc still closes reading find and returns focus to preview', await focus(pane) && await search.count() === 0);
  await phone.click();
  await selectMarkdownDisplay(page, '源码');
  check('source mode does not show a phone control', await phone.count() === 0);
  await selectMarkdownDisplay(page, '分栏');
  check('return to split keeps the local mobile setting', await pressed(true) && (await snapshot()).version === initial.version);

  await page.evaluate(() => window.editorAcceptance.openOther());
  await page.getByRole('heading', { name: 'Next document' }).waitFor();
  check('another document starts wide; the mobile flag is session-local', await pressed(false));
  await page.evaluate(() => window.editorAcceptance.openFirst());
  await heading.waitFor();
  check('returning to the parked session restores its display choice without a save', await pressed(true) && (await snapshot()).revision === initial.revision && (await snapshot()).source === fixture);
}
