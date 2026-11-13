// Native synthetic image import and foreground pixel proof; no direct DB writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
page.setDefaultTimeout(20000);
const checks = [], errors = [];
const check = (name, value) => { checks.push({ name, passed: !!value }); assert.ok(value, name); };
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const chooseNative = async (fixture, trigger) => {
  const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', path.resolve(process.argv[2]), '-Image', fixture], { windowsHide: true }, (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve()));
  void picker.catch(() => {}); await trigger.click(); await picker;
};
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('synthetic PID/EXE/StartTime/appId/storage verified', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase() && Date.parse(proc.startedAt) === Date.parse(m.startedAt)
    && id.pid === m.pid && id.appId === m.appId && id.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify({ ...id, ...proc }, null, 2));
  if (await page.getByRole('button', { name: '查看资源任务', exact: true }).count()) {
    await page.getByRole('button', { name: '查看资源任务', exact: true }).click();
    check('previous synthetic import batch is already inserted', await page.locator('[data-resource-status]').evaluateAll(nodes => nodes.length > 0 && nodes.every(n => n.dataset.resourceStatus === '已插入草稿')));
    await page.getByRole('button', { name: '关闭资源结果', exact: true }).click();
  }
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption('compatible');
  await page.getByRole('combobox', { name: '编辑字号', exact: true }).selectOption('18');
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  await page.locator('.markdown-native-input').fill('# 阅读增强 · 清晰写作\n\n文字、插图和选区保持清晰，背景仅在文字附近柔化。\n\n短行 / Short line\n\n' + Array.from({ length: 50 }, (_, i) => `第 ${i + 1} 段：这是一份合成演示笔记，用于比较关闭、局部背景模糊、半透明底板与字形柔光。`).join('\n\n'));
  await page.getByRole('button', { name: '文字颜色', exact: true }).click(); await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('button', { name: '默认颜色', exact: true }).click();
  const background = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d');
    for (let y = 0; y < 800; y += 4) for (let a = 0; a < 1200; a += 4) { x.fillStyle = ((a + y) / 4) % 2 ? '#dfdfc6' : '#7a9b92'; x.fillRect(a, y, 4, 4); }
    return c.toDataURL().split(',')[1];
  });
  const backgroundFile = path.join(m.out, 'background-synthetic.png'); fs.writeFileSync(backgroundFile, Buffer.from(background, 'base64'));
  await page.getByRole('button', { name: '文字颜色', exact: true }).click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('button', { name: '图片', exact: true }).click();
  await chooseNative(backgroundFile, page.getByRole('button', { name: /更换本地图片|选择本地图片/ }));
  await page.locator('.appearance-image-name').filter({ hasText: 'background-synthetic.png' }).waitFor();
  check('real background picker selects the bounded synthetic detail image', fs.existsSync(backgroundFile + '.picker.json'));
  await page.keyboard.press('Escape');
  await page.locator('.markdown-native-input').focus(); await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 120; c.height = 64; const x = c.getContext('2d');
    for (let y = 0; y < 64; y += 4) for (let a = 0; a < 120; a += 4) { x.fillStyle = ((a + y) / 4) % 2 ? '#ed753f' : '#285bbe'; x.fillRect(a, y, 4, 4); }
    return c.toDataURL().split(',')[1];
  });
  const fixture = path.join(m.out, 'foreground-synthetic.png'); fs.writeFileSync(fixture, Buffer.from(image, 'base64'));
  await chooseNative(fixture, page.getByRole('button', { name: '插入当前文档资源', exact: true }));
  await page.getByRole('dialog', { name: '插入文档图片与附件', exact: true }).waitFor();
  await page.getByRole('button', { name: '确认准备资源', exact: true }).click();
  await page.getByRole('button', { name: '插入就绪项到当前光标', exact: true }).click();
  // Successful insertion hides the dialog; the batch remains queryable.
  await page.getByRole('dialog', { name: '插入文档图片与附件', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '查看资源任务', exact: true }).click();
  check('native foreground batch reports insertion into the draft', await page.locator('[data-resource-status="已插入草稿"]').count() === 1);
  await page.getByRole('button', { name: '关闭资源结果', exact: true }).click();
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0);
  const foreground = page.locator('.managed-resource-image img').first(); await foreground.waitFor();
  await foreground.evaluate(n => n.decode());
  check('actual managed image is decoded from authorized native import', await foreground.evaluate(n => n.naturalWidth === 120 && n.naturalHeight === 64 && n.src.startsWith('blob:')));
  const select = async value => {
    await page.getByRole('button', { name: '文字颜色', exact: true }).click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value);
    if (value === 'halo') {
      await page.getByRole('combobox', { name: '柔光色调', exact: true }).selectOption('light');
      await page.getByRole('slider', { name: '柔光浓度', exact: true }).focus(); await page.keyboard.press('End');
      for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowLeft');
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(240);
  };
  // Element screenshots round a fractional top outward and include background
  // pixels. Compare the largest rectangle of fully covered image pixels instead.
  await select('off');
  const rect = await foreground.boundingBox();
  const clip = { x: Math.ceil(rect.x), y: Math.ceil(rect.y), width: Math.floor(rect.x + rect.width) - Math.ceil(rect.x), height: Math.floor(rect.y + rect.height) - Math.ceil(rect.y) };
  fs.writeFileSync(path.join(m.out, 'foreground-pixel-region.json'), JSON.stringify({ rect, clip }, null, 2));
  const before = await page.screenshot({ clip, path: path.join(m.out, 'foreground-inner-off.png') });
  await select('blur'); const after = await page.screenshot({ clip, path: path.join(m.out, 'foreground-inner-blur.png') });
  const pixels = await page.evaluate(async ({ a, b }) => {
    const read = async value => { const i = new Image(); i.src = 'data:image/png;base64,' + value; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const x = await read(a), y = await read(b); let max = 0, changed = 0;
    for (let k = 0; k < x.length; k += 4) { let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(x[k + c] - y[k + c])); max = Math.max(max, d); if (d) changed++; }
    return { max, changed, total: x.length / 4 };
  }, { a: before.toString('base64'), b: after.toString('base64') });
  fs.writeFileSync(path.join(m.out, 'foreground-pixel-metrics.json'), JSON.stringify(pixels, null, 2));
  check('fully covered foreground illustration pixels remain exactly identical', pixels.max === 0 && pixels.changed === 0 && pixels.total >= 7000);
  await page.screenshot({ path: path.join(m.out, 'foreground-sharp-scene.png') });
  const source = await page.locator('.cm-content').evaluate(n => n.cmTile.root.view.state.doc.toString());
  for (const mode of ['off', 'blur', 'plate', 'halo']) { await select(mode); await page.screenshot({ path: path.join(m.out, 'final-comparison-' + mode + '.png') }); }
  check('same-scene comparison switches preserve source', await page.locator('.cm-content').evaluate((n, source) => n.cmTile.root.view.state.doc.toString() === source, source));
  await select('blur'); check('no browser errors', errors.length === 0);
} finally {
  fs.writeFileSync(path.join(m.out, 'foreground-results.json'), JSON.stringify({ checks, errors }, null, 2)); await browser.close();
}
console.log(JSON.stringify({ passed: checks.length, errors: errors.length }));
