import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { formulaAcceptanceFixture as fixture, inlineLatex, blockLatex, unknownLatex } from './cherry-formula-fixture.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkExtraFormulaClipboard } from './check-extra-formula-clipboard.mjs';

const negative = process.argv.includes('--negative-stale');
const captureClipboard = process.argv.includes('--capture-clipboard');
const out = path.resolve(`docs/audit/markdown-formula-copy-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { title: true, switchDocuments: true }));
// Discover once before driving the browser; SVG's independent dynamic chunks are
// tested by the production-build SVG suite, not this existing-format regression.
const server = await createServer({ optimizeDeps: { entries: [index], include: ['react-dom/client', 'zustand/vanilla'] }, server: {
  host: '127.0.0.1', port: 19888, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
try {
  await server.listen();
  const address = `http://127.0.0.1:19888/${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, negative, captureClipboard }, null, 2));
  await server.close();
  console.log(`${checks.length} checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  if (negative) await page.route(/\/src\/editor\/FormulaCopyTrigger\.tsx(?:\?.*)?$/u, async route => {
    const response = await route.fetch(), source = await response.text();
    const guard = /(if \(!event\.nativeEvent\.isTrusted \|\| copying\.current\) return;\s*)if \(!canCopy\(\)\)/u;
    assert.match(source, guard);
    await route.fulfill({ response, body: source.replace(guard, '$1if (false)') });
  });
  const buttons = page.getByRole('button', { name: /^公式操作：/u });
  const menu = page.getByRole('group', { name: '公式操作', exact: true });
  const group = menu.getByRole('button', { name: '输出代码' });
  const latex = menu.getByRole('button', { name: 'latex' });
  const mathmlGroup = menu.getByRole('button', { name: '输出mathml' });
  const mathml = menu.getByRole('button', { name: 'mathml', exact: true });
  const imageGroup = menu.getByRole('button', { name: '输出图片' });
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const clipboardSeed = value => page.evaluate(text => navigator.clipboard.writeText(text), value);
  const focused = target => target.evaluate(node => document.activeElement === node);
  const snapshot = () => page.evaluate(() => {
    const { session, draft } = window.editorAcceptance.store.getState();
    return { source: draft.content.source, id: session.sessionId, localVersion: session.localVersion, revision: session.baseRevision };
  });
  const select = async button => { await button.click(); await group.hover(); await latex.waitFor(); };
  if (captureClipboard) {
    await page.addInitScript(() => {
      let records = [];
      Object.defineProperty(navigator, 'clipboard', { value: {
        async writeText(value) { records = [new ClipboardItem({ 'text/plain': new Blob([value], { type: 'text/plain' }) })]; },
        async readText() { return records[0]?.types.includes('text/plain') ? (await records[0].getType('text/plain')).text() : ''; },
        async write(items) { records = items; },
        async read() { return records; },
      } });
      document.execCommand = () => { throw new Error('Uncaptured legacy clipboard operation'); };
    });
  } else {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
  }
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await buttons.nth(3).waitFor();
  const initial = await snapshot();
  check('only parsed math is interactive, including a KaTeX fallback', await buttons.count() === 4);
  await screenshot('01-split');
  await select(buttons.nth(1));
  check('only the selected duplicate opens; geometry keeps the original group and row',
    await buttons.nth(0).getAttribute('aria-expanded') === 'false' && await buttons.nth(1).getAttribute('aria-expanded') === 'true' &&
    await group.evaluate(node => node.offsetHeight === 40 && Math.abs(node.getBoundingClientRect().width - 87.5) < 1) &&
    await latex.evaluate(node => node.offsetHeight === 40) && await menu.getByRole('button').count() === 7);
  await screenshot('02-code-submenu');
  await latex.click();
  await page.getByRole('status').filter({ hasText: '已复制 LaTeX' }).waitFor();
  check('mouse copies only the selected inline expression; popup closes and focus returns',
    await clipboard() === inlineLatex && !await menu.count() && await focused(buttons.nth(1)));
  await screenshot('03-copied');
  await buttons.nth(2).press('Enter');
  check('keyboard enters the output code group', await focused(group));
  await group.press('ArrowDown');
  await page.waitForFunction(() => document.activeElement?.textContent === 'latex');
  await latex.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.formula-utils-bubble-container'));
  check('keyboard copies block LaTeX without fences, then returns focus', await clipboard() === blockLatex && await focused(buttons.nth(2)));
  assert.deepEqual(await snapshot(), initial, 'copies leave note source, session version and revision unchanged');
  checks.push('unchanged source, local version and revision');
  await select(buttons.nth(3));
  await latex.click();
  check('invalid KaTeX command still copies original LaTeX, not an error string or HTML', await clipboard() === unknownLatex);
  await select(buttons.first());
  await latex.evaluate(node => node.click());
  check('programmatic click without a trusted user action cannot write the clipboard', await clipboard() === unknownLatex);
  await page.keyboard.press('Escape');
  check('Escape dismisses without writing and returns focus', !await menu.count() && await focused(buttons.first()) && await clipboard() === unknownLatex);

  await select(buttons.first());
  await page.evaluate(() => {
    window.formulaClipboard = navigator.clipboard.writeText;
    navigator.clipboard.writeText = () => Promise.reject(new Error('synthetic clipboard rejection'));
  });
  await latex.click();
  await page.getByRole('status').filter({ hasText: '复制失败，可重试' }).waitFor();
  check('clipboard rejection keeps the action retryable and does not change clipboard', await menu.isVisible() && await clipboard() === unknownLatex);
  await screenshot('04-clipboard-failure');
  await page.evaluate(() => { navigator.clipboard.writeText = window.formulaClipboard; });
  await latex.click();
  check('retry copies only after the explicit second click', await clipboard() === inlineLatex);

  await clipboardSeed('隔离过期哨兵');
  await select(buttons.first());
  await page.evaluate(({ before, after }) => {
    // A real click enters React after an intervening source transaction; there is
    // still a stale rendered popup, but its old source must not reach clipboard.
    document.addEventListener('click', () => {
      const view = window.editorAcceptance.view();
      const at = view.state.doc.toString().indexOf(before);
      view.dispatch({ changes: { from: at, to: at + before.length, insert: after } });
    }, { capture: true, once: true });
  }, { before: inlineLatex, after: 'y^3' });
  await latex.click();
  check('trusted click in an old preview never writes clipboard after source mutation', await clipboard() === '隔离过期哨兵');
  await page.getByRole('button', { name: '公式操作：y^3' }).waitFor();
  check('stale popup does not retarget to the refreshed formula', !await menu.count());

  await page.setViewportSize({ width: 480, height: 520 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await page.getByRole('button', { name: '页面与阅读' }).click();
  await page.locator('textarea.markdown-native-input').waitFor();
  await select(buttons.nth(1));
  await latex.click();
  await page.getByRole('status').filter({ hasText: '已复制 LaTeX' }).waitFor();
  assert.equal(await clipboard(), inlineLatex);
  const sourceAfterInputSwitch = await snapshot();
  assert.equal(sourceAfterInputSwitch.source, fixture.replace(inlineLatex, 'y^3'));
  checks.push('compatible input in split view keeps exact formula and Markdown');
  await selectMarkdownDisplay(page, '阅读预览');
  await buttons.nth(2).press('Enter');
  await group.press('ArrowDown');
  await screenshot('05-dark-reading');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await buttons.nth(2).press('Enter');
  await group.press('ArrowDown');
  check('narrow reading fits the keyboard submenu in the viewport', await latex.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
  }));
  await screenshot('06-narrow-reading-high-contrast');
  await latex.press('Enter');
  check('read-only reading copies LaTeX as well', await clipboard() === blockLatex);
  await checkExtraFormulaClipboard({ page, buttons, menu, check, screenshot, snapshot, clipboard, blockLatex, inlineLatex });
  const beforeOutputs = await snapshot();
  await page.emulateMedia({ forcedColors: 'none' });
  for (const [index, display, tex] of [[1, null, inlineLatex], [2, 'block', blockLatex]]) {
    await buttons.nth(index).press('Enter');
    await page.keyboard.press('Tab');
    check('MathML group is keyboard reachable from code', await focused(mathmlGroup));
    await page.keyboard.press('ArrowDown');
    await mathml.waitFor();
    await screenshot(`07-mathml-${index}`);
    await mathml.press('Enter');
    await buttons.nth(index).locator('..').getByRole('status').filter({ hasText: '已复制 MathML' }).waitFor();
    const data = await clipboard();
    const math = await page.evaluate(value => {
      const root = new DOMParser().parseFromString(value, 'application/xml').documentElement;
      return [root.localName, root.namespaceURI, root.getAttribute('display'), root.querySelector('annotation')?.textContent];
    }, data);
    assert.deepEqual(math, ['math', 'http://www.w3.org/1998/Math/MathML', display, tex]);
    checks.push(`exact standalone MathML for formula ${index}`);
  }
  await buttons.nth(3).click();
  await mathmlGroup.hover();
  await mathml.click();
  await page.getByRole('status').filter({ hasText: 'MathML 复制失败' }).waitFor();
  check('invalid TeX leaves MathML clipboard unchanged and remains retryable', (await clipboard()).includes(blockLatex) && await menu.isVisible());
  await page.keyboard.press('Escape');
  for (const format of ['png', 'jpg']) {
    await buttons.nth(2).click();
    await imageGroup.hover();
    await screenshot(`08-image-${format}`);
    const pending = page.waitForEvent('download');
    await menu.getByRole('button', { name: format, exact: true }).click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), `formula.${format}`);
    const artifactPath = path.join(out, `formula.${format}`);
    await download.saveAs(artifactPath);
    const bytes = fs.readFileSync(artifactPath);
    assert.ok(bytes.length > 100);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    assert.equal(bytes.subarray(0, format === 'png' ? 8 : 3).toString('hex'), format === 'png' ? '89504e470d0a1a0a' : 'ffd8ff');
    const image = await page.evaluate(async url => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height).data;
      return { width: img.width, height: img.height, corner: [...data.slice(0, 4)],
        hasInk: data.some((value, i) => i % 4 === 0 && value < 120 && data[i + 3] > 200) };
    }, `data:${mime};base64,${bytes.toString('base64')}`);
    assert.ok(image.width > 30 && image.height > 30 && image.hasInk);
    assert.deepEqual(image.corner, format === 'png' ? [0, 0, 0, 0] : [255, 255, 255, 255]);
    checks.push(`real ${format} download decodes with ink and expected background`);
  }
  assert.deepEqual(await snapshot(), beforeOutputs);
  checks.push('new output formats leave source, local version and revision unchanged');
  await clipboardSeed(blockLatex);
  // Hold the asynchronously produced image, dismiss its popup, then allow rendering to finish.
  let lateDownload = false;
  const onDownload = () => { lateDownload = true; };
  page.on('download', onDownload);
  await page.evaluate(() => {
    Object.defineProperty(document.fonts, 'ready', { configurable: true, value: new Promise(resolve => { window.resumeFormulaImage = resolve; }) });
  });
  await buttons.nth(2).click();
  await imageGroup.hover();
  await menu.getByRole('button', { name: 'png', exact: true }).click();
  await page.waitForFunction(() => !!document.querySelector('body > div[aria-hidden="true"] > div > .katex-display'));
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    delete document.fonts.ready;
    window.resumeFormulaImage();
  });
  await page.waitForFunction(() => !document.querySelector('body > div[aria-hidden="true"] > div > .katex-display'));
  page.off('download', onDownload);
  check('dismissed in-flight image cannot initiate a stale download', !lateDownload);
  await select(buttons.first());
  await page.evaluate(async () => { await window.editorAcceptance.openOther(); });
  await page.getByRole('heading', { name: 'Next document' }).waitFor();
  check('switching notes removes the previous popup and preserves the clipboard', !await menu.count() && await clipboard() === blockLatex);
}
