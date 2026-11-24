import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { typewriterFixture as fixture } from './cherry-typewriter-fixture.mjs';

// Before W05: document exact behavior of the existing viewport, not a requirement to stay unanchored.
const out = path.resolve(`docs/audit/cherry-typewriter-host-baseline-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const observations = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.setViewportSize({ width: 1200, height: 700 });
    for (const inputMode of ['standard', 'compatible']) {
      await page.goto(address);
      await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(mode => window.editorAcceptance.settings.getState().change({ inputMode: mode }), inputMode);
      const input = page.locator(inputMode === 'compatible' ? '.markdown-native-input' : '.cm-content');
      await input.waitFor();
      const snapshot = async (name) => {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const item = await page.evaluate(async () => {
          const { view, store } = window.editorAcceptance, editor = view();
          const pos = editor.state.selection.main.head;
          const text = editor.dom.querySelector('.markdown-native-input');
          const scroll = text ?? editor.scrollDOM;
          const box = text ? (await import('/src/editor/nativeMarkdownNavigation.ts')).withNativeTextGeometry(text, at => at(pos, pos + 1)) : editor.coordsAtPos(pos);
          const { session } = store.getState();
          return { pos, top: scroll.scrollTop, line: editor.state.doc.lineAt(pos).number,
            y: box ? ((box.top + box.bottom) / 2 - scroll.getBoundingClientRect().top) / scroll.clientHeight : null,
            source: session.draft.content.source, version: session.localVersion };
        });
        observations.push({ name, ...item });
        assert.equal(item.source, fixture);
        assert.equal(item.version, 0);
        await screenshot(name);
        return item;
      };
      await input.press('Control+Home');
      assert.equal((await snapshot(`${inputMode}-01-first-line-split`)).pos, 0);
      await input.press('Control+End');
      assert.equal((await snapshot(`${inputMode}-02-last-line-split`)).pos, fixture.length);
      const appearance = page.getByRole('button', { name: '页面与阅读', exact: true });
      await appearance.click();
      await page.getByRole('group', { name: 'Markdown 外观设置' }).waitFor();
      await screenshot(`${inputMode}-03-existing-appearance`);
      await appearance.click();
      await selectMarkdownDisplay(page, '阅读预览');
      await page.getByRole('button', { name: '继续写作' }).click();
      assert.equal((await snapshot(`${inputMode}-04-reading-return`)).pos, fixture.length);
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await server.close();
}
console.log(`${observations.length} MosaicMind viewport baseline observations; evidence: ${out}`);
