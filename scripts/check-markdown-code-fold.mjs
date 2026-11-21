import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { codeFoldFixture, longCode } from './cherry-code-fold-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const body = process.argv.includes('--body');
const feature = body ? 'code-body' : process.argv.includes('--language') ? 'code-language' : 'code-fold';
const out = path.resolve(`docs/audit/cherry-${feature}-${Date.now()}`);
const negative = process.argv.includes('--negative-no-search-reveal');
const language = process.argv.includes('--language');
const objects = process.argv.includes('--objects');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(codeFoldFixture, { title: true }));
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
const server = await createServer({
  optimizeDeps: { entries: [index] },
  server: { host: '127.0.0.1', port: 19886, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } },
});
const checks = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
try {
  await server.listen();
  const address = `http://127.0.0.1:19886/${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  await withCherryTestBrowser({ out, address }, async (context) => {
    const { page } = context;
    if (negative) {
      await page.route(/\/src\/editor\/MarkdownReadingSearch\.tsx(?:\?.*)?$/u, async route => {
        const response = await route.fetch();
        const code = await response.text();
        assert.ok(code.includes('revealCodeMatch(range) ?'));
        await route.fulfill({ response, body: code.replace('revealCodeMatch(range) ?', 'false ?') });
      });
    }
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    await page.locator('.markdown-preview-body h1').waitFor();
    if (body) {
      if (process.argv.includes('--negative-allow-body-fence')) {
        await page.route(/\/src\/application\/markdownCodeBody\.ts(?:\?.*)?$/u, async route => {
          const response = await route.fetch(), code = await response.text();
          assert.ok(code.includes('if (input.split('));
          await route.fulfill({ response, body: code.replace('if (input.split(', 'if (false && input.split(') });
        });
        await page.reload();
        await page.locator('.markdown-preview-body h1').waitFor();
      }
      await (await import('./check-markdown-code-body.mjs')).checkCodeBody(page, check, context.screenshot);
    } else if (language) {
      await (await import('./check-markdown-code-language.mjs')).checkCodeLanguage(page, check, context.screenshot);
    } else if (objects) {
      await (await import('./check-markdown-object-actions.mjs')).checkMarkdownObjectActions(page, check, context.screenshot);
    } else {
      await checkCodeFold(context);
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify({ negative, objects, checks }, null, 2));
  await server.close();
  console.log(`${checks.length} checks; evidence: ${out}`);
}

async function checkCodeFold({ page, screenshot, address }) {
  const pane = page.locator('.markdown-preview-pane');
  const blocks = pane.locator('.preview-code');
  const first = blocks.first(), duplicate = blocks.nth(3);
  const btn = (root, name) => root.getByRole('button', { name, exact: true });
  const open = (block = first) => btn(block, '展开代码块');
  const close = (block = first) => btn(block, '收起代码块');
  const rect = locator => locator.evaluate(node => node.getBoundingClientRect().toJSON());
  const snapshot = () => page.evaluate(() => {
    const a = window.editorAcceptance, state = a.view().state, workspace = a.store.getState();
    return { source: state.doc.toString(), selection: state.selection.toJSON(), draft: workspace.draft.content.source,
      version: workspace.session.localVersion, session: workspace.session.sessionId };
  });
  const initial = await snapshot();
  check('load original synthetic fixture', initial.source === codeFoldFixture);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.evaluate(async () => { await window.editorAcceptance.settings.getState().change({ codeLineNumbers: true }); });
  await first.locator('.preview-line-numbers').waitFor();
  check('line threshold in split is 11 source lines', await blocks.count() === 4 &&
    await open().isVisible() && !await open(blocks.nth(1)).count() && await open(blocks.nth(2)).isVisible() && await open(duplicate).isVisible());
  const pre = first.locator('pre');
  const collapsed = await rect(pre), control = await rect(open());
  check('initial long code is actually clipped to 240px plus host padding', await pre.evaluate(node => {
    const css = getComputedStyle(node);
    return css.height === '240px' && node.scrollHeight > node.clientHeight;
  }));
  check('expand is centered at the bottom', Math.abs(control.x + control.width / 2 - (collapsed.x + collapsed.width / 2)) < 1 &&
    Math.abs(control.bottom - collapsed.bottom) < 8);
  await screenshot('split-initial');
  await open().click();
  const expanded = await rect(pre), collapse = await rect(close()), copy = await rect(btn(first, '复制代码'));
  check('mouse expansion reveals the rest and short code and duplicate stay independent', expanded.height > collapsed.height + 100 && await open(duplicate).isVisible());
  check('collapse is before copy in the upper right', collapse.right <= copy.left && collapse.bottom <= expanded.top + 1);
  await pre.hover({ position: { x: 30, y: 10 } });
  await screenshot('split-expanded');
  await page.locator('.markdown-preview-body h1').hover();
  check('collapse is exposed on code hover or keyboard focus, not as a persistent adornment',
    await close().evaluate(node => getComputedStyle(node).opacity === '0'));
  await pre.hover({ position: { x: 30, y: 10 } });
  await close().click();
  check('mouse re-fold restores height', (await rect(pre)).height === collapsed.height);
  await screenshot('split-refolded');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
  await btn(first, '复制代码').click();
  await first.getByText('已复制', { exact: true }).waitFor();
  check('folded code copy includes the hidden tail, no line numbers', await page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n')) === longCode);
  await screenshot('split-copy-full');
  assert.deepEqual(await snapshot(), initial);
  checks.push('folding and copying do not change document, selection, session or local version');

  // Put a real edit into each input chain before folding; Ctrl+Z must still undo it.
  for (const input of ['standard', 'compatible']) {
    await page.evaluate(async inputMode => { await window.editorAcceptance.settings.getState().change({ inputMode }); }, input);
    const editor = page.locator(input === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
    await editor.focus();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.startsWith('# 代码块折叠!'));
    const edited = await snapshot();
    await btn(first, '复制代码').focus();
    await page.keyboard.press('Tab');
    check(`${input} expand is reachable from the previous control via Tab`, await open().evaluate(node => node === document.activeElement));
    await page.keyboard.press('Enter');
    check(`${input} keyboard expansion moves focus to collapse`, await close().evaluate(node => node === document.activeElement));
    await page.keyboard.press('Space');
    check(`${input} keyboard collapse returns focus to expand`, await open().evaluate(node => node === document.activeElement));
    assert.deepEqual(await snapshot(), edited);
    await screenshot(`split-keyboard-${input}`);
    await editor.focus();
    await page.keyboard.press('Control+z');
    await page.waitForFunction(source => window.editorAcceptance.store.getState().draft.content.source === source, codeFoldFixture);
    checks.push(`${input} one undo reverts the preexisting edit`);
  }

  await page.setViewportSize({ width: 760, height: 560 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await selectMarkdownDisplay(page, '阅读预览');
  await open().waitFor();
  await first.scrollIntoViewIfNeeded();
  await screenshot('reading-initial');
  await pane.focus();
  await page.keyboard.press('Control+f');
  const query = page.getByRole('textbox', { name: '查找阅读正文' });
  const search = page.getByRole('search', { name: '阅读查找' });
  await query.fill('在折叠区域');
  await search.getByText('1 / 2', { exact: true }).waitFor();
  check('active reading match expands the first folded result', await close().isVisible());
  check('other folded result keeps its state and input keeps focus', await open(duplicate).isVisible() &&
    await query.evaluate(node => node === document.activeElement));
  const activeMatchVisible = () => pane.evaluate(node => {
    const [range] = CSS.highlights.get('mosaic-reading-current') ?? [];
    if (!range) return false;
    const match = range.getBoundingClientRect(), view = node.getBoundingClientRect();
    return match.top >= view.top && match.bottom <= view.bottom;
  });
  await page.waitForFunction(() => {
    const [match] = CSS.highlights.get('mosaic-reading-current') ?? [];
    return !!match && match.getBoundingClientRect().bottom <= innerHeight;
  });
  check('first match is scrolled into preview viewport', await activeMatchVisible());
  await screenshot('reading-01-first-found');
  await query.press('Enter');
  await search.getByText('2 / 2', { exact: true }).waitFor();
  await close(duplicate).waitFor();
  await page.waitForFunction(() => {
    const [match] = CSS.highlights.get('mosaic-reading-current') ?? [];
    return !!match && match.getBoundingClientRect().bottom <= innerHeight;
  });
  check('next match opens and scrolls to the other block without resetting the result index', await activeMatchVisible());
  await screenshot('reading-02-second-found');
  await query.press('Escape');
  check('Esc closes find, clears highlights and restores reading focus', await pane.evaluate(node => node === document.activeElement && !CSS.highlights.has('mosaic-reading-current')));

  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await close(duplicate).focus();
  await page.keyboard.press('Enter');
  await open(duplicate).waitFor();
  check('high contrast and reduced motion retain a visible, keyboard-focused control', await open(duplicate).evaluate(node => {
    const style = getComputedStyle(node);
    return node === document.activeElement && style.outlineStyle === 'solid' && style.transitionDuration.split(',').every(value => parseFloat(value) <= 0.001);
  }));
  await screenshot('reading-forced-colors');
  check('narrow reading does not overflow the window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ media: 'print' });
  check('print shows full code even when the reading view is folded', (await rect(duplicate.locator('pre'))).height > collapsed.height + 100 && !await open(duplicate).isVisible());
  await selectMarkdownDisplay(page, '源码');
  const final = await snapshot();
  check('source mode has no fold controls and still holds the same Markdown and session', !await open().count() && final.source === initial.source && final.draft === initial.draft && final.session === initial.session);
}
