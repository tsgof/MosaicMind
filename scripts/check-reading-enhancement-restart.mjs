// Pixel comparison across a normal close/restart of the same synthetic app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const phase = process.argv[3];
assert.match(phase, /^(blur|off)-(before|after)$/);
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
const [mode, stage] = phase.split('-');
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
const checks = [], errors = [];
const check = (name, value) => { checks.push({ name, passed: !!value }); assert.ok(value, name); };
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('independent PID/EXE/StartTime/appId/storage', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase() && Date.parse(proc.startedAt) === Date.parse(m.startedAt)
    && id.pid === m.pid && id.appId === m.appId && id.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  if (!await page.locator('.cm-editor').count()) await page.locator('.note-list-item').first().click();
  await page.locator('.cm-editor').waitFor({ state: 'attached' });
  const preview = page.getByRole('button', { name: '阅读预览', exact: true });
  if (await preview.getAttribute('aria-pressed') !== 'true') await preview.click();
  await page.locator('.markdown-preview-body h1').waitFor();
  if (stage === 'before') {
    await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(mode);
    await page.keyboard.press('Escape');
  }
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0);
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.querySelectorAll('.markdown-preview-body img')].map(n => n.decode())); });
  await page.mouse.move(10, 10); await page.waitForTimeout(800);
  check('exclusive restored paint and no legacy global overlay', await page.locator('.markdown-panes').evaluate((n, mode) => n.dataset.readingEnhancement === mode
    && !!n.closest('.markdown-document').querySelector('.markdown-local-background-blur') === (mode === 'blur') && !n.hasAttribute('data-reading-plate') && !n.hasAttribute('data-text-halo')
    && getComputedStyle(n.closest('.markdown-document'), '::after').display === 'none', mode));
  const saved = await page.evaluate(async () => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] });
    return { settings: JSON.parse(rows[0].value_json), source: document.querySelector('.cm-content').cmTile.root.view.state.doc.toString() };
  });
  check('selected mode is durable', saved.settings.readingEnhancement.mode === mode);
  const capture = await page.locator('.markdown-panes').screenshot({ path: path.join(m.out, 'restart-' + phase + '.png') });
  await page.screenshot({ path: path.join(m.out, 'restart-scene-' + phase + '.png') });
  const baseline = path.join(m.out, 'restart-' + mode + '-before.json');
  if (stage === 'before') fs.writeFileSync(baseline, JSON.stringify(saved, null, 2));
  else {
    check('restart preserves exact source and all mode parameters', JSON.stringify(saved) === JSON.stringify(JSON.parse(fs.readFileSync(baseline, 'utf8'))));
    const before = fs.readFileSync(path.join(m.out, 'restart-' + mode + '-before.png'));
    const metrics = await page.evaluate(async ({ before, after }) => {
      const read = async bytes => { const i = new Image(); i.src = 'data:image/png;base64,' + bytes; await i.decode();
        const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
        return { width: c.width, height: c.height, data: x.getImageData(0, 0, c.width, c.height).data }; };
      const a = await read(before), b = await read(after); let max = 0, changed = 0, core = 0, coreChanged = 0;
      if (a.width !== b.width || a.height !== b.height) return { sameSize: false };
      for (let k = 0; k < a.data.length; k += 4) {
        let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.data[k + c] - b.data[k + c]));
        max = Math.max(max, d); if (d) changed++;
        const pixel = k / 4, x = pixel % a.width, y = Math.floor(pixel / a.width);
        const opaque = offset => a.data[k + offset] === 29 && a.data[k + offset + 1] === 41 && a.data[k + offset + 2] === 39;
        if (x > 0 && x < a.width - 1 && y > 0 && y < a.height - 1 && [0, -4, 4, -a.width * 4, a.width * 4].every(opaque)) {
          core++; if (d) coreChanged++;
        }
      }
      return { sameSize: true, max, changed, total: a.width * a.height, core, coreChanged };
    }, { before: before.toString('base64'), after: capture.toString('base64') });
    fs.writeFileSync(path.join(m.out, 'restart-' + mode + '-metrics.json'), JSON.stringify(metrics, null, 2));
    check('restart restores actual pixels within established WebView2 rounding bound', metrics.sameSize && metrics.max <= 1 && metrics.changed / metrics.total <= .002 && metrics.core > 0 && metrics.coreChanged === 0);
  }
  check('no browser errors', errors.length === 0);
} finally {
  fs.writeFileSync(path.join(m.out, 'restart-' + phase + '-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ passed: checks.length, errors: errors.length, phase }));
