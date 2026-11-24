import { focusWritingMenuItemFromEnd } from './focus-writing-menu-item.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = 'Keep this prose\r\nand its continuation.\r\n\r\n```txt\r\nKeep this fence\r\n```\r\n\r\nTail.';
const out = path.resolve(`docs/audit/markdown-tabs-insert-${Date.now()}`);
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
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(8000);
    const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
    const select = (line, start, end = start) => page.evaluate(({ line, start, end }) => {
      const view = window.editorAcceptance.view(), from = view.state.doc.line(line).from;
      view.dispatch({ selection: { anchor: from + start, head: from + end } });
    }, { line, start, end });
    const trigger = page.getByRole('button', { name: '插入', exact: true });
    const item = page.getByRole('button', { name: '正文选项卡', exact: true });
    for (const mode of ['standard', 'compatible']) {
      await page.setViewportSize({ width: mode === 'standard' ? 1200 : 410, height: 780 });
      await page.goto(address);
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(async mode => {
        await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false });
        document.documentElement.dataset.theme = mode === 'standard' ? 'light' : 'dark';
      }, mode);
      await selectMarkdownDisplay(page, mode === 'standard' ? '分栏' : '源码');
      const input = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
      await select(1, 8, 2);
      await trigger.press('Enter');
      await item.waitFor();
      await screenshot(`${mode}-01-menu`);
      await trigger.press('ArrowDown');
      for (let i = 0; i < 20 && !await item.evaluate(el => el === document.activeElement); i++) await page.keyboard.press('ArrowDown');
      assert.ok(await item.evaluate(el => el === document.activeElement));
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate(el => el === document.activeElement));
      assert.equal(await source(), fixture);
      if (mode === 'standard') {
        await trigger.press('Enter');
        await focusWritingMenuItemFromEnd(page, trigger, item);
        assert.ok(await item.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
      } else { await trigger.click(); await item.click(); }
      const inserted = '\r\n\r\n:::tabs\r\n:: 标签一\r\n第一页正文\r\n:: 标签二\r\n第二页正文\r\n:::';
      assert.equal(await source(), fixture.replace('continuation.', `continuation.${inserted}`));
      assert.ok(await input.evaluate(el => el === document.activeElement));
      assert.equal(await page.evaluate(() => {
        const { state } = window.editorAcceptance.view();
        return state.sliceDoc(state.selection.main.from, state.selection.main.to);
      }), '标签一');
      await screenshot(`${mode}-02-insert-and-focus`);
      await page.keyboard.press('Control+z');
      assert.equal(await source(), fixture);
      await page.keyboard.press('Control+y');
      assert.match(await source(), /:::tabs/);
      if (mode === 'compatible') await selectMarkdownDisplay(page, '分栏');
      const group = page.locator('.markdown-preview-body').getByRole('radiogroup', { name: '正文选项卡' });
      await group.getByRole('radio', { name: '标签一' }).waitFor();
      await group.locator('label').filter({ hasText: '标签二' }).click();
      await page.locator('.markdown-preview-body').getByText('第二页正文', { exact: true }).waitFor();
      await screenshot(`${mode}-03-preview-page-two`);
      const saved = await source();
      await select(6, 2); // In the existing body tabs.
      await trigger.click(); await item.click();
      assert.equal(await source(), saved);
      await select(12, 2); // In the fenced code after the inserted block.
      await trigger.click(); await item.click();
      assert.equal(await source(), saved);
      await screenshot(`${mode}-04-rejected`);
      await selectMarkdownDisplay(page, '阅读预览');
      assert.equal(await trigger.count(), 0);
      await screenshot(`${mode}-05-read-only`);
      await selectMarkdownDisplay(page, '源码');
      await select(15, 2);
      await page.keyboard.press('Control+Shift+p');
      const query = page.getByRole('combobox', { name: '搜索命令' });
      await query.fill('正文选项卡');
      await page.getByRole('option', { name: '正文选项卡', exact: true }).waitFor();
      await screenshot(`${mode}-06-command-palette`);
      await query.press('Enter');
      assert.equal(await source(), saved + inserted);
      assert.ok(await input.evaluate(el => el === document.activeElement));
      checks.push(mode);
    }
    await page.setViewportSize({ width: 380, height: 320 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await selectMarkdownDisplay(page, '源码');
    await select(1, 2);
    await trigger.press('Enter');
    const options = page.getByRole('group', { name: '插入选项' });
    await options.waitFor();
    await focusWritingMenuItemFromEnd(page, trigger, item);
    await page.waitForFunction(() => {
      const item = document.activeElement, menu = item?.closest('.markdown-writing-options');
      if (item?.textContent?.trim() !== '正文选项卡' || !menu) return false;
      const bounds = menu.getBoundingClientRect(), target = item.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight &&
        target.top >= bounds.top && target.bottom <= bounds.bottom;
    });
    const focus = await item.evaluate(el => {
      const css = getComputedStyle(el), menu = el.closest('.markdown-writing-options');
      const { left, top, width, height } = el.getBoundingClientRect();
      return {
        forced: matchMedia('(forced-colors: active)').matches, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        focused: el.matches(':focus-visible'), outline: css.outlineStyle === 'solid' && parseFloat(css.outlineWidth) >= 2,
        menuScrolls: menu.scrollHeight > menu.clientHeight && menu.scrollTop > 0,
        hit: el.contains(document.elementFromPoint(left + width / 2, top + height / 2)),
        noPageOverflow: document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight,
      };
    });
    assert.deepEqual(focus, { forced: true, reducedMotion: true, focused: true, outline: true, menuScrolls: true, hit: true, noPageOverflow: true });
    await screenshot('forced-colors-01-keyboard-focus');
    await page.keyboard.press('Escape');
    assert.ok(await trigger.evaluate(el => el === document.activeElement));
    assert.equal(await source(), fixture);
    await trigger.press('Enter');
    await focusWritingMenuItemFromEnd(page, trigger, item);
    await page.keyboard.press('Enter');
    assert.match(await source(), /:::tabs\r\n:: 标签一/);
    await screenshot('forced-colors-02-inserted');
    checks.push('forced-colors-short-window');
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks));
  await server.close();
}
console.log(`${checks.length} browser scenarios passed; evidence: ${out}`);
