import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { statusOrder, timelineFixture, timelineSnapshot } from './markdown-timeline-fixture.mjs';

const source = (timelineFixture + '\n\n```text\nDo not edit here.\n```').replaceAll('\n', '\r\n');
const out = path.resolve(`docs/audit/markdown-body-timeline-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(source, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const read = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
    const caret = literal => page.evaluate(literal => {
      const view = window.editorAcceptance.view();
      view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf(literal) + 1 } });
    }, literal);
    const button = name => page.getByRole('button', { name, exact: true });
    const group = page.locator('.markdown-preview-body .cherry-timeline');
    const open = async () => { await button('插入').click(); return button('正文时间线'); };
    if (process.argv.includes('--negative-hide-markers')) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style'); style.textContent = '.cherry-timeline--node{display:none!important}'; document.head.append(style);
    }));
    for (const mode of ['standard', 'compatible']) {
      await page.setViewportSize({ width: mode === 'standard' ? 1200 : 500, height: 880 });
      await page.goto(address);
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(async mode => {
        await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false });
        document.documentElement.dataset.theme = mode === 'standard' ? 'light' : 'dark';
      }, mode);
      await selectMarkdownDisplay(page, '分栏');
      await group.waitFor();
      assert.deepEqual(await timelineSnapshot(group), {
        header: '交付计划', titles: ['立项', '联调', '上线', '回滚演练', '阶段验收'], dates: ['2026-10-04', 'v1.2', '2026-12-01', '', ''],
        states: statusOrder, nodes: 5, desc: '完成需求评审', aligned: true, reducedMotion: true, overflow: false,
      });
      assert.equal(await group.locator('.cherry-timeline--node:visible').count(), 5);
      if (mode === 'compatible') await selectMarkdownDisplay(page, '阅读预览');
      await screenshot(`${mode}-render`);
      if (mode === 'compatible') { assert.equal(await button('插入').count(), 0); await page.setViewportSize({ width: 1000, height: 880 }); await selectMarkdownDisplay(page, '分栏'); }
      await caret('正文继续。');
      const action = await open();
      if (mode === 'standard') await action.press('Enter'); else await action.click();
      const inserted = await read();
      assert.match(inserted, /正文继续。\r\n\r\n::: timeline 时间线\r\n:: \[done\] 2024-01-15 项目立项/u);
      const selected = await page.evaluate(() => { const state = window.editorAcceptance.view().state; return state.sliceDoc(state.selection.main.from, state.selection.main.to); });
      assert.equal(selected, '时间线');
      await group.nth(1).waitFor();
      assert.deepEqual((await timelineSnapshot(group.nth(1))).states, statusOrder);
      await screenshot(`${mode}-inserted`);
      await button('撤销编辑').click();
      assert.equal(await read(), source);
      await caret('Do not edit');
      await (await open()).click();
      assert.equal(await read(), source);
      await screenshot(`${mode}-fence-guard`);
      checks.push(mode);
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} timeline input modes passed; evidence: ${out}`);
