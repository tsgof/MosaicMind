import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const source = ['Keep this paragraph', 'including its continuation.', '', '::: cols', '### 现状', '', '线下提交申请。', '::', '### 改进', '', '在工作台提交。', '::', '### 结果', '', '减少重复录入。', ':::', '', '```text', 'Do not touch this fence.', '```'].join('\r\n');
const inserted = '\r\n\r\n::: cols\r\n第一列\r\n::\r\n第二列\r\n:::';
const out = path.resolve(`docs/audit/markdown-body-columns-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(source, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    const doc = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
    const caret = (line, offset) => page.evaluate(({ line, offset }) => {
      const view = window.editorAcceptance.view(); view.dispatch({ selection: { anchor: view.state.doc.line(line).from + offset } });
    }, { line, offset });
    const button = name => page.getByRole('button', { name, exact: true });
    const group = page.locator('.markdown-preview-body .cherry-panel-cols__3cols');
    const geometry = expected => group.evaluate((element, expected) => {
      const order = [...element.children].map(col => col.querySelector('h3')?.textContent);
      const rects = [...element.children].map(col => col.getBoundingClientRect());
      const sameRow = rects.every(r => Math.abs(r.top - rects[0].top) < 1);
      const sameCol = rects.every(r => Math.abs(r.left - rects[0].left) < 1);
      const equalWidth = rects.every(r => Math.abs(r.width - rects[0].width) < 1);
      const overflow = element.scrollWidth > element.clientWidth + 1;
      return { order, equalWidth, overflow, layout: expected === 'side' ? sameRow && !sameCol : sameCol && !sameRow };
    }, expected);
    const verify = async expected => {
      await group.waitFor();
      await page.waitForFunction(expected => {
        const element = document.querySelector('.markdown-preview-body .cherry-panel-cols__3cols');
        return element && getComputedStyle(element).gridTemplateColumns.split(' ').length === (expected === 'side' ? 3 : 1);
      }, expected);
      assert.deepEqual(await geometry(expected), { order: ['现状', '改进', '结果'], equalWidth: true, overflow: false, layout: true });
    };
    if (process.argv.includes('--negative-force-single')) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style'); style.textContent = '.cherry-panel-cols{grid-template-columns:1fr!important}'; document.head.append(style);
    }));
    for (const mode of ['standard', 'compatible']) {
      await page.setViewportSize({ width: mode === 'standard' ? 1400 : 920, height: 820 });
      await page.goto(address);
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(async mode => {
        await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false });
        document.documentElement.dataset.theme = mode === 'standard' ? 'light' : 'dark';
      }, mode);
      await selectMarkdownDisplay(page, '分栏');
      await verify(mode === 'standard' ? 'side' : 'stack');
      await screenshot(`${mode}-01-split`);
      await caret(1, 3);
      const trigger = button('插入'), item = button('多列排版');
      if (mode === 'standard') {
        await trigger.press('Enter'); await trigger.press('End');
        for (let i = 0; i < 20 && !await item.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('ArrowUp');
        assert.ok(await item.evaluate(el => el === document.activeElement));
        await screenshot(`${mode}-02-menu`);
        await page.keyboard.press('Enter');
      } else { await trigger.click(); await item.click(); }
      const expected = source.replace('continuation.', `continuation.${inserted}`);
      assert.equal(await doc(), expected);
      const input = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
      assert.ok(await input.evaluate(el => el === document.activeElement));
      assert.equal(await page.evaluate(() => {
        const { state } = window.editorAcceptance.view(); return state.sliceDoc(state.selection.main.from, state.selection.main.to);
      }), '第一列');
      await page.locator('.markdown-preview-body .cherry-panel-cols__2cols').waitFor();
      await screenshot(`${mode}-03-insert`);
      await page.keyboard.press('Control+z'); assert.equal(await doc(), source);
      await caret(19, 3);
      await trigger.click(); await item.click(); assert.equal(await doc(), source);
      await selectMarkdownDisplay(page, '阅读预览');
      assert.equal(await trigger.count(), 0);
      const mobile = button('移动端预览');
      await mobile.click(); await verify('stack'); assert.equal(await doc(), source);
      await screenshot(`${mode}-04-phone`);
      if (mode === 'standard') { await mobile.click(); await verify('side'); }
      checks.push(mode);
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks));
  await server.close();
}
console.log(`${checks.length} browser scenarios passed: ${out}`);
