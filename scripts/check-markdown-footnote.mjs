import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { footnoteFixture } from './cherry-footnote-fixture.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const out = path.resolve(`docs/audit/cherry-footnote-${Date.now()}`);
const negative = process.argv.includes('--negative-no-hover');
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(footnoteFixture, { title: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 19887, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, actual) => { assert.ok(actual, name); checks.push(name); };
try {
  await server.listen();
  const address = `http://127.0.0.1:19887/${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify({ negative, checks }, null, 2));
  await server.close();
  console.log(`${checks.length} checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  const external = [];
  page.on('request', request => {
    if (new URL(request.url()).hostname === 'example.test') external.push(request.url());
  });
  await page.addInitScript(() => {
    window.openedFootnoteLinks = [];
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command === 'open_markdown_link') window.openedFootnoteLinks.push(args.url);
    } };
  });
  if (negative) await page.route(/\/src\/editor\/PreviewFootnoteDocument\.tsx(?:\?.*)?$/u, async route => {
    const response = await route.fetch();
    const code = await response.text();
    const condition = /if \(renderFootnote && next && event\.pointerType !== ["']touch["']\) show\(next\);/u;
    assert.match(code, condition);
    await route.fulfill({ response, body: code.replace(condition, '') });
  });
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address);
  const pane = page.locator('.markdown-preview-pane');
  const article = pane.locator('.markdown-preview-body');
  const refs = article.locator('a[data-preview-footnote-label]');
  const card = page.locator('.mosaic-footnote-card');
  const first = refs.nth(0), repeat = refs.nth(1), other = refs.nth(2), edge = refs.nth(3);
  const link = card.getByRole('link', { name: '外链' });
  const backlink = card.getByRole('link', { name: '返回正文脚注 1' });
  const isFocused = locator => locator.evaluate(node => node === document.activeElement);
  const snapshot = () => page.evaluate(() => {
    const editor = window.editorAcceptance;
    const state = editor.store.getState();
    return { source: state.draft.content.source, version: state.session.localVersion, session: state.session.sessionId,
      selection: editor.view().state.selection.toJSON() };
  });
  await refs.first().waitFor();
  const before = await snapshot();
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  check('four valid references and an unresolved literal with no trigger', await refs.count() === 4 &&
    (await article.innerText()).includes('[^missing]') && !await card.count());
  await first.hover();
  await card.waitFor({ timeout: 2500 }).catch(() => {});
  check('hovering a resolved reference shows the Cherry card', await card.isVisible());
  check('original heading and sanitized rich body content', await page.getByRole('region', { name: '1. Alpha' }).isVisible() &&
    await card.locator('strong').innerText() === '加粗' && await card.locator('code').innerText() === '代码' &&
    (await card.innerText()).includes('第二行脚注。'));
  check('card does not duplicate IDs, source anchors, external URL href or edit actions',
    (await card.locator('[id]').count()) === 1 && !await card.locator('[data-source-start], [href^="http"], img, iframe, script').count() &&
    !await card.getByRole('button', { name: '链接操作' }).count());
  check('no network or OS launch occurs from hover', external.length === 0 &&
    (await page.evaluate(() => window.openedFootnoteLinks)).length === 0);
  const relative = await card.evaluate(node => {
    const a = document.querySelector('[aria-details="' + CSS.escape(node.id) + '"]');
    const shape = node.getBoundingClientRect(), ref = a.getBoundingClientRect();
    return { above: ref.top - shape.bottom, error: Math.abs(shape.left + shape.width/2 - ref.left - ref.width/2) };
  });
  check('card is horizontally centered above the reference with a 5px gap', Math.abs(relative.above - 5) <= 1 && relative.error <= 1);
  await screenshot('split-rich');
  await link.hover();
  await page.waitForTimeout(220);
  check('pointer can cross the gap into the card without dismissing it', await card.isVisible());
  await link.click();
  assert.deepEqual(await page.evaluate(() => window.openedFootnoteLinks), ['https://example.test/footnote']);
  check('explicit external link action uses the existing native bridge; WebView URL remains unchanged',
    page.url() === address && external.length === 0);
  await repeat.hover();
  await page.getByRole('region', { name: '1. Alpha' }).waitFor();
  const repeatId = await repeat.getAttribute('id');
  check('repeated reference shows the same content and targets its own return anchor',
    await backlink.getAttribute('href') === `#${repeatId}` && await repeat.getAttribute('aria-details') === await card.getAttribute('id'));
  await backlink.click();
  await card.waitFor({ state: 'hidden' });
  check('card backlink returns focus to the triggering repeated reference', await isFocused(repeat));
  await other.hover();
  await page.getByRole('region', { name: '2. Beta' }).waitFor();
  check('switching annotations reveals the matching definition, never the previous card', await card.count() === 1 &&
    await card.locator('em').innerText() === '独立');
  await page.mouse.move(20, 220);
  await card.waitFor({ state: 'hidden' });
  check('moving outside closes an unpinned card', true);
  await first.click();
  await card.waitFor({ state: 'hidden' });
  const targetHash = await first.getAttribute('href');
  check('plain click still navigates to the footnote list', new URL(page.url()).hash === targetHash &&
    await pane.evaluate(node => node.scrollTop) > 0);
  const footer = article.locator('section.footnotes');
  await footer.getByRole('link', { name: '返回正文脚注 1', exact: true }).first().click();
  check('footer back-reference still jumps to the source reference', new URL(page.url()).hash === `#${await first.getAttribute('id')}`);
  assert.deepEqual(await snapshot(), before);
  checks.push('split card does not change draft source, session, selection or local version');

  await page.setViewportSize({ width: 560, height: 620 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await selectMarkdownDisplay(page, '阅读预览');
  await pane.evaluate(node => { node.scrollTop = 0; });
  await pane.focus();
  await page.keyboard.press('Tab');
  assert.ok(await pane.locator('summary').evaluate(node => node === document.activeElement));
  await page.keyboard.press('Tab');
  await card.waitFor();
  check('Tab opens the first preview from keyboard focus without changing hash', await isFocused(first) &&
    new URL(page.url()).hash === `#${await first.getAttribute('id')}`);
  await screenshot('reading-keyboard');
  await page.keyboard.press('ArrowDown');
  check('ArrowDown enters the card; Tab reaches its explicit link', await isFocused(backlink));
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(link));
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  check('Escape dismisses and returns from popup to the reference', await isFocused(first) && !(await first.getAttribute('aria-details')));
  await page.keyboard.press('Tab');
  await card.waitFor();
  check('normal Tab flow reaches the repeated reference and opens its card', await isFocused(repeat));
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  await edge.hover();
  await card.waitFor();
  const insideViewport = () => card.evaluate(node => {
    const b = node.getBoundingClientRect(), v = window.visualViewport;
    return b.left >= v.offsetLeft - 1 && b.right <= v.offsetLeft + v.width + 1 && b.top >= v.offsetTop - 1 && b.bottom <= v.offsetTop + v.height + 1;
  });
  check('narrow reading card is visible and does not overflow bounds', await insideViewport());
  await screenshot('reading-edge');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.25 });
  await page.waitForFunction(() => visualViewport.scale === 1.25);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await card.waitFor();
  check('floating card stays in the visible viewport after zoom', await insideViewport());
  await screenshot('reading-zoom');
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
  await pane.evaluate(node => { node.scrollTop += 800; });
  await card.waitFor({ state: 'hidden' });
  check('scrolling the reference away does not leave an orphan card visible', true);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await pane.evaluate(node => { node.scrollTop = 0; });
  await first.hover();
  await card.waitFor();
  check('high contrast and reduced motion leave the same card visible', await card.isVisible() && await insideViewport());
  await screenshot('reading-forced-colors');
  check('all hover, keyboard, scroll and link actions preserve source and session',
    (await snapshot()).source === before.source && (await snapshot()).session === before.session && external.length === 0);

  const updated = '# 新的脚注快照\n\n正文[^中文]。\n\n' + '正文填充。\n\n'.repeat(28) +
    '[^中文]: 新的释义，![占位外图](https://example.test/never-load.png)，[危险链接](javascript:never)。\n';
  await selectMarkdownDisplay(page, '分栏');
  await first.hover();
  await card.waitFor();
  await page.evaluate(source => {
    const editor = window.editorAcceptance.view();
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: source } });
  }, updated);
  await card.waitFor({ state: 'hidden' });
  await article.getByRole('heading', { name: '新的脚注快照' }).waitFor();
  const unicode = article.locator('[data-preview-footnote-label="中文"]');
  await page.mouse.move(20, 220);
  await unicode.hover();
  await page.getByRole('region', { name: '1. 中文' }).waitFor();
  await card.locator('p').filter({ hasText: '新的释义' }).waitFor({ timeout: 3000 });
  check('a new snapshot cannot reuse the stale card and a Unicode label resolves again',
    (await card.innerText()).includes('新的释义') && !(await card.innerText()).includes('第二行脚注。'));
  check('card cannot load inline external media or enable a blocked protocol', external.length === 0 &&
    !await card.locator('img, iframe, a[href^="javascript:"]').count() && !await card.getByRole('link', { name: '危险链接' }).count());
  const unicodeHash = await unicode.getAttribute('href');
  await unicode.click();
  await card.waitFor({ state: 'hidden' });
  check('encoded label still jumps to its own definition', new URL(page.url()).hash === unicodeHash &&
    await pane.evaluate(node => node.scrollTop) > 0 &&
    await article.locator('section.footnotes li').getAttribute('id') === unicodeHash.slice(1));
}
