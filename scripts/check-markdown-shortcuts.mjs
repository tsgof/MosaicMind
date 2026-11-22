import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const out = path.resolve(`docs/audit/markdown-shortcuts-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
const fixture = cherryWorkbenchEntry('alpha', { writing: true });
const persistence = 'get:async()=>null,set:async()=>undefined';
assert.ok(fixture.includes(persistence));
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), fixture.replace(persistence,
  'get:async key=>JSON.parse(sessionStorage.getItem(key) ?? "null"),set:async(key,value)=>sessionStorage.setItem(key,JSON.stringify(value))'));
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
console.log(`${checks.length} shortcut checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const chooseInput = mode => page.evaluate(async inputMode => { await window.editorAcceptance.settings.getState().change({ inputMode }); }, mode);
  const help = page.getByRole('button', { name: '快捷键帮助', exact: true });
  const button = name => page.getByRole('button', { name });
  const recorder = name => page.getByRole('textbox', { name: `正在录入${name}快捷键`, exact: true });
  const openRecorder = async name => {
    await button(new RegExp(`^录入${name}快捷键`)).press('Enter');
    await recorder(name).waitFor();
    assert.equal(await recorder(name).evaluate(el => el === document.activeElement), true);
    return recorder(name);
  };
  const read = () => page.evaluate(() => {
    const { store, settings } = window.editorAcceptance;
    const session = store.getState().session;
    return { source: session.draft.content.source, version: session.localVersion, map: settings.getState().value.writingShortcuts };
  });
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const expectSource = async expected => { await page.waitForFunction(expected => window.editorAcceptance.store.getState().session.draft.content.source === expected, expected); };
  for (const mode of ['standard', 'compatible']) {
    await page.setViewportSize(mode === 'standard' ? { width: 1200, height: 800 } : { width: 520, height: 740 });
    await chooseInput(mode);
    await selectMarkdownDisplay(page, mode === 'standard' ? '分栏' : '源码');
    const prose = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
    const selectText = () => prose.press('Control+a');
    await check(`${mode}-01-default`, async () => {
      await selectText(); await prose.press('Control+b'); await expectSource('**alpha**');
      await prose.press('Control+z'); await expectSource('alpha');
      await help.click(); await button('录入加粗快捷键：Ctrl+B').waitFor();
      assert.equal(await button('录入加粗快捷键：Ctrl+B').evaluate(el => el === document.activeElement), true);
    });
    await check(`${mode}-02-conflict`, async () => {
      const before = await read(), field = await openRecorder('加粗');
      await field.press('Control+i');
      await page.getByText('Ctrl+I 已用于斜体。', { exact: true }).waitFor();
      assert.deepEqual(await read(), before);
    });
    await check(`${mode}-03-reserved-key`, async () => {
      const before = await read();
      await recorder('加粗').press('Control+f');
      await page.getByText('此组合键不可用，请使用下方列出的录入范围。', { exact: true }).waitFor();
      assert.equal(await page.locator('.markdown-find').count(), 0);
      await recorder('加粗').press('Escape');
      assert.equal(await button('录入加粗快捷键：Ctrl+B').evaluate(el => el === document.activeElement), true);
      assert.deepEqual(await read(), before);
      const field = await openRecorder('加粗');
      await field.press('Tab');
      await field.waitFor({ state: 'detached' });
      assert.deepEqual(await read(), before);
    });
    await check(`${mode}-04-rebind`, async () => {
      const before = await read(), field = await openRecorder('加粗');
      await field.press('Control+Shift+Digit7');
      await button('录入加粗快捷键：Ctrl+Shift+7').waitFor();
      const after = await read();
      assert.deepEqual(after, { ...before, map: { ...before.map, bold: 'Mod-Shift-7' } });
      await button('关闭帮助').click();
      await selectText(); await prose.press('Control+b');
      assert.deepEqual(await read(), after);
      await prose.press('Control+Shift+Digit7'); await expectSource('**alpha**');
      await prose.press('Control+z'); await expectSource('alpha');
    });
    await check(`${mode}-05-disable`, async () => {
      await help.click(); await button('禁用斜体快捷键').click();
      await button('录入斜体快捷键：未绑定').waitFor();
      await button('关闭帮助').click();
      await selectText(); const before = await read();
      await prose.press('Control+i'); assert.deepEqual(await read(), before);
      await help.click();
      const field = await openRecorder('删除线');
      await field.press('Control+i');
      await button('录入删除线快捷键：Ctrl+I').waitFor();
      await button('关闭帮助').click();
      await selectText(); await prose.press('Control+i'); await expectSource('~~alpha~~');
      await prose.press('Control+z'); await expectSource('alpha');
    });
    await check(`${mode}-06-reload`, async () => {
      await page.reload(); await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await chooseInput(mode); await selectMarkdownDisplay(page, '源码');
      await help.click();
      await button('录入加粗快捷键：Ctrl+Shift+7').waitFor();
      await button('录入斜体快捷键：未绑定').waitFor();
      await button('录入删除线快捷键：Ctrl+I').waitFor();
    });
    await check(`${mode}-07-restore`, async () => {
      await button('恢复默认').press('Enter');
      await button('录入加粗快捷键：Ctrl+B').waitFor();
      await button('录入斜体快捷键：Ctrl+I').waitFor();
      await button('录入删除线快捷键：未绑定').waitFor();
      await button('关闭帮助').click();
      await selectText(); await prose.press('Control+i'); await expectSource('*alpha*');
      await prose.press('Control+z'); await expectSource('alpha');
      await prose.press('Control+f'); await page.locator('.markdown-find').waitFor();
      await page.keyboard.press('Escape');
    });
    await check(`${mode}-08-composition`, async () => {
      await selectText();
      const before = await read();
      await prose.dispatchEvent('compositionstart', { bubbles: true });
      await prose.press('Control+b');
      await prose.dispatchEvent('compositionend', { bubbles: true });
      assert.deepEqual(await read(), before);
    });
  }
  await check('compatible-09-instant', async () => {
    await selectMarkdownDisplay(page, '即时编辑');
    const prose = page.locator('.cm-native-live .markdown-native-input');
    await prose.press('Control+a'); await prose.press('Control+b'); await expectSource('**alpha**');
    await prose.press('Control+z'); await expectSource('alpha');
  });
}
