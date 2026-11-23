import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const chart = '```mermaid\r\ngraph TD\r\nA[Start] --> B[Finish]\r\n```';
const fixture = ['# 布局验收', chart, chart, chart.replace('```mermaid', '```mermaid external-meta')].join('\r\n\r\n');
const out = path.resolve(`docs/audit/markdown-mermaid-layout-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} Mermaid layout checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(12000);
  await page.setViewportSize({ width: 1220, height: 900 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const figures = page.locator('.markdown-preview-body .markdown-mermaid');
  const diagram = figures.nth(1);
  const image = diagram.getByRole('img', { name: 'Mermaid 图表', exact: true });
  const trigger = diagram.getByRole('button', { name: '图表布局', exact: true });
  const apply = diagram.getByRole('button', { name: '应用布局', exact: true });
  const snapshot = () => page.evaluate(() => {
    const session = window.editorAcceptance.store.getState().session;
    return { source: session.draft.content.source, version: session.localVersion };
  });
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const draft = async () => {
    await trigger.press('Enter');
    await diagram.getByRole('combobox', { name: '宽度' }).selectOption('50%');
    await diagram.getByRole('combobox', { name: '对齐' }).selectOption('right');
    await diagram.getByRole('spinbutton', { name: '高度（px）' }).fill('240');
  };
  const expected = fixture.slice(0, fixture.indexOf(chart) + chart.length) + fixture.slice(fixture.indexOf(chart) + chart.length)
    .replace('```mermaid', '```mermaid mm-width=50% mm-align=right mm-height=240px');
  await selectMarkdownDisplay(page, '分栏');
  await getImages();
  const original = await snapshot();
  await check('01-cancel', async () => {
    await trigger.press('Enter');
    const height = diagram.getByRole('spinbutton', { name: '高度（px）' });
    await height.fill('801');
    assert.equal(await apply.isDisabled(), true);
    await diagram.getByRole('alert').filter({ hasText: '高度须为' }).waitFor();
    await height.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(await snapshot(), original);
    assert.equal(await figures.nth(2).getByRole('button', { name: '图表布局' }).count(), 0);
    await draft();
    assert.deepEqual(await snapshot(), original);
    await diagram.getByRole('button', { name: '取消', exact: true }).press('Enter');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(await snapshot(), original);
  });
  await check('02-preview-stale', async () => {
    await draft();
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n\n并行修改' } });
    });
    await apply.waitFor({ state: 'detached' });
    assert.equal((await snapshot()).source.includes('mm-width'), false);
    await page.getByRole('button', { name: '撤销编辑' }).click();
    assert.equal((await snapshot()).source, fixture);
  });
  await check('03-apply-offset', async () => {
    await draft(); await screenshot('03-controls'); await apply.press('Enter');
    assert.equal((await snapshot()).source, expected);
    if (process.argv.includes('--negative-ignore-width')) await page.addStyleTag({ content: '.markdown-mermaid img { width: 100% !important; }' });
    if (process.argv.includes('--negative-ignore-height')) await page.addStyleTag({ content: '.markdown-mermaid img { height: auto !important; }' });
    await assertDimensions();
    assert.equal(await figures.first().getByRole('img').evaluate(node => node.style.width), '');
    await image.scrollIntoViewIfNeeded();
  });
  await check('04-reading-mobile', async () => {
    await page.setViewportSize({ width: 520, height: 740 });
    await selectMarkdownDisplay(page, '阅读预览');
    await assertDimensions();
    assert.equal(await trigger.count(), 0);
    await image.scrollIntoViewIfNeeded();
    await diagram.getByRole('tab', { name: '源码', exact: true }).click();
    await diagram.getByText('A[Start] --> B[Finish]', { exact: false }).waitFor();
    assert.equal((await snapshot()).source, expected);
    await diagram.getByRole('tab', { name: '预览', exact: true }).click();
  });
  await check('05-exports', async () => {
    const actual = await page.evaluate(async source => {
      const { convertMarkdownExport, markdownPrintHtml } = await import('/src/services/markdownFormatExport.ts');
      const { analyzeMarkdown } = await import('/src/services/markdownPipeline.ts');
      const parse = html => new DOMParser().parseFromString(html, 'text/html');
      const mark = doc => [...doc.querySelectorAll('.markdown-mermaid > img, .markdown-mermaid > svg')].map(el => [el.style.width, el.style.marginRight, el.style.height, el.getAttribute("preserveAspectRatio")]);
      const generate = async format => parse(new TextDecoder().decode((await convertMarkdownExport(source, '', format)).data));
      return { html: mark(await generate('html')), plain: mark(await generate('html-plain')),
        print: mark(parse(await markdownPrintHtml(analyzeMarkdown(source).tree, '', true, new Map()))) };
    }, expected);
    const unstyled = ['', '', '', null];
    assert.deepEqual(actual.html, [unstyled, ['50%', '0px', '240px', null], unstyled]);
    assert.deepEqual(actual.plain, [unstyled, unstyled, unstyled]);
    assert.deepEqual(actual.print[1], ['50%', '0px', '240px', 'xMaxYMid meet']);
  });
  await check('06-undo-redo-reset', async () => {
    await page.setViewportSize({ width: 1220, height: 900 });
    await selectMarkdownDisplay(page, '分栏');
    await page.getByRole('button', { name: '撤销编辑' }).click();
    assert.equal((await snapshot()).source, fixture);
    await page.getByRole('button', { name: '重做编辑' }).click();
    assert.equal((await snapshot()).source, expected);
    await trigger.click();
    await diagram.getByRole('spinbutton', { name: '高度（px）' }).fill('');
    await apply.click();
    assert.equal((await snapshot()).source, expected.replace(' mm-height=240px', ''));
    await page.waitForFunction(() => document.querySelectorAll('.markdown-preview-body .markdown-mermaid img')[1]?.style.height === 'auto');
    await trigger.click();
    await diagram.getByRole('button', { name: '恢复默认', exact: true }).click();
    await apply.click();
    assert.equal((await snapshot()).source, fixture);
  });
  async function getImages() {
    for (let i = 0; i < 3; i++) await figures.nth(i).getByRole('img').waitFor();
  }
  async function assertDimensions() {
    await page.waitForFunction(() => document.querySelectorAll('.markdown-preview-body .markdown-mermaid img')[1]?.style.width === '50%');
    const widths = await image.evaluate(node => {
      const bounds = node.getBoundingClientRect(), pane = node.parentElement.getBoundingClientRect();
      return [bounds.width / pane.width, Math.abs(bounds.right - pane.right), bounds.height, getComputedStyle(node).objectFit];
    });
    assert.equal(widths[2], 240, 'fixed height geometry');
    assert.equal(widths[3], 'contain');
    assert.ok(Math.abs(widths[0] - .5) < .025 && widths[1] < 3, `layout geometry ${JSON.stringify(widths)}`);
  }
}
