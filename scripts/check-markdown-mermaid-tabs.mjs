import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { diagramSource, mermaidTabsFixture } from './cherry-mermaid-tabs-fixture.mjs';

const negative = process.argv.includes('--negative-no-mouse-switch');
const fixture = mermaidTabsFixture + '\n```mermaid\nnot a valid diagram\n```\n';
const out = path.resolve(`docs/audit/mermaid-tabs-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { title: true }));
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 19888, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
try {
  await server.listen();
  const address = 'http://127.0.0.1:19888/' + path.relative(process.cwd(), index).split(path.sep).join('/');
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    if (negative) await page.route(/\/src\/editor\/MermaidSourceTabs\.tsx(?:\?.*)?$/u, async route => {
      const response = await route.fetch(), source = await response.text();
      const click = 'onClick: () => onChange(mode)';
      assert.ok(source.includes(click));
      await route.fulfill({ response, body: source.replace(click, 'onClick: () => {}') });
    });
    const figures = page.locator('.markdown-preview-body .markdown-mermaid');
    const first = figures.first(), second = figures.nth(1), bad = figures.last();
    const tab = (node, name) => node.getByRole('tab', { name, exact: true });
    const panel = (node, name) => node.getByRole('tabpanel', { name, exact: true });
    const image = node => node.getByRole('img', { name: 'Mermaid 图表' });
    const snapshot = () => page.evaluate(() => {
      const { session, draft } = window.editorAcceptance.store.getState();
      return { source: draft.content.source, id: session.sessionId, version: session.localVersion, revision: session.baseRevision };
    });
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText()).then(value => value.replaceAll('\r\n', '\n'));
    const focus = elem => elem.evaluate(node => node === document.activeElement);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    await image(second).waitFor();
    const initial = await snapshot();
    const url = await image(second).getAttribute('src');
    await image(second).evaluate(node => node.decode());
    check('original geometry shows Preview first with one accessible tab stop', await first.getByRole('tablist').evaluate(list => {
      const tabs = [...list.querySelectorAll('button')];
      return list.getBoundingClientRect().width === 127 && tabs.length === 2 && tabs.every(tab => tab.getBoundingClientRect().width === 60) &&
        tabs[0].getAttribute('aria-selected') === 'true' && tabs[0].tabIndex === 0 && tabs[1].tabIndex === -1;
    }));
    await screenshot('r05-01-preview-light');
    await tab(second, '源码').click();
    check('mouse switches the second duplicate to source without changing the first',
      await tab(second, '源码').getAttribute('aria-selected') === 'true' && await image(first).isVisible() && !(await image(second).count()));
    const code = panel(second, '源码').locator('code');
    check('source shows full diagram text and a separate line-number gutter, never an editable textarea',
      (await code.textContent()) === diagramSource && (await panel(second, '源码').locator('.preview-line-numbers').textContent()) === '1\n2' &&
        !(await panel(second, '源码').locator('textarea,[contenteditable]').count()));
    await page.waitForFunction(() => {
      const slider = document.querySelectorAll('.cherry-mermaid-source-toolbar-slider')[1];
      return slider && getComputedStyle(slider).left === '65px';
    });
    check('original slider moves from 2 to 65 pixels for the Source tab', true);
    await screenshot('r05-02-source-light');
    const copy = panel(second, '源码').getByRole('button', { name: '复制 Mermaid 源码' });
    await copy.focus();
    await copy.press('Enter');
    await panel(second, '源码').getByRole('status').filter({ hasText: '已复制' }).waitFor();
    check('clipboard contains exact diagram text without fence, line numbers, or hidden markup', (await clipboard()) === diagramSource);
    await screenshot('r05-03-copy-feedback');
    await tab(second, '源码').press('Home');
    await image(second).waitFor();
    check('Home returns to preview, keeps focus on the tab, and reuses the same decoded image',
      await focus(tab(second, '预览')) && (await image(second).getAttribute('src')) === url);
    check('tabs and copy do not modify draft, session, revision, or undo',
      JSON.stringify(await snapshot()) === JSON.stringify(initial) && await page.getByRole('button', { name: '撤销编辑' }).isDisabled());
    await panel(bad, '预览').getByRole('alert').waitFor();
    await tab(bad, '预览').press('ArrowRight');
    check('invalid diagram still exposes source without a zoom button',
      await focus(tab(bad, '源码')) && (await panel(bad, '源码').locator('code').textContent()) === 'not a valid diagram' &&
      !(await bad.getByRole('button', { name: '放大图表' }).count()));
    await screenshot('r05-04-error-source');

    await tab(second, '预览').press('End');
    await code.waitFor();
    const nextDiagram = diagramSource.replace('完成', '复核');
    await page.evaluate(() => navigator.clipboard.writeText('隔离过期哨兵'));
    await page.evaluate(({ before, after }) => {
      const button = document.querySelectorAll('.markdown-mermaid')[1].querySelector('[aria-label="复制 Mermaid 源码"]');
      const view = window.editorAcceptance.view();
      const at = view.state.doc.toString().lastIndexOf(before);
      view.dispatch({ changes: { from: at, to: at + before.length, insert: after } });
      button.click();  // old worker snapshot must not write clipboard
    }, { before: diagramSource, after: nextDiagram });
    check('a stale source panel cannot overwrite the clipboard', (await clipboard()) === '隔离过期哨兵');
    await page.waitForFunction((expected) => document.querySelectorAll('.markdown-mermaid')[1].querySelector('.mermaid-source-code code')?.textContent === expected, nextDiagram);
    check('asynchronous document refresh keeps the source tab selected with the new diagram', await tab(second, '源码').getAttribute('aria-selected') === 'true');
    await tab(second, '源码').press('ArrowLeft');
    await image(second).waitFor();
    check('return after update shows the new image, never a late previous render', (await image(second).getAttribute('src')) !== url);
    await image(second).evaluate(node => node.decode());

    await page.setViewportSize({ width: 520, height: 600 });
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
    await selectMarkdownDisplay(page, '阅读预览');
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await tab(first, '预览').press('ArrowRight');
    check('narrow high contrast reading keeps the source tab keyboard focused and does not overflow',
      await focus(tab(first, '源码')) && await first.evaluate(node => node.getBoundingClientRect().right <= innerWidth));
    await screenshot('r05-05-narrow-reading-high-contrast');
    await tab(first, '源码').press('Home');
    await image(first).waitFor();
    await first.getByRole('button', { name: '放大图表' }).click();
    await page.getByRole('dialog', { name: 'Mermaid 图表' }).waitFor();
    await page.keyboard.press('Escape');
    check('existing viewer still restores zoom-button focus after closing', await focus(first.getByRole('button', { name: '放大图表' })));
  });
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, negative }, null, 2));
  await server.close();
  console.log(`${checks.length} checks; evidence: ${out}`);
}
