import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { splitScrollbarCases } from './split-scrollbar-cases.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
const button = name => page.getByRole('button', { name, exact: true });
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
try {
  if (!await page.locator('.cm-editor').count()) await button('新建笔记').first().click();
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('glass');
  await button('图片').click();
  // This fixture is created locally for this isolated run; never touch real data.
  const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass',
    '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', path.resolve(process.argv[2]),
    '-Image', path.join(m.out, 'authorized-original.png')], { windowsHide: true },
    (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve()));
  void picker.catch(() => {});
  await page.getByRole('button', { name: /^(选择|更换)本地图片$/ }).click(); await picker;
  await page.locator('.appearance-image-name').filter({ hasText: 'authorized-original.png' }).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  await splitScrollbarCases(page, (name, value) => { assert.ok(value, name); checks.push(name); }, m.out, { imageReady: true });
  assert.deepEqual(errors, []); checks.push('console/page errors = 0');
  fs.writeFileSync(path.join(m.out, 'results.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} desktop checks passed: ${m.out}`);
} catch (error) {
  fs.writeFileSync(path.join(m.out, 'failure.json'), JSON.stringify({ error: String(error.stack), checks, errors }, null, 2));
  await page.screenshot({ path: path.join(m.out, 'failure.png') }).catch(() => {});
  throw error;
} finally { await browser.close(); }
