import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const out = path.resolve(`docs/audit/markdown-image-decoration-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry('Image fixture'));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: { host: '127.0.0.1', port: 0, hmr: false,
  watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const checks = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
try {
  await server.listen();
  const address = `${server.resolvedUrls.local[0]}${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.setViewportSize({ width: 1200, height: 760 }); await page.goto(address);
    await page.locator('.cm-editor').waitFor();
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await checkMarkdownImageDecoration(page, check, screenshot);
  });
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(checks, null, 2));
  await server.close();
  console.log(`${checks.length} image decoration checks; evidence: ${out}`);
}

export async function checkMarkdownImageDecoration(page, check, shot) {
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const fixture = await page.evaluate(() => {
    const { store, view } = window.editorAcceptance, { noteId } = store.getState().session, id = crypto.randomUUID();
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 160;
    const context = canvas.getContext('2d'); context.fillStyle = '#e59248'; context.fillRect(0, 0, 320, 160);
    context.fillStyle = '#27699b'; context.fillRect(12, 12, 296, 136);
    const bytes = [...Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))];
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command !== 'read_document_resource' || args.noteId !== noteId || args.id !== id) throw new Error('Synthetic resource scope denied');
      return { bytes, mime: 'image/png', name: 'fixture.png' };
    } };
    const original = `![第一张](mosaicmind-resource:${id} "标题")`, second = `![第二张](mosaicmind-resource:${id})`;
    const source = `${original}\n\n${second}`;
    const editor = view(); editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: source } });
    return { original, second, source };
  });
  await selectMarkdownDisplay(page, '分栏');
  const button = name => page.getByRole('button', { name, exact: true });
  const trigger = button('图片样式').first();
  const bar = page.getByRole('group', { name: '图片样式工具条' });
  const images = page.locator('.markdown-preview-body .managed-resource-image img');
  const action = name => bar.getByRole('button', { name, exact: true });
  await images.first().waitFor(); await trigger.press('Enter'); await bar.waitFor();
  check('original decoration and alignment order', JSON.stringify(await bar.getByRole('button').evaluateAll(items => items.map(item => item.getAttribute('aria-label')))) ===
    JSON.stringify(['边框', '阴影', '圆角', '左对齐', '居中', '右对齐', '左浮动', '右浮动']));
  check('all eight SVG icons are loaded as masks', await bar.locator('.img-tool-icon').evaluateAll(items => items.length === 8 &&
    items.every(item => getComputedStyle(item).maskImage.startsWith('url('))));
  await shot('image-decoration-open');
  for (const label of ['边框', '阴影', '圆角']) await action(label).click();
  const decorated = (await source());
  check('all three settings persist only on the exact reference', decorated === `:image[${fixture.original}]{align="inline" decoration="border shadow radius"}\n\n${fixture.second}`);
  await images.first().waitFor();
  await page.waitForFunction(() => {
    const image = document.querySelector('.markdown-preview-body img');
    return image && getComputedStyle(image).borderTopLeftRadius === '15px';
  });
  const imageStyles = () => images.evaluateAll(items => items.map(item => {
    const style = getComputedStyle(item); return [style.paddingTop, style.boxShadow, style.borderTopLeftRadius];
  }));
  const [first, second] = await imageStyles();
  check('computed decoration changes only the first image', first[0] === '2px' && first[1] !== 'none' && first[2] === '15px' && second[0] !== '2px' && second[1] === 'none' && second[2] !== '15px');
  await shot('image-decoration-combined');
  await action('阴影').press('Enter');
  check('toggling shadow preserves the other two settings', (await source()).includes('decoration="border radius"'));
  await trigger.waitFor(); await action('边框').press('Escape'); await bar.waitFor({ state: 'hidden' });
  check('Escape restores the image style trigger', await trigger.evaluate(element => element === document.activeElement));
  await button('撤销编辑').click();
  check('one undo restores only the last toggle', await source() === decorated);
  await images.first().waitFor(); await trigger.click();
  await action('居中').click();
  check('alignment row preserves existing decoration', (await source()).includes('align="center" decoration="border shadow radius"'));
  await trigger.waitFor(); await action('居中').press('Escape');
  await page.setViewportSize({ width: 500, height: 640 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await trigger.click(); await bar.waitFor();
  const box = await bar.boundingBox();
  check('narrow dark popup stays within viewport', box && box.x >= 0 && box.x + box.width <= 500);
  await shot('image-decoration-narrow-dark');
  const before = await source();
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: 'Other edit\n\n' } }));
  await bar.waitFor({ state: 'hidden' });
  check('another source edit dismisses without retargeting', await source() === 'Other edit\n\n' + before);
  await selectMarkdownDisplay(page, '阅读预览');
  await images.first().waitFor();
  check('reading shows decoration with no write entry', await button('图片样式').count() === 0 && (await imageStyles())[0][2] === '15px');
  const viewer = page.getByRole('dialog', { name: '查看图片', exact: true });
  await page.getByRole('button', { name: '查看图片：第一张' }).click(); await viewer.waitFor();
  await page.keyboard.press('Escape'); await viewer.waitFor({ state: 'hidden' });
  check('click still opens the existing viewer without a source write', await source() === 'Other edit\n\n' + before);
}
