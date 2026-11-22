import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { foldFixture as fixture } from './cherry-source-fold-fixture.mjs';

const out = path.resolve(`docs/audit/cherry-compatible-fold-probe-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(
  index,
  `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>W06 中文兼容折叠原型</title>
<link rel="icon" href="data:,"><style>
body { margin: 0; padding: 1rem; font: 15px system-ui; color: var(--text); background: var(--bg); }
main { max-width: 900px; margin: auto; } header { display: flex; align-items: center; gap: 1rem; }
h1 { font-size: 17px; margin: 0; } button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
#probe { height: calc(100dvh - 100px); min-height: 270px; margin-top: 12px; border: 1px solid var(--muted); }
#probe textarea { --markdown-font: Consolas, 'Microsoft YaHei', monospace; }
@media(forced-colors:active) { #probe .markdown-native-input:focus-visible { outline: 1px solid Highlight; } }
</style><main><header><h1>W06 中文兼容折叠 · 原型</h1><button id="find" type="button">查找</button></header>
<div class="markdown-panel markdown-source" id="probe"></div></main><script type="module" src="./probe.ts"></script></html>`,
);
fs.writeFileSync(
  path.join(out, 'probe.ts'),
  `
import '../../../src/styles.css';
import '../../../src/editor/cherry/cherrySearchPanel.css';
import { mountCompatibleSourceFoldProbe } from '../../../src/editor/research/compatibleSourceFoldProbe';
const root = document.querySelector<HTMLElement>('#probe')!;
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'light';
const probe = mountCompatibleSourceFoldProbe(root, ${JSON.stringify(fixture)}, root.closest('main')!);
document.querySelector('#find')!.addEventListener('click', probe.find);
Object.assign(window, { foldProbe: probe });
probe.select(${fixture.indexOf('Outside text.')});
probe.focus();
`,
);
if (process.argv.includes('--build-only')) {
  await build({ configFile: false, root: out, base: './', build: { outDir: 'site' } });
  console.log(path.join(out, 'site'));
  process.exit(0);
}
const server = await createServer({
  optimizeDeps: { entries: [index] },
  server: {
    host: '127.0.0.1',
    port: 0,
    hmr: false,
    watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
  },
});
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  if (process.argv.includes('--serve')) {
    console.log(address);
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } else {
    await withCherryTestBrowser({ out, address }, exercise);
  }
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} compatible fold checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1100, height: 830 });
  await page.goto(address);
  const input = page.getByRole('textbox', { name: '笔记正文' });
  const icons = page.locator('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]');
  const placeholder = page.locator('.cm-foldPlaceholder');
  const foldSection = () => icons.nth(1).click();
  const source = () => page.evaluate(() => window.foldProbe.source());
  const select = (anchor, head = anchor) =>
    page.evaluate(({ anchor, head }) => window.foldProbe.select(anchor, head), { anchor, head });
  const equal = async (actual, expected) => assert.equal(await actual, expected);
  const needle = 'HIDDEN SECTION needle';
  const before = fixture.indexOf('## Fold section');
  const outside = fixture.indexOf('Outside text.');
  const final = fixture.indexOf('Final line.');
  const marker = page.locator('.cm-content .cm-line').filter({ hasText: 'Final line.' });
  await input.waitFor();
  await equal(icons.count(), 4);
  await foldSection();
  await placeholder.waitFor();
  await equal(source(), fixture);
  await screenshot('01-folded-heading');
  checks.push('heading-only gutter, collapsed section preserves source');

  await marker.click();
  await page.waitForFunction(
    () => document.activeElement?.matches('.markdown-native-input') && document.activeElement.value === 'Final line.',
  );
  await input.press('End');
  await page.keyboard.insertText(' 中文');
  const written = fixture.replace('Final line.', 'Final line. 中文');
  await equal(source(), written);
  await placeholder.waitFor();
  await screenshot('02-write-after-fold');
  await input.press('Control+z');
  await equal(source(), fixture);
  await placeholder.waitFor();
  await input.press('Control+y');
  await equal(source(), written);
  await input.press('Control+z');
  await equal(source(), fixture);
  checks.push('click visible source after fold, native typing, undo and redo touch only that line');

  await page.getByRole('button', { name: '查找', exact: true }).click();
  const find = page.getByRole('textbox', { name: '查找文本' });
  await find.fill(needle);
  await find.press('Enter');
  await placeholder.waitFor({ state: 'detached' });
  const selection = await page.evaluate(() => window.foldProbe.selection());
  assert.equal(fixture.slice(selection.anchor, selection.head), needle);
  await equal(source(), fixture);
  await screenshot('03-find-reveals');
  await find.press('Escape');
  checks.push('Cherry source search reveals and selects hidden text without writing');

  await select(outside);
  await foldSection();
  await placeholder.waitFor();
  // Both endpoints are visible. The window still must not silently include
  // hidden source; a cross-fold selection reveals the section first.
  await select(before, final);
  await placeholder.waitFor({ state: 'detached' });
  assert.ok((await input.inputValue()).includes(needle));
  await equal(source(), fixture);
  await screenshot('04-cross-fold-selection-reveals');
  checks.push('cross-fold selection expands section before giving it to native input');

  await select(outside);
  await foldSection();
  await placeholder.waitFor();
  await select(before + '## Fold section'.length);
  await input.focus();
  await input.press('Delete');
  await placeholder.waitFor({ state: 'detached' });
  await equal(source(), fixture);
  checks.push('Delete at a collapsed boundary reveals before deleting any hidden text');

  await select(outside);
  await foldSection();
  await placeholder.waitFor();
  await select(final + 'Final line.'.length);
  await input.focus();
  await input.press('End');
  const browser = await page.context().newCDPSession(page);
  try {
    await browser.send('Input.imeSetComposition', { text: 'pinyin', selectionStart: 6, selectionEnd: 6 });
    await page.waitForFunction(() => document.activeElement?.value?.endsWith('pinyin'));
    await equal(source(), fixture);
    await foldSection(); // candidate must stay in native input and layout must not change
    await page.getByRole('button', { name: '查找', exact: true }).click();
    await equal(find.count(), 0);
    await placeholder.waitFor();
    assert.equal(await input.evaluate((node) => document.activeElement === node), true);
    await equal(source(), fixture);
    await screenshot('05-synthetic-composition');
    await browser.send('Input.insertText', { text: '拼音' });
    await page.waitForFunction(
      (expected) => window.foldProbe.source() === expected,
      fixture.replace('Final line.', 'Final line.拼音'),
    );
    await input.press('Control+z');
    await equal(source(), fixture);
    await placeholder.waitFor();
  } finally {
    await browser.detach();
  }
  checks.push('CDP composition stays native and uncommitted until confirmation; one undo restores source');

  await page.goto(address);
  await input.waitFor();
  await select(before + 4);
  await input.focus();
  await equal(input.inputValue(), '## Fold section');
  const originalLine = page.locator('.cm-lineNumbers .cm-gutterElement').getByText('5', { exact: true });
  assert.equal(
    await originalLine.isVisible(),
    true,
    'line number stays visible while the heading is in the native input',
  );
  await foldSection();
  await placeholder.waitFor();
  await equal(input.inputValue(), '## Fold section');
  assert.equal(await input.evaluate((node) => document.activeElement === node), true);
  await equal(page.locator('.cm-content .cm-line').filter({ hasText: needle }).count(), 0);
  await input.press('End');
  await page.keyboard.insertText(' 中文');
  await equal(source(), fixture.replace('## Fold section', '## Fold section 中文'));
  await input.press('x');
  await equal(source(), fixture.replace('## Fold section', '## Fold section 中文x'));
  await placeholder.waitFor();
  await input.press('Control+z');
  await equal(source(), fixture);
  await placeholder.waitFor();
  await screenshot('06-editing-heading-folded');
  // A projected click alone must establish real text input ownership. Do not
  // use locator.press/focus or CDP insertText here: they mask the lost first key.
  await page.goto(address);
  await input.waitFor();
  await page
    .locator('.cm-content .cm-line')
    .filter({ hasText: '## Fold section' })
    .click({ position: { x: 60, y: 12 } });
  await page.waitForFunction(() => document.activeElement?.value === '## Fold section');
  await page.keyboard.press('End');
  await foldSection();
  await page.keyboard.press('x');
  await equal(source(), fixture.replace('## Fold section', '## Fold sectionx'));
  await placeholder.waitFor();
  await page.keyboard.press('Control+z');
  await equal(source(), fixture);
  await screenshot('06b-first-key-after-mouse-handoff');
  checks.push('first real key after projected click and End reaches native input without a second click');

  const headingIme = await page.context().newCDPSession(page);
  try {
    await input.press('End');
    await headingIme.send('Input.imeSetComposition', { text: 'nihao', selectionStart: 5, selectionEnd: 5 });
    await placeholder.waitFor({ state: 'hidden' });
    assert.equal(await icons.nth(1).textContent(), '›');
    await equal(input.inputValue(), '## Fold sectionnihao');
    await equal(source(), fixture);
    await screenshot('07-editing-heading-composition');
    await headingIme.send('Input.insertText', { text: '你好' });
    await page.waitForFunction(
      (expected) => window.foldProbe.source() === expected,
      fixture.replace('## Fold section', '## Fold section你好'),
    );
    await placeholder.waitFor();
    await input.press('Control+z');
    await equal(source(), fixture);
  } finally {
    await headingIme.detach();
  }
  checks.push('active heading composition suppresses its overlapping ellipsis only until the candidate commits');
  await placeholder.click();
  await placeholder.waitFor({ state: 'detached' });
  assert.equal(await input.evaluate((node) => document.activeElement === node), true);
  await equal(source(), fixture);
  await input.press('Control+Shift+BracketLeft');
  await placeholder.waitFor();
  await input.press('Control+Shift+BracketRight');
  await placeholder.waitFor({ state: 'detached' });
  checks.push(
    'active native heading keeps its line number, fold arrow and clickable ellipsis without losing focus, also usable from keyboard',
  );

  await page.goto(address);
  await input.waitFor();
  const titleLine = page.locator('.cm-content .cm-line').filter({ hasText: '## Fold section' });
  const box = await titleLine.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + 30, box.y + 13);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 13, { steps: 5 });
  await page.mouse.up();
  const dragged = await page.evaluate(() => window.foldProbe.selection());
  assert.ok(
    dragged.head - dragged.anchor >= 5 && dragged.anchor >= before && dragged.head <= before + '## Fold section'.length,
  );
  assert.equal(await input.evaluate((node) => node === document.activeElement), true);
  await equal(source(), fixture);
  checks.push('mouse drag begun on projected source selects a native text range without editing');
  await screenshot('07b-native-drag-selection');

  await page.setViewportSize({ width: 550, height: 600 });
  await page.goto(`${address}?theme=dark`);
  await input.waitFor();
  await foldSection();
  await placeholder.waitFor();
  await screenshot('08-dark-narrow');
  await placeholder.click();
  await placeholder.waitFor({ state: 'detached' });
  await equal(source(), fixture);
  checks.push('narrow dark viewport keeps the original clickable ellipsis');
}
