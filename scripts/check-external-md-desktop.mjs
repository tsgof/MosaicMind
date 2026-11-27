import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { checkReveal } from './check-external-md-reveal.mjs';

const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/u);
assert.equal(path.dirname(m.fixture), m.out);
assert.equal(path.dirname(m.executable), m.out);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${m.port}`);
const page = browser.contexts()[0].pages().find(entry => entry.url().includes('tauri.localhost'));
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, name + '.png') });
const disk = () => fs.readFileSync(m.fixture, 'utf8');
const initial = '\ufeff# Cold association\r\n\r\nTail  \r\n';
const saved = initial.replace('Cold association', 'Saved in place');
const external = saved.replace('Tail  ', 'Other writer');
const editor = page.getByRole('textbox', { name: '外部 Markdown 正文' });
const status = page.locator('.external-markdown-dialog section > [role="status"]');
const location = page.getByRole('button', { name: `在资源管理器中定位原文件：${path.basename(m.fixture)}` });
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('synthetic PID, EXE, StartTime, appId and database verified', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase() &&
    Date.parse(proc.startedAt) === Date.parse(m.startedAt) && identity.appId === m.appId && identity.pid === m.pid &&
    identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  const count = async () => (await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
    db: 'sqlite:mosaicmind.db', query: 'SELECT COUNT(*) AS total FROM notes', values: [],
  })))[0].total;
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify(identity, null, 2));
  if (process.argv[3] === 'cold') await button('编辑原文件').click();
  else {
    await page.locator('[data-file-trigger]').click();
    const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      'scripts/appearance-native-picker.ps1', '-Manifest', process.argv[2], '-File', m.fixture], { windowsHide: true, timeout: 45000 },
      (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve()));
    void picker.catch(() => {});
    await page.getByRole('menuitem', { name: '打开外部 .md…', exact: true }).click();
    await picker;
    check('file menu opens a real Windows picker within the authorized fixture', fs.existsSync(m.fixture + '.picker.json'));
  }
  const preflight = page.getByRole('dialog', { name: '外部 Markdown 预检' });
  await preflight.waitFor();
  check('preflight never offers Explorer location', await location.count() === 0);
  check('reopening the original does not create a workbench note', await count() === 0);
  await shot(`${process.argv[3]}-preflight`);
  await button('确认编辑原文件').click();
  await editor.waitFor();
  if (process.argv[3] === 'cold') {
    check('confirmation alone does not change disk', disk() === initial);
    const next = saved.replace(/^\ufeff/u, '').replaceAll('\r\n', '\n');
    await editor.fill(next);
    await page.waitForTimeout(950);
    check('typing and private checkpoint do not auto-write', disk() === initial);
    await location.focus();
    await page.keyboard.press('Control+s');
    await status.filter({ hasText: '已写回并核对' }).waitFor();
    check('explicit Ctrl+S from the location control preserves UTF-8 BOM, CRLF and trailing spaces', disk() === saved && await count() === 0);
    await shot('saved');
    fs.writeFileSync(m.fixture, external);
    await editor.press('Control+End');
    await page.keyboard.insertText('Recovered draft');
    await button('保存原文件').click();
    await status.filter({ hasText: '未覆盖' }).waitFor();
    check('external change rejects in-place save', disk() === external && (await editor.textContent()).includes('Recovered draft'));
    await button('查看磁盘版本').click();
    await page.getByText('当前磁盘原文', { exact: true }).waitFor();
    check('compare shows the changed on-disk source', (await page.locator('.external-markdown-compare pre').textContent()).includes('Other writer'));
    await shot('conflict');
    await checkReveal({ page, m, location, check, shot, editor, status });
    // The verified harness requests normal app close while the external editor remains mounted.
  } else {
    check('restart recovers draft without changing external disk', disk() === external && (await editor.textContent()).includes('Recovered draft'));
    check('recovered conflict cannot save a new operation', await button('保存原文件').isDisabled());
    await shot('recovered');
    await button('关闭并保留恢复草稿').click();
    await editor.waitFor({ state: 'detached' });
  }
  check('console contains no errors', errors.length === 0);
  fs.writeFileSync(path.join(m.out, `checks-${process.argv[3]}.json`), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} checks passed`);
} catch (error) {
  await shot('failure').catch(() => undefined);
  fs.writeFileSync(path.join(m.out, 'failure.json'), JSON.stringify({ error: String(error), checks, errors }, null, 2));
  throw error;
} finally { await browser.close(); }
