import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { startImageWidthDrag } from './check-markdown-image-width-drag.mjs';

const id = '12345678-1234-1234-1234-123456789abc';
const image = `![Sample image](mosaicmind-resource:${id} "Original title")`;
const prose = 'Following prose wraps alongside the image when there is room. '.repeat(6).trim();
const fixture = `# Layout sample\n\n${image}\n\n${prose}\n\n## Next section\n\nBelow the image.\n`;
const out = path.resolve(`docs/audit/markdown-image-float-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }).replace(
  'const root=createRoot', `
const canvas=document.createElement('canvas'); canvas.width=640; canvas.height=320;
const ctx=canvas.getContext('2d'); ctx.fillStyle='#d0e5df'; ctx.fillRect(0,0,640,320);
ctx.fillStyle='#295b55'; ctx.fillRect(52,48,536,224);
ctx.font='36px sans-serif'; ctx.fillStyle='#fff'; ctx.textAlign='center'; ctx.fillText('Sample image',320,171);
const bytes=Array.from(atob(canvas.toDataURL().split(',')[1]), c=>c.charCodeAt(0));
window.__TAURI_INTERNALS__={invoke:async(command,args)=>{
 if(command!=='read_document_resource'||args.noteId!==id||args.id!==${JSON.stringify(id)}) throw Error('Synthetic resource scope denied');
 return {bytes,mime:'image/png',name:'sample.png'};
}};
const root=createRoot`));
const server = await createServer({ optimizeDeps: { entries: [index] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const observations = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await selectMarkdownDisplay(page, '分栏');
    const button = name => page.getByRole('button', { name, exact: true });
    const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
    const img = page.locator('.markdown-preview-body img');
    const geometry = () => img.evaluate(node => {
      const article = node.closest('.markdown-preview-body');
      const host = node.closest('.managed-resource-image');
      const text = [...article.children].find(child => child.textContent.startsWith('Following prose'));
      const firstWord = document.createRange(); firstWord.setStart(text.firstChild, 0); firstWord.setEnd(text.firstChild, 9);
      return { image: node.getBoundingClientRect().toJSON(), wrap: firstWord.getBoundingClientRect().toJSON(),
        article: article.getBoundingClientRect().toJSON(), next: article.querySelector('h2').getBoundingClientRect().toJSON(),
        float: getComputedStyle(host).cssFloat, bottom: host.getBoundingClientRect().bottom };
    });
    const adjust = async align => {
      const before = await source();
      await button('调整图片').click();
      await page.getByRole('spinbutton', { name: '图片宽度' }).fill('240');
      await page.getByRole('combobox', { name: '图片对齐' }).selectOption(align);
      assert.equal(await source(), before);
      await button('应用图片调整').click();
      await button('关闭图片调整').click();
      await page.waitForFunction(align => document.querySelector('.markdown-preview-body [data-image-float]')?.dataset.imageFloat === align.slice(6), align);
      await img.evaluate(node => node.decode());
      assert.equal(await source(), fixture.replace(image, `:image[${image}]{width="240px" align="${align}"}`));
    };
    const assertWrap = async side => {
      const g = await geometry();
      assert.equal(g.float, side, 'expected computed float');
      assert.ok(g.wrap.bottom > g.image.top && g.wrap.top < g.image.bottom, 'first line wraps at image height');
      if (side === 'left') assert.ok(g.wrap.left > g.image.right && Math.abs(g.image.left - g.article.left) < 2);
      else assert.ok(g.wrap.right < g.image.left && Math.abs(g.image.right - g.article.right) < 2);
      assert.ok(g.next.top >= g.bottom, 'the next heading clears the float');
      assert.equal(g.image.width, 240);
      assert.equal(g.image.height, 120);
      return g;
    };
    await img.waitFor();
    await adjust('float-left');
    if (process.argv.includes('--negative-no-float')) await page.addStyleTag({ content: '.markdown-preview-body .preview-managed-image > .managed-resource-image[data-image-float] {float:none!important}' });
    await assertWrap('left');
    await screenshot('01-left-split');
    await adjust('float-right');
    await assertWrap('right');
    await screenshot('02-right-split');
    observations.push('both sides wrap actual text and clear the heading; exact source patch');
    const right = await source();
    const handle = page.locator('.markdown-preview-body .preview-image-width-handle');
    assert.equal(await handle.getAttribute('data-edge'), 'left');
    await startImageWidthDrag(page, 24);
    assert.equal((await geometry()).image.width, 216);
    assert.equal(await source(), right);
    await page.mouse.up();
    await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('width="216px"'));
    assert.equal(await source(), right.replace('240px', '216px'));
    await button('撤销编辑').click();
    assert.equal(await source(), right);
    await button('撤销编辑').click();
    assert.equal(await source(), right.replace('float-right', 'float-left'));
    await button('重做编辑').click();
    assert.equal(await source(), right);
    observations.push('right-anchored drag writes width only; undo/redo preserve alignment and source');
    await selectMarkdownDisplay(page, '阅读预览');
    await img.waitFor();
    await assertWrap('right');
    assert.equal(await button('调整图片').count(), 0);
    await page.setViewportSize({ width: 510, height: 860 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.getByText('预览已更新', { exact: true }).waitFor();
    const narrow = await geometry();
    assert.equal(narrow.float, 'none');
    assert.ok(narrow.wrap.top >= narrow.image.bottom, 'narrow prose is below the image');
    assert.ok(narrow.image.left >= narrow.article.left && narrow.image.right <= narrow.article.right + 1);
    assert.equal(await source(), right);
    await screenshot('03-narrow-reading');
    observations.push('wide read-only float, narrow block fallback without source changes');
  });
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await server.close();
}
console.log(JSON.stringify({ out, observations: observations.length }));
