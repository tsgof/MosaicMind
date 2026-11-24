import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const manifest = path.resolve(process.argv[2]);
const m = JSON.parse(fs.readFileSync(manifest, 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.pdf\d+$/u);
assert.equal(path.dirname(m.executable), m.out);
const { chromium } = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'))('playwright');
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${m.port}`);
const context = browser.contexts()[0];
const page = context.pages().find(p => p.url().includes('tauri.localhost'));
const checks = [], errors = [], forbidden = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, name + '.png') });
const picker = (file, save = false, rejectExisting = false) => new Promise((resolve, reject) => {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-File', file];
  if (save) args.push('-SavePdf');
  if (rejectExisting) args.push('-RejectExistingPdf');
  execFile('powershell', args, { windowsHide: true, timeout: 45000 }, (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve());
});
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
context.on('request', request => { if (request.url().includes('pdf-no-fetch.invalid')) forbidden.push(request.url()); });
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('PID, EXE, StartTime, appId and isolated database verified', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase()
    && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && identity.appId === m.appId && identity.pid === m.pid
    && identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify({ ...proc, ...identity }, null, 2));
  const bundle = fs.readFileSync('dist/index.html', 'utf8');
  const scripts = await page.evaluate(() => Array.from(document.scripts).map(s => s.src));
  check('current production bundle is running', scripts.some(src => src && bundle.includes(new URL(src).pathname)));
  const connection = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await connection.count()) await connection.press('Escape');
  if (!await page.locator('.cm-editor').count()) await page.locator('[aria-label="新建笔记"]').click();
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  const body = page.locator('textarea.markdown-native-input');
  const fixture = fs.readFileSync('docs/verification/fixtures/markdown-format-test.md', 'utf8');
  await body.fill('中文检索唯一标记。\n\n');
  await body.press('Control+End');
  const image = path.join(m.out, 'synthetic.png');
  const imageData = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 240; c.height = 120;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#ed244c'; ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = '#11a5c4'; ctx.fillRect(120, 0, 120, 120);
    return c.toDataURL().split(',')[1];
  });
  fs.writeFileSync(image, Buffer.from(imageData, 'base64'));
  const imagePicker = picker(image);
  void imagePicker.catch(() => {});
  await button('插入当前文档资源').click();
  await imagePicker;
  await button('确认准备资源').click();
  await button('插入就绪项到当前光标').click();
  await page.getByRole('dialog', { name: '插入文档图片与附件' }).waitFor({ state: 'hidden' });
  const resource = (await body.inputValue()).match(/!\[[^\]]*\]\((mosaicmind-resource:[\da-f-]+)\)/u)?.[1];
  check('real picker and resource task inserted a managed image', !!resource && fs.existsSync(image + '.picker.json'));
  const source = fixture + '\n\n## 可检索与图片核验\n\n中文检索唯一标记；Café PDF-SELECTABLE-789。\n\n'
    + `:image[![授权图片](${resource})]{width=160px align=center}\n\n`
    + '![未授权图片](mosaicmind-resource:dbe9f9eb-b60b-4bbf-a2db-4ded90205ace)\n\n'
    + '![远程图片](https://pdf-no-fetch.invalid/a.png) ![磁盘图片](file:///C:/secret-fixture.png)\n\n'
    + Array.from({ length: 65 }, (_, i) => `第 ${i + 1} 段，多页版面不会裁掉这行正文。`).join('\n\n')
    + `

+++ 补充说明
详情折叠正文校验码
+++

:::tabs
:: Windows 安装
选项卡第一页校验码

:: macOS 安装
选项卡第二页校验码
:::

末页文字层校验码。
`;

  await body.fill(source);
  await waitForSavedMarkdown(page, source);
  await selectMarkdownDisplay(page, '分栏');
  const preview = page.locator('.markdown-preview-body');
  const firstTab = preview.getByRole('radio', { name: 'Windows 安装' });
  const secondTab = preview.getByRole('radio', { name: 'macOS 安装' });
  await firstTab.waitFor();
  await firstTab.press('ArrowRight');
  check('export starts with first tab inactive and the details closed', await secondTab.isChecked() &&
    !await preview.getByText('选项卡第一页校验码', { exact: true }).isVisible() &&
    !await preview.getByText('详情折叠正文校验码', { exact: true }).isVisible());
  await shot('preview-before-pdf');
  await button('命令面板').click();
  await page.getByRole('combobox', { name: '搜索命令' }).fill('转换为其他格式');
  await page.getByRole('option', { name: /导出当前文档 · 转换为其他格式/ }).click();
  const dialog = page.getByRole('dialog', { name: '导出 Markdown 文档' });
  await dialog.getByRole('combobox', { name: '转换格式' }).selectOption('pdf');
  await shot('export-dialog');
  const pdf = path.join(m.out, 'searchable.pdf');
  await dialog.getByRole('button', { name: '转换并导出' }).click();
  await dialog.getByRole('status').filter({ hasText: '正在排版并生成可检索 PDF' }).waitFor();
  await dialog.getByRole('button', { name: '取消 PDF 生成' }).click();
  await dialog.getByRole('status').filter({ hasText: '已取消 PDF 生成，未发布文件' }).waitFor();
  check('cancelling the real PDF generation did not publish a file', !fs.existsSync(pdf));
  const savePicker = picker(pdf, true);
  void savePicker.catch(() => {});
  await dialog.getByRole('button', { name: '重试固定 PDF 草稿' }).click();
  try { await savePicker; }
  catch (error) { throw new Error(error.message + '\n导出状态：' + await dialog.innerText()); }
  await dialog.getByRole('status').filter({ hasText: /已导出并校验/ }).waitFor({ timeout: 80000 });
  check('fixed-snapshot retry published from real native save dialog', fs.existsSync(pdf) && fs.existsSync(pdf + '.picker.json'));
  check('unavailable images reported; authorized image not reported missing', /(?:^|\D)4 个图片项保留为占位/.test(await dialog.innerText()));
  await shot('export-receipt');
  const occupied = path.join(m.out, 'no-overwrite.pdf');
  const marker = 'MOSAICMIND PDF NO-OVERWRITE SENTINEL';
  fs.writeFileSync(occupied, marker, { flag: 'wx' });
  const collisionPicker = picker(occupied, true, true);
  void collisionPicker.catch(() => {});
  await dialog.getByRole('button', { name: '转换并导出' }).click();
  await collisionPicker;
  await dialog.getByRole('status').filter({ hasText: '不覆盖已有文件' }).waitFor();
  check('real save dialog rejected an occupied destination and preserved its bytes', fs.readFileSync(occupied, 'utf8') === marker);
  await shot('export-no-overwrite');
  await button('返回编辑').click();
  const raw = await page.locator('.markdown-source .cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  check('export left source exactly unchanged', raw === source);
  check('no request for the remote Markdown image', forbidden.length === 0);
  check('no main renderer console errors', errors.length === 0);
} finally {
  fs.writeFileSync(path.join(m.out, 'desktop-results.json'), JSON.stringify({ checks, errors, forbidden }, null, 2));
  await browser.close();
}
console.log(`${checks.length} isolated desktop PDF checks passed`);
