import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const observeSelection = `
$ErrorActionPreference='Stop'
$shell=New-Object -ComObject Shell.Application
foreach($window in $shell.Windows()) {
  try {
    if($window.Document.Folder.Self.Path -ne $env:MM_REVEAL_AUDIT_DIR) { continue }
    $selected=@($window.Document.SelectedItems() | ForEach-Object { $_.Path })
    if($selected.Count -eq 1 -and $selected[0] -eq $env:MM_REVEAL_AUDIT_FILE) { 'SELECTED' }
  } catch { continue }
}
`;

export async function checkReveal({ page, m, location, check, shot, editor, status }) {
  const feedback = page.getByRole('status', { name: '原文件定位状态' });
  const previous = page.getByRole('button', { name: '放弃草稿以重新载入', exact: true });
  const bytes = fs.readFileSync(m.fixture);
  const draft = await editor.textContent();
  const saveStatus = await status.textContent();
  const stale = await page.evaluate(async () => {
    try { await window.__TAURI_INTERNALS__.invoke('reveal_external_markdown', { id: crypto.randomUUID() }); }
    catch (cause) { return String(cause); }
    return 'unexpected success';
  });
  check('location refuses a stale session ID', stale.includes('已关闭或失效'));
  await previous.focus();
  await page.keyboard.press('Tab');
  check('location is the next keyboard stop with a path tooltip', await location.evaluate(el =>
    document.activeElement === el && el.matches(':focus-visible') && el.title.includes(el.textContent ?? '')));
  check('location uses the Cherry text treatment rather than a dialog button box', await location.evaluate(el => {
    const style = getComputedStyle(el);
    return style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderTopWidth === '0px';
  }));
  await shot('reveal-keyboard');
  await page.keyboard.press('Enter');
  let selected = false;
  for (let attempt = 0; attempt < 12 && !selected; attempt += 1) {
    const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command', observeSelection], {
      windowsHide: true, timeout: 5000,
      env: { ...process.env, MM_REVEAL_AUDIT_DIR: m.out, MM_REVEAL_AUDIT_FILE: m.fixture },
    });
    selected = stdout.includes('SELECTED');
    if (!selected) await new Promise(resolve => setTimeout(resolve, 350));
  }
  check('Explorer selected only the same Unicode file even after its content changed', selected);
  check('successful selection is not a folder-only status', (await feedback.textContent()) === '');

  const moved = path.join(m.out, 'reveal-audit-displaced-original.md');
  assert.ok(!fs.existsSync(moved));
  fs.renameSync(m.fixture, moved);
  try {
    await location.click();
    await feedback.filter({ hasText: '无法确认原文件仍在此位置' }).waitFor();
    check('location refuses a missing original and offers retry', (await feedback.textContent()).includes('重试'));
    await shot('reveal-missing');
    fs.writeFileSync(m.fixture, bytes, { flag: 'wx' });
    try {
      await location.press('Space');
      await feedback.filter({ hasText: '已被其他文件替换' }).waitFor();
      check('location refuses an identically named and byte-identical replacement', fs.readFileSync(m.fixture).equals(bytes));
      await shot('reveal-replaced');
    } finally { fs.renameSync(m.fixture, path.join(m.out, 'reveal-audit-replacement.md')); }
  } finally { fs.renameSync(moved, m.fixture); }
  await location.click();
  await feedback.filter({ hasText: /^$/u }).waitFor({ state: 'attached' });
  check('restoring the original permits retry without changing bytes, draft or save state',
    fs.readFileSync(m.fixture).equals(bytes) && await editor.textContent() === draft && await status.textContent() === saveStatus);

  const originalTheme = await page.evaluate(() => {
    const prior = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'dark');
    return prior;
  });
  try {
    check('location remains visible with dark theme tokens', await location.isVisible());
    await shot('reveal-dark');
  } finally {
    await page.evaluate(theme => {
      if (theme === null) document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', theme);
    }, originalTheme);
  }

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 600, height: 760, deviceScaleFactor: 1, mobile: false });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await location.focus();
    await location.scrollIntoViewIfNeeded();
    check('location stays inside the narrow high-contrast viewport', await location.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth && matchMedia('(forced-colors: active)').matches;
    }));
    await shot('reveal-narrow-high-contrast');
  } finally {
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await cdp.detach();
    await page.emulateMedia({ forcedColors: null, reducedMotion: null });
  }
}
